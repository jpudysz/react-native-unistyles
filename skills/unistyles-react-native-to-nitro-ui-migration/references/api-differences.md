# API differences: react-native-unistyles v3 to unistyles

Contents:

1. Same name, same behavior
2. Same name, different behavior
3. Removed, with a replacement
4. Removed, no replacement yet
5. New in `unistyles`
6. Search patterns

## 1. Same name, same behavior

Change the import to `'unistyles'` and nothing else.

| API | Notes |
| --- | --- |
| `StyleSheet.create` | Object or `(theme, rt) => object`, dynamic functions, `variants`, `compoundVariants`, breakpoints, `mq` keys |
| `StyleSheet.configure` | `themes`, `breakpoints`, `settings.initialTheme`, `settings.adaptiveThemes` |
| `StyleSheet.absoluteFill` | A style to put in a style array |
| `mq` | `mq.only.width(...)`, `mq.width(...).and.height(...)` |
| `useUnistyles()` | Returns `{ theme, rt }`, re-renders only for what was read |
| `withUnistyles(Component, mappings)` | Also the `uniProps` prop |
| `ScopedTheme` | `name`, `invertedAdaptive`, `reset` |
| `Display`, `Hide` | With an `mq` |
| `UnistylesRuntime.setTheme`, `updateTheme`, `setAdaptiveThemes`, `getTheme` | |
| `UnistylesRuntime.themeName`, `hasAdaptiveThemes`, `colorScheme`, `breakpoint`, `breakpoints`, `isPortrait`, `isLandscape` | |
| Types `UnistylesThemes`, `UnistylesBreakpoints`, `UnistylesVariants`, `UnistylesValues`, `UnistylesMiniRuntime`, `AppTheme`, `AppThemeName`, `AppBreakpoint` | Augment `'unistyles'` instead of `'react-native-unistyles'` |

## 2. Same name, different behavior

| API | What is different |
| --- | --- |
| `styles.useVariants(...)` | Always returns the styles to use. A bare call does nothing |
| `rt.insets`, in a StyleSheet and in `useUnistyles()` | The insets of the screen the component is on, not of the window. `rt.insets.ime` is the keyboard of that screen |
| `UnistylesRuntime.insets`, `UnistylesRuntime.screen` | `screen` is the size of the window (Android), or of the biggest screen with mounted Unistyles components (iOS). `insets` are those of the biggest screen |
| Styles from `StyleSheet.create` | Opaque references. No values can be read from them, and they can't be spread |
| `withUnistyles` | Passes a Unistyles `style` on as NitroUI's `layout` and `style` props, and `ref` to the wrapped component. NitroUI's `View`, `Text` and `Image` get the properties of their kind, any other component gets all of them as props. A `style` from the mappings, from `uniProps` and from the props add up, and a prop the mappings provide is optional. Other props are not merged deeply: an object from the props replaces the one from the mappings (`options={{ b: 2 }}` drops a mapped `options.a`), so pass the whole object. There is no `contentContainerStyle` mapping, NitroUI has `ScrollViewContent` instead |
| Changes to layout (paddings, sizes, font sizes) | A component in each root that renders nothing commits, so NitroUI lays the views out. Your components don't re-render. Appearance changes commit nothing |

## 3. Removed, with a replacement

| react-native-unistyles | Use instead |
| --- | --- |
| Components swapped by Metro / `UnistylesPlugin` / the Babel plugin | Import `View`, `Text`, `Image`, `ScrollView`, `ScrollViewContent`, `TextInput`, `MaskedView`, `List` from `'unistyles'` |
| `createUnistylesElement(Component)` | `createUnistylesComponent(Component, kind)` for a component that takes NitroUI's `layout` and `style` props. `kind` is `'View'`, `'Text'`, `'Image'` or `'Other'` |
| `StyleSheet.absoluteFillObject` | `StyleSheet.absoluteFill` |
| `StyleSheet.flatten([...])`, `StyleSheet.compose(a, b)` | A style array: `style={[a, b]}` |
| `StyleSheet.hairlineWidth` | A fixed width such as `1`. The pixel ratio is not available yet |
| `UnistylesRuntime.orientation` | `UnistylesRuntime.isPortrait` / `isLandscape` |
| `UnistylesRuntime.setRootViewBackgroundColor(color)` | Give the root `View` `flex: 1` and a `background` |
| `rt.fontScale` multiplied into `fontSize` | Remove the multiplication. On Android NitroUI already sizes text in scaled pixels. On iOS text no longer follows the system text size: tell the user |
| `settings.nativeBreakpointsMode` | Remove. Breakpoints are in points |
| `react-native-unistyles/reanimated` (`useAnimatedTheme`, `useAnimatedVariantColor`) | NitroUI's animations: `view.animate(duration, curve, () => { ... })` on a ref. Theme changes need no animation code to apply |
| `react-native-unistyles/mocks` | No mock. Test inside the app with `nitro-ui-harness` |
| `UnistylesRuntime.statusBar.setStyle(StatusBarStyle.Light)` | `Appearance.setColorScheme('dark')` from `nitro-ui-renderer`. It makes the status bar icons and NitroUI's native bars follow a manually chosen theme. Use `'auto'` to follow the system again |

## 4. Removed, no replacement yet

Tell the user when the app relies on one of these. They need a native module that `unistyles` does not have yet.

- `rt.pixelRatio`, `rt.contentSizeCategory`, `rt.rtl`, and `rt.fontScale` as a value (see section 3 for font sizes)
- The sizes and `setHidden` of `statusBar` and `navigationBar`, on `rt` and on `UnistylesRuntime` (for `statusBar.setStyle` see section 3)
- `UnistylesRuntime.setImmersiveMode`
- `StyleSheet.addChangeListener`
- `react-native-unistyles/server`, `/web` (`getWebProps`, `useServerUnistyles`, ...): NitroUI is native only
- `settings.CSSVars`
- The enums `UnistyleDependency`, `ColorScheme`, `Orientation`, `StatusBarStyle` and the content-size ones. `colorScheme` is the string `'light'` or `'dark'`
- `verify` from `react-native-unistyles/diagnostics`

## 5. New in `unistyles`

| API | What it is |
| --- | --- |
| `settings.mode`, `UnistylesSettings` | `'strict'` (default) or `'compat'` |
| `ScrollViewContent`, `MaskedView`, `List` | NitroUI components that take Unistyles styles |
| `createUnistylesComponent` | Makes any NitroUI view take Unistyles styles |
| `StyleProp`, `StrictStyle`, `CompatStyle`, `UnistylesStyle` | Types of the `style` prop and of the properties of each mode |

## 6. Search patterns

Regular expressions for the Grep tool (or `grep -rnE`), run over the app's source. Use them to size the work before editing, and the last group again at the end: the compiler does not catch those.

Every file that needs its imports changed (the second pattern finds files that only use React Native components):

```
react-native-unistyles
from ['"]react-native['"]
```

Sub-entries without a counterpart:

```
react-native-unistyles/(reanimated|server|web|mocks|diagnostics)
```

Runtime APIs that are gone or replaced:

```
\.(fontScale|pixelRatio|rtl|contentSizeCategory|orientation|statusBar|navigationBar)\b
setRootViewBackgroundColor|setImmersiveMode|hairlineWidth|absoluteFillObject|StyleSheet\.(flatten|compose)|addChangeListener
```

Style properties `compat` removes. The compiler reports these too, one at a time in a StyleSheet function, so this search is the fast way to see them all. It covers the common ones; `style-properties.md` section 2 has the full list:

```
\b(zIndex|elevation|shadowColor|shadowOffset|shadowOpacity|shadowRadius|fontFamily|fontStyle|fontVariant|letterSpacing|textDecorationLine|textTransform|textShadow\w*|flexBasis|alignContent|pointerEvents|cursor|userSelect|borderStyle|backgroundImage|experimental_backgroundImage|_web)\s*:
(skew[XY]|matrix|perspective|rotate[XY])\s*:
\bborder(Top|Right|Bottom|Left|Start|End)(Width|Color)\s*:
display:\s*['"]none['"]
```

Component patterns that need a manual change:

```
contentContainerStyle|SafeAreaView|KeyboardAvoidingView|Pressable|Touchable
style=\{\(\{\s*pressed
```

Not caught by the compiler, search for them at the end as well. A StyleSheet can have any name, and `StyleSheet` can be imported under another one (`import { StyleSheet as S }`), so list the names first. This finds every `.create(` call, check that each comes from `StyleSheet`:

```
(\w+)\s*=\s*\w+\s*\.\s*create\s*\(
```

Then, for each name (here `sheet`), search for a spread of one of its styles, also with brackets (`...sheet['card']`), and for every `useVariants` call. A call whose result is not used does nothing, also after an `if` on the same line:

```
\.\.\.\s*sheet\s*[.[]
sheet\s*\.\s*useVariants\s*\(
```
