import { StyleSheet, Text, useUnistyles, View } from 'unistyles'
import { type Accent, accents, setAccent } from '../theme'
import { Body, Card, Row, Screen, ThemeButtons, useRenderCount, useTap, Value } from '../ui'
import { barShape } from '../utils'

// The only part of the screen that reads the theme in JavaScript, so the only one that renders again.
function ThemeValues() {
  const { rt } = useUnistyles()

  return (
    <>
      <Value label="Theme">{rt.themeName}</Value>
      <Value label="System color scheme">{rt.colorScheme}</Value>
      <Value label="Follows the system">{rt.hasAdaptiveThemes ? 'yes' : 'no'}</Value>
    </>
  )
}

function Swatch({ accent }: { accent: Accent }) {
  return (
    <View style={[styles.swatch, { background: accent.light }]} gestureRecognizers={useTap(() => setAccent(accent))}>
      <Text style={styles.swatchLabel}>{accent.name}</Text>
    </View>
  )
}

export function ThemesScreen() {
  const renders = useRenderCount()

  return (
    <Screen>
      <Card title="No re-renders">
        <Body>{`This screen has rendered ${renders} time(s). Change the theme below: the colors change, the number does not.`}</Body>
        <ThemeButtons />
      </Card>

      <Card title="Current theme">
        <ThemeValues />
      </Card>

      <Card title="Change a theme at runtime">
        <Body>UnistylesRuntime.updateTheme replaces the accent color of both themes.</Body>
        <Row>
          {accents.map((accent) => (
            <Swatch key={accent.name} accent={accent} />
          ))}
        </Row>
        <View style={styles.sample} />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create((theme) => ({
  swatch: {
    paddingVertical: theme.gap(1),
    paddingHorizontal: theme.gap(2),
    cornerRadius: 18,
  },
  swatchLabel: {
    fontWeight: 'semibold',
    color: '#ffffff',
  },
  sample: {
    ...barShape,
    background: theme.colors.accent,
  },
}))
