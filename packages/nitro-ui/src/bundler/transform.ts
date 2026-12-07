import MagicString from 'magic-string'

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
import { attributeValue, childrenValue, containsJSX, decode, isSimpleTextChild } from './jsx'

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

export const transformModule = (code: string, program: Node, options: TransformOptions) => {
    const output = new MagicString(code)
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

const redirectImports = (code: string, output: MagicString, program: Node, rootModule: string) => {
    let changed = false

    for (const statement of valueImports(program, RENDERER)) {
        changed = redirectImport(code, output, statement, rootModule) || changed
        changed = redirectNamespace(output, program, statement, rootModule) || changed
    }

    for (const statement of program.body) {
        if (statement.source?.value !== RENDERER || statement.exportKind === 'type') {
            continue
        }

        if (statement.type === 'ExportNamedDeclaration') {
            changed = redirectReexport(code, output, statement, rootModule) || changed
        } else if (statement.type === 'ExportAllDeclaration' && statement.exported === null) {
            // a name the module exports itself wins over the same name of `export *`
            output.appendLeft(statement.end, ` export { registerApp, renderRoot } from ${JSON.stringify(rootModule)};`)
            changed = true
        }
    }

    return changed
}

// `import * as NitroUI from 'nitro-ui-renderer'`: `NitroUI.registerApp` becomes Unistyles' own.
const redirectNamespace = (output: MagicString, program: Node, statement: Node, rootModule: string) => {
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

        output.appendLeft(statement.end, ` import { ${ours.join(', ')} } from ${JSON.stringify(rootModule)};`)
    }

    return changed
}

// `export { registerApp } from 'nitro-ui-renderer'` exports Unistyles' own.
const redirectReexport = (code: string, output: MagicString, statement: Node, rootModule: string) => {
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
const redirectImport = (code: string, output: MagicString, statement: Node, rootModule: string) => {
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

const compileComponents = (code: string, output: MagicString, program: Node, compiledModule: string) => {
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

        if (callee.type !== 'MemberExpression' || callee.computed || !CALLING_METHODS.has(callee.property.name)) {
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

const findComponents = (program: Node, hosts: Map<string, Kind>) => {
    const components: Array<Component> = []
    const called = calledNames(program)

    walk(program, (node) => {
        const fn = componentFunction(node, called)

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

// `function Card() {}` or `const Card = () => {}`, also given to memo or forwardRef, and never called
// as a plain function.
const componentFunction = (node: Node, called: Set<string>) => {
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
        return unwrapComponent(node.init)
    }

    return undefined
}

const unwrapComponent = (init: Node | null | undefined): Node | undefined => {
    if (!init) {
        return undefined
    }

    if (isFunction(init)) {
        return init
    }

    if (init.type === 'CallExpression') {
        const callee = init.callee
        const name = callee.type === 'MemberExpression' ? callee.property?.name : callee.name

        if (WRAPPERS.has(name)) {
            return unwrapComponent(init.arguments[0])
        }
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

        // the key is copied, so nothing in it may change
        if (!containsJSX(keyOf(element)?.value)) {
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
    (kind !== 'Text' || element.children.every(isSimpleTextChild))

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
const injectScope = (code: string, output: MagicString, fn: Node) => {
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

const compileElement = (code: string, output: MagicString, { element, kind }: Planned) => {
    const opening = element.openingElement
    const { style, layout, ref, typography } = takeUnistylesProps(code, output, opening, kind)
    const textStyle = typography.length > 0 ? `${TYPOGRAPHY}({ ${typography.join(', ')} })` : 'undefined'
    const props = [
        `uni={${FRAME}(${JSON.stringify(kind)}, ${style}, ${layout}, ${textStyle}, ${SCOPE})}`,
        `ref={${ref === undefined ? HOST_REF : `${REF_FOR}(${ref})`}}`,
    ]

    output.overwrite(opening.name.start, opening.name.end, HOST_TYPE[kind])

    if (kind === 'Text') {
        const text = childrenValue(code, element)

        if (text !== undefined) {
            props.push(`text={${text}}`)
        }

        // the children are the `text` now, so the element closes itself
        const close = opening.selfClosing ? selfClosingSlash(code, opening) : opening.end - 1

        output.overwrite(close, element.end, ` ${props.join(' ')} />`)
    } else if (opening.selfClosing) {
        output.overwrite(selfClosingSlash(code, opening), opening.end, ` ${props.join(' ')} />`)
    } else {
        output.overwrite(opening.end - 1, opening.end, ` ${props.join(' ')}>`)
        output.overwrite(element.closingElement.name.start, element.closingElement.name.end, HOST_TYPE[kind])
    }
}

// Removes the props Unistyles resolves from the element and returns their values; the others stay.
const takeUnistylesProps = (code: string, output: MagicString, opening: Node, kind: Kind) => {
    const props = { style: 'undefined', layout: 'undefined', ref: undefined as string | undefined }
    const typography: Array<string> = []

    for (const attribute of opening.attributes) {
        const name: string = attribute.name.name

        if (!isTaken(name, kind)) {
            continue
        }

        // isFast made sure it decodes
        const value = attributeValue(code, attribute) as string

        if (name === 'style' || name === 'layout' || name === 'ref') {
            props[name] = value
        } else {
            typography.push(`${name}: ${value}`)
        }

        output.remove(attribute.start, attribute.end)
    }

    return { ...props, typography }
}

const attributeName = (attribute: Node) =>
    attribute.name.type === 'JSXNamespacedName'
        ? `${attribute.name.namespace.name}:${attribute.name.name.name}`
        : attribute.name.name

// `<View {...props} style={s.a}>` becomes `<__UnistylesView {...__unistylesHostProps("View", { ...props,
// "style": (s.a), }, scope)}>`: what Unistyles' own View does with its props, in place. Only the edges
// of each prop change, so the plugin can still compile what is inside of them.
const compileThroughHostProps = (code: string, output: MagicString, { element, kind }: Planned) => {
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
            output.overwrite(attribute.start, attribute.argument.start, '...')
            output.overwrite(attribute.argument.end, attribute.end, ',')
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
