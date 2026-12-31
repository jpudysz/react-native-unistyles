import type { BoxShadowValue } from 'react-native'

// based on react-native-web normalizer
// https://github.com/necolas/react-native-web
/// <reference path="module.d.ts" />
import normalizeColors from '@react-native/normalize-colors'

import type { TransformStyles } from '../../types/core'
import type { UnistylesRuntime } from '../runtime'

import { parseMq } from '../../utils'
import { keyInObject } from '../utils'
import { type AllShadow, type AllShadowKeys, BOX_SHADOW_STYLES, type Filters, TEXT_SHADOW_STYLES } from './types'

export const isTransform = (key: string, value: any): value is Array<TransformStyles> =>
    key === 'transform' && Array.isArray(value)

export const isTextShadow = (key: string) => TEXT_SHADOW_STYLES.includes(key as (typeof TEXT_SHADOW_STYLES)[number])

export const isShadow = (key: string) => BOX_SHADOW_STYLES.includes(key as (typeof BOX_SHADOW_STYLES)[number])

export const isFilter = (key: string, value: any): value is Array<Filters> => key === 'filter' && Array.isArray(value)

export const isBoxShadow = (key: string, value: any): value is Array<BoxShadowValue> =>
    key === 'boxShadow' && Array.isArray(value)

export const isBackgroundLayer = (key: string, value: any): value is Array<unknown> =>
    ['backgroundSize', 'backgroundPosition', 'backgroundRepeat'].includes(key) && Array.isArray(value)

// { wght: 700 } is the object syntax, a breakpoints object holds strings or objects
export const isFontVariationSettings = (key: string, value: any): value is Record<string, number> =>
    key === 'fontVariationSettings' &&
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((axisValue) => typeof axisValue === 'number')

export const isBreakpointValue = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value)

// Like on native, a value without an entry for the breakpoint uses the nearest smaller one
// A media query counts as its min width, a height one or an orientation as 0
export const getValueForBreakpoint = (
    value: Record<string, unknown>,
    runtime: UnistylesRuntime,
    breakpoint: string,
) => {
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

export const getStyleForBreakpoint = <TStyle extends object>(
    style: TStyle,
    runtime: UnistylesRuntime,
    breakpoint: string,
) =>
    Object.fromEntries(
        Object.entries(style).map(([key, value]) => [
            key,
            isBreakpointValue(value) ? getValueForBreakpoint(value, runtime, breakpoint) : value,
        ]),
    ) as TStyle

export const getStyleBreakpoints = (style: object) =>
    Object.values(style)
        .filter(isBreakpointValue)
        .flatMap((value) => Object.keys(value))

export const normalizeNumericValue = (value: number | string) =>
    value && typeof value === 'number' ? `${value}px` : value

export const normalizeColor = (color: string, opacity = 1) => {
    // If the opacity is 1 there's no need to normalize the color
    if (opacity === 1) {
        return color
    }

    const integer = normalizeColors(color)

    // If the color is an unknown format, the return value is null
    if (integer === null) {
        return color
    }

    const hex = integer.toString(16).padStart(8, '0') as string

    if (hex.length === 8) {
        const [r = 0, g = 0, b = 0, a = 1] = hex
            .split(/(?=(?:..)*$)/)
            .map((x) => Number.parseInt(x, 16))
            .filter((num) => !Number.isNaN(num))

        return `rgba(${r},${g},${b},${(a / 255) * opacity})`
    }

    return color
}

export const extractShadowValue = <TKey extends AllShadowKeys>(
    key: TKey,
    breakpoint: string,
    styles: any,
): AllShadow[TKey] => {
    const value = styles[key]

    if (key === 'textShadowOffset' || key === 'shadowOffset') {
        const { width, height } = value

        return {
            width: typeof width === 'object' ? width[breakpoint] : width,
            height: typeof height === 'object' ? height[breakpoint] : height,
        } as AllShadow[TKey]
    }

    return typeof value === 'object' ? value[breakpoint] : value
}
