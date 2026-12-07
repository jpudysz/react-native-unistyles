import { createElement, type PropsWithChildren, type ReactNode, useContext } from 'react'

import type { AppThemeName } from '../types'

import { useUnistyles } from '../hooks/useUnistyles'
import { markScopedThemesUsed, ScopedThemeContext } from './ScopedThemeContext'

type ScopedThemeProps = PropsWithChildren<
    | { name: AppThemeName; invertedAdaptive?: never; reset?: never }
    | { name?: never; invertedAdaptive: boolean; reset?: never }
    | { name?: never; invertedAdaptive?: never; reset: boolean }
>

// The only kind of scope that follows something: the color scheme and the adaptive themes setting.
const InvertedAdaptive = ({ isEnabled, children }: { isEnabled: boolean; children?: ReactNode }) => {
    'use no memo'

    const enclosing = useContext(ScopedThemeContext)
    const { rt } = useUnistyles()
    const themeName = isEnabled && rt.hasAdaptiveThemes ? (rt.colorScheme === 'dark' ? 'light' : 'dark') : enclosing

    return createElement(ScopedThemeContext.Provider, { value: themeName }, children)
}

/**
 * Forces a theme on the components inside, regardless of the app's theme.
 * - `name`: the theme to use
 * - `invertedAdaptive`: with adaptive themes, the opposite of the system color scheme
 * - `reset`: back to the app's theme, to opt out inside another ScopedTheme
 *
 * `invertedAdaptive={false}` and `reset={false}` change nothing, so both can be switched on a condition
 * without mounting the children again.
 */
export const ScopedTheme = ({ name, invertedAdaptive, reset, children }: ScopedThemeProps) => {
    'use no memo'

    markScopedThemesUsed()

    const enclosing = useContext(ScopedThemeContext)

    if (name === undefined && invertedAdaptive !== undefined) {
        return createElement(InvertedAdaptive, { isEnabled: invertedAdaptive }, children)
    }

    const themeName = name !== undefined ? (name as string) : reset ? undefined : enclosing

    return createElement(ScopedThemeContext.Provider, { value: themeName }, children)
}
