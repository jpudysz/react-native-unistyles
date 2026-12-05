// JSX attributes and children as the JavaScript React would get for them. The parser leaves JSX text
// and attribute strings undecoded, so character references are decoded here.

import { type Node, sourceOf } from './ast'

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

const decodeReference = (name: string): string | undefined => {
    if (name.startsWith('#x') || name.startsWith('#X')) {
        return String.fromCodePoint(Number.parseInt(name.slice(2), 16))
    }

    if (name.startsWith('#')) {
        return String.fromCodePoint(Number.parseInt(name.slice(1), 10))
    }

    return ENTITIES[name]
}

// The text with its character references decoded, or undefined for a reference this doesn't know.
export const decode = (text: string): string | undefined => {
    let known = true
    const decoded = text.replace(/&([^;\s&]{1,10});/g, (reference, name: string) => {
        const character = decodeReference(name)

        if (character === undefined) {
            known = false

            return reference
        }

        return character
    })

    return known ? decoded : undefined
}

// Babel's cleanJSXElementLiteralChild: lines are trimmed where they meet other lines, empty ones are
// dropped, the rest are joined with a space.
const jsxText = (raw: string) => {
    const lines = raw.split(/\r\n|\n|\r/)
    let lastNonEmpty = 0

    lines.forEach((line, index) => {
        if (/[^ \t]/.test(line)) {
            lastNonEmpty = index
        }
    })

    let text = ''

    lines.forEach((line, index) => {
        let trimmed = line.replace(/\t/g, ' ')

        if (index !== 0) {
            trimmed = trimmed.replace(/^[ ]+/, '')
        }

        if (index !== lines.length - 1) {
            trimmed = trimmed.replace(/[ ]+$/, '')
        }

        if (trimmed !== '') {
            text += index === lastNonEmpty ? trimmed : `${trimmed} `
        }
    })

    return text
}

// In parentheses: the parser drops the ones the code had, and `{(a, b)}` must stay one argument.
const expressionOf = (code: string, container: Node) =>
    container.expression.type === 'JSXEmptyExpression' ? undefined : `(${sourceOf(code, container.expression)})`

export const attributeValue = (code: string, attribute: Node) => {
    const value = attribute.value

    if (value === null || value === undefined) {
        return 'true'
    }

    if (value.type === 'Literal') {
        return JSON.stringify(decode(value.value))
    }

    if (value.type === 'JSXExpressionContainer') {
        return expressionOf(code, value) ?? 'undefined'
    }

    return `(${sourceOf(code, value)})`
}

const childValue = (code: string, child: Node) => {
    if (child.type !== 'JSXText') {
        return expressionOf(code, child)
    }

    const text = jsxText(decode(child.value) as string)

    return text === '' ? undefined : JSON.stringify(text)
}

// The children of an element made only of text and expressions, as what React gives it as `children`.
export const childrenValue = (code: string, element: Node) => {
    const parts = element.children
        .map((child: Node) => childValue(code, child))
        .filter((part: string | undefined) => part !== undefined)

    if (parts.length === 0) {
        return undefined
    }

    return parts.length === 1 ? parts[0] : `[${parts.join(', ')}]`
}
