import type { BoxShadowValue } from 'react-native'

import type { UnistylesRuntime } from '../../runtime'

import { deepMergeObjects } from '../../../utils'
import { getStyleBreakpoints, getStyleForBreakpoint, normalizeNumericValue } from '../utils'

const createBoxShadowValue = (style: BoxShadowValue) => {
    const { offsetX = 0, offsetY = 0, blurRadius = 0, spreadDistance = 0, color = '#000', inset } = style

    return `${inset ? 'inset ' : ''}${normalizeNumericValue(offsetX)} ${normalizeNumericValue(offsetY)} ${normalizeNumericValue(blurRadius as number)} ${normalizeNumericValue(spreadDistance as number)} ${String(color)}`
}

// Each item of the array is one shadow, and each of its values can be set per breakpoint
const createBoxShadowList = (boxShadow: Array<BoxShadowValue>, runtime: UnistylesRuntime, breakpoint = '') =>
    boxShadow.map((shadow) => createBoxShadowValue(getStyleForBreakpoint(shadow, runtime, breakpoint))).join(', ')

export const getBoxShadow = (boxShadow: Array<BoxShadowValue>, runtime: UnistylesRuntime) => {
    const breakpoints = new Set(boxShadow.flatMap(getStyleBreakpoints))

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
