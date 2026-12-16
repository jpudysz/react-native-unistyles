import type { UnistylesRuntime } from '../runtime'
import type { CSSState } from './state'

import { isPseudoClass } from '../convert/pseudo'
import { getMediaQuery } from '../utils'

type SetProps = Parameters<CSSState['set']>[0]
type StyleTarget = Pick<CSSState, 'set'>

// box-none and box-only aren't CSS values, polyfill them like react-native-web: [element, children]
const POINTER_EVENTS: Record<string, [string, string]> = {
    'box-none': ['none', 'auto'],
    'box-only': ['auto', 'none'],
}

const CHILDREN_PREFIX = ':where(.'
const CHILDREN_SUFFIX = ')>*'

export const getChildrenClassName = (className: string) => `${CHILDREN_PREFIX}${className}${CHILDREN_SUFFIX}`

// hash:hover, hash::before and :where(.hash)>* belong to hash. Hashes have no colons, a forChild one keeps ' > *'
export const getClassNameHash = (className: string) => {
    const name = className.startsWith(CHILDREN_PREFIX)
        ? className.slice(CHILDREN_PREFIX.length, -CHILDREN_SUFFIX.length)
        : className
    const pseudoIndex = name.indexOf(':')

    return pseudoIndex === -1 ? name : name.slice(0, pseudoIndex)
}

const setStyle = (state: StyleTarget, props: SetProps) => {
    if (props.propertyKey !== 'pointerEvents') {
        state.set(props)

        return
    }

    const [value, childrenValue] = POINTER_EVENTS[props.value] ?? [props.value]

    state.set({ ...props, value })
    // :where() has no specificity, so a child's own pointerEvents always wins
    // set it for every value, so re-applying the style can't leave a stale children rule
    state.set({ ...props, className: getChildrenClassName(props.className), value: childrenValue })
}

export const convertToCSS = (
    hash: string,
    value: Record<string, any>,
    state: StyleTarget,
    runtime: UnistylesRuntime,
) => {
    Object.entries(value).forEach(([styleKey, styleValue]) => {
        if (styleKey[0] === '_') {
            const isStylePseudoClass = isPseudoClass(styleKey)
            const pseudoClassName = `${hash}${isStylePseudoClass ? ':' : '::'}${styleKey.slice(1)}`

            Object.entries(styleValue).forEach(([pseudoStyleKey, pseudoStyleValue]) => {
                if (typeof pseudoStyleValue === 'object' && pseudoStyleValue !== null) {
                    const allBreakpoints = Object.keys(styleValue)
                    Object.entries(pseudoStyleValue).forEach(([breakpointStyleKey, breakpointStyleValue]) => {
                        const mediaQuery = getMediaQuery(runtime, pseudoStyleKey, allBreakpoints)

                        setStyle(state, {
                            mediaQuery,
                            className: pseudoClassName,
                            propertyKey: breakpointStyleKey,
                            value: breakpointStyleValue,
                        })
                    })

                    return
                }

                setStyle(state, {
                    className: pseudoClassName,
                    propertyKey: pseudoStyleKey,
                    value: pseudoStyleValue,
                })
            })

            return
        }

        if (typeof styleValue === 'object') {
            Object.entries(styleValue).forEach(([breakpointStyleKey, breakpointStyleValue]) => {
                const allBreakpoints = Object.entries(value)
                    .filter(([_, value]) => {
                        if (typeof value !== 'object' || value === null) {
                            return false
                        }

                        return breakpointStyleKey in value
                    })
                    .map(([key]) => key)
                const mediaQuery = getMediaQuery(runtime, styleKey, allBreakpoints)

                setStyle(state, {
                    mediaQuery,
                    className: hash,
                    propertyKey: breakpointStyleKey,
                    value: breakpointStyleValue,
                })
            })

            return
        }

        setStyle(state, {
            className: hash,
            propertyKey: styleKey,
            value: styleValue,
        })
    })
}
