// JSX attributes and children as the JavaScript React would get for them. The parser leaves JSX text
// and attribute strings undecoded, so character references are decoded here, the way oxc does.

import { isFunction, type Node, sourceOf, walk } from './ast'
import { ENTITIES } from './entities'

const MAX_CODE_POINT = 0x10ffff

const fromCodePoint = (codePoint: number) => (codePoint <= MAX_CODE_POINT ? String.fromCodePoint(codePoint) : undefined)

// What a reference stands for; a reference JSX doesn't know stays as it was written.
const decodeReference = (name: string): string | undefined => {
    if (/^#x[0-9a-fA-F]+$/.test(name)) {
        return fromCodePoint(Number.parseInt(name.slice(2), 16))
    }

    if (/^#[0-9]+$/.test(name)) {
        return fromCodePoint(Number.parseInt(name.slice(1), 10))
    }

    return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : undefined
}

// The text with its character references decoded. Undefined for a reference too long to be sure how the
// parser reads it: the plugin then leaves the text to JSX.
export const decode = (text: string): string | undefined => {
    let sure = true
    const decoded = text.replace(/&([^;\s&<]*);/g, (reference, name: string) => {
        if (name.length > 10) {
            sure = false
        }

        return decodeReference(name) ?? reference
    })

    return sure ? decoded : undefined
}

// Whitespace other than spaces, tabs and line breaks, which JSX tools trim in different ways.
const UNUSUAL_WHITESPACE = /[^\S \t\n\r]/

// A text child whose whitespace is read here the way oxc reads it: only spaces, tabs and line breaks, and
// no reference that decodes to whitespace.
export const isPlainText = (raw: string) => {
    if (UNUSUAL_WHITESPACE.test(raw) || decode(raw) === undefined) {
        return false
    }

    for (const [, name] of raw.matchAll(/&([^;\s&<]*);/g)) {
        const character = decodeReference(name as string)

        if (character !== undefined && /\s/.test(character)) {
            return false
        }
    }

    return true
}

// oxc's rule for text children: lines are trimmed of spaces and tabs where they meet other lines, empty
// ones are dropped, the rest are joined with a space. A tab inside a line stays (Babel would make it a
// space). Only for plain text (isPlainText).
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
        let trimmed = line

        if (index !== 0) {
            trimmed = trimmed.replace(/^[ \t]+/, '')
        }

        if (index !== lines.length - 1) {
            trimmed = trimmed.replace(/[ \t]+$/, '')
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

// The value of an attribute, or undefined for a string whose references can't be decoded here.
export const attributeValue = (code: string, attribute: Node): string | undefined => {
    const value = attribute.value

    if (value === null || value === undefined) {
        return 'true'
    }

    if (value.type === 'Literal') {
        const decoded = decode(value.value)

        return decoded === undefined ? undefined : JSON.stringify(decoded)
    }

    if (value.type === 'JSXExpressionContainer') {
        return expressionOf(code, value) ?? 'undefined'
    }

    return `(${sourceOf(code, value)})`
}

// An attribute value that gives the same wherever it is evaluated, and runs nothing: a literal or a
// function written in place.
export const isConstant = (value: Node | null | undefined) => {
    if (value === null || value === undefined || value.type === 'Literal') {
        return true
    }

    if (value.type !== 'JSXExpressionContainer') {
        return false
    }

    const expression = value.expression

    return (
        expression.type === 'Literal' ||
        expression.type === 'JSXEmptyExpression' ||
        isFunction(expression) ||
        (expression.type === 'TemplateLiteral' && expression.expressions.length === 0)
    )
}

// A variable: it runs nothing, but sees what other code changed. A property read can run a getter.
export const isVariable = (value: Node | null | undefined) =>
    value?.type === 'JSXExpressionContainer' && value.expression.type === 'Identifier'

export const containsJSX = (node: Node | null | undefined) => {
    let found = false

    if (node) {
        walk(node, (child) => {
            found ||= child.type === 'JSXElement' || child.type === 'JSXFragment'
        })
    }

    return found
}

// A child the fast path can turn into the `text` prop: plain text, or an expression without JSX in it.
export const isSimpleTextChild = (child: Node) => {
    if (child.type === 'JSXText') {
        return isPlainText(child.value)
    }

    return child.type === 'JSXExpressionContainer' && !containsJSX(child.expression)
}

// What a plain text child (isPlainText) gives React, or undefined when it gives nothing.
export const textChildValue = (child: Node) => {
    const text = jsxText(decode(child.value) as string)

    return text === '' ? undefined : JSON.stringify(text)
}
