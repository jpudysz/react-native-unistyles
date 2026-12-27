import '../unistyles'

import { createRef, type RefObject, useLayoutEffect, useState } from 'react'
import { beforeEach, describe, expect, it, render, waitFor } from 'nitro-ui-harness'
import { Platform } from 'nitro-ui-core'
import {
  Appearance,
  Image as NitroImage,
  loadSymbolImage,
  processColor,
  TapGestureRecognizer,
  Text as NitroText,
  useViewSize,
  View as NitroView,
  type ViewRef,
} from 'nitro-ui-renderer'
import type { ImageView, Label } from 'nitro-ui-renderer/hybrids'
import {
  Display,
  Hide,
  Image,
  mq,
  ScopedTheme,
  StyleSheet,
  Text,
  TextInput,
  UnistylesRuntime,
  useUnistyles,
  View,
  withUnistyles,
} from 'unistyles'
import { breakpoints, darkTheme, lightTheme } from '../unistyles'

// These tests run inside the app and read the state of real native views.

const styles = StyleSheet.create((theme) => ({
  box: {
    width: 120,
    height: 60,
    padding: theme.gap(1),
    background: theme.colors.card,
    cornerRadius: theme.radius,
  },
  inner: {
    flex: 1,
    background: theme.colors.accent,
  },
  label: {
    fontSize: 17,
    color: theme.colors.text,
  },
  card: {
    background: theme.colors.card,
  },
  onAccent: {
    background: theme.colors.onAccent,
  },
  // sets a height in the light theme only
  input: theme.colors.card === '#ffffff' ? { width: 200, height: 80 } : { width: 200 },
}))

// takes no theme, so it also works before any theme is registered
const runtimeStyles = StyleSheet.create((_, rt) => ({
  wide: {
    width: rt.screen.width > 0 ? 50 : 10,
    height: 10 + rt.insets.ime,
  },
}))

type Frame = ReturnType<ViewRef['getFrame']>
type NativeRef = RefObject<ViewRef | null>

// Android snaps frames to whole pixels, so a size can be a fraction of a point off (60 becomes 60.19)
const frameOf = (ref: NativeRef): Frame | undefined => {
  const frame = ref.current?.getFrame()

  return frame && { x: Math.round(frame.x), y: Math.round(frame.y), width: Math.round(frame.width), height: Math.round(frame.height) }
}

const view = createRef<ViewRef>()
const inner = createRef<ViewRef>()
const label = createRef<Label>()
let renders = 0

function Box() {
  renders++

  return (
    <View ref={view} style={styles.box}>
      <View ref={inner} style={styles.inner} />
    </View>
  )
}

beforeEach(() => {
  renders = 0
  UnistylesRuntime.setAdaptiveThemes(false)
  UnistylesRuntime.setTheme('light')
})

describe('StyleSheet', () => {
  it('splits a style into NitroUI layout and style', async () => {
    await render(<Box />)

    expect(view.current?.backgroundColor).toBe(processColor(lightTheme.colors.card))
    expect(view.current?.cornerRadius).toBe(lightTheme.radius)
    expect(frameOf(view)).toEqual(expect.objectContaining({ width: 120, height: 60 }))
    expect(frameOf(inner)).toEqual({ x: 8, y: 8, width: 104, height: 44 })
  })

  it('styles text through the props of Text', async () => {
    await render(<Text ref={label} style={styles.label}>Hello</Text>)

    expect(label.current?.fontSize).toBe(17)
    expect(label.current?.color).toBe(processColor(lightTheme.colors.text))
  })
})

describe('theme change', () => {
  it('repaints native views without rendering the component', async () => {
    await render(<Box />)
    expect(renders).toBe(1)

    UnistylesRuntime.setTheme('dark')

    // synchronous: no React render, no waiting
    expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.card))
    expect(inner.current?.backgroundColor).toBe(processColor(darkTheme.colors.accent))
    expect(renders).toBe(1)
  })

  it('updates text color without rendering', async () => {
    await render(<Text ref={label} style={styles.label}>Hello</Text>)

    UnistylesRuntime.setTheme('dark')

    expect(label.current?.color).toBe(processColor(darkTheme.colors.text))
  })

  it('lays the views out again when a theme changes sizes', async () => {
    await render(<Box />)

    UnistylesRuntime.updateTheme('light', (theme) => ({ ...theme, gap: (value: number) => value * 16 }))

    await waitFor(() => expect(frameOf(inner)).toEqual({ x: 16, y: 16, width: 88, height: 28 }))

    UnistylesRuntime.updateTheme('light', () => lightTheme)

    await waitFor(() => expect(frameOf(inner)).toEqual({ x: 8, y: 8, width: 104, height: 44 }))
  })

  it('leaves a scoped theme alone', async () => {
    await render(
      <ScopedTheme name="dark">
        <Box />
      </ScopedTheme>,
    )

    expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.card))

    UnistylesRuntime.setTheme('dark')
    UnistylesRuntime.setTheme('light')

    expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.card))
  })
})

describe('rendering after an update that skipped React', () => {
  let setUseOnAccent: (value: boolean) => void = () => {}
  let inlineRef = false

  function Switching() {
    const [useOnAccent, set] = useState(false)

    setUseOnAccent = set

    return (
      <View
        // a new function on every render, like most refs written inline
        ref={inlineRef ? (current: ViewRef | null) => void (view.current = current) : view}
        style={useOnAccent ? styles.onAccent : styles.card}
      />
    )
  }

  const expectSkippedValueWritten = async () => {
    // React renders the light card: #ffffff
    await render(<Switching />)
    expect(view.current?.backgroundColor).toBe(processColor('#ffffff'))

    // the dark card is written to the view directly, React still remembers #ffffff
    UnistylesRuntime.setTheme('dark')
    expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.card))

    // React is now asked for a style that is #ffffff in the dark theme: from its side nothing changed
    UnistylesRuntime.updateTheme('dark', (theme) => ({ ...theme, colors: { ...theme.colors, onAccent: '#ffffff' } }))
    setUseOnAccent(true)

    await waitFor(() => expect(view.current?.backgroundColor).toBe(processColor('#ffffff')))

    UnistylesRuntime.updateTheme('dark', () => darkTheme)
  }

  beforeEach(() => {
    inlineRef = false
  })

  it('also when the component passes a new ref on every render', async () => {
    inlineRef = true
    await expectSkippedValueWritten()
  })

  it('writes a value React would skip because it equals what React rendered before', async () => {
    await expectSkippedValueWritten()
  })
})

describe('a change in the same commit as a mount', () => {
  function Restore() {
    // eg. the theme the user picked last time
    useLayoutEffect(() => UnistylesRuntime.setTheme('dark'), [])

    return <View ref={inner} style={styles.card} />
  }

  it('reaches every view of that commit', async () => {
    await render(
      <View ref={view} style={styles.card}>
        <Restore />
        <Text ref={label} style={styles.label}>
          Hello
        </Text>
      </View>,
    )

    expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.card))
    expect(inner.current?.backgroundColor).toBe(processColor(darkTheme.colors.card))
    expect(label.current?.color).toBe(processColor(darkTheme.colors.text))
  })
})

describe('components', () => {
  it('keeps the default height of TextInput when a style stops setting it', async () => {
    const input = createRef<ViewRef>()

    await render(<TextInput ref={input as never} style={styles.input} />)
    expect(frameOf(input)).toEqual(expect.objectContaining({ width: 200, height: 80 }))

    UnistylesRuntime.setTheme('dark')

    await waitFor(() => expect(frameOf(input)).toEqual(expect.objectContaining({ width: 200, height: 44 })))
  })

  it('runs a StyleSheet that only takes the runtime', async () => {
    await render(<View ref={view} style={runtimeStyles.wide} />)

    expect(frameOf(view)).toEqual(expect.objectContaining({ width: 50, height: 10 }))
  })

  it('shows and hides by the real screen size on the first render', async () => {
    await render(
      <View>
        <Display mq={mq.only.width(1)}>
          <View ref={view} style={styles.card} />
        </Display>
        <Hide mq={mq.only.width(1)}>
          <View ref={inner} style={styles.card} />
        </Hide>
      </View>,
    )

    expect(view.current).not.toBeNull()
    expect(inner.current).toBeNull()
  })

  it('wraps a NitroUI component with withUnistyles: ref, mapped style and theme', async () => {
    const Themed = withUnistyles(NitroView, (theme) => ({ style: { opacity: theme.radius === 16 ? 0.5 : 1 } }))

    await render(<Themed ref={view} style={styles.card} />)

    expect(view.current?.opacity).toBe(0.5)
    expect(view.current?.backgroundColor).toBe(processColor(lightTheme.colors.card))

    UnistylesRuntime.setTheme('dark')

    // updated by rendering, withUnistyles does not write to the view of a component it does not know
    await waitFor(() => expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.card)))
  })

  it('keeps text styles when withUnistyles wraps NitroUI\'s Text', async () => {
    const ThemedLabel = withUnistyles(NitroText)

    await render(
      <ThemedLabel ref={label} style={styles.label}>
        Hello
      </ThemedLabel>,
    )

    expect(label.current?.fontSize).toBe(17)
    expect(label.current?.color).toBe(processColor(lightTheme.colors.text))
  })

  it('renders a component that reads the theme with useUnistyles when the theme changes', async () => {
    function Reader() {
      const { theme } = useUnistyles()

      return <View ref={view} style={{ background: theme.colors.accent }} />
    }

    await render(<Reader />)
    expect(view.current?.backgroundColor).toBe(processColor(lightTheme.colors.accent))

    UnistylesRuntime.setTheme('dark')

    await waitFor(() => expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.accent)))
  })

  it('uses the default option of a variant, and nothing for an option the style does not have', async () => {
    const variantStyles = StyleSheet.create({
      box: {
        width: 10,
        height: 10,
        variants: { size: { big: { width: 80 }, default: { width: 40 } } },
      },
    })

    function Sized({ size }: { size?: 'big' | 'huge' }) {
      return <View ref={view} style={variantStyles.useVariants({ size: size as 'big' }).box} />
    }

    await render(<Sized />)
    expect(frameOf(view)).toEqual(expect.objectContaining({ width: 40 }))

    await render(<Sized size="big" />)
    expect(frameOf(view)).toEqual(expect.objectContaining({ width: 80 }))

    await render(<Sized size="huge" />)
    expect(frameOf(view)).toEqual(expect.objectContaining({ width: 10 }))
  })
})

// What Unistyles writes to a native view directly has to be what NitroUI itself writes when React
// renders its own View with the same values. Both views are read back from the native side.
describe('a direct write leaves a native view as NitroUI would', () => {
  type Values = Record<string, unknown>

  const cases: Array<[string, Values, Values]> = [
    ['colors and opacity', { background: '#ff0000', opacity: 1 }, { background: '#0000ff', opacity: 0.5 }],
    ['a color and a border that go away', { background: '#ff0000', borderWidth: 2, borderColor: '#00ff00', opacity: 0.5 }, { width: 10 }],
    ['corners', { cornerRadius: 4 }, { cornerRadius: 12, cornerCurve: 'continuous', maskedCorners: ['topLeft', 'topRight'] }],
    ['corners that go away', { cornerRadius: 12, cornerCurve: 'continuous', maskedCorners: ['topLeft'] }, { opacity: 1 }],
    ['a transform, one part at a time', { translateX: 10 }, { translateX: 10, translateY: 20, scale: 2, rotate: 45 }],
    ['a transform that goes away', { translateX: 10, translateY: 20, scaleX: 2, rotate: 45 }, { translateY: 5 }],
    ['padding from a shorthand to edges', { width: 100, height: 100, padding: 10 }, { width: 100, height: 100, paddingTop: 4, paddingLeft: 20 }],
    ['sizes and margins', { width: 100, height: 50, margin: 8 }, { width: '50%', height: 80, marginLeft: 16, marginTop: 2 }],
    ['flex and gap', { width: 200, height: 100, flexDirection: 'row', gap: 4 }, { width: 200, height: 100, flexDirection: 'column', gap: 12, alignItems: 'center' }],
  ]

  const direct = createRef<ViewRef>()
  const reference = createRef<ViewRef>()
  const directChild = createRef<ViewRef>()
  const referenceChild = createRef<ViewRef>()

  const read = (ref: NativeRef, child: NativeRef) => {
    const native = ref.current

    return (
      native && {
        backgroundColor: native.backgroundColor,
        opacity: native.opacity,
        borderColor: native.borderColor,
        cornerRadius: native.cornerRadius,
        cornerCurve: native.cornerCurve,
        maskedCorners: [...native.maskedCorners].sort(),
        translation: native.translation,
        scale: native.scale,
        rotation: native.rotation,
        // the position differs, the two views are siblings
        size: { width: frameOf(ref)?.width, height: frameOf(ref)?.height },
        child: frameOf(child),
      }
    )
  }

  // the same split Unistyles makes: NitroUI takes layout and appearance in two props
  const LAYOUT = new Set([
    'width',
    'height',
    'padding',
    'paddingTop',
    'paddingLeft',
    'margin',
    'marginLeft',
    'marginTop',
    'flexDirection',
    'gap',
    'alignItems',
    'borderWidth',
  ])

  const split = (values: Values) => {
    const layout: Record<string, unknown> = {}
    const style: Record<string, unknown> = {}

    for (const key in values) {
      ;(LAYOUT.has(key) ? layout : style)[key] = values[key]
    }

    return { layout, style }
  }

  for (const [name, before, after] of cases) {
    it(name, async () => {
      const sheet = StyleSheet.create((theme) => ({ box: (theme.colors.card === '#ffffff' ? before : after) as {} }))
      let setIsDark: (isDark: boolean) => void = () => {}
      let directRenders = 0

      function Direct() {
        directRenders++

        return (
          <View ref={direct} style={sheet.box}>
            <View ref={directChild} style={{ width: 10, height: 10 }} />
          </View>
        )
      }

      function Reference() {
        const [isDark, set] = useState(false)

        setIsDark = set

        return (
          <NitroView ref={reference} {...(split(isDark ? after : before) as {})}>
            <NitroView ref={referenceChild} layout={{ width: 10, height: 10 }} />
          </NitroView>
        )
      }

      await render(
        <View style={{ width: 300, height: 600 }}>
          <Direct />
          <Reference />
        </View>,
      )
      const initial = read(reference, referenceChild)

      expect(read(direct, directChild)).toEqual(initial)

      UnistylesRuntime.setTheme('dark')
      setIsDark(true)
      // React has rendered NitroUI's view, and the layout has run, when what is read from it changes
      await waitFor(() => expect(read(reference, referenceChild)).not.toEqual(initial))

      const changed = read(reference, referenceChild)

      expect(read(direct, directChild)).toEqual(changed)

      UnistylesRuntime.setTheme('light')
      setIsDark(false)
      await waitFor(() => expect(read(reference, referenceChild)).not.toEqual(changed))

      // Not compared with `initial`: NitroUI itself does not always return to it. A new view on iOS
      // has a continuous corner curve, and NitroUI resets the curve to circular.
      expect(read(direct, directChild)).toEqual(read(reference, referenceChild))
      expect(directRenders).toBe(1)
    })
  }
})

describe('props that behave like in NitroUI', () => {
  it('lets isUserInteractionEnabled win over the gestures of a Text', async () => {
    const tappable = createRef<Label>()
    const disabled = createRef<Label>()
    const gestures = [new TapGestureRecognizer()]

    await render(
      <View>
        <Text ref={tappable} gestureRecognizers={gestures}>On</Text>
        <Text ref={disabled} gestureRecognizers={gestures} isUserInteractionEnabled={false}>Off</Text>
      </View>,
    )

    expect(tappable.current?.isUserInteractionEnabled).toBe(true)
    expect(disabled.current?.isUserInteractionEnabled).toBe(false)
  })

  if (Platform.OS === 'ios') {
    it('shows an SF Symbol', async () => {
      const image = createRef<ImageView>()

      await render(<Image ref={image} image={{ sfSymbol: 'star.fill' }} style={{ width: 24, height: 24 }} />)

      expect(image.current?.image).toBe(loadSymbolImage({ sfSymbol: 'star.fill' }))
    })

    for (const [name, Kind] of [["NitroUI's", NitroImage], ["Unistyles'", Image]] as const) {
      it(`frees ${name} image view when it is deleted`, async () => {
        const image = createRef<ImageView>()
        const screen = await render(<Kind ref={image} image={{ sfSymbol: 'star.fill' }} />)
        const native = image.current

        expect(native?.getFrame()).toBeDefined()
        await screen.unmount()

        // a disposed view can't be used any more
        await waitFor(() => expect(() => native?.getFrame()).toThrow())
      })
    }
  }
})

describe('styles that follow the size of a container', () => {
  const sized = StyleSheet.create((theme) => ({
    box: (container: number) => ({
      width: container >= 200 ? 100 : 40,
      height: 10,
      background: theme.colors.card,
    }),
  }))

  function Panel({ width }: { width: number }) {
    const { ref, size } = useViewSize()

    return (
      <View ref={ref} style={{ width }}>
        <View ref={inner} style={sized.box(size?.width ?? 0)} />
      </View>
    )
  }

  it("work with NitroUI's useViewSize and a dynamic function", async () => {
    const screen = await render(<Panel width={240} />)

    await waitFor(() => expect(frameOf(inner)).toEqual(expect.objectContaining({ width: 100 })))

    await screen.rerender(<Panel width={120} />)
    await waitFor(() => expect(frameOf(inner)).toEqual(expect.objectContaining({ width: 40 })))

    UnistylesRuntime.setTheme('dark')
    expect(inner.current?.backgroundColor).toBe(processColor(darkTheme.colors.card))
  })
})

describe('the real screen', () => {
  it('has a size, a breakpoint that fits it, and insets', async () => {
    await render(<View ref={view} style={styles.card} />)

    const { width, height } = UnistylesRuntime.screen
    const expected = width >= breakpoints.lg ? 'lg' : width >= breakpoints.md ? 'md' : 'xs'

    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
    expect(UnistylesRuntime.breakpoint).toBe(expected)
    expect(UnistylesRuntime.isPortrait).toBe(height >= width)
    expect(UnistylesRuntime.insets.top).toBeGreaterThanOrEqual(0)
    expect(UnistylesRuntime.insets.bottom).toBeGreaterThanOrEqual(0)
    expect(UnistylesRuntime.insets.ime).toBe(0)
  })

  it('resolves values per breakpoint, per orientation and by media query for it', async () => {
    const { width, height } = UnistylesRuntime.screen
    const responsive = StyleSheet.create((_, rt) => ({
      box: {
        width: { xs: 10, md: 20, lg: 30 },
        height: rt.isPortrait ? 40 : 50,
        opacity: { xs: 0.25, [mq.only.width(1)]: 0.75 },
        translateX: rt.insets.top,
      },
    }))

    await render(<View ref={view} style={responsive.box} />)

    expect(frameOf(view)).toEqual(
      expect.objectContaining({
        width: width >= breakpoints.lg ? 30 : width >= breakpoints.md ? 20 : 10,
        height: height >= width ? 40 : 50,
      }),
    )
    expect(view.current?.opacity).toBe(0.75)
    expect(view.current?.translation.x).toBe(UnistylesRuntime.insets.top)
  })
})

describe('adaptive themes', () => {
  it('follow the color scheme of the device, and a scoped theme can invert it', async () => {
    const inverted = createRef<ViewRef>()

    UnistylesRuntime.setAdaptiveThemes(true)

    try {
      Appearance.setColorScheme('dark')
      await render(
        <View>
          <View ref={view} style={styles.card} />
          <ScopedTheme invertedAdaptive>
            <View ref={inverted} style={styles.card} />
          </ScopedTheme>
        </View>,
      )

      await waitFor(() => expect(UnistylesRuntime.themeName).toBe('dark'))
      await waitFor(() => expect(view.current?.backgroundColor).toBe(processColor(darkTheme.colors.card)))
      await waitFor(() => expect(inverted.current?.backgroundColor).toBe(processColor(lightTheme.colors.card)))

      Appearance.setColorScheme('light')

      await waitFor(() => expect(UnistylesRuntime.themeName).toBe('light'))
      await waitFor(() => expect(view.current?.backgroundColor).toBe(processColor(lightTheme.colors.card)))
      await waitFor(() => expect(inverted.current?.backgroundColor).toBe(processColor(darkTheme.colors.card)))
    } finally {
      // back to what the device says
      Appearance.setColorScheme('auto')
      UnistylesRuntime.setAdaptiveThemes(false)
    }
  })
})
