// Helpers for the ESTree AST Rolldown's `this.parse` returns.

export type Node = { type: string; start: number; end: number; [key: string]: any }

const isNode = (value: unknown): value is Node =>
    typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

export const forEachChild = (node: Node, visit: (child: Node) => void) => {
    for (const key in node) {
        const value = node[key]

        if (Array.isArray(value)) {
            for (const child of value.filter(isNode)) {
                visit(child)
            }
        } else if (isNode(value) && key !== 'parent') {
            visit(value)
        }
    }
}

// Visits the node and everything under it, parents first.
export const walk = (node: Node, visit: (node: Node) => void) => {
    visit(node)
    forEachChild(node, (child) => walk(child, visit))
}

export const sourceOf = (code: string, node: Node) => code.slice(node.start, node.end)

export const isFunction = (node: Node) =>
    node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'

export const isSyncFunction = (node: Node) => isFunction(node) && !node.async && !node.generator

export const isClass = (node: Node) => node.type === 'ClassDeclaration' || node.type === 'ClassExpression'

export const isJSX = (node: Node) => node.type === 'JSXElement' || node.type === 'JSXFragment'

// The last of the directives ('use strict', 'use no memo') that start a program or a function body.
export const lastDirective = (statements: Array<Node>) => {
    let last: Node | undefined

    for (const statement of statements) {
        if (statement.type !== 'ExpressionStatement' || typeof statement.directive !== 'string') {
            break
        }

        last = statement
    }

    return last
}

// `a` of `import { a as b }`, or undefined for a default, namespace or type-only import.
export const importedValueName = (specifier: Node): string | undefined => {
    if (specifier.type !== 'ImportSpecifier' || specifier.importKind === 'type') {
        return undefined
    }

    return specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value
}

// The names a pattern declares: `a`, `{ a, b: [c] }`, `...d`.
const declaredNames = (pattern: Node | null | undefined, names: Array<string>) => {
    if (!pattern) {
        return
    }

    switch (pattern.type) {
        case 'Identifier':
            names.push(pattern.name)
            break
        case 'ObjectPattern':
            for (const property of pattern.properties) {
                declaredNames(property.type === 'RestElement' ? property.argument : property.value, names)
            }
            break
        case 'ArrayPattern':
            for (const element of pattern.elements) {
                declaredNames(element, names)
            }
            break
        case 'RestElement':
            declaredNames(pattern.argument, names)
            break
        case 'AssignmentPattern':
            declaredNames(pattern.left, names)
            break
        case 'TSParameterProperty':
            declaredNames(pattern.parameter, names)
            break
    }
}

// Every name the module declares other than with an import.
export const localNames = (program: Node) => {
    const names: Array<string> = []

    walk(program, (node) => {
        if (node.type === 'VariableDeclarator' || isFunction(node) || isClass(node)) {
            declaredNames(node.id, names)
        }

        if (node.type === 'CatchClause') {
            declaredNames(node.param, names)
        }

        if (isFunction(node)) {
            for (const param of node.params) {
                declaredNames(param, names)
            }
        }
    })

    return new Set(names)
}
