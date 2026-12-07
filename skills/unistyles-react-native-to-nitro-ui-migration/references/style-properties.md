# Style properties: translated, removed, renamed

Contents:

1. What `compat` translates
2. What `compat` removes, and what to do instead
3. `strict` names (for moving from `compat` to `strict`)
4. Where each property ends up

## 1. What `compat` translates

Leave these as they are while in `compat` mode.

| React Native | NitroUI | Notes |
| --- | --- | --- |
| `backgroundColor` | `background` | |
| `borderRadius` | `cornerRadius` | |
| `borderTopLeftRadius`, `borderTopRightRadius`, `borderBottomLeftRadius`, `borderBottomRightRadius` (and the `Start`/`End` forms) | `cornerRadius` + `maskedCorners` | One radius per view. Different radii collapse to the biggest one, with a warning. In a style array the later style with a radius decides all four corners |
| `borderCurve` | `cornerCurve` | `'circular'` or `'continuous'` |
| `transform: [{ translateX }, { translateY }]` | `translateX`, `translateY` | Numbers only, no percentages |
| `transform: [{ scale }, { scaleX }, { scaleY }]` | `scale`, `scaleX`, `scaleY` | |
| `transform: [{ rotate: '45deg' }]`, `rotateZ`, `rad`, `turn`, `grad` | `rotate` | In degrees |
| `fontWeight: 'normal'`, `'400'`, `400` and lighter | `'regular'` | NitroUI has four weights |
| `fontWeight: '500'` | `'medium'` | |
| `fontWeight: '600'` | `'semibold'` | |
| `fontWeight: 'bold'`, `'700'` and heavier | `'bold'` | |
| `textAlign: 'left'` / `'right'` | `'start'` / `'end'` | `'auto'` is dropped, it is the default |
| `marginStart` / `marginEnd` | `marginLeft` / `marginRight` | No RTL support yet |
| `paddingStart` / `paddingEnd` | `paddingLeft` / `paddingRight` | |
| `start` / `end` | `left` / `right` | |
| `inset` | `top`, `right`, `bottom`, `left` | |
| `aspectRatio: '16/9'` | `aspectRatio: 1.777...` | |
| `width: 'auto'`, `height: 'auto'` | removed | It is the default |
| `display: 'flex'` | removed | It is the default |

Review these after the migration, they are not exact:

- A `transform` loses its order: NitroUI has one translation, one scale and one rotation per view. In a style array, a later `transform` adds to the earlier one instead of replacing it: `[{ transform: [{ translateX: 10 }] }, { transform: [{ rotate: '45deg' }] }]` keeps both.
- `width: 'auto'` and `height: 'auto'` can't undo an earlier size. They are dropped before the styles of an array are merged, so `[{ width: 100 }, { width: 'auto' }]` stays 100 points wide. Leave the size out of the earlier style instead, or change the layout.

These have the same name and value in both worlds and are untouched: `flex`, `flexGrow`, `flexShrink`, `flexDirection`, `flexWrap`, `justifyContent`, `alignItems`, `alignSelf`, `gap`, `rowGap`, `columnGap`, `width`, `height`, `min*`/`max*`, `margin*`, `padding*`, `position`, `top`/`right`/`bottom`/`left`, `overflow`, `borderWidth`, `borderColor`, `opacity`, `color`, `fontSize`, `lineHeight`, `tintColor`.

## 2. What `compat` removes, and what to do instead

These are type errors in `compat` and are dropped at runtime with a development warning. Decide per property; do not cast.

| React Native | What to do |
| --- | --- |
| `zIndex`, `elevation` | Order the views: later siblings draw on top. An `elevation` that only existed for the Android shadow goes away together with the `shadow*` properties, into one `boxShadow` |
| `shadowColor`, `shadowOffset`, `shadowOpacity`, `shadowRadius` | `boxShadow: [{ offsetX, offsetY, blurRadius, color }]` on a `View`. Below Android API 31 a shadow that isn't empty throws when it is set: check `Application.supportsShadows` from `nitro-ui-renderer` first, eg. `boxShadow: Application.supportsShadows ? [...] : []`. `shadowOffset.width`/`height` become `offsetX`/`offsetY`. There is no opacity field: put `shadowOpacity` into the color's alpha, eg. `'rgba(0, 0, 0, 0.2)'`. `shadowRadius` becomes `blurRadius`, but the two are not measured the same way, so start from the same number and compare on a device |
| `boxShadow` as a string | The array form above |
| `fontFamily` | Import the font file and use it as `font`: `import inter from './Inter.ttf'`, then `font: inter`. The file decides the face and the weight, so drop `fontWeight` next to it. `nitro-ui-renderer` already types `.ttf` and `.otf` imports. If the project has no font file yet, remove `fontFamily` and leave a TODO |
| `fontStyle`, `letterSpacing`, `textDecorationLine`, `textTransform`, `textShadow*`, `fontVariant`, `includeFontPadding` | No equivalent yet. Remove, and tell the user what is lost. `textTransform` can be done on the string |
| `flexBasis` | Use `flex`, or `width`/`height` |
| `alignContent` | No equivalent. Remove |
| `display: 'none'` | Render nothing, or use `<Hide mq={...}>` / `<Display mq={...}>` |
| `borderTopWidth`, `borderLeftWidth`, ... | One `borderWidth` per view. For a single edge, draw a thin child `View` |
| `borderTopColor`, `borderStyle`, ... | One `borderColor`, solid only |
| `transform` with `skewX`, `skewY`, `matrix`, `perspective`, `rotateX`, `rotateY`, percentages | No equivalent. Remove |
| `backgroundImage` / `experimental_backgroundImage` | `background: { type: 'linear-gradient', colors: [...] }` on a `View` |
| `filter` (brightness, blur, ...) | Only `filter: [{ dropShadow: { offsetX, offsetY, color } }]` on an `Image` |
| `pointerEvents` | `'none'` becomes the prop `isUserInteractionEnabled={false}`, which turns off the children too. `'box-none'` and `'box-only'` have no equivalent, a boolean can't keep the children touchable without the parent or the reverse: change the views, eg. move the touchable children out of the parent |
| `resizeMode`, `objectFit` | The `resizeMode` prop of `Image` |
| `direction`, `writingDirection`, `userSelect`, `cursor`, `backfaceVisibility`, `outline*`, `mixBlendMode`, `isolation` | No equivalent. Remove |
| `_web` | Remove, NitroUI is native only |

## 3. `strict` names

For Step 9. Rename left to right, then set `mode: 'strict'`.

| In `compat` you may have | `strict` |
| --- | --- |
| `backgroundColor` | `background` |
| `borderRadius` | `cornerRadius` |
| per-corner radii | `cornerRadius` + `maskedCorners: ['topLeft', 'topRight']` |
| `borderCurve` | `cornerCurve` |
| `transform: [{ translateX: 4 }, { scale: 2 }, { rotate: '45deg' }]` | `translateX: 4, scale: 2, rotate: 45` |
| `fontWeight: '600'` and other React Native weights | `'regular'`, `'medium'`, `'semibold'`, `'bold'` |
| `textAlign: 'left'` / `'right'` | `'start'` / `'end'` |
| `marginStart`, `paddingEnd`, `start`, `end` | `marginLeft`, `paddingRight`, `left`, `right` |
| `inset: 0` | `top: 0, right: 0, bottom: 0, left: 0` (or `StyleSheet.absoluteFill` in an array) |

Everything else already has NitroUI's name.

## 4. Where each property ends up

`unistyles` routes a property by its name. This matters when something is ignored:

- **Layout** (goes to NitroUI's `layout` prop): flex, sizes, margins, paddings, gaps, position and offsets, `overflow`, `borderWidth`, `aspectRatio`.
- **Appearance** (goes to NitroUI's `style` prop): `background`, `borderColor`, `opacity`, `cornerRadius`, `maskedCorners`, `cornerCurve`, translate/scale/rotate. On `View` also a gradient `background`, `boxShadow` and `androidBoxShadowRenderer`. On `Image` also `tintColor` and `filter`.
- **Text** (goes to the props of `Text`): `color`, `fontSize`, `fontWeight`, `font`, `textAlign`, `lineHeight`. These work on `Text` only.

A text property on a `View`, a gradient on a `Text` or a `boxShadow` on an `Image` is ignored with a development warning.
