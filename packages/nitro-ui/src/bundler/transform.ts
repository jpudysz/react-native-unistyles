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
import { attributeValue, childrenValue, decode } from './jsx'

// What the bundler plugin does to a parsed module:
//
// 1. `registerApp` and `renderRoot` from `nitro-ui-renderer` are imported from Unistyles instead.
// 2. `<View>`, `<Text>` and `<Image>` from `unistyles` become Unistyles' own NitroUI views (compiled.ts).
//    They read their scope (the screen and the scoped theme) from context, so one hook per component reads
//    it for all of them. Any other component around an element could change that scope (a ScopedTheme, a
//    screen), so only elements a component returns with nothing but Views and Images around them change.

export type { Node }

export type TransformOptions = {
    // absolute paths, so they resolve from any module, node_modules included
    rootModule: string
    compiledModule: string
    // false only redirects registerApp and renderRoot
    inline: boolean
}

type Kind = 'View' | 'Text' | 'Image'

type Planned = { element: Node; kind: Kind }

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
    }

    return changed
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
            compileElement(code, output, planned)
        }
    }

    output.prependLeft(lastDirective(program.body)?.end ?? 0, compiledImport(compiledModule))

    return true
}

const findComponents = (program: Node, hosts: Map<string, Kind>) => {
    const components: Array<Component> = []

    walk(program, (node) => {
        const fn = componentFunction(node)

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

const isComponentName = (name: unknown) => typeof name === 'string' && /^[A-Z]/.test(name)

// `function Card() {}` or `const Card = () => {}`, also given to memo or forwardRef.
const componentFunction = (node: Node) => {
    if (node.type === 'FunctionDeclaration') {
        return isComponentName(node.id?.name) ? node : undefined
    }

    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && isComponentName(node.id.name)) {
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

        if (canCompile(element, kind)) {
            planned.push({ element, kind })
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

const canCompile = (element: Node, kind: Kind) =>
    element.openingElement.attributes.every((attribute: Node) => canCompileAttribute(attribute, kind)) &&
    (kind !== 'Text' || element.children.every(isTextChild))

const canCompileAttribute = (attribute: Node, kind: Kind) => {
    // a spread could hold `style` or `ref`, which the component sorts out
    if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier') {
        return false
    }

    const name = attribute.name.name

    if (kind === 'Text' && (name === 'text' || name === 'children')) {
        return false
    }

    return attribute.value?.type !== 'Literal' || decode(attribute.value.value) !== undefined
}

const isTextChild = (child: Node) =>
    child.type === 'JSXText'
        ? decode(child.value) !== undefined
        : child.type === 'JSXExpressionContainer' && !isJSX(child.expression)

// The hook goes first in the component, so it runs on every render whatever the component returns.
const injectScope = (code: string, output: MagicString, fn: Node) => {
    const declaration = `const ${SCOPE} = ${USE_SCOPE}();`
    const body = fn.body

    if (body.type !== 'BlockStatement') {
        // `() => <View />` gets a block body; its `=>` is the last one before the expression
        const arrow = code.lastIndexOf('=>', body.start)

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
        const close = opening.selfClosing ? opening.end - 2 : opening.end - 1

        output.overwrite(close, element.end, ` ${props.join(' ')} />`)
    } else if (opening.selfClosing) {
        output.overwrite(opening.end - 2, opening.end, ` ${props.join(' ')} />`)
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

        if (name === 'style' || name === 'layout' || name === 'ref') {
            props[name] = attributeValue(code, attribute)
        } else if (kind === 'Text' && isTextProp(name)) {
            typography.push(`${name}: ${attributeValue(code, attribute)}`)
        } else {
            continue
        }

        output.remove(attribute.start, attribute.end)
    }

    return { ...props, typography }
}
