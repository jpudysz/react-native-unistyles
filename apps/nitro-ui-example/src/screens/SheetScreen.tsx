import { StyleSheet, useUnistyles, View } from 'unistyles'
import { Body, Card, Value } from '../ui'
import { formatSize, insetPadding } from '../utils'

function SheetValues() {
  const { rt } = useUnistyles()

  return (
    <>
      <Value label="Insets of the sheet">{`top ${Math.round(rt.insets.top)}, bottom ${Math.round(rt.insets.bottom)}`}</Value>
      <Value label="Screen">{formatSize(rt.screen)}</Value>
      <Value label="Breakpoint">{rt.breakpoint}</Value>
    </>
  )
}

export function SheetScreen() {
  return (
    <View style={styles.sheet}>
      <Card title="A screen of its own">
        <Body>
          Insets belong to the screen a style is used on, so this sheet has its own. The screen size and the breakpoint
          stay those of the app, however small the sheet is.
        </Body>
        <SheetValues />
      </Card>
    </View>
  )
}

const styles = StyleSheet.create((theme, rt) => ({
  sheet: {
    flex: 1,
    ...insetPadding(rt.insets, theme.gap(2)),
    background: theme.colors.background,
  },
}))
