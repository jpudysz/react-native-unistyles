import type { BoxShadowValue } from 'react-native'

import { deepMergeObjects } from '../../../utils'
import { keyInObject } from '../../utils'
import { normalizeNumericValue } from '../utils'

const createBoxShadowValue = (style: BoxShadowValue) => {
    const { offsetX, offsetY, blurRadius = 0, spreadDistance = 0, color = '#000', inset } = style

    return `${inset ? 'inset ' : ''}${normalizeNumericValue(offsetX)} ${normalizeNumericValue(offsetY)} ${normalizeNumericValue(blurRadius as number)} ${normalizeNumericValue(spreadDistance as number)} ${String(color)}`
}

const isBreakpointValue = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object'

// Each item of the array is one shadow, and each of its values can be set per breakpoint
const getShadowForBreakpoint = (shadow: BoxShadowValue, breakpoint?: string) =>
    Object.fromEntries(
        Object.entries(shadow).map(([key, value]) => {
            if (breakpoint !== undefined && isBreakpointValue(value) && keyInObject(value, breakpoint)) {
                return [key, value[breakpoint]]
            }

            return [key, value]
        }),
    ) as BoxShadowValue

const createBoxShadowList = (boxShadow: Array<BoxShadowValue>, breakpoint?: string) =>
    boxShadow.map((shadow) => createBoxShadowValue(getShadowForBreakpoint(shadow, breakpoint))).join(', ')

export const getBoxShadow = (boxShadow: Array<BoxShadowValue>) => {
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
            boxShadow: createBoxShadowList(boxShadow),
        }
    }

    const breakpointStyles = Array.from(breakpoints).map((breakpoint) => ({
        [breakpoint]: {
            boxShadow: createBoxShadowList(boxShadow, breakpoint),
        },
    }))

    return deepMergeObjects(...breakpointStyles)
}
