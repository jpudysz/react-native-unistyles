---
name: unistyles-react-native-to-nitro-ui-migration
description: >
  Migrate styling from react-native-unistyles (React Native) to unistyles (the NitroUI package).
  Triggers on: "migrate unistyles to nitro ui", "react-native-unistyles to unistyles", "port unistyles to NitroUI",
  "unistyles nitro ui", "move my StyleSheets to NitroUI", "nitro-ui migration" in a project that uses
  react-native-unistyles, "compat mode", "strict mode", "switch from compat to strict". Use it whenever a
  React Native app that uses react-native-unistyles is being ported to NitroUI, even if the user only mentions
  NitroUI. Covers installation, StyleSheet.configure, the compat and strict modes, unsupported style properties,
  component imports, variants, withUnistyles, UnistylesRuntime differences and verification.
disable-model-invocation: false
user-invocable: true
allowed-tools: Read, Grep, Glob, Edit, Write, Bash(bun *), Bash(npx *), Bash(grep *)
---

# react-native-unistyles to unistyles (NitroUI) migration

You are moving the styling of an app from `react-native-unistyles` v3 to `unistyles`, the Unistyles package for [NitroUI](https://nitro-ui.com). The StyleSheet syntax is the same. What changes is the host underneath:

- NitroUI is not React Native. There is no shadow tree, no Metro, no Babel and no `react-native` package.
- NitroUI splits styling into a `layout` prop, a `style` prop and typography props on `Text`. `unistyles` keeps the single style object and routes each property for you.
- `unistyles` is TypeScript only. There is nothing native to link. Register the app with `registerApp` from `unistyles` (or add the `unistyles/bundler` plugin to `app.json`, which does it and makes `View`, `Text` and `Image` faster).

This skill covers styling. Porting the app itself (navigation, lists, gestures, native modules) is NitroUI's job: its CLI ships a skill at `node_modules/nitro-ui-cli/skills/nitro-ui-migrate-react-native/SKILL.md`. Read it when the task is a whole-app port, and use this skill for everything that touches Unistyles.

## The idea: migrate in `compat`, finish in `strict`

`unistyles` has two modes. They only differ in which property names a StyleSheet may use.

- `compat` is for migrating. React Native names keep working: a property NitroUI has an equivalent for is translated (`backgroundColor` becomes `background`), a property it can't express is removed.
- `strict` is for new code. Only NitroUI's own names are accepted.

Start in `compat` so existing StyleSheets keep working, fix what the compiler reports, and move to `strict` at the end if the user wants it. The TypeScript types follow the mode, so **the compiler is your migration checklist**: every property that will not survive is a type error. Two things are not type errors and need a search instead: spread styles and bare `useVariants` calls (Step 5).

## Prerequisites

- A NitroUI app to migrate into (NitroUI 0.4.x, React 19). If there is none yet, create it with `bunx create-nitro-ui@latest <Name>` or follow NitroUI's migration skill first.
- The source app on `react-native-unistyles` v3. For v2, run the `unistyles-v2-to-v3-migration` skill first.

## Workflow

Work in this order. Steps 1 to 4 are mechanical. Step 5 is the loop that does the real work, and Steps 6 and 7 are the lookup tables it uses, so read all three before you start fixing.

### Step 1: Fix `useVariants` while the old package is still installed

`unistyles` has no build step, so `styles.useVariants()` cannot change `styles` behind your back. The returned styles must be used. If the app still uses the Babel-plugin form (a bare `styles.useVariants({...})` statement), convert it now with the codemod that ships in `react-native-unistyles`:

```sh
npx jscodeshift --parser=tsx --extensions=tsx,ts,jsx,js -t node_modules/react-native-unistyles/codemods/use-variants.js src
```

It adds semicolons to the lines it touches, so run the project's formatter afterwards. Apps already on the Metro integration use the returned styles and can skip this.

Without the codemod, do the same by hand: assign the result, then make **every** read of `styles` below the call in that component read the returned object, also inside callbacks. Styles without variants work through either object, so renaming all of them is the safe choice.

```tsx
// before
styles.useVariants({ size })
return <View style={styles.button} />

// after
const variantStyles = styles.useVariants({ size })
return <View style={variantStyles.button} />
```

### Step 2: Swap the packages

```sh
bun add unistyles
bun remove react-native-unistyles react-native-nitro-modules react-native-edge-to-edge
```

Then delete what only existed for React Native:

- `withUnistylesConfig` in `metro.config.js`, `UnistylesPlugin` / `RepackUnistylePlugin` in the Rspack config, `react-native-unistyles/plugin` in `babel.config.js`
- imports of `react-native-unistyles/mocks` in Jest setup (see Step 8 for tests)

Only remove `react-native-nitro-modules` and `react-native-edge-to-edge` if nothing else in the app uses them.

### Step 3: Move the configuration

The shape of `StyleSheet.configure` is the same. Change the module name in the import and in the type augmentation, add the mode, and drop the settings that don't exist.

```ts
// before
import { StyleSheet } from 'react-native-unistyles'

declare module 'react-native-unistyles' {
  export interface UnistylesThemes extends AppThemes {}
  export interface UnistylesBreakpoints extends AppBreakpoints {}
}

StyleSheet.configure({
  themes: { light: lightTheme, dark: darkTheme },
  breakpoints,
  settings: { adaptiveThemes: true, CSSVars: true, nativeBreakpointsMode: 'points' },
})
```

```ts
// after
import { StyleSheet } from 'unistyles'

declare module 'unistyles' {
  export interface UnistylesThemes extends AppThemes {}
  export interface UnistylesBreakpoints extends AppBreakpoints {}
  export interface UnistylesSettings {
    mode: 'compat'
  }
}

StyleSheet.configure({
  themes: { light: lightTheme, dark: darkTheme },
  breakpoints,
  settings: { adaptiveThemes: true, mode: 'compat' },
})
```

- The mode is set twice on purpose: `UnistylesSettings` decides what the types accept, `settings.mode` decides what runs. A mismatch is a compile error, and so is leaving `settings.mode` out once the types are in `compat` (the app would run in `strict` and drop every React Native name).
- Remove `CSSVars` and `nativeBreakpointsMode`. Breakpoints are always in points.
- The rules you know still hold: one breakpoint must be `0`, adaptive themes need themes named `light` and `dark`, and `initialTheme` can't be combined with `adaptiveThemes`.
- Import this file before the first render, for example at the top of `src/App.tsx`.

### Step 4: Rewrite the imports

1. `from 'react-native-unistyles'` becomes `from 'unistyles'` everywhere.
2. Components now come from `unistyles` too. On React Native a bundler integration swapped `react-native` components for Unistyles ones. On NitroUI the import is explicit, and the `unistyles/bundler` plugin only speeds up the components imported from `unistyles`:

```tsx
// before
import { View, Text, ScrollView } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'

// after
import { ScrollView, ScrollViewContent, StyleSheet, Text, View } from 'unistyles'
```

`unistyles` exports `View`, `Text`, `Image`, `ScrollView`, `ScrollViewContent`, `TextInput`, `MaskedView` and `List`. Import a component from `nitro-ui-renderer` directly only when it takes no Unistyles style: NitroUI's own components reject a style from `StyleSheet.create`.

Move every name over, also the ones `unistyles` doesn't export (`Pressable`, `SafeAreaView`, `StatusBarStyle`). The compiler then lists them for Step 5. Don't forget files that import only from `'react-native'`.

Remove imports that have no counterpart: `react-native-unistyles/reanimated`, `/server`, `/web`, `/mocks`. See [references/api-differences.md](references/api-differences.md) for what replaces each API.

### Step 5: Work through the compiler errors

Run the type check (`bun run typecheck` in a NitroUI app) and fix until it is clean. Expect three kinds of errors, in roughly this order:

1. **Components that no longer exist** (`Pressable`, `SafeAreaView`, ...). Handle them with Step 6.
2. **Runtime APIs and enums that are gone** (`rt.fontScale`, `StyleSheet.hairlineWidth`, `UnistylesRuntime.statusBar`, `StatusBarStyle`, ...). Handle them with Step 7.
3. **Style properties and values NitroUI can't express** (`zIndex`, `fontFamily`, `letterSpacing`, `flexBasis`, per-edge borders, `transform: [{ skewX }]`, a string `boxShadow`, ...). They would be dropped at runtime, so decide for each: delete it, or replace it with what NitroUI offers. [references/style-properties.md](references/style-properties.md) lists each one with its replacement.

How to read a style error:

- In `StyleSheet.create({ ... })`, and in an inline style, the error sits on the property itself.
- In `StyleSheet.create((theme, rt) => ({ ... }))` the error sits on the `StyleSheet.create(` line and is several very long lines. Only the **last two** matter: they name the style and the property, for example `The types of 'card.zIndex' are incompatible` and `"zIndex" has no equivalent in NitroUI`. Inside a variant the path is longer: `'name.variants.size.small.letterSpacing'`. Filtering the output helps:

  ```sh
  bun run typecheck 2>&1 | grep -E "error TS|The types of|has no equivalent|is not a NitroUI style property"
  ```

- A StyleSheet function reports **one property at a time**. Fix it and run the type check again until the StyleSheet is clean. To get the whole list in one go, run the "style properties `compat` removes" search from [references/api-differences.md](references/api-differences.md), section 6, before you start.

Do not silence these with casts. A cast hides the error and the property is still dropped at runtime, with a warning in development only.

Translated properties need no edits: `backgroundColor`, `borderRadius` and per-corner radii, `borderCurve`, `transform` arrays with translate/scale/rotate, numeric and named font weights, `textAlign: 'left' | 'right'`, `marginStart`, `paddingEnd`, `start`, `end`, `inset`.

One translation loses information: NitroUI draws a single radius per view, so corners with different radii all get the biggest one. Flag such styles to the user.

Then search for the two mistakes the compiler can't see (patterns in [references/api-differences.md](references/api-differences.md), section 6):

- **Spread styles**: `{ ...styles.a, ...styles.b }` compiles, and at runtime the style is ignored with a warning. Use `[styles.a, styles.b]`.
- **Bare `styles.useVariants(...)` calls** left over from Step 1.

### Step 6: Fix what the components do differently

These come from NitroUI, not from Unistyles, but they show up in styling code. The section numbers point into [references/migration-patterns.md](references/migration-patterns.md), which has before/after code for each.

| React Native | NitroUI with `unistyles` | Pattern |
| --- | --- | --- |
| `contentContainerStyle` on `ScrollView` | Wrap the content in `<ScrollViewContent style={...}>` | 3 |
| A `ScrollView` whose screen or content pads with `rt.insets` | Add `contentInsetAdjustmentBehavior="never"`, or iOS adds the insets a second time | 3 |
| `Pressable`, `TouchableOpacity` | A `View` with `gestureRecognizers` | 4 |
| `style={({ pressed }) => ...}` | Keep `pressed` in state and put the pressed style in a style array, or animate the view | 4 |
| `SafeAreaView` | A `View` that pads with `rt.insets`. Pad each edge in one place only | 5 |
| `KeyboardAvoidingView` | A `View` with `paddingBottom: rt.insets.bottom + rt.insets.ime`. `ime` is the part of the keyboard above the bottom inset, so the sum is the keyboard's height | 5 |
| `{...styles.a, ...styles.b}`, `StyleSheet.flatten`, `StyleSheet.compose` | `[styles.a, styles.b]` | 6 |
| `styles.card.padding` (reading a value) | Styles hold no values. Read from the theme with `useUnistyles()` | 7 |
| `useUnistyles()` only to build an inline style (`{ color: theme.colors.muted }`) | Works, but that component re-renders when the theme changes. Move the value into the StyleSheet to keep it render-free | 7 |
| A third-party or custom NitroUI view | `createUnistylesComponent(View)` or `withUnistyles(View, mappings)` | 8 |
| `fontFamily` | An imported font file in `font` | 9 |
| Nested `<Text>` inside `<Text>` | Not supported. `Text` takes strings only, use sibling `Text`s in a row | |
| Text styles on `TextInput` | Ignored. NitroUI's `TextInput` has no typography props yet | |
| Text style on a `View` (or a shadow on a `Text`) | Ignored with a warning. See "Where each property ends up" in the style reference | |

### Step 7: Replace the runtime APIs that are gone

`rt` and `UnistylesRuntime` are smaller, because NitroUI exposes less than React Native and `unistyles` has no native module yet.

- **Still there:** `themeName`, `hasAdaptiveThemes`, `colorScheme`, `breakpoint`, `breakpoints`, `screen`, `isPortrait`, `isLandscape`, `insets` (with `insets.ime`), `setTheme`, `updateTheme`, `setAdaptiveThemes`, `getTheme`.
- **Replaced:**
  - `statusBar.setStyle(...)` becomes `Appearance.setColorScheme(...)` from `nitro-ui-renderer` (pattern 10). Pass the scheme of the theme (`'dark'` for a dark theme), not the color of the icons.
  - `StyleSheet.hairlineWidth` becomes a fixed width such as `1`.
  - `orientation` becomes `isPortrait` / `isLandscape`.
  - `setRootViewBackgroundColor` becomes a `background` on the root `View`.
  - `StyleSheet.absoluteFillObject` becomes `StyleSheet.absoluteFill`.
- **Gone with nothing to replace them:** `pixelRatio`, `contentSizeCategory`, `rtl`, the sizes and `setHidden` of `statusBar` and `navigationBar`, `setImmersiveMode`.
- **`rt.fontScale`:** remove the multiplication. On Android NitroUI already sizes text with the system text size. On iOS it does not, so text stops following the system text size there. Tell the user.

Full list with replacements: [references/api-differences.md](references/api-differences.md). Two APIs behave differently rather than disappearing:

- `rt.insets` are the insets of the **screen the style is used on**, not of the window. This is usually what the old code wanted. Styles that compensated for a navigation bar by hand can lose that compensation.
- `rt.screen` is the size of the window on Android, and of the biggest screen with mounted Unistyles components on iOS. A sheet never changes it.

### Step 8: Verify

1. `bun run typecheck` passes with no casts added for style properties.
2. The two searches from Step 5 (spread styles, bare `useVariants`) find nothing.
3. Run the app in development and read the log. `unistyles` warns once per dropped property and per misuse. A clean log means no property was dropped. It does not show the translations that are not exact (one radius per view, the order of a `transform` array), so compare those screens by eye.
4. Switch the theme and rotate the device on the screens you migrated. Colors must change without the screen re-rendering, and breakpoint styles must follow the rotation.
5. Tests: there is no Jest mock. NitroUI runs tests inside the app with `nitro-ui-harness` (`*.harness.tsx`, `bun run nitro-ui test --platform ios`), where Unistyles works for real and native views can be inspected (`ref.current.backgroundColor`, `getFrame()`).

If you can't run the app, say so: steps 3 to 5 are then not done, and values you had to estimate (shadows, hairlines) are unverified.

Report to the user what was translated automatically, what you removed or replaced by hand (with file references), what the app loses (for example text scaling on iOS, letter spacing), and anything that needs a look on a device.

### Step 9 (optional): Move from `compat` to `strict`

Only when the user asks for it, or the migration is finished and they want NitroUI's own names. Change `mode` to `'strict'` in both places (or remove both, it is the default), run the type check, and rename what it reports using the table in [references/style-properties.md](references/style-properties.md). Because `compat` also accepts NitroUI's names, you can rename StyleSheet by StyleSheet before flipping the mode.

## Rules that prevent most mistakes

1. Set the mode in both places: `UnistylesSettings` and `StyleSheet.configure`.
2. Import styled components from `unistyles`, not from `nitro-ui-renderer` and never from `react-native`.
3. Use the styles returned by `styles.useVariants(...)`.
4. Combine styles with an array, never with spread.
5. Fix type errors in StyleSheets by removing or replacing the property, not by casting. Re-run the type check after each fix in a StyleSheet function, it reports one property at a time.
6. Don't combine `initialTheme` with `adaptiveThemes`.

## Reference files

- [references/style-properties.md](references/style-properties.md): what `compat` translates, what it removes and how to replace it, and the `strict` names. Read it in Steps 5 and 9.
- [references/api-differences.md](references/api-differences.md): every `react-native-unistyles` export and its `unistyles` counterpart, plus search patterns. Read it in Steps 4, 5 and 7.
- [references/migration-patterns.md](references/migration-patterns.md): numbered before/after code for the common cases. Read the pattern a row in Step 6 or 7 points to.
