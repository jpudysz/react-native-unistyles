# Migration patterns: before and after

Contents:

1. A typical component
2. Variants
3. ScrollView and `contentContainerStyle`
4. Pressable and pressed styles
5. Safe area and keyboard
6. Style arrays instead of spreading
7. Reading theme values
8. Third-party and custom components
9. Fonts
10. Manual theme switch and system UI
11. From `compat` to `strict`

All "after" examples assume `mode: 'compat'` unless they say otherwise.

## 1. A typical component

```tsx
// before
import { Text, View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'

export const Card = ({ title }: { title: string }) => (
  <View style={styles.card}>
    <Text style={styles.title}>{title}</Text>
  </View>
)

const styles = StyleSheet.create((theme, rt) => ({
  card: {
    padding: theme.gap(2),
    marginTop: rt.insets.top,
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    zIndex: 1,
  },
  title: {
    fontSize: 20 * rt.fontScale,
    fontWeight: '600',
    fontFamily: 'Inter',
    color: theme.colors.text,
  },
}))
```

```tsx
// after
import { StyleSheet, Text, View } from 'unistyles'

export const Card = ({ title }: { title: string }) => (
  <View style={styles.card}>
    <Text style={styles.title}>{title}</Text>
  </View>
)

const styles = StyleSheet.create((theme, rt) => ({
  card: {
    padding: theme.gap(2),
    marginTop: rt.insets.top,
    backgroundColor: theme.colors.card, // translated to `background`
    borderRadius: 12, // translated to `cornerRadius`
    borderWidth: 1, // no hairlineWidth
    borderColor: theme.colors.border,
    // zIndex removed: NitroUI draws later siblings on top
  },
  title: {
    fontSize: 20, // NitroUI already follows the system text size on Android
    fontWeight: '600', // translated to 'semibold'
    // fontFamily removed: fonts are imported files, see "Fonts"
    color: theme.colors.text,
  },
}))
```

Only the import line and the four properties the compiler reported changed.

## 2. Variants

```tsx
// before (Babel plugin form)
const Button = ({ size, isPrimary }: Props) => {
  styles.useVariants({ size, isPrimary })

  return <View style={styles.button} />
}
```

```tsx
// after
const Button = ({ size, isPrimary }: Props) => {
  const variantStyles = styles.useVariants({ size, isPrimary })

  return <View style={variantStyles.button} />
}
```

The StyleSheet itself (`variants`, `compoundVariants`, `default`, boolean variants) does not change. `UnistylesVariants<typeof styles>` still types the props.

## 3. ScrollView and `contentContainerStyle`

```tsx
// before
<ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
  {children}
</ScrollView>
```

```tsx
// after
import { ScrollView, ScrollViewContent } from 'unistyles'

<ScrollView style={styles.scroll}>
  <ScrollViewContent style={styles.content}>{children}</ScrollViewContent>
</ScrollView>
```

On iOS a `ScrollView` adds the safe area insets to its content on its own. Whenever your styles pad with `rt.insets`, on the content or on a `View` around the `ScrollView`, pass `contentInsetAdjustmentBehavior="never"` to the `ScrollView`, or the insets are applied twice.

## 4. Pressable and pressed styles

NitroUI has no `Pressable`. Touches are gesture recognizers on any view.

```tsx
// before
<Pressable onPress={onPress} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
  <Text style={styles.label}>{label}</Text>
</Pressable>
```

```tsx
// after
import { useMemo, useState } from 'react'
import { GestureRecognizerState, LongPressGestureRecognizer } from 'nitro-ui-renderer'
import { Text, View } from 'unistyles'

const Button = ({ label, onPress }: Props) => {
  const [pressed, setPressed] = useState(false)
  const gestures = useMemo(() => {
    const press = new LongPressGestureRecognizer()

    press.minimumPressDuration = 0
    press.onLongPress = ({ state }) => {
      if (state === GestureRecognizerState.Began) {
        setPressed(true)
      } else if (state === GestureRecognizerState.Ended) {
        setPressed(false)
        onPress()
      } else if (state === GestureRecognizerState.Cancelled) {
        setPressed(false)
      }
    }

    return [press]
  }, [onPress])

  return (
    <View style={[styles.button, pressed && styles.pressed]} gestureRecognizers={gestures}>
      <Text style={styles.label}>{label}</Text>
    </View>
  )
}
```

For a tap without a pressed look, a `TapGestureRecognizer` is enough:

```tsx
import { TapGestureRecognizer } from 'nitro-ui-renderer'

const gestures = useMemo(() => {
  const tap = new TapGestureRecognizer()

  tap.onTap = onPress

  return [tap]
}, [onPress])

<View style={styles.button} gestureRecognizers={gestures} />
```

This is the press pattern from NitroUI's own documentation. Two things to know when you apply it:

- When the `gestureRecognizers` array changes, NitroUI replaces the recognizers on the view. That is harmless, but keep the callbacks you close over stable (module-level functions, `useCallback`) so it doesn't happen on every render.
- One component per pressable keeps the `pressed` state local. With several pressables in one screen, extract a small `Button` component instead of holding one state per button in the screen.

How a zero-duration long press behaves inside a `ScrollView` can't be checked without running the app, so try scrolling over the buttons on a device.

For a pressed look without a render, animate the view instead of using state: the recognizer callback receives the native view as its second argument (`view.animate(0.15, AnimationCurve.Linear, () => view.setScale(0.96, 0.96, 1)).startAnimation()`).

## 5. Safe area and keyboard

```tsx
// before
<SafeAreaView style={styles.screen}>
  <KeyboardAvoidingView behavior="padding" style={styles.form}>
    {children}
  </KeyboardAvoidingView>
</SafeAreaView>
```

```tsx
// after
<View style={styles.screen}>{children}</View>

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    paddingTop: rt.insets.top,
    // `ime` is the part of the keyboard above the bottom inset: the sum is the keyboard's height
    paddingBottom: rt.insets.bottom + rt.insets.ime, // follows the keyboard, no re-render
    paddingLeft: rt.insets.left,
    paddingRight: rt.insets.right,
  },
}))
```

`rt.insets` belong to the screen the component is on. A screen under a native navigation bar already gets a top inset that includes the bar.

A StyleSheet that reads `rt.insets.ime` runs again on every frame of the keyboard animation. Only the views whose style changed are written to, so this is fine for most screens. On a screen with thousands of views, put the style that follows the keyboard in its own StyleSheet.

Pad each edge in one place. If the old code had a `SafeAreaView` around content that also added `insets.bottom`, keep the inset on the scrolling content, so it scrolls with it, and drop it from the screen. The old code padded that edge twice, so the layout changes slightly: tell the user. With a `ScrollView` also see pattern 3.

## 6. Style arrays instead of spreading

```tsx
// before (already wrong in v3, breaks completely here)
<View style={{ ...styles.card, ...styles.active }} />
<View style={StyleSheet.flatten([styles.card, extra])} />
<View style={StyleSheet.compose(styles.card, styles.active)} />

// after
<View style={[styles.card, styles.active]} />
<View style={[styles.card, extra]} />
<View style={[styles.card, isActive && styles.active, { opacity: 0.5 }]} />
```

Later entries win. Falsy entries are skipped. Inline objects use the property names of the current mode.

## 7. Reading theme values

Styles hold no values, so reading from them returns nothing.

```tsx
// before
const iconSize = styles.icon.width
<Icon color={styles.label.color} size={iconSize} />

// after: read the theme
const { theme } = useUnistyles()
<Icon color={theme.colors.text} size={theme.iconSize} />

// or map it once, the wrapped component re-renders only when the theme changes
const ThemedIcon = withUnistyles(Icon, (theme) => ({ color: theme.colors.text, size: theme.iconSize }))
```

`useUnistyles()` re-renders the component that calls it when the theme it read changes. That is fine for values that have to be props. A value that is only used in an inline style belongs in the StyleSheet instead, where a theme change costs no render:

```tsx
// before: re-renders on a theme change
const { theme } = useUnistyles()
<Text style={[styles.caption, { color: theme.colors.muted }]}>Member</Text>

// after: no render
<Text style={styles.caption}>Member</Text>

caption: { fontSize: 13, color: theme.colors.muted },
```

## 8. Third-party and custom components

A component that takes NitroUI's `layout` and `style` props (a custom native view, `LiquidGlassView` from `nitro-ui-glass`) does not understand a style from `StyleSheet.create`. Wrap it once:

```tsx
import { LiquidGlassView } from 'nitro-ui-glass'
import { createUnistylesComponent, withUnistyles } from 'unistyles'

// takes Unistyles styles in `style`, updated without re-rendering
const Glass = createUnistylesComponent(LiquidGlassView)

// also needs other props from the theme
const TintedGlass = withUnistyles(LiquidGlassView, (theme) => ({ tintColor: theme.colors.accent }))

<Glass style={styles.panel} interactive />
```

`createUnistylesElement` from `react-native-unistyles` becomes `createUnistylesComponent`.

## 9. Fonts

```tsx
// before
title: { fontFamily: 'Inter-SemiBold', fontSize: 20 }

// after: the font is a file, the file decides face and weight
import interSemiBold from './assets/fonts/Inter-SemiBold.ttf'

title: { font: interSemiBold, fontSize: 20 }
```

Rebuild the native app after adding a font file. With `font` set, drop `fontWeight`: the file decides the weight. Without `font`, `fontWeight` picks a weight of the system font. No type declaration is needed for the import, `nitro-ui-renderer` ships one.

## 10. Manual theme switch and system UI

```tsx
// before
UnistylesRuntime.setAdaptiveThemes(false)
UnistylesRuntime.setTheme('dark')
UnistylesRuntime.statusBar.setStyle(StatusBarStyle.Light)

// after
import { Appearance } from 'nitro-ui-renderer'
import { UnistylesRuntime } from 'unistyles'

UnistylesRuntime.setAdaptiveThemes(false)
UnistylesRuntime.setTheme('dark')
Appearance.setColorScheme('dark') // the scheme of the theme, not the icon color: light icons on a dark theme
```

Use `Appearance.setColorScheme('auto')` when going back to adaptive themes.

## 11. From `compat` to `strict`

```tsx
// compat
card: {
  backgroundColor: theme.colors.card,
  borderTopLeftRadius: 12,
  borderTopRightRadius: 12,
  transform: [{ translateY: 4 }, { rotate: '10deg' }],
  marginStart: 8,
},
title: { fontWeight: '600', textAlign: 'left' },
```

```tsx
// strict
card: {
  background: theme.colors.card,
  cornerRadius: 12,
  maskedCorners: ['topLeft', 'topRight'],
  translateY: 4,
  rotate: 10,
  marginLeft: 8,
},
title: { fontWeight: 'semibold', textAlign: 'start' },
```

Then set `mode: 'strict'` in `UnistylesSettings` and in `StyleSheet.configure`, or remove both, and run the type check.
