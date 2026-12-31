import type { DropShadowValue } from 'react-native'

import type { UnistylesRuntime } from '../../runtime'
import type { Filters } from '../types'

import { isUnistylesMq } from '../../../utils'
import { hyphenate } from '../../utils'
import { getStyleBreakpoints, getStyleForBreakpoint, normalizeColor, normalizeNumericValue } from '../utils'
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

export const getFilterStyle = (filters: Array<Filters>, runtime: UnistylesRuntime) => {
    const restFilters = filters.filter((filter) => Object.keys(filter)[0] !== 'dropShadow')
    const dropShadow = (() => {
        const dropShadowValue = filters.find((filter) => Object.keys(filter)[0] === 'dropShadow')?.dropShadow as Record<
            string,
            any
        >

        if (typeof dropShadowValue === 'string') {
            return [{ dropShadow: getDropShadowStyle(dropShadowValue) }]
        }

        if (typeof dropShadowValue !== 'object') {
            return []
        }

        const breakpoints = Object.keys(dropShadowValue).filter(
            (key) => Object.keys(runtime.breakpoints).includes(key) || isUnistylesMq(key),
        )
        const breakpointsDropShadow = Object.fromEntries(
            breakpoints.map((breakpoint) => [breakpoint, getDropShadowStyle(dropShadowValue[breakpoint])]),
        )

        if (breakpoints.length === 0) {
            const getStyle = (breakpoint: string) =>
                getDropShadowStyle(getStyleForBreakpoint(dropShadowValue as DropShadowValue, runtime, breakpoint))
            // Each value of the shadow can be set per breakpoint too
            const valueBreakpoints = getStyleBreakpoints(dropShadowValue)

            return [
                {
                    dropShadow:
                        valueBreakpoints.length === 0
                            ? getStyle('')
                            : Object.fromEntries(
                                  valueBreakpoints.map((breakpoint) => [breakpoint, getStyle(breakpoint)]),
                              ),
                },
            ]
        }

        return [
            {
                dropShadow: breakpointsDropShadow,
            },
        ]
    })()

    return getObjectStyle(
        [...restFilters, ...dropShadow],
        'filter',
        (key, value) => `${hyphenate(key)}(${normalizeFilterValue(key, value as number | string)})`,
        runtime,
    )
}
