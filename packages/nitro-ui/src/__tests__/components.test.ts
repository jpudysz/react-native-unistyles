// The components and hooks an app uses, in real React over NitroUI's real host code.
import { beforeEach, describe, expect, it } from 'bun:test'
import { createElement as h, Fragment, type ReactNode, useState } from 'react'

import {
    createUnistylesComponent,
    Display,
    Hide,
    Image,
    List,
    MaskedView,
    mq,
    ScopedTheme,
    ScrollView,
    ScrollViewContent,
    StyleSheet,
    Text,
    TextInput,
    UnistylesRuntime,
    type UnistylesMiniRuntime,
    useUnistyles,
    View,
} from '../index'
import {
    FakeController,
    fakeAppearance,
    View as NitroView,
    processColor,
    ViewControllerContext,
} from './react/fake-renderer'
import { layoutStats } from './react/preload'
import { findAll, mountApp, resetAll, settle } from './react/util'

const themes = {
    light: { bg: '#ffffff', fg: '#000000', gap: 8 },
    dark: { bg: '#000000', fg: '#ffffff', gap: 8 },
    sepia: { bg: '#f5f5dc', fg: '#a52a2a', gap: 8 },
}

type Theme = (typeof themes)['light']

const WHITE = processColor('#ffffff')
const BLACK = processColor('#000000')
const SEPIA = processColor('#f5f5dc')

const create = (source: object | ((theme: Theme, rt: any) => object)) => StyleSheet.create(source as never) as any
const setTheme = (name: keyof typeof themes) => UnistylesRuntime.setTheme(name as never)
const onScreen = (controller: FakeController, children: ReactNode) =>
    h(ViewControllerContext.Provider, { value: controller as never }, children)
const backgrounds = (controller: FakeController) =>
    findAll(controller.view, 'View').map((view) => view.state.background)

beforeEach(() => {
    resetAll()
    StyleSheet.configure({ themes, breakpoints: { xs: 0, md: 600 }, settings: { initialTheme: 'light' } } as never)
})

describe('the style prop', () => {
    it('takes styles, inline objects, arrays in arrays and whatever a condition leaves behind', async () => {
        const styles = create((theme: Theme) => ({
            box: { padding: theme.gap, background: theme.bg },
            wide: { padding: 20 },
        }))
        const controller = await mountApp(
            h(View, {
                style: [
                    styles.box,
                    [false, null, undefined, [styles.wide, { opacity: 0.5 }]],
                    0,
                    '',
                    { translateX: 4 },
                ] as never,
            }),
        )
        const [box] = findAll(controller.view, 'View')

        expect(box?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 20, 'NLPoint'])
        expect(box?.state).toMatchObject({ background: WHITE, opacity: 0.5, translation: [4, 0, 0] })
    })

    it('lets the layout prop win over the style, like in NitroUI', async () => {
        const styles = create({ box: { padding: 8, width: 100 } })
        const controller = await mountApp(h(View, { style: styles.box, layout: { padding: 2 } } as never))
        const [box] = findAll(controller.view, 'View')

        expect(box?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 2, 'NLPoint'])
        expect(box?.layoutValues.NLSetWidth).toEqual([100, 'NLPoint'])
    })

    it('follows a render that changes the style, the arguments of a dynamic function or an inline value', async () => {
        const styles = create((theme: Theme) => ({
            sized: (width: number) => ({ width, background: theme.bg }),
            a: { opacity: 0.25 },
            b: { opacity: 0.75 },
        }))
        let set: (step: number) => void = () => {}
        const App = () => {
            const [step, setStep] = useState(0)

            set = setStep

            return h(View, {
                style: [styles.sized(100 + step), step % 2 === 0 ? styles.a : styles.b, { translateX: step }],
            })
        }
        const controller = await mountApp(h(App))
        const [box] = findAll(controller.view, 'View')

        set(1)
        await settle()

        expect(box?.layoutValues.NLSetWidth).toEqual([101, 'NLPoint'])
        expect(box?.state).toMatchObject({ opacity: 0.75, translation: [1, 0, 0] })

        // a change without React in between, then a render again
        setTheme('dark')
        set(2)
        await settle()

        expect(box?.layoutValues.NLSetWidth).toEqual([102, 'NLPoint'])
        expect(box?.state).toMatchObject({ background: BLACK, opacity: 0.25, translation: [2, 0, 0] })
    })

    it('selects variants with useVariants, and keeps them through a theme change', async () => {
        const styles = create((theme: Theme) => ({
            badge: {
                background: theme.bg,
                variants: {
                    tone: { accent: { background: theme.fg }, default: { opacity: 0.5 } },
                    isBig: { true: { padding: 24 }, false: { padding: 8 } },
                },
                compoundVariants: [{ tone: 'accent', isBig: true, styles: { borderWidth: 2 } }],
            },
        }))
        let set: (variants: object) => void = () => {}
        const App = () => {
            const [variants, setVariants] = useState<object>({})

            set = setVariants

            return h(View, { style: styles.useVariants(variants).badge })
        }
        const controller = await mountApp(h(App))
        const [badge] = findAll(controller.view, 'View')

        expect(badge?.state).toMatchObject({ background: WHITE, opacity: 0.5 })

        set({ tone: 'accent', isBig: true })
        await settle()

        expect(badge?.state.background).toBe(BLACK)
        expect(badge?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 24, 'NLPoint'])
        expect(badge?.layoutValues['NLSetBorder:NLTop']).toEqual(['NLTop', 2])

        setTheme('dark')

        expect(badge?.state.background).toBe(WHITE)
    })
})

describe('Display and Hide', () => {
    it('follow the screen as it crosses the query', async () => {
        const controller = new FakeController()

        controller.view.frame = { x: 0, y: 0, width: 400, height: 800 }

        let renders = 0
        const Wide = () => {
            renders++

            return h(Text, null, 'wide')
        }

        await mountApp(
            h(
                Fragment,
                null,
                h(Display, { mq: mq.only.width('md' as never) }, h(Wide)),
                h(Hide, { mq: mq.only.width('md' as never) }, h(Text, null, 'narrow')),
            ),
            controller,
        )

        const texts = () => findAll(controller.view, 'Text').map((view) => view.state.text)

        expect(texts()).toEqual(['narrow'])

        controller.setSize(800, 400)
        await settle()
        expect(texts()).toEqual(['wide'])

        // wider, but on the same side of the query: nothing renders
        controller.setSize(900, 400)
        await settle()
        expect(renders).toBe(1)

        controller.setSize(400, 800)
        await settle()
        expect(texts()).toEqual(['narrow'])
    })
})

describe('breakpoints and orientation', () => {
    it('move the views when the screen is rotated, without rendering the app', async () => {
        const styles = create((_: Theme, rt: UnistylesMiniRuntime) => ({
            row: { flexDirection: { xs: 'column', md: 'row' }, gap: rt.isPortrait ? 4 : 16 },
            tile: { flex: { xs: 0, md: 1 } },
        }))
        const controller = new FakeController()

        controller.view.frame = { x: 0, y: 0, width: 400, height: 800 }

        let renders = 0
        const App = () => {
            renders++

            return h(View, { style: styles.row }, h(View, { style: styles.tile }), h(View, { style: styles.tile }))
        }

        await mountApp(h(App), controller)

        const [row, tile] = findAll(controller.view, 'View')

        expect(row?.layoutValues.NLSetFlexDirection).toEqual(['NLColumn'])
        expect(row?.layoutValues.NLSetRowGap).toEqual([4, 'NLPoint'])

        const solves = layoutStats.solves

        controller.setSize(800, 400)
        await settle()

        expect(row?.layoutValues.NLSetFlexDirection).toEqual(['NLRow'])
        expect(row?.layoutValues.NLSetRowGap).toEqual([16, 'NLPoint'])
        expect(tile?.layoutValues.NLSetFlexGrow).toEqual([1])
        // NitroUI lays the root out for its new size by itself, before Unistyles hears about the size.
        // The styles change after that, so they need a second pass, and never more.
        expect(layoutStats.solves - solves).toBe(2)
        expect(renders).toBe(1)
        expect(UnistylesRuntime.breakpoint).toBe('md' as never)
    })
})

describe('ScopedTheme', () => {
    it('nests: a name inside a name, and a reset inside both', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(View, { style: styles.box }),
                h(
                    ScopedTheme,
                    { name: 'dark' as never },
                    h(View, { style: styles.box }),
                    h(
                        ScopedTheme,
                        { name: 'sepia' as never },
                        h(View, { style: styles.box }),
                        h(ScopedTheme, { reset: true }, h(View, { style: styles.box })),
                    ),
                ),
            ),
        )

        expect(backgrounds(controller)).toEqual([WHITE, BLACK, SEPIA, WHITE])

        setTheme('sepia')

        // only the views that follow the app's theme changed
        expect(backgrounds(controller)).toEqual([SEPIA, BLACK, SEPIA, SEPIA])
    })

    it('changes the theme of its children when its name changes', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        let setName: (name: string) => void = () => {}
        let childRenders = 0
        const Child = () => {
            childRenders++

            return h(View, { style: styles.box })
        }
        const child = h(Child)
        const App = () => {
            const [name, set] = useState('dark')

            setName = set

            return h(ScopedTheme, { name: name as never }, child)
        }
        const controller = await mountApp(h(App))

        expect(backgrounds(controller)).toEqual([BLACK])

        setName('sepia')
        await settle()

        expect(backgrounds(controller)).toEqual([SEPIA])
        // the child element is the same, only the Unistyles component inside it rendered
        expect(childRenders).toBe(1)
    })

    it('inverts the color scheme, follows it, and stops when adaptive themes are turned off', async () => {
        resetAll()
        StyleSheet.configure({ themes, settings: { adaptiveThemes: true } } as never)

        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        let setInverted: (isInverted: boolean) => void = () => {}
        let childMounts = 0
        const Child = () => {
            useState(() => childMounts++)

            return h(View, { style: styles.box })
        }
        const App = () => {
            const [isInverted, set] = useState(true)

            setInverted = set

            return h(
                Fragment,
                null,
                h(View, { style: styles.box }),
                h(ScopedTheme, { invertedAdaptive: isInverted }, h(Child)),
            )
        }
        const controller = await mountApp(h(App))

        expect(backgrounds(controller)).toEqual([WHITE, BLACK])

        fakeAppearance.set('dark')
        await settle()
        expect(backgrounds(controller)).toEqual([BLACK, WHITE])

        setInverted(false)
        await settle()
        expect(backgrounds(controller)).toEqual([BLACK, BLACK])

        setInverted(true)
        await settle()
        expect(backgrounds(controller)).toEqual([BLACK, WHITE])

        UnistylesRuntime.setAdaptiveThemes(false)
        await settle()
        // nothing to invert any more: the app's theme
        expect(backgrounds(controller)).toEqual([BLACK, BLACK])
        // the children were never mounted again
        expect(childMounts).toBe(1)
    })
})

describe('useUnistyles', () => {
    it('renders for what the component read, on its own screen, and stops when it stops reading', async () => {
        const first = new FakeController()
        const second = new FakeController()
        const renders = { theme: 0, insets: 0, nothing: 0 }
        let readsTheme = true
        const ThemeReader = () => {
            const unistyles = useUnistyles() as { theme: Theme }

            renders.theme++

            return h(Text, null, readsTheme ? unistyles.theme.bg : 'no theme')
        }
        const InsetsReader = () => {
            const { rt } = useUnistyles()

            renders.insets++

            return h(Text, null, String(rt.insets.top))
        }
        const Idle = () => {
            useUnistyles()
            renders.nothing++

            return null
        }
        const root = await mountApp(
            h(
                Fragment,
                null,
                onScreen(first, h(Fragment, null, h(ThemeReader), h(InsetsReader), h(Idle))),
                onScreen(second, h(View)),
            ),
        )
        const texts = () => findAll(root.view, 'Text').map((view) => view.state.text)

        expect(renders).toEqual({ theme: 1, insets: 1, nothing: 1 })

        setTheme('dark')
        await settle()
        expect(texts()).toEqual(['#000000', '0'])
        expect(renders).toEqual({ theme: 2, insets: 1, nothing: 1 })

        // the insets of another screen
        second.setInsets({ top: 50 })
        await settle()
        expect(renders).toEqual({ theme: 2, insets: 1, nothing: 1 })

        first.setInsets({ top: 20 })
        await settle()
        expect(texts()).toEqual(['#000000', '20'])
        expect(renders).toEqual({ theme: 2, insets: 2, nothing: 1 })

        // the next render no longer reads the theme, so the one after it is not needed
        readsTheme = false
        setTheme('light')
        await settle()
        expect(renders.theme).toBe(3)

        setTheme('sepia')
        await settle()
        expect(renders.theme).toBe(3)
    })

    it('gives the theme and the name of a scoped theme', async () => {
        const seen: Array<string> = []
        const Reader = () => {
            const { theme, rt } = useUnistyles() as { theme: Theme; rt: { themeName: string } }

            seen.push(`${rt.themeName}:${theme.bg}`)

            return null
        }

        await mountApp(h(Fragment, null, h(Reader), h(ScopedTheme, { name: 'dark' as never }, h(Reader))))
        setTheme('sepia')
        await settle()

        // the scoped reader did not render again
        expect(seen).toEqual(['light:#ffffff', 'dark:#000000', 'sepia:#f5f5dc'])
    })
})

describe('components', () => {
    it('keep the defaults NitroUI gives ScrollView and TextInput next to a style', async () => {
        const styles = create((theme: Theme) => ({ padded: { padding: theme.gap } }))
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(
                    ScrollView as never,
                    { style: styles.padded },
                    h(ScrollViewContent as never, { style: styles.padded }),
                ),
                h(TextInput as never, { style: styles.padded }),
                h(TextInput as never, { style: styles.padded, multiline: true }),
                h(MaskedView as never, { style: styles.padded }),
            ),
        )
        const [scroll] = findAll(controller.view, 'ScrollView')
        const [content] = findAll(controller.view, 'ScrollViewContent')
        const [input, multiline] = findAll(controller.view, 'TextInput')
        const [masked] = findAll(controller.view, 'MaskedView')

        expect(scroll?.layoutValues.NLSetFlexGrow).toEqual([1])
        expect(scroll?.layoutValues.NLSetOverflow).toEqual(['NLOverflowScroll'])
        expect(input?.layoutValues.NLSetHeight).toEqual([44, 'NLPoint'])
        expect(multiline?.layoutValues.NLSetHeight).toEqual([120, 'NLPoint'])

        for (const view of [scroll, content, input, multiline, masked]) {
            expect(view?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 8, 'NLPoint'])
        }
    })

    it('update a List by rendering it, as it has no view to write to', async () => {
        const styles = create((theme: Theme) => ({ list: { background: theme.bg } }))
        let renders = 0
        const Counted = (props: object) => {
            renders++

            return h(NitroView as never, props)
        }
        const Custom = createUnistylesComponent(Counted as never, 'View', { ref: false }) as any
        const controller = await mountApp(
            h(Fragment, null, h(List as never, { style: styles.list }), h(Custom, { style: styles.list })),
        )
        const [list] = findAll(controller.view, 'List')
        const [custom] = findAll(controller.view, 'View')

        setTheme('dark')
        await settle()

        expect(list?.state.background).toBe(BLACK)
        expect(custom?.state.background).toBe(BLACK)
        expect(renders).toBe(2)
    })

    it('style an Image and keep typography props of Text over its style', async () => {
        const styles = create((theme: Theme) => ({
            icon: { tintColor: theme.fg, width: 24 },
            label: { color: theme.fg, fontSize: 20, lineHeight: 28 },
        }))
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(Image as never, { style: styles.icon }),
                h(Text, { style: styles.label, fontSize: 30 } as never, 'hi'),
            ),
        )
        const [icon] = findAll(controller.view, 'Image')
        const [label] = findAll(controller.view, 'Text')

        expect(icon?.state.tintColor).toBe(BLACK)
        expect(label?.state).toMatchObject({ color: BLACK, fontSize: 30, lineHeight: 28 })

        setTheme('dark')

        expect(icon?.state.tintColor).toBe(WHITE)
        expect(label?.state).toMatchObject({ color: WHITE, fontSize: 30, lineHeight: 28 })
    })
})
