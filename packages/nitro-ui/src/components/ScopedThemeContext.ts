import { createContext, use } from 'react'

// The theme <ScopedTheme /> forces on a subtree, undefined for the app's theme.
export const ScopedThemeContext = createContext<string | undefined>(undefined)

let isScopedThemeUsed = false

export const markScopedThemesUsed = () => {
    isScopedThemeUsed = true
}

// Nothing is inside a <ScopedTheme /> before the first one renders, and a component is mounted again to
// get one around it, so the context is read only from then on.
export const useScopedTheme = () => (isScopedThemeUsed ? use(ScopedThemeContext) : undefined)
