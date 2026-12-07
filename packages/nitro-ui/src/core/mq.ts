// Borrowed from react-native-unistyles (src/mq.ts and src/utils.ts): same syntax, same string format.
import type { UnistylesBreakpoints } from '../global'

import { state, type Size } from './state'
import { warnOnce } from './warn'

type Nullable<T> = T | null

type MQValue = keyof UnistylesBreakpoints | number

type MQHandler = {
    only: {
        width(wMin?: Nullable<MQValue>, wMax?: MQValue): symbol
        height(hMin?: Nullable<MQValue>, hMax?: MQValue): symbol
    }
    width(
        wMin?: Nullable<MQValue>,
        wMax?: MQValue,
    ): {
        and: {
            height(hMin?: Nullable<MQValue>, hMax?: MQValue): symbol
        }
    }
    height(
        hMin?: Nullable<MQValue>,
        hMax?: MQValue,
    ): {
        and: {
            width(wMin?: Nullable<MQValue>, wMax?: MQValue): symbol
        }
    }
}

// A breakpoint name stays a name: it is looked up when the query is matched, so a query built
// before StyleSheet.configure (in a StyleSheet object at the top of a file) still works.
const getMQValue = (value: Nullable<MQValue>) => (value === null ? 0 : value)

const range = (dimension: 'w' | 'h', min: Nullable<MQValue>, max: MQValue) =>
    `:${dimension}[${String(getMQValue(min))}, ${String(getMQValue(max))}]`

/**
 * Builds a media query to use as a key in your StyleSheet.
 * @returns a string typed as a symbol, so it can be told apart from breakpoint names
 */
export const mq: MQHandler = {
    only: {
        width: (wMin: Nullable<MQValue> = 0, wMax: MQValue = Number.POSITIVE_INFINITY) =>
            range('w', wMin, wMax) as unknown as symbol,
        height: (hMin: Nullable<MQValue> = 0, hMax: MQValue = Number.POSITIVE_INFINITY) =>
            range('h', hMin, hMax) as unknown as symbol,
    },
    width: (wMin: Nullable<MQValue> = 0, wMax: MQValue = Number.POSITIVE_INFINITY) => ({
        and: {
            height: (hMin: Nullable<MQValue> = 0, hMax: MQValue = Number.POSITIVE_INFINITY) =>
                `${range('w', wMin, wMax)}${range('h', hMin, hMax)}` as unknown as symbol,
        },
    }),
    height: (hMin: Nullable<MQValue> = 0, hMax: MQValue = Number.POSITIVE_INFINITY) => ({
        and: {
            width: (wMin: Nullable<MQValue> = 0, wMax: MQValue = Number.POSITIVE_INFINITY) =>
                `${range('w', wMin, wMax)}${range('h', hMin, hMax)}` as unknown as symbol,
        },
    }),
}

// a bound is a number (also a decimal one), Infinity or the name of a breakpoint (which can have spaces)
const BOUND = '\\s*([^,\\[\\]\\s](?:[^,\\[\\]]*[^,\\[\\]\\s])?)\\s*'
const IS_UNISTYLES_REGEX = new RegExp(`:[hw]\\[${BOUND}(?:,${BOUND})?]`)
const UNISTYLES_WIDTH_REGEX = new RegExp(`:w\\[${BOUND}(?:,${BOUND})?]`)
const UNISTYLES_HEIGHT_REGEX = new RegExp(`:h\\[${BOUND}(?:,${BOUND})?]`)

export const isUnistylesMq = (maybeMq: string) => IS_UNISTYLES_REGEX.test(maybeMq)

type Bound = number | string

type Range = { from: Bound; to: Bound }

type Query = { width?: Range; height?: Range }

const toBound = (bound: string): Bound => {
    const value = Number(bound)

    return Number.isNaN(value) ? bound : value
}

const toRange = (match: RegExpExecArray | null): Range | undefined => {
    const [, from, to] = match ?? []

    if (from === undefined) {
        return undefined
    }

    const start = toBound(from)

    // `:w[100]` is a single value, like in react-native-unistyles
    return { from: start, to: to === undefined ? start : toBound(to) }
}

const queries = new Map<string, Query>()

const MAX_CACHED_QUERIES = 500

export const parseMq = (maybeMq: string): Query => {
    let query = queries.get(maybeMq)

    if (query === undefined) {
        query = {
            width: toRange(UNISTYLES_WIDTH_REGEX.exec(maybeMq)),
            height: toRange(UNISTYLES_HEIGHT_REGEX.exec(maybeMq)),
        }

        if (queries.size >= MAX_CACHED_QUERIES) {
            // an app that builds queries from changing numbers must not grow this forever
            queries.clear()
        }

        queries.set(maybeMq, query)
    }

    return query
}

const valueOf = (bound: Bound) => {
    if (typeof bound === 'number') {
        return bound
    }

    const breakpoints = state.breakpoints
    const value = breakpoints !== undefined && Object.hasOwn(breakpoints, bound) ? breakpoints[bound] : undefined

    if (value === undefined) {
        warnOnce(
            `a media query uses the breakpoint "${bound}", which is not registered in StyleSheet.configure. It never matches.`,
        )
    }

    return value
}

const isWithin = (range: Range, value: number) => {
    const from = valueOf(range.from)
    const to = valueOf(range.to)

    return from !== undefined && to !== undefined && from <= to && value >= from && value <= to
}

export const matchesMq = (maybeMq: string, screen: Size) => {
    const { width, height } = parseMq(maybeMq)

    if (width && height) {
        return isWithin(width, screen.width) && isWithin(height, screen.height)
    }

    if (width) {
        return isWithin(width, screen.width)
    }

    if (height) {
        return isWithin(height, screen.height)
    }

    return false
}
