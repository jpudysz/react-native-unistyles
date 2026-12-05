import { Appearance } from 'nitro-ui-renderer'
import { UnistylesRuntime } from 'unistyles'

// The native tab bar and navigation bar are drawn by the system and follow its color scheme.
function setSystemScheme(scheme: 'light' | 'dark' | 'auto') {
  // On Android, changing the color scheme recreates the Activity and NitroUI rebuilds its tab bar, which
  // shows as a jump. Deferring the call to the next task works around it.
  // TODO: call it directly once https://github.com/margelo/nitro-ui/pull/981 is merged and released.
  setTimeout(() => Appearance.setColorScheme(scheme), 0)
}

export function toggleTheme() {
  const next = UnistylesRuntime.themeName === 'dark' ? 'light' : 'dark'

  // a manual choice stops following the system color scheme
  UnistylesRuntime.setAdaptiveThemes(false)
  UnistylesRuntime.setTheme(next)
  setSystemScheme(next)
}

export function followSystem() {
  setSystemScheme('auto')
  UnistylesRuntime.setAdaptiveThemes(true)
}

export const accents = [
  { name: 'Violet', light: '#5b3df5', dark: '#9d8cff' },
  { name: 'Teal', light: '#0f766e', dark: '#5eead4' },
  { name: 'Orange', light: '#c2410c', dark: '#fdba74' },
] as const

export type Accent = (typeof accents)[number]

// Only the views that use the accent are updated.
export function setAccent(accent: Accent) {
  UnistylesRuntime.updateTheme('light', (theme) => ({ ...theme, colors: { ...theme.colors, accent: accent.light } }))
  UnistylesRuntime.updateTheme('dark', (theme) => ({ ...theme, colors: { ...theme.colors, accent: accent.dark } }))
}
