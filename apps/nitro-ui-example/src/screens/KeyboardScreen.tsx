import { Keyboard } from 'nitro-ui-renderer'
import { ScrollView, ScrollViewContent, StyleSheet, TextInput, useUnistyles, View } from 'unistyles'
import { Body, Button, Card, useRenderCount, Value } from '../ui'
import { insetPadding } from '../utils'

function InsetValues() {
  const { rt } = useUnistyles()

  return (
    <>
      <Value label="Top">{Math.round(rt.insets.top)}</Value>
      <Value label="Bottom">{Math.round(rt.insets.bottom)}</Value>
      <Value label="Left / right">{`${Math.round(rt.insets.left)} / ${Math.round(rt.insets.right)}`}</Value>
      <Value label="Keyboard (ime)">{Math.round(rt.insets.ime)}</Value>
    </>
  )
}

export function KeyboardScreen() {
  const renders = useRenderCount()

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent style={styles.content}>
          <Card title="Tap the field below">
            <Body>{`The composer rises with the keyboard. This screen has rendered ${renders} time(s).`}</Body>
          </Card>
          <Card title="Insets of this screen">
            <InsetValues />
          </Card>
        </ScrollViewContent>
      </ScrollView>

      <View style={composer.bar}>
        <TextInput style={composer.input} placeholder="Message" />
        <Button label="Done" onTap={() => void Keyboard.dismiss()} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    background: theme.colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    ...insetPadding(rt.insets, theme.gap(2)),
    // the composer below takes the bottom inset
    paddingBottom: theme.gap(2),
    gap: theme.gap(2),
  },
}))

// Its own StyleSheet, so only this one runs again on every frame of the keyboard animation.
const composer = StyleSheet.create((theme, rt) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.gap(1.5),
    paddingTop: theme.gap(1.5),
    paddingLeft: rt.insets.left + theme.gap(2),
    paddingRight: rt.insets.right + theme.gap(2),
    // `ime` is how far the keyboard reaches above the bottom inset
    paddingBottom: rt.insets.bottom + rt.insets.ime + theme.gap(1.5),
    borderWidth: 1,
    borderColor: theme.colors.border,
    background: theme.colors.card,
  },
  input: {
    flex: 1,
    height: 44,
    paddingHorizontal: theme.gap(1.5),
    background: theme.colors.background,
    cornerRadius: 12,
  },
}))
