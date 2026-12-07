import { useState } from 'react'
import { StyleSheet, View } from 'unistyles'
import { Body, Button, Card, Row, Screen } from '../ui'
import { barShape } from '../utils'

const steps = [0, 1, 2, 3, 4]

export function DynamicScreen() {
  const [progress, setProgress] = useState(40)
  const [active, setActive] = useState(1)

  return (
    <Screen>
      <Card title="A style with an argument">
        <Body>{`styles.bar(${progress}) sets the width. The color comes from the theme.`}</Body>
        <View style={styles.track}>
          <View style={styles.bar(progress)} />
        </View>
        <Row>
          <Button label="- 20" onTap={() => setProgress(Math.max(0, progress - 20))} />
          <Button label="+ 20" onTap={() => setProgress(Math.min(100, progress + 20))} />
        </Row>
      </Card>

      <Card title="Several arguments">
        <Body>{`styles.dot(index, ${active}) decides the size and the color of every dot.`}</Body>
        <View style={styles.dots}>
          {steps.map((step) => (
            <View key={step} style={styles.dot(step, active)} />
          ))}
        </View>
        <Button label="Next" onTap={() => setActive((active + 1) % steps.length)} />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create((theme) => ({
  track: {
    ...barShape,
    background: theme.colors.border,
  },
  bar: (progress: number) => ({
    ...barShape,
    width: `${progress}%`,
    background: theme.colors.accent,
  }),
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.gap(1.5),
    height: 40,
  },
  dot: (index: number, active: number) => ({
    width: index === active ? 40 : 24,
    height: index === active ? 40 : 24,
    cornerRadius: index === active ? 20 : 12,
    background: index === active ? theme.colors.accent : theme.colors.border,
  }),
}))
