import type { DropShadowValue } from 'react-native'

import type { UnistylesRuntime } from '../../runtime'
import type { Filters } from '../types'

import { isUnistylesMq } from '../../../utils'
import { hyphenate } from '../../utils'
import {
    getStyleBreakpoints,
    getStyleForBreakpoint,
    isBreakpointValue,
    normalizeColor,
    normalizeNumericValue,
} from '../utils'
import { getObjectStyle } from './objectStyle'

const getDropShadowStyle = (dropShadow: DropShadowValue | string) => {
    // A string such as '2px 4px 1px red' is already valid CSS
    if (typeof dropShadow === 'string') {
        return dropShadow
    }

    const { offsetX = 0, offsetY = 0, standardDeviation = 0, color = '#000' } = dropShadow

    return `${normalizeColor(String(color))} ${normalizeNumericValue(offsetX)} ${normalizeNumericValue(offsetY)} ${normalizeNumericValue(standardDeviation)}`
}

// Only blur takes a length. A hueRotate number stays without a unit, it's invalid in React Native too
const normalizeFilterValue = (key: string, value: number | string) =>
    key === 'blur' ? normalizeNumericValue(value) : value

const getDropShadow = (dropShadow: unknown, runtime: UnistylesRuntime) => {
    if (!isBreakpointValue(dropShadow)) {
        return dropShadow
    }

    const breakpoints = Object.keys(dropShadow).filter(
        (key) => Object.keys(runtime.breakpoints).includes(key) || isUnistylesMq(key),
    )

    if (breakpoints.length > 0) {
        return Object.fromEntries(
            breakpoints.map((breakpoint) => {
                const value = dropShadow[breakpoint] as DropShadowValue | string | null | undefined

                // A breakpoint without a value has no shadow
                return [breakpoint, value ? getDropShadowStyle(value) : value]
            }),
        )
    }

    // Each value of the shadow can be set per breakpoint too
    const valueBreakpoints = getStyleBreakpoints(dropShadow)
    const getStyle = (breakpoint: string) =>
        getDropShadowStyle(getStyleForBreakpoint(dropShadow as DropShadowValue, runtime, breakpoint))

    return valueBreakpoints.length === 0
        ? getStyle('')
        : Object.fromEntries(valueBreakpoints.map((breakpoint) => [breakpoint, getStyle(breakpoint)]))
}

export const getFilterStyle = (filters: Array<Filters>, runtime: UnistylesRuntime) =>
    getObjectStyle<Record<string, any>>(
        // CSS applies filters in order, so a shadow stays where it was written
        filters.map((filter) =>
            Object.keys(filter)[0] === 'dropShadow'
                ? { dropShadow: getDropShadow(filter.dropShadow, runtime) }
                : filter,
        ),
        'filter',
        (key, value) => `${hyphenate(key)}(${normalizeFilterValue(key, value)})`,
        runtime,
    )
