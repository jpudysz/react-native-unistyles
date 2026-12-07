import { Display, Hide, mq, StyleSheet, useUnistyles, View } from 'unistyles'
import { Body, Card, Heading, Screen, useRenderCount, Value } from '../ui'
import { barShape, formatSize } from '../utils'

function ScreenValues() {
  const { rt } = useUnistyles()

  return (
    <>
      <Value label="Breakpoint">{rt.breakpoint}</Value>
      <Value label="Screen">{formatSize(rt.screen)}</Value>
      <Value label="Orientation">{rt.isPortrait ? 'portrait' : 'landscape'}</Value>
    </>
  )
}

export function BreakpointsScreen() {
  const renders = useRenderCount()

  return (
    <Screen>
      <Card title="Rotate the device">
        <Body>{`This screen has rendered ${renders} time(s). The layout below follows the screen without rendering it.`}</Body>
        <ScreenValues />
      </Card>

      <View style={styles.row}>
        <View style={styles.tile}>
          <Heading>xs: column</Heading>
        </View>
        <View style={styles.tile}>
          <Heading>md: row</Heading>
        </View>
      </View>

      <Card title="A value per breakpoint">
        <Body>The bar is 30% wide at xs, 60% at md and 100% at lg.</Body>
        <View style={styles.bar} />
      </Card>

      <Card title="A value per orientation">
        <View style={styles.orientation} />
      </Card>

      <Card title="Media queries">
        <Body>mq.only.width(0, 500) makes the bar half transparent on narrow screens.</Body>
        <View style={styles.query} />
        <Display mq={mq.only.width('md')}>
          <Body>Display: only rendered at md and wider.</Body>
        </Display>
        <Hide mq={mq.only.width('md')}>
          <Body>Hide: not rendered at md and wider.</Body>
        </Hide>
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create((theme, rt) => ({
  row: {
    gap: theme.gap(2),
    flexDirection: { xs: 'column', md: 'row' },
  },
  tile: {
    flex: { xs: 0, md: 1 },
    padding: theme.gap(2),
    background: theme.colors.card,
    cornerRadius: theme.radius,
  },
  bar: {
    ...barShape,
    background: theme.colors.accent,
    width: { xs: '30%', md: '60%', lg: '100%' },
  },
  orientation: {
    ...barShape,
    background: rt.isPortrait ? theme.colors.accent : theme.colors.text,
    width: rt.isPortrait ? '40%' : '80%',
  },
  query: {
    ...barShape,
    background: theme.colors.accent,
    opacity: { [mq.only.width(0, 500)]: 0.4, [mq.only.width(500)]: 1 },
  },
}))
