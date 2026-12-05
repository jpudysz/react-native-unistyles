import { View as NitroView } from 'nitro-ui-renderer'
import { createUnistylesComponent, StyleSheet, withUnistyles } from 'unistyles'
import { Body, Card, Screen } from '../ui'

// As another library would ship it: colors come in as props, no themes.
function Meter({ value, color, trackColor }: { value: number; color: string; trackColor: string }) {
  return (
    <NitroView layout={{ height: 12 }} style={{ background: trackColor, cornerRadius: 6 }}>
      <NitroView layout={{ width: `${value}%`, height: 12 }} style={{ background: color, cornerRadius: 6 }} />
    </NitroView>
  )
}

// Renders again only when the theme changes.
const ThemedMeter = withUnistyles(Meter, (theme) => ({
  color: theme.colors.accent,
  trackColor: theme.colors.border,
}))

const Panel = createUnistylesComponent(NitroView, 'View')

export function WrappedScreen() {
  return (
    <Screen>
      <Card title="withUnistyles">
        <Body>Meter has color props. The mappings fill them from the theme, so they don't have to be passed.</Body>
        <ThemedMeter value={40} />
        <Body>uniProps changes the mapping for one use.</Body>
        <ThemedMeter value={70} uniProps={(theme) => ({ color: theme.colors.text })} />
      </Card>

      <Card title="createUnistylesComponent">
        <Body>NitroUI's own View, wrapped. It takes a style from StyleSheet.create and is updated without rendering.</Body>
        <Panel style={styles.panel} />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    height: 56,
    cornerRadius: theme.radius,
    background: theme.colors.accent,
  },
}))
