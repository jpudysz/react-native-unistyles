import type { BoxShadowValue } from 'react-native'

import type { UnistylesRuntime } from '../../runtime'

import { deepMergeObjects, parseMq } from '../../../utils'
import { keyInObject } from '../../utils'
import { normalizeNumericValue } from '../utils'

const createBoxShadowValue = (style: BoxShadowValue) => {
    const { offsetX = 0, offsetY = 0, blurRadius = 0, spreadDistance = 0, color = '#000', inset } = style

    return `${inset ? 'inset ' : ''}${normalizeNumericValue(offsetX)} ${normalizeNumericValue(offsetY)} ${normalizeNumericValue(blurRadius as number)} ${normalizeNumericValue(spreadDistance as number)} ${String(color)}`
}

const isBreakpointValue = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object'

// Like on native, a value without an entry for the breakpoint uses the nearest smaller one
// A media query counts as its min width, a height one or an orientation as 0
const getValueForBreakpoint = (value: Record<string, unknown>, runtime: UnistylesRuntime, breakpoint: string) => {
    if (keyInObject(value, breakpoint)) {
        return value[breakpoint]
    }

    const breakpoints = Object.entries(runtime.breakpoints)
    const width = breakpoints.find(([key]) => key === breakpoint)?.[1] ?? parseMq(breakpoint).minWidth ?? 0
    const [nearest] = breakpoints
        .filter(([key, minWidth]) => minWidth <= width && keyInObject(value, key))
        .sort(([, a], [, b]) => b - a)

    return nearest && value[nearest[0]]
}

// Each item of the array is one shadow, and each of its values can be set per breakpoint
const createBoxShadowList = (boxShadow: Array<BoxShadowValue>, runtime: UnistylesRuntime, breakpoint = '') =>
    boxShadow
        .map((shadow) =>
            createBoxShadowValue(
                Object.fromEntries(
                    Object.entries(shadow).map(([key, value]) => [
                        key,
                        isBreakpointValue(value) ? getValueForBreakpoint(value, runtime, breakpoint) : value,
                    ]),
                ) as BoxShadowValue,
            ),
        )
        .join(', ')

export const getBoxShadow = (boxShadow: Array<BoxShadowValue>, runtime: UnistylesRuntime) => {
    const breakpoints = new Set<string>()

    boxShadow.forEach((shadow) => {
        Object.values(shadow).forEach((value) => {
            if (isBreakpointValue(value)) {
                Object.keys(value).forEach((breakpoint) => breakpoints.add(breakpoint))
            }
        })
    })

    if (breakpoints.size === 0) {
        return {
            boxShadow: createBoxShadowList(boxShadow, runtime),
        }
    }

    const breakpointStyles = Array.from(breakpoints).map((breakpoint) => ({
        [breakpoint]: {
            boxShadow: createBoxShadowList(boxShadow, runtime, breakpoint),
        },
    }))

    return deepMergeObjects(...breakpointStyles)
}
