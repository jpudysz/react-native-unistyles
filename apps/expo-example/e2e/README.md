# E2E style verification

An in-app runner drives expo-example through navigation, theme changes, frozen screens, Suspense, scrolling and screen
actions. After every step it waits for the UI to settle and calls `verify()` from `react-native-unistyles/diagnostics`,
which rebuilds the style of every linked node (its own dynamic function arguments, variants and the current or scoped
theme) and compares it with the props committed to the shadow tree. A host script builds a Release app, starts the
runner through a deep link, pixel-checks themed probes at checkpoints and fails the run when the app crashes.

## Run

```sh
# from apps/expo-example
bun e2e/run.ts ios --device <simulator udid> --scenarios all --reps 3
bun e2e/run.ts android --device <adb serial> --scenarios frozen-stack,frozen-unmount --reps 10 --taps
bun e2e/run.ts ios --device <simulator udid> --scenarios all --reps 1 --bundler babel
```

- `--scenarios` comma separated ids from `protocol.ts` or `all` (default), `--skip` ids left out of them, `--reps` default 20,
  `--seed` default 1.
- `--window` opens the app in `fullscreen` (default) or a `desktop` window (Android 15+ desktop windowing, see Device variants).
- `--taps` makes the host tap the header theme pills and back button (in `TAP_SCENARIOS`) instead of calling the same
  `selectTheme` / `router.back` from JS.
- `--bundler` picks how Unistyles is set up, `metro` (default) is `react-native-unistyles/metro` in `metro.config.js`,
  `babel` is the Babel plugin in `babel.config.js`. Both read `UNISTYLES_BUNDLER`, the host sets it for the Release
  build. The `third-party` probe is checked only with `metro`, the Babel plugin doesn't process `node_modules`.
- `--skip-build` reuses the last Release build (`ios/build`, `android/app/build`), pass the `--bundler` it was built with.
- Artifacts (report JSON, checkpoint, failure and result screenshots, build log) land in the gitignored
  `e2e-results/<timestamp>/`. The script prints a summary and exits non-zero on any failure, stall or crash.

Prerequisites: a prebuilt `ios/` and `android/` (`bun run ios` / `bun run android` once, they are gitignored), the
Metro integration and the Babel plugin built (`bun run --cwd packages/unistyles metro:build` and `plugin:build`), `argent` on PATH for iOS.
`e2e/third-party-card` is a dependency (`file:`), bun copies it into `node_modules`, run `bun install` after changing it.
`ime` needs the software keyboard, an AVD with `hw.keyboard=no` (Pixel_7_Pro_API_34) and a simulator without a connected
hardware keyboard (a headless one). Start the Android emulator windowless from bash, a hidden window gets throttled by App Nap:

```sh
/bin/bash -c '~/Library/Android/sdk/emulator/emulator -avd Pixel_7_Pro_API_34 -no-window -gpu host -memory 4096 -no-snapshot-load -no-audio &'
```

### Device variants

Some native code paths depend on the OS version, so run the suite on more than one device before a release. On Android
use a current API (e.g. a Pixel 9 on API 36) and one below Android 11 (API 29): the status bar visibility (`status-bar`),
the IME insets without the inset animation (`ime`) and the navigation bar hiding go through other APIs there.

```sh
bun e2e/run.ts android --device <API 36 serial> --scenarios all --reps 1
bun e2e/run.ts android --device <API 29 serial> --scenarios all --skip os-appearance --reps 1 --skip-build
```

Desktop windowing needs a tablet on Android 15 (API 35, its caption bar covers the app, Android 16 lays the app out below
it). On an emulator it is enabled with root and a restart of the system server:

```sh
adb root
adb shell settings put global enable_freeform_support 1
adb shell setprop persist.wm.debug.desktop_mode 1
adb shell setprop persist.wm.debug.desktop_mode_enforce_device_restrictions false
adb shell 'stop; start'
bun e2e/run.ts android --device <tablet serial> --scenarios safe-area --window desktop --reps 3
```

`--window desktop` opens the app in a desktop window (`am start --windowingMode 5`), the host fails when the device opened
it in full screen. Moving a running app into one doesn't work on the emulator, it gets no caption bar.

The API 29 emulator image locks the night mode (`mNightModeLocked=true` in `dumpsys uimode`), `cmd uimode night` can't
flip it, so `os-appearance` is skipped there. It also stops painting the overlay once the report panel shows, the host
then finds the result in the tree.

Without the host, `expo-example:///e2e?scenarios=all&reps=1` runs everything (except the host only `os-appearance`,
`mount-on-resize`, `touchable-highlight`, `interactions` and `inline-override`) and shows the result on screen, which also works in a Debug build with Metro.

## Scenarios

Every scenario starts on home, logged in, light theme, adaptive themes off and the original themes. The root stack
freezes every screen below the top one (`freezeOnBlur`), like `enableFreeze(true)`.

| id                    | drives                                                                     | aimed at                                                 |
| --------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------- |
| `tour`                | every showcase screen through every theme                                  | all features, home frozen during theme changes           |
| `shared-dynamic-fn`   | chip toggles after theme changes on `dynamic-functions`                    | #1192, stale `nativeProps` after a re-render (58316aa4)  |
| `frozen-stack`        | session steps 1 to 3 and back, theme change on step 3                      | #1262, frozen screens re-linked with another caller's args |
| `frozen-flip`         | theme changes while home and other screens are frozen                      | suspended nodes restored with the new theme              |
| `suspense`            | suspend and resume a Suspense boundary around theme changes                | #1260, per-view styles restored by Suspense (d5f8a851)   |
| `activity`            | theme changes and new arguments while `<Activity>` hides content, a `useUnistyles` theme that doesn't re-render when shown | hidden content that keeps rendering, shown again, #1297  |
| `frozen-list`         | a 300 row screen frozen and restored, with a theme change while frozen      | #1252, restoring a frozen screen blocked JS for seconds  |
| `animated-variant`    | `useAnimatedVariantColor` restored from a frozen stack after a theme change, `styles` read from the UI runtime, a nested `Text` below an animated row after the screen re-rendered | a reveal re-applying the color of the last render, #1213, React re-attaching nodes Reanimated replaced before they were mounted, #1329 |
| `settled-fade`        | a theme change halfway through a Reanimated opacity fade, then an unrelated React commit after Reanimated synced the settled value back and dropped it | #1380, React keeping the opacity of Reanimated's frame from the Unistyles commit (`refreshReactNodes`) |
| `frozen-unmount`      | log out with frozen steps, churn memory, log in, unfreeze, theme change    | #1217 / #1179, families unmounted while frozen (9afc15b6) |
| `scoped`              | theme changes, adaptive themes, a late mounted scope and late children mounted inside an already mounted scope (#1412) on `scoped-theme`, hooks of a component mounted below the overlay's scope | scoped theme resolution                                  |
| `variants-after-flip` | variant changes after theme changes                                       | variants with fresh theme values                         |
| `mount-after-flip`    | screens pushed after theme changes, list scroll, screen actions            | nodes mounted into a changed theme                       |
| `set-theme-on-mount`  | a screen that calls `setTheme` from its mount effect                       | nodes rendered before a theme change that link after it  |
| `update-theme`        | `updateTheme` of the current theme, theme changes, restore                 | `UnistylesRuntime.updateTheme`                           |
| `runtime-hooks`       | follow the system while the theme already matches the OS                   | #1254, `useUnistyles` listeners skipped when no StyleSheet depends on a change |
| `transition`          | Unistyles commits while React yields in a `startTransition` render         | props React rendered before the commit (inline styles)   |
| `lists-scroll`        | theme changes at scrolled FlatList positions                               | virtualized rows mounted after a theme change            |
| `touchable-highlight` | TouchableHighlight pressed after theme changes and below a ScopedTheme (host only) | its underlay re-render commits the style React rendered last |
| `interactions`        | every component on `interactions` pressed, toggled or focused after theme changes (host only) | components re-rendering themselves below Unistyles, scoped and variant styles |
| `inline-override`     | Pressables whose inline style overrides a StyleSheet width, pressed after theme changes and below a ScopedTheme (host only) | #1376, updates committed by `link` bring back the StyleSheet value of a prop an inline style sets last |
| `undefined-reset`     | boxes whose `width` and `backgroundColor` are set in light and `undefined` in the other themes (object, dynamic function, variant), measured after theme changes, and a kept element (`useMemo`, like the React Compiler) made in light that mounts in dark | a theme change resets a prop its new style leaves `undefined`, like React does, `folly::dynamic` drops `undefined` from the update |
| `text-size`           | a theme change that resizes a text right after a Reanimated commit from the UI thread, then an unrelated React commit | #1428, React's nodes keeping the layout from before the Unistyles commit (`refreshReactNodes`) |
| `ime`                 | the keyboard focused on `keyboard` and inside a translucent Modal, a theme change while it's up, the Modal closed with the keyboard up, a Modal below it closed (Android) | `rt.insets.ime` in a StyleSheet, `useUnistyles` and `UnistylesRuntime` agree, Android Modals get the keyboard in their own window (#810) |
| `rn-appearance`       | `Appearance.setColorScheme` against the OS scheme with adaptive themes, on a pushed screen, then `unspecified` | adaptive themes follow RN's override on both platforms (iOS key window, Android Activity `uiMode`) |
| `rtl`                 | `rt.rtl` read by a StyleSheet, `useUnistyles` and `UnistylesRuntime` at start, after a theme change and on a pushed screen | `rt.rtl` equals `I18nManager.isRTL` (forceRTL, allowRTL, Android `supportsRtl`, React Native's locale rule), only meaningful with an RTL device language, eg. `-AppleLanguages (ar)`, or forceRTL |
| `status-bar`          | the status bar hidden and shown by React Native's `StatusBar`, react-native-edge-to-edge's `SystemBars`, `UnistylesRuntime.statusBar` and immersive mode, hidden by one and shown by another, a theme change while hidden, shown while the screen is frozen | #1384, `rt.insets.top` in a StyleSheet, `useUnistyles` and `UnistylesRuntime` is 0 while hidden on Android and back to its value once shown, below Android 11 every API sets other window flags |
| `safe-area`           | `rt.insets` read by a StyleSheet, `useUnistyles` and `UnistylesRuntime` against react-native-safe-area-context, before and after a theme change, with `--window desktop` in a desktop window | #1385, every edge equals what safe-area-context reads from the same window, e.g. the caption bar Android 15 draws over a desktop window |
| `os-appearance`       | OS appearance flips with adaptive themes (host only)                       | adaptive themes, inverted adaptive scopes                |
| `mount-on-resize`     | boxes mounted after the device turned (portrait to landscape and back), from `theme =>`, `(theme, rt) =>` and static StyleSheets with a breakpoint `paddingLeft` that had no node while the window changed (host only, both orientations on other breakpoints, e.g. a phone) | #1378, a `theme =>` StyleSheet refreshed only on theme changes keeps the value of the previous breakpoint |
| `random-walk`         | 14 seeded random theme changes, pushes, backs and screen actions           | combinations of the above                                |

## Checks

| check                 | when                   | catches                                                                                  |
| --------------------- | ---------------------- | ---------------------------------------------------------------------------------------- |
| `verify()` mismatch   | after every step       | a committed prop differs from the node's own style under the current (or scoped) theme   |
| `pendingUpdates`      | after every step       | shadow tree updates that were queued but never committed                                 |
| `orphans`             | `frozen-unmount`       | families unmounted while frozen that survive the sweep of a theme change                 |
| `expect`              | after a screen check   | a prop React owns differs in the committed tree, eg. `transition.check` measures the bar, `animations.variant-color` reads the Reanimated color, or the JS thread stalled too long (`frozen-list.stall`) |
| probe                 | at checkpoints         | the screen paints other colors than the theme (overlay squares, Reanimated, RN Animated, a 3rd party component from `node_modules`, gradients), or a `ScopedTheme` square other colors than its scope |
| crash                 | while the host waits   | the app process died, e.g. a use after free on a frozen unmount                          |
| host `timeout`, stall | at sync points         | the screen stopped updating or the runner hung                                           |

`verify()` compares `backgroundColor`, border colors, `opacity`, `shadowColor`, `backgroundSize`, `backgroundPosition`,
`backgroundRepeat`, text `color`, `fontSize`, `fontWeight`, `fontVariationSettings` (RN 0.88+), text decoration and
background colors and Image `tintColor` (`cxx/shadowTree/ShadowTreeDiagnostics.cpp`). For a node React rendered last it
compares what React processed in JS with what Unistyles converts in C++, eg. the header title's `fontVariationSettings` object. Props set
last by an inline style (or a Reanimated animated style) belong to React and are skipped. Suspended (frozen or hidden by
Suspense) nodes are counted, not compared, they get fresh styles when restored.

## How it works

- `runner.ts` runs each step as act, `settle()`, `verify()`, record. `expect` steps run a check registered with
  `useE2EAction` that returns a failure or nothing, for props `verify()` skips because React owns them. Theme changes go through the header's
  `selectTheme`, screen actions through `useE2EAction` handlers (the same code the screen's buttons run) and scrolling
  through `e2eScrollRef`. Presses are real touches: the runner asks the host to tap the element with a testID and waits
  until its press handler counted the press (`presses.ts`). The counter is not React state, a press must not re-render
  the screen, as a re-render re-links every wrapper and hides what a component rendered below Unistyles on its own.
  `settle.ts` waits two idle callbacks and two frames: Unistyles applies theme changes from a
  native callback on the JS thread, the idle callbacks run after it.
- The overlay (`E2EOverlay.tsx`, rendered by the root layout outside the navigator, so it never freezes) renders nothing
  until the e2e route starts a run. Then it shows a beacon, six themed probes, a 3rd party component from
  `node_modules` (`third-party`, a memoized `Card` of `e2e/third-party-card` that forwards a unistyle to its View),
  two memoized gradients from `experimental_backgroundImage` strings (`linear-gradient`, `radial-gradient`, only a
  shadow tree update repaints them, #1030) and the same two from arrays of gradient objects (`linear-gradient-array`,
  `radial-gradient-array` from a variant), drawn as one tile placed with `backgroundSize`, `backgroundPosition` and
  `backgroundRepeat` (strings on `linear-gradient`, React Native's array syntax on `radial-gradient`), so a lost layer
  prop moves another color under the center,
  five probes below `<ScopedTheme name="dark">` (three re-render by themselves, one of them a gradient array, two mount
  after the scope rendered, the scope itself never renders again) and the current marker (`E2E CHECKPOINT <n> <theme> #<seq>`, `E2E TAP <testID> #<seq>`,
  `E2E RESULT PASS|FAIL #<seq>`).
- At a sync point the runner blocks and the beacon turns magenta or yellow (by sync parity). The host polls screenshots
  until the beacon shows the next sync, only then reads the accessibility tree, and answers by tapping the beacon or the
  requested element, or flips the OS appearance (`xcrun simctl ui`, `adb shell cmd uimode night`) for `APPEARANCE`
  syncs. For `ORIENTATION` it turns the device (`argent run rotate`, `adb shell settings put system user_rotation`, auto-rotate off),
  then reads the tree until the runner holds `ROTATED` in the new layout, finds the beacon and probes again there and acknowledges.
  Between polls it checks that the app process is alive.
- The final report travels as URI encoded JSON in the `E2E REPORT` accessibility label, the only channel both platforms
  expose in Release without new dependencies.
- The protocol and probe colors (`protocol.ts`) import the themes from `themes.ts`, the same objects `unistyles.ts`
  registers.

## Mutation check

Each fix was reverted (or its mechanism disabled) in a Release build and the suite failed with a report pointing at
the cause (2026-10-02, iOS 27 simulator, iPhone Air; M6 to M8 rechecked and M9 to M11 added 2026-10-03 on iOS and Android, M12 and M13 added 2026-10-05, M14 added 2026-10-06, M17 and M18 added 2026-10-22, M19 added 2026-10-23, M20 to M22 added 2026-10-22, M23 added 2026-10-30, M24 added 2026-11-16, M25 and M26 added 2026-11-21, M27 added 2026-11-23, M28 added 2026-12-23, M29 and M30 added 2027-01-01):

| mutation                                                                                   | caught by                                                         | first failure                                                                                   |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| M1 revert 58316aa4 (#1192), `link` no longer commits outdated `nativeProps`                 | `shared-dynamic-fn`, `frozen-flip`, `mount-after-flip`, `random-walk` | header `View 'pill' backgroundColor expected <dark subtle> actual <light fill>` after `flip dark` |
| M2 revert d5f8a851 + a8d51464 (#1260 / #1262), seed `parsedStyle` from the shared unistyle | every scenario, 24 probe failures                                 | overlay `View 'probe' backgroundColor expected <primary> actual <accent>` (last caller wins)    |
| M3 revert a8d51464 only, `rebuildUnistyle` in `link` clears the StyleSheet's dirty flag      | `frozen-stack` (fresh step pushed after frozen steps re-linked)   | `Paragraph 'description' color expected <dark muted> actual <light muted>`                      |
| M4a #1266: no sweep of families unmounted while frozen                                      | `frozen-unmount`                                                  | `orphans expected 0 actual 6` (12 after the second rep)                                         |
| M4b #1266: queued updates are never drained (the #1217 leak)                                | every step                                                        | `pendingUpdates expected 0 actual 57`                                                           |
| M5 ActivityIndicator linked like a View, its style goes to the inner spinner                | `tour`, `mount-after-flip` (iOS and Android)                      | `ActivityIndicatorView 'spinner' backgroundColor expected <light subtle> actual undefined`      |
| M6 no `refreshReactNodes`, React re-attaches a subtree from before a Unistyles commit       | `update-theme` after `set-theme-on-mount` (iOS and Android)       | runtime `View 'accent' backgroundColor expected <shuffled accent> actual <previous accent>`     |
| M7 shadow tree updates keep the props an inline style sets last (cached in `nativeProps`)    | `transition` (iOS and Android, 12 failures in 3 reps)             | transition `bar width expected 120 actual 200` after a commit while React yields               |
| M8 `refreshReactNodes` also re-points React's uncommitted clones (no `getHasBeenPromoted`)   | `transition` (iOS and Android, 6 failures in 3 reps)              | transition `bar width expected 120 actual 200`, the clone React made before the commit is lost |
| M9 `link` commits once per restored node of a frozen screen (#1252)                          | `frozen-list` (iOS and Android)                                   | `js stall ms expected <= 300 actual 870` (iOS) and `actual 1519` (Android) on the first restore |
| M10 `useAnimatedVariantColor` re-applies the color of its last render when a frozen screen is revealed | `animated-variant` (iOS and Android, 3 failures in 3 reps) | `animated backgroundColor expected #ff9ff3 actual rgba(255, 107, 107, 1)`, the light accent after a flip to dark |
| M11 `add` links only the first unistyle of an object RN Animated flattened from an array     | `shared-dynamic-fn`, `mount-after-flip`, `set-theme-on-mount` (iOS and Android) | overlay probe `native-animated` expected `#ffffff` (dark) actual `#1b1b1f` (light), 0 mismatches |
| M12 TouchableHighlight linked like a View, its underlay re-render commits the style React rendered last | `touchable-highlight`, `interactions` (both reverted: 153 failures on iOS and Android, M12 alone 147 on iOS) | `View 'highlight' backgroundColor expected <premium secondary> actual <light secondary>` after a press |
| M13 a scoped `link` of a mounted node queues its update without committing it               | `touchable-highlight`, `interactions` (iOS, 12 failures)          | scoped `View 'highlight' backgroundColor expected <dark secondary> actual <light secondary>`, `pendingUpdates expected 0 actual 1` |
| M14 no worklet runtime guard in `HostUnistyle::get` (#1213), a worklet reads RN runtime values | `animated-variant` (iOS and Android, Android 3 of 3 runs crash)    | iOS `worklet access expected Unistyles worklet error actual no error, width undefined`, Android SIGSEGV on `mqt_v_js` |
| M15 main before the ScopedTheme fix (views and hooks below a scope that re-render or mount by themselves) | `scoped`, every checkpoint (iOS, 21 probe failures in 8 checkpoints, 6 hook failures, 0 mismatches) | overlay probe `scoped-rerender` expected `#341f97` (dark) actual `#3498db` (light), `useUnistyles theme.colors.primary expected #341f97 actual #3498db` |
| M16 #1030 without the C++ CSS parser converter (main after #1319), a background image string is skipped on iOS | every checkpoint in another theme than the overlay mounted in (iOS, `shared-dynamic-fn`: 2 probe failures, 0 mismatches) | overlay probe `linear-gradient` expected `#16a085` (dark) actual `#1abc9c` (light), React keeps the gradient it processed at mount |
| M17 Android's cached mini runtime doesn't follow the keyboard (no `onImeChange`), `useUnistyles` and theme rebuilds read a stale `ime` | `ime` (Android, 4 failures) | `ime expected the keyboard height actual native 317.67 StyleSheet 317.67 useUnistyles 0`, after `flip dark` also `StyleSheet 0` |
| M18 #810 Android compiled with the stub below React Native 0.86, no IME listener on a Modal's window | `ime` (Android, the 2 Modal steps) | `ime expected the keyboard height actual native 0 StyleSheet 0 useUnistyles 0` with the keyboard up in the Modal |
| M19 closing any Modal resets `ime` (not only the one that reported the keyboard) | `ime` (Android, the stacked Modal step) | `ime expected the keyboard height actual native 0 StyleSheet 0 useUnistyles 0` after the Modal below the keyboard's one closed |
| M20 RN 0.88 background layer strings (`backgroundSize`, `backgroundPosition`, `backgroundRepeat`) sent raw by shadow tree updates (2026-10-22) | checkpoints in another theme than the overlay mounted in (iOS, `shared-dynamic-fn`) | overlay probe `linear-gradient` expected `#16a085` (dark) actual `#8e44ad`, the native props read a string as no layer |
| M21 background layer arrays read as breakpoints by the parser (2026-10-22)                 | every checkpoint (iOS, `shared-dynamic-fn`)                       | overlay probe `radial-gradient` expected `#d35400` (dark) actual `#8e44ad`, the array is dropped before React renders it |
| M22 the `fontVariationSettings` object sent unconverted by shadow tree updates (2026-10-22) | every step after a theme change with the header rendered (iOS, `shared-dynamic-fn`) | header `Paragraph 'title' fontVariationSettings expected undefined actual 'wght' 650.5`, the native props only read a string |
| M24 #1378 `getStyleSheetsToRefresh` refreshes a `theme =>` StyleSheet only when the theme changed (2026-11-16, Android, Pixel 9 emulator) | `mount-on-resize` (6 failures in 3 reps, every check, only the `theme =>` box) | `mount-on-resize rep 1 step 4 (expect mount-on-resize.check): paddingLeft at lg (opened at sm) expected 80 actual 9.9` and `at sm (opened at lg) expected 10 actual 80` |
| M25 #1384 below Android 11 the status bar counts as hidden only with the window's `FLAG_FULLSCREEN`, not the `SYSTEM_UI_FLAG_FULLSCREEN` `WindowInsetsControllerCompat.hide(statusBars())` sets (2026-11-21, Android, API 29 emulator) | `status-bar` (2 failures in 3 reps, the `rn` and `system-bars` variants of rep 1, the bug shows only until UnistylesRuntime hid the status bar once) | `status-bar rep 1 step 5 (expect status-bar.hidden): insets.top expected 0 while hidden actual native 24 StyleSheet 24 useUnistyles 24` |
| M26 #1385 the top inset reads only `statusBars()`, not the `captionBar()` desktop windowing draws over the window (2026-11-21, Android, Pixel Tablet emulator on API 35, `--window desktop`) | `safe-area` (6 failures in 3 reps, every check) | `safe-area rep 1 step 3 (expect insets.safe-area): insets.top expected 42 (react-native-safe-area-context) actual native 0 StyleSheet 0 useUnistyles 0` |
| M27 shadow tree updates drop a style value that is `undefined` (`jsi::dynamicFromValue` skips it), so a theme change keeps the previous theme's value (2026-11-23, Android, Pixel 9 emulator) | `undefined-reset` (12 failures in 3 reps, every check outside light, 0 mismatches: `verify()` builds its expected props the same way) | `undefined-reset rep 1 step 5 (expect undefined-props.check): width in dark (undefined outside light) expected 40 actual object 200, dynamic 200, variant 200`, the kept element too once it mounts |
| M28 #1428 `refreshReactNodes` doesn't mark React's nodes dirty (2026-12-23, iOS and Android) | `text-size` (3 failures in 3 reps on each, 0 mismatches) | `text-size rep 1 step 6 (expect text-size.check): footer height expected 89.33 actual 70.33` |
| M29 `backgroundImage` arrays read as breakpoints by the parser (2027-01-01, iOS and Android) | every checkpoint (`shared-dynamic-fn`) | overlay probes `linear-gradient-array`, `radial-gradient-array` and `scoped-gradient-array`, no gradient is painted |
| M30 `backgroundImage` arrays sent unprocessed by shadow tree updates (2027-01-01, iOS and Android) | every run on Android, every checkpoint on iOS (`shared-dynamic-fn`) | Android crashes before the runner starts (`Value for direction cannot be cast from String to ReadableNativeMap`), iOS paints no gradient in the same three probes |
| M23 `rt.rtl` computed by Unistyles' own rule (forceRTL or an RTL locale, ignoring `allowRTL`) instead of React Native's (2026-10-30, Debug builds through the deep link) | `rtl` with an RTL device language and `allowRTL(false)` (Android emulator in `ar-EG`, 3 failures, iOS simulator with `-AppleLanguages (ar)` and an `ar` localization) | `rt rtl expected I18nManager.isRTL false actual native true StyleSheet true useUnistyles true` |

#1266 can't be reverted as a whole, `verify()` reads the registry it introduced, so M4a and M4b disable its two
mechanisms. The use after free itself (#1217, #1179) only crashes with freed families, which needs a Release build with
a sanitizer, the host still reports a crash whenever one happens.

## Known issues found by the suite

The issues it found are fixed and covered by M5 (ActivityIndicator), M6 (`updateTheme`), M12 (TouchableHighlight) and
M13 (scoped Pressable) and M15 (views and hooks below a `ScopedTheme` that re-render or mount by themselves, `verify()`
can't see them as it compares against the scope recorded at link time, the overlay's scoped probes do).

## Known limitations

- Android reads the tree with `uiautomator`, which needs an idle UI, so sync points never happen while an infinite
  animation is on screen (spinners render with `animating={false}`).
- A theme change is asynchronous (`runOnJSThread`), `settle()` relies on the idle callbacks running after it.
