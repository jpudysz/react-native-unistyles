import { useUnistyles } from 'unistyles'
import { Body, Card, Screen, Value } from '../ui'
import { formatSize } from '../utils'

// Reads everything with useUnistyles, so a change of any value renders the whole screen again.
export function RuntimeScreen() {
  const { rt, theme } = useUnistyles()

  return (
    <Screen>
      <Card title="Runtime">
        <Body>Prefer StyleSheet.create for styles. useUnistyles is for values that have to reach JavaScript.</Body>
        <Value label="themeName">{rt.themeName}</Value>
        <Value label="hasAdaptiveThemes">{String(rt.hasAdaptiveThemes)}</Value>
        <Value label="colorScheme">{rt.colorScheme}</Value>
        <Value label="breakpoint">{rt.breakpoint}</Value>
        <Value label="screen">{formatSize(rt.screen)}</Value>
        <Value label="isPortrait">{String(rt.isPortrait)}</Value>
        <Value label="insets">{`${Math.round(rt.insets.top)}, ${Math.round(rt.insets.right)}, ${Math.round(rt.insets.bottom)}, ${Math.round(rt.insets.left)}`}</Value>
        <Value label="insets.ime">{Math.round(rt.insets.ime)}</Value>
      </Card>

      <Card title="Theme">
        <Value label="colors.accent">{theme.colors.accent}</Value>
        <Value label="colors.background">{theme.colors.background}</Value>
        <Value label="radius">{theme.radius}</Value>
        <Value label="gap(2)">{theme.gap(2)}</Value>
      </Card>
    </Screen>
  )
}
