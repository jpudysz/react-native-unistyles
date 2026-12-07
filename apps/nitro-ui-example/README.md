# Unistyles example for NitroUI

A NitroUI app that shows what [`unistyles`](../../packages/nitro-ui) does, one screen per feature. It is also where the on-device tests of the package run.

## Screens

| Screen | What it shows |
| --- | --- |
| Themes | Switching the theme, following the system, and `UnistylesRuntime.updateTheme`. A counter shows that the screen does not render again |
| Scoped themes | `ScopedTheme` with `name`, nested scopes, `reset` and `invertedAdaptive` |
| Breakpoints | Values per breakpoint and per orientation, `mq`, `Display` and `Hide`. Rotate the device |
| Variants | `useVariants`, a default option, boolean variants and a compound variant |
| Dynamic functions | Styles that take arguments |
| Insets and keyboard | A composer that follows the keyboard through `rt.insets.ime`, without rendering |
| Gradients and shadows | Gradient backgrounds, `boxShadow`, masked corners, transforms and `tintColor` on an image |
| Your own components | `withUnistyles` and `createUnistylesComponent` |
| Sheet | A sheet has its own insets, and does not change `rt.screen` or the breakpoint |
| Runtime (second tab) | Every value of `rt` and a few of the theme, read with `useUnistyles` |

The themes and breakpoints are in [`src/unistyles.ts`](./src/unistyles.ts).

## Run it

From the repository root, install the two NitroUI workspaces:

```sh
bun install --filter unistyles --filter nitro-ui-example --ignore-scripts
```

Then, in this folder:

```sh
bun run nitro-ui prepare   # once, creates what the native projects need
bun run ios                # or: bun run android
```

## Tests on a device

```sh
bun run nitro-ui test --platform ios       # or --platform android
```

The tests are in [`src/__tests__`](./src/__tests__). They render components in the app and read the native views back: colors, frames, corner radii and transforms.

## Known limits of this example

- On Android, "Toggle theme" leaves the system bars in the system's color scheme. Changing it from the app recreates the Activity, and NitroUI then builds its tab bar again, which shows as a jump.
