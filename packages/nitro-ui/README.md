[<img alt="Unistyles" src="https://raw.githubusercontent.com/jpudysz/react-native-unistyles/main/assets/unistyles-banner.jpg">](https://unistyl.es/v3/other/nitro-ui)

[![npm version](https://img.shields.io/npm/v/unistyles?style=for-the-badge)](https://www.npmjs.com/package/unistyles)
[![npm downloads](https://img.shields.io/npm/dm/unistyles?style=for-the-badge)](https://www.npmjs.com/package/unistyles)
[![npm downloads](https://img.shields.io/npm/dt/unistyles?style=for-the-badge)](https://www.npmjs.com/package/unistyles)
[![License: MIT](https://img.shields.io/badge/License-MIT-44CD11.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)

# Unistyles for NitroUI

`StyleSheet.create` with themes, breakpoints, media queries and variants for [NitroUI](https://nitro-ui.com).
When a theme, the screen size or the safe area changes, Unistyles writes the new values straight to the native views. Your components are not rendered again.

> Alpha. NitroUI itself is in alpha and changes often. It works with NitroUI 0.8.x.

It is a separate package from `react-native-unistyles`: written in TypeScript only, with no C++ core, because NitroUI has no shadow tree to update.

## Installation

```sh
bun add unistyles
```

There is no native code to link. Two things remain to set up.

Register the app with `registerApp` from `unistyles`, which is NitroUI's `registerApp` with what Unistyles needs in each window:

```ts
// src/index.tsx
import './unistyles'
import { registerApp } from 'unistyles'
import { App } from './App'

registerApp(App)
```

Then add the bundler plugin to `app.json`. It edits modules with the Rolldown that NitroUI bundles with, so it adds no dependencies of its own:

```json
{
  "bundler": {
    "plugins": ["unistyles/bundler"]
  }
}
```

The plugin does two things:

- It turns `registerApp` and `renderRoot` from `nitro-ui-renderer` into the ones from `unistyles`, in the app and in its dependencies (NitroUI's test harness too). With the plugin, the import above can stay as it is.
- It compiles `<View>`, `<Text>` and `<Image>` from `unistyles` into NitroUI views, so they cost what NitroUI's own views cost. A component that returns them gets one hook, which reads the screen and the scoped theme from React context. Only elements that no other component is wrapped around are compiled, because one could be a `<ScopedTheme />` or a screen. Elements returned from a callback written inline in `.map()`, `.flatMap()` or `Array.from()` are compiled too, and so are elements with spread props. A capitalized function the module also calls as a plain function (`Row(item)`, `items.map(Row)`) is not taken for a component and gets no hook. The others stay components, which do the same thing a little slower. `["unistyles/bundler", { "inline": false }]` turns this part off.

Without the plugin, everything works the same, only slower to render.

## Usage

Configure once, before the first render, in the `src/unistyles.ts` that `src/index.tsx` imports first:

```ts
// src/unistyles.ts
import { StyleSheet } from 'unistyles'

const lightTheme = { colors: { background: '#ffffff', text: '#1c1c1e' }, gap: (value: number) => value * 8 }
const darkTheme = { colors: { background: '#111113', text: '#f4f4f5' }, gap: (value: number) => value * 8 }
const breakpoints = { xs: 0, md: 600 } as const

type AppThemes = { light: typeof lightTheme; dark: typeof darkTheme }
type AppBreakpoints = typeof breakpoints

declare module 'unistyles' {
  export interface UnistylesThemes extends AppThemes {}
  export interface UnistylesBreakpoints extends AppBreakpoints {}
}

StyleSheet.configure({
  themes: { light: lightTheme, dark: darkTheme },
  breakpoints,
  settings: { adaptiveThemes: true },
})
```

Import the components from `unistyles` instead of `nitro-ui-renderer` and pass styles to `style`:

```tsx
import { StyleSheet, Text, View } from 'unistyles'

export function Card() {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Field notes</Text>
    </View>
  )
}

const styles = StyleSheet.create((theme, rt) => ({
  card: {
    padding: theme.gap(2),
    paddingTop: rt.insets.top + theme.gap(2),
    background: theme.colors.background,
    cornerRadius: 16,
    flexDirection: { xs: 'column', md: 'row' },
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
}))
```

NitroUI splits styling into a `layout` prop, a `style` prop and typography props on `Text`. With Unistyles you write one object and it routes every property to the right place.

## Two modes

The mode decides which property names a StyleSheet may use. Nothing else changes.

**`strict` is for new apps.** It is the default. You write NitroUI's own names: `background`, `cornerRadius`, `translateX`. A React Native name is a type error.

**`compat` is for migrating from React Native.** You keep the StyleSheets you already have:

- A property that has an equivalent in NitroUI is translated to it.
- A property NitroUI can't express is removed. It is a type error, and at runtime it is dropped with a warning in development.
- NitroUI's own names keep working, so you can move a StyleSheet over one property at a time and switch to `strict` when you are done.

Turn `compat` on in the configuration and in the types:

```ts
StyleSheet.configure({
  themes: { light: lightTheme, dark: darkTheme },
  breakpoints,
  settings: { adaptiveThemes: true, mode: 'compat' },
})

declare module 'unistyles' {
  export interface UnistylesSettings { mode: 'compat' }
}
```

What `compat` translates:

| React Native | NitroUI |
| --- | --- |
| `backgroundColor` | `background` |
| `borderRadius`, `borderTopLeftRadius`, ... | `cornerRadius` and `maskedCorners` |
| `borderCurve` | `cornerCurve` |
| `transform: [{ translateX }, { scale }, { rotate: '45deg' }]` | `translateX`, `scale`, `rotate` (degrees) |
| `fontWeight: '600'`, `'bold'`, `700` | `'semibold'`, `'bold'`, `'bold'` |
| `textAlign: 'left'`, `'right'` | `'start'`, `'end'` |
| `marginStart`, `paddingEnd`, `start`, `end`, `inset` | their left/right/top/bottom equivalents |
| `aspectRatio: '16/9'` | `aspectRatio: 1.777...` |
| `width: 'auto'`, `height: 'auto'`, `display: 'flex'`, `textAlign: 'auto'` | nothing, they are the defaults |

What `compat` removes, because NitroUI has nothing to translate it to: `zIndex`, `fontFamily`, `letterSpacing`, `textDecorationLine`, `flexBasis`, `alignContent`, `display: 'none'`, per-edge border widths and colors, skew and matrix transforms, and the rest of React Native's style properties that are not listed above.

Three translations are not exact:

- NitroUI draws a single radius per view, so corners with different radii all get the biggest one.
- NitroUI has one translation, one scale and one rotation per view, so the order of a `transform` array is lost: `[{ scale: 2 }, { translateX: 10 }]` and the reverse give the same result.
- Every style in a style array is translated on its own, then they are merged. A later style with any radius decides all four corners, and a later `transform` adds to the earlier one instead of replacing it.

## What is included

- `StyleSheet.create`, `StyleSheet.configure`, dynamic functions, `variants` and `compoundVariants` with `styles.useVariants(...)`
- themes, adaptive themes, `UnistylesRuntime.setTheme`, `updateTheme`, `setAdaptiveThemes`
- breakpoints, `mq`, orientation keys, `<Display />` and `<Hide />`
- `rt.insets` (with `rt.insets.ime` for the keyboard), `rt.screen`, `rt.breakpoint`, `rt.colorScheme`
- `<ScopedTheme />`
- `useUnistyles()` and `withUnistyles(Component, mappings)` for values that can't live in a StyleSheet
- `View`, `Text`, `Image`, `ScrollView`, `ScrollViewContent`, `TextInput`, `MaskedView`, `List`, and `createUnistylesComponent` for your own views

Differences from `react-native-unistyles`:

- `rt.insets` are the insets of the screen the style is used on, not of the window. See [Insets belong to a screen](#insets-belong-to-a-screen).
- `withUnistyles` updates the wrapped component by rendering it, and passes `ref` on to it. NitroUI's own `View`, `Text` and `Image` get the properties of their kind, any other component gets all of them as props.
- `theme` in a StyleSheet stands for the current theme: read its properties, don't compare it with the object you registered.

Not there yet: font scale, RTL, status bar and navigation bar. NitroUI doesn't expose them, they need a native module.

## Styles that follow the size of a container

Breakpoints and media queries follow the window. NitroUI's `useViewSize` works with Unistyles components. Pass the size to a dynamic function. The component renders again when its size changes:

```tsx
const styles = StyleSheet.create((theme) => ({
    card: (width: number) => ({
        flexDirection: width >= 400 ? 'row' : 'column',
        gap: theme.gap(1),
    }),
}))

const Card = () => {
    const { ref, size } = useViewSize() // from nitro-ui-renderer

    return <View ref={ref} style={styles.card(size?.width ?? 0)} />
}
```

## How updates work

React runs on the UI thread in NitroUI, and a component's ref is the native view. Unistyles keeps the views that use each style and, on a change, calls NitroUI's own setters on them.

Two details follow from how NitroUI works today:

- NitroUI only lays views out after a React commit. When a change affects layout (padding, sizes, font size), Unistyles commits a tiny component that `registerApp` puts in every root, which renders nothing, to trigger that pass. Your components are not rendered. Changes to colors, opacity, corners and transforms commit nothing. In an app registered with NitroUI's own `registerApp`, Unistyles renders one of your components instead, and warns in development when it can't.
- `rt.screen` is the size of the window, as far as NitroUI lets Unistyles see it. On Android that is the app's root view. On iOS a screen can't reach it, so it is the biggest screen with mounted Unistyles components, which follows a rotation also for the screens that are not visible. A sheet or a sidebar never decides the breakpoint of the app.
- A StyleSheet that reads `rt` in its body runs again when that value changes, and every view that uses one of its styles is checked. Only the views whose style changed are written to, but on a screen with thousands of views, a style that follows the keyboard is cheaper in its own StyleSheet or in a dynamic function: `footer: () => ({ paddingBottom: rt.insets.ime })`.

### Insets belong to a screen

Safe area insets depend on where a screen sits: a screen under a navigation bar, a tab and a sheet each have different ones. NitroUI gives every navigation screen its own view controller, which knows its insets, and passes it down through React context.

Unistyles reads that controller in every component, so a style is always computed for the screen it is used on:

- `rt.insets` in a StyleSheet are the insets of that screen. `rt.insets.ime` is how much of it the keyboard covers.
- A StyleSheet that reads `rt.insets` is computed once per screen. One that doesn't is shared by all screens.
- When a screen's insets change, or the keyboard moves, only the views on that screen are updated.

Outside of a component there is no screen to ask, so `UnistylesRuntime.insets` are the insets of the biggest screen with mounted Unistyles components.

## Development

```sh
bun test            # unit tests, no device needed
bun run typecheck   # the package, plus the type tests of both modes in type-tests/
bun run check       # format with oxfmt and lint with oxlint, like the rest of the repository
```

The example app in `apps/nitro-ui-example` has a screen for every feature, and tests that run on a simulator and read real native views:

```sh
cd apps/nitro-ui-example
bun run nitro-ui test --platform ios
```
