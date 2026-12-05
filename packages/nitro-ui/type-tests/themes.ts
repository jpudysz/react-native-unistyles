// Shared by the type tests of both modes.
export const lightTheme = {
    colors: { background: '#ffffff', text: '#000000' },
    gap: (value: number) => value * 8,
}

export const darkTheme = {
    colors: { background: '#000000', text: '#ffffff' },
    gap: (value: number) => value * 8,
}

export const breakpoints = { xs: 0, md: 600 } as const

export type AppThemes = { light: typeof lightTheme; dark: typeof darkTheme }

export type AppBreakpoints = typeof breakpoints
