import { type ReactNode, useMemo, useRef } from 'react'
import { TapGestureRecognizer } from 'nitro-ui-renderer'
import { ScrollView, ScrollViewContent, StyleSheet, Text, View } from 'unistyles'
import { followSystem, toggleTheme } from './theme'
import { insetPadding } from './utils'

// One recognizer for the life of the component, it always calls the latest function.
export function useTap(onTap: () => void) {
  const latest = useRef(onTap)

  latest.current = onTap

  return useMemo(() => {
    const gesture = new TapGestureRecognizer()

    gesture.onTap = () => latest.current()

    return [gesture]
  }, [])
}

export function useRenderCount() {
  const renders = useRef(0)

  renders.current++

  return renders.current
}

export function Screen({ children }: { children: ReactNode }) {
  return (
    // the content pads for the insets itself, so the ScrollView must not add them again
    <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="never">
      <ScrollViewContent style={styles.content}>{children}</ScrollViewContent>
    </ScrollView>
  )
}

export function Card({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  )
}

export function Heading({ children }: { children: string }) {
  return <Text style={styles.heading}>{children}</Text>
}

// NitroUI's Text takes text only, not elements
export function Body({ children }: { children: string }) {
  return <Text style={styles.body}>{children}</Text>
}

export function Value({ label, children }: { label: string; children: string | number | undefined }) {
  return (
    <View style={styles.value}>
      <Text style={styles.body}>{label}</Text>
      <Text style={styles.valueText}>{children === undefined ? 'none' : String(children)}</Text>
    </View>
  )
}

export function Button({ label, onTap }: { label: string; onTap: () => void }) {
  return (
    <View style={styles.button} gestureRecognizers={useTap(onTap)}>
      <Text style={styles.buttonLabel}>{label}</Text>
    </View>
  )
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>
}

export function ThemeButtons() {
  return (
    <Row>
      <Button label="Toggle theme" onTap={toggleTheme} />
      <Button label="Follow the system" onTap={followSystem} />
    </Row>
  )
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    background: theme.colors.background,
  },
  content: {
    ...insetPadding(rt.insets, theme.gap(2)),
    gap: theme.gap(2),
  },
  card: {
    padding: theme.gap(2),
    gap: theme.gap(1.5),
    borderWidth: 1,
    borderColor: theme.colors.border,
    background: theme.colors.card,
    cornerRadius: theme.radius,
    cornerCurve: 'continuous',
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: 'semibold',
    color: theme.colors.text,
  },
  heading: {
    fontSize: 17,
    fontWeight: 'semibold',
    color: theme.colors.text,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: theme.colors.muted,
  },
  value: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.gap(2),
  },
  valueText: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: 'medium',
    color: theme.colors.text,
  },
  button: {
    alignSelf: 'flex-start',
    paddingVertical: theme.gap(1.5),
    paddingHorizontal: theme.gap(2.5),
    background: theme.colors.accent,
    cornerRadius: 22,
  },
  buttonLabel: {
    fontWeight: 'semibold',
    color: theme.colors.onAccent,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.gap(1.5),
  },
}))
