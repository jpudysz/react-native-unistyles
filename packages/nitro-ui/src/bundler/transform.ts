import type { RolldownMagicString } from 'rolldown'

import { isTextProp } from '../core/typography'
import {
    type Node,
    forEachChild,
    importedValueName,
    isClass,
    isFunction,
    isJSX,
    isSyncFunction,
    lastDirective,
    localNames,
    sourceOf,
    walk,
} from './ast'
import { attributeValue, containsJSX, decode, isSimpleTextChild, isConstant, isVariable, textChildValue } from './jsx'

// What the bundler plugin does to a parsed module:
//
// 1. `registerApp` and `renderRoot` from `nitro-ui-renderer` are imported from Unistyles instead.
// 2. `<View>`, `<Text>` and `<Image>` from `unistyles` become Unistyles' own NitroUI views (compiled.ts).
//    They read their scope (the screen and the scoped theme) from context, so one hook per component reads
//    it for all of them. Any other component around an element could change that scope (a ScopedTheme, a
//    screen), so only elements a component returns with nothing but Views and Images around them change.
//    All of them do, also those with spread props: the same element compiled in one branch and not in the
//    other would be another type to React, which would mount its views again.

export type { Node }

export type TransformOptions = {
    // absolute paths, so they resolve from any module, node_modules included
    rootModule: string
    compiledModule: string
    // false only redirects registerApp and renderRoot
    inline: boolean
}

type Kind = 'View' | 'Text' | 'Image'

// `fast`: its props become the frame and the ref themselves. Otherwise they go through hostProps, as
// they would in Unistyles' own component.
type Planned = { element: Node; kind: Kind; fast: boolean }

type Component = { fn: Node; elements: Array<Planned> }

const RENDERER = 'nitro-ui-renderer'
const REDIRECTED = new Set(['registerApp', 'renderRoot'])
const WRAPPERS = new Set(['memo', 'forwardRef'])

const HOST_TYPE: Record<Kind, string> = {
    View: '__UnistylesView',
    Text: '__UnistylesText',
    Image: '__UnistylesImage',
}

const SCOPE = '__unistylesScope'
// a hook to the React Compiler (`use` and a capital), and with `$` a name no module's own code uses
const USE_SCOPE = 'useUnistylesScope$'
const FRAME = '__unistylesFrame'
const REF_FOR = '__unistylesRefFor'
const HOST_REF = '__unistylesHostRef'
const TYPOGRAPHY = '__unistylesTypography'
const HOST_PROPS = '__unistylesHostProps'
const REDIRECTED_LOCAL: Record<string, string> = {
    registerApp: '__unistylesRegisterApp',
    renderRoot: '__unistylesRenderRoot',
}

// `output` is the RolldownMagicString of `code` that Rolldown passes to the transform hook. Edits go into it,
// and it is returned only when something changed.
export const transformModule = (
    code: string,
    output: RolldownMagicString,
    program: Node,
    options: TransformOptions,
): RolldownMagicString | undefined => {
    const redirected = redirectImports(code, output, program, options.rootModule)
    const compiled = options.inline && compileComponents(code, output, program, options.compiledModule)

    return redirected || compiled ? output : undefined
}

const valueImports = (program: Node, source: string): Array<Node> =>
    program.body.filter(
        (statement: Node) =>
            statement.type === 'ImportDeclaration' &&
            statement.importKind !== 'type' &&
            statement.source.value === source,
    )

// What goes after a statement the plugin adds code after: a statement without its `;` ends there only
// at a line break.
const separatorAfter = (code: string, statement: Node) => (code[statement.end - 1] === ';' ? ' ' : ';\n')

// The names a module exports itself, which win over the same names of an `export *`.
const exportedNames = (program: Node) => {
    const names = new Set<string>()

    for (const statement of program.body) {
        // a type is gone at runtime, it claims no value
        if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') {
            continue
        }

        for (const specifier of statement.specifiers ?? []) {
            if (specifier.exportKind === 'type') {
                continue
            }

            names.add(specifier.exported.type === 'Identifier' ? specifier.exported.name : specifier.exported.value)
        }

        const declaration = statement.declaration

        if (declaration?.declare === true || /^TS(TypeAlias|Interface)Declaration$/.test(declaration?.type ?? '')) {
            continue
        }

        if (declaration?.id?.type === 'Identifier') {
            names.add(declaration.id.name)
        }

        for (const declarator of declaration?.declarations ?? []) {
            if (declarator.id.type === 'Identifier') {
                names.add(declarator.id.name)
            }
        }
    }

    return names
}

const redirectImports = (code: string, output: RolldownMagicString, program: Node, rootModule: string) => {
    let changed = false
    let reexported = false

    for (const statement of valueImports(program, RENDERER)) {
        changed = redirectImport(code, output, statement, rootModule) || changed
        changed = redirectNamespace(code, output, program, statement, rootModule) || changed
    }

    for (const statement of program.body) {
        if (statement.source?.value !== RENDERER || statement.exportKind === 'type') {
            continue
        }

        if (statement.type === 'ExportNamedDeclaration') {
            changed = redirectReexport(code, output, statement, rootModule) || changed
        } else if (statement.type === 'ExportAllDeclaration' && statement.exported === null && !reexported) {
            // a name the module exports itself wins over the same name of `export *`
            const claimed = exportedNames(program)
            const ours = [...REDIRECTED].filter((name) => !claimed.has(name))

            reexported = true

            if (ours.length > 0) {
                output.appendLeft(
                    statement.end,
                    `${separatorAfter(code, statement)}export { ${ours.join(', ')} } from ${JSON.stringify(rootModule)};`,
                )
                changed = true
            }
        }
    }

    return changed
}

// `import * as NitroUI from 'nitro-ui-renderer'`: `NitroUI.registerApp` becomes Unistyles' own.
const redirectNamespace = (
    code: string,
    output: RolldownMagicString,
    program: Node,
    statement: Node,
    rootModule: string,
) => {
    const namespace = statement.specifiers.find((specifier: Node) => specifier.type === 'ImportNamespaceSpecifier')

    if (namespace === undefined) {
        return false
    }

    const name: string = namespace.local.name
    let changed = false

    walk(program, (node) => {
        if (node.type !== 'MemberExpression' || node.object.type !== 'Identifier' || node.object.name !== name) {
            return
        }

        const property = node.computed ? node.property.value : node.property.name

        if (typeof property === 'string' && Object.hasOwn(REDIRECTED_LOCAL, property)) {
            output.overwrite(node.start, node.end, REDIRECTED_LOCAL[property] as string)
            changed = true
        }
    })

    if (changed) {
        const ours = Object.entries(REDIRECTED_LOCAL).map(([imported, local]) => `${imported} as ${local}`)

        output.appendLeft(
            statement.end,
            `${separatorAfter(code, statement)}import { ${ours.join(', ')} } from ${JSON.stringify(rootModule)};`,
        )
    }

    return changed
}

// `export { registerApp } from 'nitro-ui-renderer'` exports Unistyles' own.
const redirectReexport = (code: string, output: RolldownMagicString, statement: Node, rootModule: string) => {
    const nameOf = (node: Node): string => (node.type === 'Identifier' ? node.name : node.value)
    const isRedirected = (specifier: Node) => specifier.exportKind !== 'type' && REDIRECTED.has(nameOf(specifier.local))
    const redirected: Array<Node> = statement.specifiers.filter(isRedirected)

    if (redirected.length === 0) {
        return false
    }

    const ours = redirected.map((specifier) => `${nameOf(specifier.local)} as ${sourceOf(code, specifier.exported)}`)
    const kept: Array<Node> = statement.specifiers.filter((specifier: Node) => !isRedirected(specifier))
    let replacement = `export { ${ours.join(', ')} } from ${JSON.stringify(rootModule)};`

    if (kept.length > 0) {
        replacement += ` export { ${kept.map((specifier) => sourceOf(code, specifier)).join(', ')} } from '${RENDERER}';`
    }

    output.overwrite(statement.start, statement.end, replacement)

    return true
}

// `import { registerApp, View } from 'nitro-ui-renderer'` becomes two imports, one of them Unistyles'.
const redirectImport = (code: string, output: RolldownMagicString, statement: Node, rootModule: string) => {
    const isRedirected = (specifier: Node) => REDIRECTED.has(importedValueName(specifier) ?? '')
    const redirected: Array<Node> = statement.specifiers.filter(isRedirected)

    if (redirected.length === 0) {
        return false
    }

    const ours = redirected.map((specifier) => `${importedValueName(specifier)} as ${specifier.local.name}`)
    const kept: Array<Node> = statement.specifiers.filter((specifier: Node) => !isRedirected(specifier))
    let replacement = `import { ${ours.join(', ')} } from ${JSON.stringify(rootModule)};`

    if (kept.length > 0) {
        replacement += ` import ${importClause(code, kept)} from '${RENDERER}';`
    }

    output.overwrite(statement.start, statement.end, replacement)

    return true
}

// `Default, * as All, { a, b }`, from the specifiers as they were written.
const importClause = (code: string, specifiers: Array<Node>) => {
    const named = specifiers.filter((specifier) => specifier.type === 'ImportSpecifier')
    const parts = specifiers
        .filter((specifier) => specifier.type !== 'ImportSpecifier')
        .map((specifier) => sourceOf(code, specifier))

    if (named.length > 0) {
        parts.push(`{ ${named.map((specifier) => sourceOf(code, specifier)).join(', ')} }`)
    }

    return parts.join(', ')
}

const isKind = (name: string | undefined): name is Kind => name !== undefined && Object.hasOwn(HOST_TYPE, name)

// View, Text and Image imported from `unistyles`, by their local names.
const importedHosts = (program: Node) => {
    const hosts = new Map<string, Kind>()

    for (const statement of valueImports(program, 'unistyles')) {
        for (const specifier of statement.specifiers) {
            const name = importedValueName(specifier)

            if (isKind(name)) {
                hosts.set(specifier.local.name, name)
            }
        }
    }

    if (hosts.size === 0) {
        return hosts
    }

    // a name declared again anywhere in the module could be another View
    const declared = localNames(program)

    return new Map([...hosts].filter(([name]) => !declared.has(name)))
}

const compiledImport = (compiledModule: string) => {
    const names = {
        useUnistylesCompiledScope: USE_SCOPE,
        frameFor: FRAME,
        refFor: REF_FOR,
        hostRef: HOST_REF,
        typography: TYPOGRAPHY,
        hostProps: HOST_PROPS,
        VIEW_TYPE: HOST_TYPE.View,
        TEXT_TYPE: HOST_TYPE.Text,
        IMAGE_TYPE: HOST_TYPE.Image,
    }
    const specifiers = Object.entries(names).map(([name, local]) => `${name} as ${local}`)

    return `import { ${specifiers.join(', ')} } from ${JSON.stringify(compiledModule)};\n`
}

const compileComponents = (code: string, output: RolldownMagicString, program: Node, compiledModule: string) => {
    const hosts = importedHosts(program)
    const components = hosts.size > 0 ? findComponents(program, hosts) : []

    if (components.length === 0) {
        return false
    }

    for (const { fn, elements } of components) {
        injectScope(code, output, fn)

        for (const planned of elements) {
            if (planned.fast) {
                compileElement(code, output, planned)
            } else {
                compileThroughHostProps(code, output, planned)
            }
        }
    }

    // right before the module imports Unistyles: after its directives and hashbang, in the same order
    const unistylesImport = valueImports(program, 'unistyles')[0] as Node

    output.prependLeft(unistylesImport.start, compiledImport(compiledModule))

    return true
}

// Methods that call the function they are given, the way `items.map(Row)` calls Row.
const CALLING_METHODS = new Set([
    'map',
    'flatMap',
    'forEach',
    'filter',
    'find',
    'findLast',
    'some',
    'every',
    'reduce',
    'reduceRight',
    'from',
    'call',
    'apply',
    'bind',
])

// `a.map` and `a['map']`
const methodName = (member: Node): string | undefined => {
    if (!member.computed) {
        return member.property.name
    }

    return member.property.type === 'Literal' && typeof member.property.value === 'string'
        ? member.property.value
        : undefined
}

// Names the module calls as plain functions: `Row(item)`, `items.map(Row)`. A function called that way
// runs in its caller, a hook in it would be the caller's, so it is not taken for a component.
const calledNames = (program: Node) => {
    const names = new Set<string>()

    walk(program, (node) => {
        if (node.type !== 'CallExpression') {
            return
        }

        const callee = node.callee

        if (callee.type === 'Identifier') {
            names.add(callee.name)

            return
        }

        if (callee.type !== 'MemberExpression' || !CALLING_METHODS.has(methodName(callee) ?? '')) {
            return
        }

        if (callee.object.type === 'Identifier') {
            // Row.call(this, item)
            names.add(callee.object.name)
        }

        for (const argument of node.arguments) {
            if (argument.type === 'Identifier') {
                names.add(argument.name)
            }
        }
    })

    return names
}

// How the module reaches React's memo and forwardRef: the names it imports them as, and the names of
// React itself (`React.memo`).
type ReactWrappers = { names: Set<string>; namespaces: Set<string> }

const reactWrappers = (program: Node): ReactWrappers => {
    const wrappers: ReactWrappers = { names: new Set(), namespaces: new Set() }

    for (const statement of valueImports(program, 'react')) {
        for (const specifier of statement.specifiers) {
            if (specifier.type !== 'ImportSpecifier') {
                wrappers.namespaces.add(specifier.local.name)
            } else if (WRAPPERS.has(importedValueName(specifier) ?? '')) {
                wrappers.names.add(specifier.local.name)
            }
        }
    }

    return wrappers
}

const isReactWrapper = (callee: Node, wrappers: ReactWrappers) => {
    if (callee.type === 'Identifier') {
        return wrappers.names.has(callee.name)
    }

    return (
        callee.type === 'MemberExpression' &&
        callee.object.type === 'Identifier' &&
        wrappers.namespaces.has(callee.object.name) &&
        WRAPPERS.has(methodName(callee) ?? '')
    )
}

const findComponents = (program: Node, hosts: Map<string, Kind>) => {
    const components: Array<Component> = []
    const called = calledNames(program)
    const wrappers = reactWrappers(program)

    walk(program, (node) => {
        const fn = componentFunction(node, called, wrappers)

        if (fn === undefined || !isSyncFunction(fn)) {
            return
        }

        const elements = elementsToCompile(fn, hosts)

        if (elements.length > 0) {
            components.push({ fn, elements })
        }
    })

    return components
}

// A capital first, and not a constant like RENDER_ROW.
const isComponentName = (name: unknown) =>
    typeof name === 'string' && /^[A-Z]/.test(name) && !/^[A-Z0-9]*_[A-Z0-9_]*$/.test(name)

// `function Card() {}` or `const Card = () => {}`, also given to React's memo or forwardRef, and never called
// as a plain function.
const componentFunction = (node: Node, called: Set<string>, wrappers: ReactWrappers) => {
    if (node.type === 'FunctionDeclaration') {
        const name = node.id?.name

        return isComponentName(name) && !called.has(name) ? node : undefined
    }

    if (
        node.type === 'VariableDeclarator' &&
        node.id.type === 'Identifier' &&
        isComponentName(node.id.name) &&
        !called.has(node.id.name)
    ) {
        return unwrapComponent(node.init, wrappers)
    }

    return undefined
}

const unwrapComponent = (init: Node | null | undefined, wrappers: ReactWrappers): Node | undefined => {
    if (!init) {
        return undefined
    }

    if (isFunction(init)) {
        return init
    }

    if (init.type === 'CallExpression' && isReactWrapper(init.callee, wrappers)) {
        return unwrapComponent(init.arguments[0], wrappers)
    }

    return undefined
}

// The elements the function returns that can be compiled, with nothing but Views and Images around them.
const elementsToCompile = (component: Node, hosts: Map<string, Kind>) => {
    const planned: Array<Planned> = []

    const visitReturns = (fn: Node) => {
        if (fn.body.type === 'BlockStatement') {
            visitStatement(fn.body)
        } else {
            visitRendered(fn.body)
        }
    }

    const visitStatement = (node: Node) => {
        // a nested function or class returns for itself
        if (isFunction(node) || isClass(node)) {
            return
        }

        if (node.type === 'ReturnStatement') {
            visitRendered(node.argument)
        } else {
            forEachChild(node, visitStatement)
        }
    }

    const visitAll = (nodes: Array<Node | null>) => {
        for (const node of nodes) {
            visitRendered(node)
        }
    }

    const visitRendered = (node: Node | null | undefined) => {
        if (!node) {
            return
        }

        switch (node.type) {
            case 'JSXElement':
                visitElement(node)
                break
            case 'JSXFragment':
                visitAll(node.children)
                break
            case 'JSXExpressionContainer':
            case 'ParenthesizedExpression':
            case 'ChainExpression':
            case 'TSAsExpression':
            case 'TSSatisfiesExpression':
            case 'TSNonNullExpression':
                visitRendered(node.expression)
                break
            case 'ConditionalExpression':
                visitRendered(node.consequent)
                visitRendered(node.alternate)
                break
            case 'LogicalExpression':
                visitRendered(node.left)
                visitRendered(node.right)
                break
            case 'ArrayExpression':
                visitAll(node.elements)
                break
            case 'CallExpression': {
                // what `items.map((item) => <View />)` returns renders here, in the component's scope
                const callback = listCallback(node)

                if (callback !== undefined) {
                    visitReturns(callback)
                }
                break
            }
        }
    }

    const visitElement = (element: Node) => {
        const name = element.openingElement.name
        const kind = name.type === 'JSXIdentifier' ? hosts.get(name.name) : undefined

        // another component could change the scope of its children
        if (kind === undefined) {
            return
        }

        // The key is copied, so nothing in it may change. With a spread, which of them wins depends on
        // their order, and the key stays a JSX attribute.
        const key = keyOf(element)
        const hasSpread = element.openingElement.attributes.some(
            (attribute: Node) => attribute.type === 'JSXSpreadAttribute',
        )

        if (!containsJSX(key?.value) && !(key !== undefined && hasSpread)) {
            planned.push({ element, kind, fast: isFast(element, kind) })
        }

        // a View or Image, compiled or not, keeps its children in its scope; a Text's children are its text
        if (kind !== 'Text') {
            visitAll(element.children)
        }
    }

    visitReturns(component)

    return planned
}

// The inline callback of `list.map(fn)`, `list.flatMap(fn)` or `Array.from(list, fn)`.
const listCallback = (call: Node): Node | undefined => {
    const callee = call.callee

    if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') {
        return undefined
    }

    const method = callee.property.name
    const isArrayFrom = method === 'from' && callee.object.type === 'Identifier' && callee.object.name === 'Array'
    let callback: Node | undefined

    if (method === 'map' || method === 'flatMap') {
        callback = call.arguments[0]
    } else if (isArrayFrom) {
        callback = call.arguments[1]
    }

    return callback !== undefined && isSyncFunction(callback) ? callback : undefined
}

const keyOf = (element: Node): Node | undefined =>
    element.openingElement.attributes.find(
        (attribute: Node) =>
            attribute.type === 'JSXAttribute' &&
            attribute.name.type === 'JSXIdentifier' &&
            attribute.name.name === 'key',
    )

// The props Unistyles takes from the element: their source is copied into the frame.
const isTaken = (name: string, kind: Kind) =>
    name === 'style' || name === 'layout' || name === 'ref' || (kind === 'Text' && isTextProp(name))

// Props and children the fast path can take apart: no spread (it could hold `style` or `ref`), and
// nothing in what it copies that the plugin changes too.
const isFast = (element: Node, kind: Kind) =>
    element.openingElement.attributes.every((attribute: Node) => isFastAttribute(attribute, kind)) &&
    keepsOrder(element.openingElement.attributes, kind) &&
    (kind !== 'Text' || element.children.every(isSimpleTextChild))

// Where a taken prop goes in what replaces them: `uni={frame(kind, style, layout, typography({ ... }))}`,
// then `ref={...}`.
const argumentIndex = (name: string) => {
    if (name === 'style') {
        return 0
    }

    return name === 'layout' ? 1 : 2
}

const canSwap = (a: Node | null | undefined, b: Node | null | undefined) =>
    isConstant(a) || isConstant(b) || (isVariable(a) && isVariable(b))

// The props that go into the frame: all the taken ones but `ref`, which stays where it is.
const isFramed = (attribute: Node, kind: Kind) =>
    attribute.type === 'JSXAttribute' && attribute.name.name !== 'ref' && isTaken(attribute.name.name, kind)

// The frame is written where the last framed prop was, so the props between them run after them, and
// they run in the order of the arguments. Two props that change places must give the same in either
// order: one of them is a constant, or both are variables.
const keepsOrder = (attributes: Array<Node>, kind: Kind) => {
    const framed = attributes.filter((attribute) => isFramed(attribute, kind))
    const taken = attributes.filter(
        (attribute) => attribute.type === 'JSXAttribute' && isTaken(attribute.name.name, kind),
    )

    // the last one wins, and every one of them runs
    if (new Set(taken.map((attribute) => attribute.name.name)).size !== taken.length) {
        return false
    }

    if (framed.length === 0) {
        return true
    }

    const span = attributes.slice(attributes.indexOf(framed[0] as Node), attributes.indexOf(framed.at(-1) as Node) + 1)
    const after = [
        ...span.filter((attribute) => !isFramed(attribute, kind)),
        ...framed.toSorted((a, b) => argumentIndex(a.name.name) - argumentIndex(b.name.name)),
    ]

    return span.every((attribute, index) =>
        span
            .slice(index + 1)
            .every((later) => after.indexOf(attribute) < after.indexOf(later) || canSwap(attribute.value, later.value)),
    )
}

const isFastAttribute = (attribute: Node, kind: Kind) => {
    if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier') {
        return false
    }

    const name = attribute.name.name

    if (kind === 'Text' && (name === 'text' || name === 'children')) {
        return false
    }

    if (!isTaken(name, kind)) {
        return true
    }

    const value = attribute.value

    return !containsJSX(value) && (value?.type !== 'Literal' || decode(value.value) !== undefined)
}

// The hook goes first in the component, so it runs on every render whatever the component returns.
const injectScope = (code: string, output: RolldownMagicString, fn: Node) => {
    const declaration = `const ${SCOPE} = ${USE_SCOPE}();`
    const body = fn.body

    if (body.type !== 'BlockStatement') {
        // `() => <View />` gets a block body
        const arrow = arrowOf(code, fn)

        output.appendLeft(arrow + 2, ` { ${declaration} return (`)
        output.prependRight(fn.end, `) }`)

        return
    }

    const directive = lastDirective(body.body)

    if (directive === undefined) {
        output.appendLeft(body.start + 1, ` ${declaration}`)

        return
    }

    // a directive can end without a semicolon
    const separator = code[directive.end - 1] === ';' ? ' ' : '; '

    output.appendLeft(directive.end, `${separator}${declaration}`)
}

// The `=>` of an arrow function: after its parameters and return type, skipping comments.
const arrowOf = (code: string, fn: Node) => {
    let index = Math.max(fn.start, fn.typeParameters?.end ?? 0, fn.params.at(-1)?.end ?? 0, fn.returnType?.end ?? 0)

    while (index < fn.body.start) {
        if (code.startsWith('//', index)) {
            index = code.indexOf('\n', index)
        } else if (code.startsWith('/*', index)) {
            index = code.indexOf('*/', index) + 2
        } else if (code.startsWith('=>', index)) {
            return index
        } else {
            index++
        }
    }

    throw new Error('[unistyles] an arrow function without `=>`')
}

// The `/` of `/>`, also with whitespace or a comment before it.
const selfClosingSlash = (code: string, opening: Node) => code.lastIndexOf('/', opening.end - 1)

// A piece of what replaces an element's props: text, or an expression of the code that is moved there,
// so the source map still points to where it was written.
type Part = string | Node

const valueParts = (code: string, attribute: Node): Array<Part> => {
    const value = attribute.value

    if (value?.type === 'JSXExpressionContainer') {
        return value.expression.type === 'JSXEmptyExpression' ? ['undefined'] : ['(', value.expression, ')']
    }

    // isFast made sure it decodes
    return [attributeValue(code, attribute) as string]
}

// `ref={r}` becomes `ref={refFor((r))}` where it is.
const compileRef = (code: string, output: RolldownMagicString, ref: Node) => {
    const expression = ref.value?.type === 'JSXExpressionContainer' ? ref.value.expression : undefined

    if (expression === undefined || expression.type === 'JSXEmptyExpression') {
        output.overwrite(ref.start, ref.end, `ref={${REF_FOR}(${attributeValue(code, ref) as string})}`)

        return
    }

    output.overwrite(ref.start, expression.start, `ref={${REF_FOR}((`)
    output.overwrite(expression.end, ref.end, '))}')
}

// Removes an attribute, apart from the expression in it, which valueParts moves.
const removeAttribute = (output: RolldownMagicString, attribute: Node) => {
    const expression = attribute.value?.type === 'JSXExpressionContainer' ? attribute.value.expression : undefined

    if (expression === undefined || expression.type === 'JSXEmptyExpression') {
        output.remove(attribute.start, attribute.end)

        return
    }

    output.remove(attribute.start, expression.start)
    output.remove(expression.end, attribute.end)
}

// Writes the parts at `index`. Text goes with the expression after it, or before it for the last one,
// so it moves with them.
const writeParts = (output: RolldownMagicString, index: number, parts: Array<Part>) => {
    let text = ''
    let previous: Node | undefined

    for (const part of parts) {
        if (typeof part === 'string') {
            text += part

            continue
        }

        if (text !== '') {
            output.prependRight(part.start, text)
            text = ''
        }

        output.move(part.start, part.end, index)
        previous = part
    }

    if (text === '') {
        return
    }

    if (previous === undefined) {
        output.appendLeft(index, text)
    } else {
        output.appendLeft(previous.end, text)
    }
}

const compileElement = (code: string, output: RolldownMagicString, { element, kind }: Planned) => {
    const opening = element.openingElement
    const framed = opening.attributes.filter((attribute: Node) => isFramed(attribute, kind))
    const valueOf = (name: string): Array<Part> => {
        const attribute = framed.find((candidate: Node) => candidate.name.name === name)

        return attribute === undefined ? ['undefined'] : valueParts(code, attribute)
    }
    const typography = framed.filter((attribute: Node) => argumentIndex(attribute.name.name) === 2)
    const ref = opening.attributes.find((attribute: Node) => attribute.name?.name === 'ref')
    const parts: Array<Part> = [
        `uni={${FRAME}(${JSON.stringify(kind)}, `,
        ...valueOf('style'),
        ', ',
        ...valueOf('layout'),
    ]

    if (typography.length === 0) {
        parts.push(', undefined')
    } else {
        parts.push(`, ${TYPOGRAPHY}({ `)

        for (const [index, attribute] of typography.entries()) {
            parts.push(index === 0 ? '' : ', ', `${attribute.name.name}: `, ...valueParts(code, attribute))
        }

        parts.push(' })')
    }

    parts.push(`, ${SCOPE})}`)

    if (ref === undefined) {
        parts.push(` ref={${HOST_REF}}`)
    } else {
        compileRef(code, output, ref)
    }

    output.overwrite(opening.name.start, opening.name.end, HOST_TYPE[kind])

    for (const attribute of framed) {
        removeAttribute(output, attribute)
    }

    // where the last of them was, or after the name
    writeParts(output, framed.at(-1)?.end ?? opening.name.end, framed.length === 0 ? [' ', ...parts] : parts)

    if (kind === 'Text') {
        compileTextChildren(code, output, element)
    } else if (!opening.selfClosing) {
        output.overwrite(element.closingElement.name.start, element.closingElement.name.end, HOST_TYPE[kind])
    }
}

// The children of a Text become its `text` prop, in place, and the element closes itself.
const compileTextChildren = (code: string, output: RolldownMagicString, element: Node) => {
    const opening = element.openingElement

    if (opening.selfClosing) {
        return
    }

    const children = element.children.filter((child: Node) =>
        child.type === 'JSXText' ? textChildValue(child) !== undefined : child.expression.type !== 'JSXEmptyExpression',
    )
    const isArray = children.length > 1
    let index = opening.end - 1

    if (children.length === 0) {
        output.overwrite(index, element.end, ' />')

        return
    }

    for (const [position, child] of children.entries()) {
        const separator = position === 0 ? ` text={${isArray ? '[' : ''}` : ', '

        if (child.type === 'JSXText') {
            output.overwrite(index, child.end, `${separator}${textChildValue(child) as string}`)
        } else {
            output.overwrite(index, child.expression.start, `${separator}(`)
            output.overwrite(child.expression.end, child.end, ')')
        }

        index = child.end
    }

    output.overwrite(index, element.end, `${isArray ? ']' : ''}} />`)
}

const attributeName = (attribute: Node) =>
    attribute.name.type === 'JSXNamespacedName'
        ? `${attribute.name.namespace.name}:${attribute.name.name.name}`
        : attribute.name.name

// `<View {...props} style={s.a}>` becomes `<__UnistylesView {...__unistylesHostProps("View", { ...props,
// "style": (s.a), }, scope)}>`: what Unistyles' own View does with its props, in place. Only the edges
// of each prop change, so the plugin can still compile what is inside of them.
const compileThroughHostProps = (code: string, output: RolldownMagicString, { element, kind }: Planned) => {
    const opening = element.openingElement
    const key = keyOf(element)
    let head = HOST_TYPE[kind]

    if (key !== undefined) {
        // the key of the element, not a prop
        head += ` ${sourceOf(code, key)}`
        output.remove(key.start, key.end)
    }

    output.overwrite(opening.name.start, opening.name.end, `${head} {...${HOST_PROPS}(${JSON.stringify(kind)}, {`)

    for (const attribute of opening.attributes) {
        if (attribute === key) {
            continue
        }

        if (attribute.type === 'JSXSpreadAttribute') {
            // in parentheses: `{...(a, b)}` spreads b
            output.overwrite(attribute.start, attribute.argument.start, '...(')
            output.overwrite(attribute.argument.end, attribute.end, '),')
            continue
        }

        const name = JSON.stringify(attributeName(attribute))
        const value = attribute.value

        if (value && (value.type === 'JSXExpressionContainer' || isJSX(value))) {
            const expression = value.type === 'JSXExpressionContainer' ? value.expression : value

            output.overwrite(attribute.start, expression.start, `${name}: (`)
            output.overwrite(expression.end, attribute.end, '),')
        } else {
            // a string with a reference only JSX can decode: JSX decodes it
            const decoded = attributeValue(code, attribute) ?? `(<x value=${sourceOf(code, value)} />).props.value`

            output.overwrite(attribute.start, attribute.end, `${name}: ${decoded},`)
        }
    }

    const close = `}, ${SCOPE})}`

    if (kind === 'Text' && !opening.selfClosing && element.children.length > 0) {
        // its children as React would give them to Text, which makes them its `text`
        output.overwrite(opening.end - 1, opening.end, ` "children": (<>`)
        output.overwrite(element.closingElement.start, element.closingElement.end, `</>).props.children ${close} />`)
    } else if (opening.selfClosing) {
        output.overwrite(selfClosingSlash(code, opening), opening.end, `${close} />`)
    } else if (kind === 'Text') {
        output.overwrite(opening.end - 1, element.end, `${close} />`)
    } else {
        output.overwrite(opening.end - 1, opening.end, `${close}>`)
        output.overwrite(element.closingElement.name.start, element.closingElement.name.end, HOST_TYPE[kind])
    }
}
