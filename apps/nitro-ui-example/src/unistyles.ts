import { StyleSheet } from 'unistyles'

const shared = {
  gap: (value: number) => value * 8,
  radius: 16,
}

export const lightTheme = {
  ...shared,
  colors: {
    background: '#f6f5f0',
    card: '#ffffff',
    text: '#1c1c1e',
    muted: '#6b6b70',
    accent: '#5b3df5',
    onAccent: '#ffffff',
    border: '#dcd9cf',
    shadow: '#1c1c1e33',
  },
}

export const darkTheme = {
  ...shared,
  colors: {
    background: '#111113',
    card: '#1f1f23',
    text: '#f4f4f5',
    muted: '#a0a0a8',
    accent: '#9d8cff',
    onAccent: '#111113',
    border: '#34343a',
    shadow: '#000000aa',
  },
}

export const breakpoints = {
  xs: 0,
  md: 600,
  lg: 1000,
} as const

type AppThemes = {
  light: typeof lightTheme
  dark: typeof darkTheme
}

type AppBreakpoints = typeof breakpoints

declare module 'unistyles' {
  export interface UnistylesThemes extends AppThemes {}
  export interface UnistylesBreakpoints extends AppBreakpoints {}
}

StyleSheet.configure({
  themes: {
    light: lightTheme,
    dark: darkTheme,
  },
  breakpoints,
  settings: {
    adaptiveThemes: true,
  },
})
