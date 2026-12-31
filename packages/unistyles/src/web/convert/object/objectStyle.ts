import type { UnistylesRuntime } from '../../runtime'

import { deepMergeObjects } from '../../../utils'
import { getValueForBreakpoint, isBreakpointValue } from '../utils'

type Styles = Record<string, any>
type Normalize<TStyles extends Styles> = (key: keyof TStyles, value: TStyles[keyof TStyles]) => any

const createStylesValue = <TStyles extends Styles>(styles: Array<TStyles>, normalize: Normalize<TStyles>) =>
    styles
        .map((style) => {
            const [key] = Object.keys(style)

            if (!key || style[key] === null || style[key] === undefined) {
                return undefined
            }

            return normalize(key, style[key])
        })
        .filter(Boolean)
        .join(' ')

export const getObjectStyle = <TStyles extends Styles>(
    styles: Array<TStyles>,
    styleKey: string,
    normalize: Normalize<TStyles>,
    runtime: UnistylesRuntime,
) => {
    const breakpoints = new Set<string>()
    const normalStyles: Array<TStyles> = []

    styles.forEach((style) => {
        const [value] = Object.values(style)

        if (isBreakpointValue(value)) {
            Object.keys(value).forEach((breakpoint) => breakpoints.add(breakpoint))

            return
        }

        normalStyles.push(style)
    })

    // A breakpoint overrides the whole property, so it repeats the styles that aren't set per breakpoint
    const breakpointStyles = Array.from(breakpoints).map((breakpoint) => {
        const stylesPerBreakpoint = styles.flatMap((style) => {
            const [[property, value] = []] = Object.entries(style)

            if (!property || !isBreakpointValue(value)) {
                return [style]
            }

            const breakpointValue = getValueForBreakpoint(value, runtime, breakpoint)

            return breakpointValue === undefined ? [] : [{ [property]: breakpointValue } as TStyles]
        })

        return {
            [breakpoint]: {
                [styleKey]: createStylesValue(stylesPerBreakpoint, normalize),
            },
        }
    })

    return deepMergeObjects<Record<string, any>>(
        {
            [styleKey]: createStylesValue(normalStyles, normalize),
        },
        ...breakpointStyles,
    )
}
