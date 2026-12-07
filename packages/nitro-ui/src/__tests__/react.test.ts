// Hooks and components running in real React, over NitroUI's real host code and fake native views.
// See react/preload.ts for how that is set up.
import { beforeEach, describe, expect, it } from 'bun:test'
import { View as NitroView } from 'nitro-ui-renderer'
import {
    Activity,
    createElement as h,
    Fragment,
    type ReactNode,
    useInsertionEffect,
    useLayoutEffect,
    useState,
} from 'react'

import { state } from '../core/state'
import {
    createUnistylesComponent,
    Display,
    Hide,
    List,
    mq,
    ScopedTheme,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    UnistylesRuntime,
    useUnistyles,
    View,
    withUnistyles,
} from '../index'
import {
    FakeController,
    fakeAppearance,
    nativeStats,
    processColor,
    resetNativeStats,
    ViewControllerContext,
} from './react/fake-renderer'
import { layoutStats } from './react/preload'
import { findAll, mountApp, resetAll, settle } from './react/util'

const themes = {
    light: { bg: '#ffffff', fg: '#000000', gap: 8 },
    dark: { bg: '#000000', fg: '#ffffff', gap: 8 },
}

type Theme = (typeof themes)['light']

const WHITE = processColor('#ffffff')
const BLACK = processColor('#000000')

// these tests use themes that are not registered in the types
const create = (source: object | ((theme: Theme, rt: any) => object)) => StyleSheet.create(source as never) as any
const setTheme = (name: 'light' | 'dark') => UnistylesRuntime.setTheme(name as never)
const microtasks = () => Promise.resolve().then(() => Promise.resolve())

beforeEach(() => {
    resetAll()
    StyleSheet.configure({ themes, settings: { initialTheme: 'light' } } as never)
})

describe('theme change', () => {
    it('updates native views without rendering the component', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg, padding: theme.gap } }))
        let renders = 0
        const App = () => {
            renders++

            return h(View, { style: styles.box })
        }
        const controller = await mountApp(h(App))
        const [box] = findAll(controller.view, 'View')

        expect(box?.state.background).toBe(WHITE)

        setTheme('dark')

        expect(box?.state.background).toBe(BLACK)
        expect(renders).toBe(1)
    })

    it('reaches views that mount in the same commit as the change', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        const Restore = () => {
            // eg. the theme the user picked last time
            useLayoutEffect(() => setTheme('dark'), [])

            return h(View, { style: styles.box })
        }
        const App = () =>
            h(View, { style: styles.box }, h(Restore), h(View, { style: styles.box }), h(View, { style: styles.box }))
        const controller = await mountApp(h(App))

        expect(findAll(controller.view, 'View').map((view) => view.state.background)).toEqual([
            BLACK,
            BLACK,
            BLACK,
            BLACK,
        ])
    })

    it('reaches useUnistyles in a component that mounts in the same commit as the change', async () => {
        const seen: Array<unknown> = []
        const Reader = () => {
            const { rt } = useUnistyles()

            seen.push(rt.themeName)

            return null
        }
        const Restore = () => {
            useLayoutEffect(() => setTheme('dark'), [])

            return null
        }

        await mountApp(h(Fragment, null, h(Reader), h(Restore)))

        expect(seen.at(-1)).toBe('dark')
    })

    it('reaches views that were hidden by <Activity> during the change', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        let setMode: (mode: 'visible' | 'hidden') => void = () => {}
        const App = () => {
            const [mode, set] = useState<'visible' | 'hidden'>('visible')

            setMode = set

            return h(Activity, { mode, children: h(View, { style: styles.box }) })
        }
        const controller = await mountApp(h(App))
        const [box] = findAll(controller.view, 'View')

        setMode('hidden')
        await settle()
        setTheme('dark')
        setMode('visible')
        await settle()

        expect(box?.state.background).toBe(BLACK)
    })

    it('keeps updating the views that are left when one of them throws', async () => {
        const styles = create((theme: Theme) => ({
            box: { background: theme.bg },
            broken: { background: theme.bg === '#000000' ? 'not-a-color' : theme.bg },
        }))
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(View, { style: styles.box }),
                h(View, { style: styles.broken }),
                h(View, { style: styles.box }),
            ),
        )
        const [first, , last] = findAll(controller.view, 'View')

        expect(() => setTheme('dark')).toThrow()
        expect(first?.state.background).toBe(BLACK)
        expect(last?.state.background).toBe(BLACK)
    })
})

describe('rendering after an update that skipped React', () => {
    const run = async (inlineRef: boolean) => {
        // light: plain is white. dark: plain is black, inverted is white.
        const styles = create((theme: Theme) => ({
            plain: { background: theme.bg },
            inverted: { background: theme.fg },
        }))
        let setInverted: (value: boolean) => void = () => {}
        const stableRef = () => {}
        const App = () => {
            const [inverted, set] = useState(false)

            setInverted = set

            return h(View, { ref: inlineRef ? () => {} : stableRef, style: inverted ? styles.inverted : styles.plain })
        }
        const controller = await mountApp(h(App))
        const [box] = findAll(controller.view, 'View')

        // written directly: black, while React still remembers white
        setTheme('dark')
        // dark + inverted is white again, so React sees no change
        setInverted(true)
        await settle()

        return box?.state.background
    }

    it('writes what React skipped', async () => {
        expect(await run(false)).toBe(WHITE)
    })

    it('also when the component passes a new ref on every render', async () => {
        expect(await run(true)).toBe(WHITE)
    })
})

describe('layout changes', () => {
    it('lays the screen out in the same task as the change', async () => {
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap } }))
        const controller = await mountApp(h(View, { style: styles.box }))
        const [box] = findAll(controller.view, 'View')
        const solvesBefore = layoutStats.solves

        UnistylesRuntime.updateTheme('light' as never, ((theme: Theme) => ({ ...theme, gap: 16 })) as never)

        expect(box?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 16, 'NLPoint'])

        await microtasks()

        expect(layoutStats.solves).toBe(solvesBefore + 1)
    })

    it('lays out views that mount out of date, and the changes after them', async () => {
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap } }))
        let show: () => void = () => {}
        // like a sibling that restores a saved theme: its layout effect runs before the views mount
        const Restore = () => {
            useLayoutEffect(() => {
                UnistylesRuntime.updateTheme('light' as never, ((theme: Theme) => ({ ...theme, gap: 16 })) as never)
            }, [])

            return null
        }
        const App = () => {
            const [shown, set] = useState(false)

            show = () => set(true)

            return shown
                ? h(Fragment, null, h(Restore), h(View, { style: styles.box }), h(View, { style: styles.box }))
                : null
        }
        const controller = await mountApp(h(App))
        const solvesBefore = layoutStats.solves

        show()
        await settle()

        const boxes = findAll(controller.view, 'View')

        expect(boxes.map((box) => box.layoutValues['NLSetPadding:NLTop'])).toEqual([
            ['NLTop', 16, 'NLPoint'],
            ['NLTop', 16, 'NLPoint'],
        ])
        // the commit that mounted them, and the one their anchor asked for
        expect(layoutStats.solves).toBe(solvesBefore + 2)

        UnistylesRuntime.updateTheme('light' as never, ((theme: Theme) => ({ ...theme, gap: 24 })) as never)
        await microtasks()

        expect(boxes[0]?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 24, 'NLPoint'])
        expect(layoutStats.solves).toBe(solvesBefore + 3)
    })

    it('keeps the defaults of TextInput when a style stops setting the height', async () => {
        const styles = create((theme: Theme) => ({ input: theme.bg === '#ffffff' ? { height: 80 } : {} }))
        const controller = await mountApp(h(TextInput, { style: styles.input }))
        const [input] = findAll(controller.view, 'TextInput')

        expect(input?.layoutValues.NLSetHeight).toEqual([80, 'NLPoint'])

        setTheme('dark')

        expect(input?.layoutValues.NLSetHeight).toEqual([44, 'NLPoint'])
    })

    it('keeps the defaults of ScrollView', async () => {
        const styles = create((theme: Theme) => ({ scroll: theme.bg === '#ffffff' ? { flex: 2 } : {} }))
        const controller = await mountApp(h(ScrollView, { style: styles.scroll }))
        const [scroll] = findAll(controller.view, 'ScrollView')

        setTheme('dark')

        expect(scroll?.layoutValues.NLSetFlexGrow).toEqual([1])
    })
})

describe('screens', () => {
    const onScreen = (controller: FakeController, children: ReactNode) =>
        h(ViewControllerContext.Provider, { value: controller as never }, children)

    it('gives a dynamic function the insets of the screen it is used on', async () => {
        const styles = create((_: Theme, rt: any) => ({
            header: (extra: number) => ({ paddingTop: rt.insets.top + extra }),
        }))
        const first = new FakeController()
        const second = new FakeController()

        first.view.safeAreaInsets = { top: 20, right: 0, bottom: 0, left: 0 }
        second.view.safeAreaInsets = { top: 44, right: 0, bottom: 0, left: 0 }

        const root = await mountApp(
            h(
                Fragment,
                null,
                onScreen(first, h(View, { style: styles.header(8) })),
                onScreen(second, h(View, { style: styles.header(8) })),
            ),
        )
        const [onFirst, onSecond] = findAll(root.view, 'View')

        expect(onFirst?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 28, 'NLPoint'])
        expect(onSecond?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 52, 'NLPoint'])

        second.setInsets({ top: 50 })

        expect(onFirst?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 28, 'NLPoint'])
        expect(onSecond?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 58, 'NLPoint'])
    })

    it('keeps the screen size when the last component of a screen is swapped while a smaller screen is open', async () => {
        StyleSheet.configure({ breakpoints: { xs: 0, md: 600 } } as never)

        const styles = create({ box: { width: 10 } })
        const main = new FakeController()
        const sheet = new FakeController()

        main.view.frame = { x: 0, y: 0, width: 800, height: 600 }
        sheet.view.frame = { x: 0, y: 0, width: 350, height: 400 }

        let swap: () => void = () => {}
        const Main = () => {
            const [swapped, set] = useState(false)

            swap = () => set(true)

            return swapped ? h(Text, { key: 'b', style: styles.box }, 'b') : h(View, { key: 'a', style: styles.box })
        }

        await mountApp(h(Fragment, null, h(Main), onScreen(sheet, h(View, { style: styles.box }))), main)

        expect(state.screen.width).toBe(800)

        swap()
        await settle()

        expect(state.screen.width).toBe(800)
        expect(UnistylesRuntime.breakpoint).toBe('md' as never)
    })

    it('stops listening to a screen when its last component unmounts', async () => {
        const styles = create({ box: { width: 10 } })
        let unmount: () => void = () => {}
        const App = () => {
            const [mounted, set] = useState(true)

            unmount = () => set(false)

            return mounted ? h(View, { style: styles.box }) : null
        }
        const controller = await mountApp(h(App))
        // NitroUI itself listens to the size of the root
        const before = controller.listenerCount

        unmount()
        await settle()

        expect(controller.listenerCount).toBeLessThan(before)
        expect(state.controllers.size).toBe(0)
    })
})

describe('keyboard', () => {
    it('touches only the views whose style reads the keyboard', async () => {
        const styles = create((theme: Theme, rt: any) => ({
            card: {
                background: { type: 'linear-gradient', colors: [theme.bg, theme.fg] },
                boxShadow: [{ offsetX: 0, offsetY: 2, color: theme.fg }],
            },
            footer: { paddingBottom: rt.insets.ime },
            list: { background: theme.bg },
        }))
        let listRenders = 0
        const Row = (props: { style: unknown }) => {
            listRenders++

            return h(List as never, props)
        }
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(View, { style: styles.card }),
                h(View, { style: styles.card }),
                h(View, { style: styles.footer }),
                h(Row, { style: styles.list }),
            ),
        )

        listRenders = 0
        resetNativeStats()

        for (let frame = 1; frame <= 10; frame++) {
            controller.setKeyboardInset(frame * 30)
        }

        await settle()

        const footer = findAll(controller.view, 'View')[2]

        expect(footer?.layoutValues['NLSetPadding:NLBottom']).toEqual(['NLBottom', 300, 'NLPoint'])
        expect(nativeStats.byName.setBackgroundGradient ?? 0).toBe(0)
        expect(nativeStats.byName.setBoxShadows ?? 0).toBe(0)
        expect(listRenders).toBe(0)
    })
})

describe('Display and Hide', () => {
    it('know the screen when they are the first Unistyles components', async () => {
        const controller = new FakeController()

        controller.view.frame = { x: 0, y: 0, width: 1024, height: 768 }

        const App = () =>
            h(
                Fragment,
                null,
                h(Display, { mq: mq.only.width(600) }, h(Text, null, 'tablet')),
                h(Hide, { mq: mq.only.width(600) }, h(Text, null, 'phone')),
            )

        await mountApp(h(App), controller)

        expect(findAll(controller.view, 'Text').map((view) => view.state.text)).toEqual(['tablet'])
    })
})

describe('ScopedTheme', () => {
    it('inverts the real color scheme when the platform reports it late', async () => {
        resetAll()
        // iOS: the scheme can't be read at import time, only once the first window exists
        fakeAppearance.setThrows(true)
        fakeAppearance.set('dark')
        StyleSheet.configure({ themes, settings: { adaptiveThemes: true } } as never)
        fakeAppearance.setThrows(false)

        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(ScopedTheme, { invertedAdaptive: true }, h(View, { style: styles.box })),
                h(View, { style: styles.box }),
            ),
        )
        const [inverted, plain] = findAll(controller.view, 'View')

        expect(plain?.state.background).toBe(BLACK)
        expect(inverted?.state.background).toBe(WHITE)
    })

    it('leaves the enclosing scope alone when it is switched off', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        const controller = await mountApp(
            h(
                ScopedTheme,
                { name: 'dark' as never },
                h(ScopedTheme, { reset: false }, h(View, { style: styles.box })),
                h(ScopedTheme, { reset: true }, h(View, { style: styles.box })),
            ),
        )
        const [kept, reset] = findAll(controller.view, 'View')

        expect(kept?.state.background).toBe(BLACK)
        expect(reset?.state.background).toBe(WHITE)
    })
})

describe('a style with a getter', () => {
    it('reads the theme of the place it is used in, and follows it', async () => {
        const styles = create((theme: Theme) => ({
            box: {
                get background() {
                    return theme.bg
                },
            },
        }))
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(View, { style: styles.box }),
                h(ScopedTheme, { name: 'dark' } as never, h(View, { style: styles.box })),
            ),
        )
        const [plain, scoped] = findAll(controller.view, 'View')

        expect([plain?.state.background, scoped?.state.background]).toEqual([WHITE, BLACK])

        setTheme('dark')
        await settle()

        expect([plain?.state.background, scoped?.state.background]).toEqual([BLACK, BLACK])
    })
})

describe('the ref of a wrapped component', () => {
    it('is called once React is done with the views of the commit', async () => {
        // set by an insertion effect that comes after the component in the tree: true once all of them ran
        let viewsDone = false
        const calls: Array<{ view: unknown; viewsDone: boolean }> = []
        const firstRef = (view: unknown) => void calls.push({ view, viewsDone })
        const secondRef = (view: unknown) => void calls.push({ view, viewsDone })
        let swap: () => void = () => {}
        const Later = () => {
            useInsertionEffect(() => {
                viewsDone = true
            })

            return null
        }
        const App = () => {
            const [swapped, set] = useState(false)

            swap = () => set(true)

            return h(Fragment, null, h(ScrollView, { ref: swapped ? secondRef : firstRef }), h(Later))
        }

        await mountApp(h(App))
        calls.length = 0
        viewsDone = false
        swap()
        await settle()

        expect(calls.map((call) => call.viewsDone)).toEqual([true, true])
        expect(calls[0]?.view).toBeNull()
        expect(calls[1]?.view).not.toBeNull()
    })

    it('gives a new view only to the new ref, when one commit changes both', async () => {
        const Inner = (props: { swapped: boolean; ref?: unknown }) =>
            h(NitroView, { key: props.swapped ? 'b' : 'a', ref: props.ref } as never)
        const Wrapped = createUnistylesComponent(Inner as never) as any
        const calls: Array<[string, unknown]> = []
        const firstRef = (view: unknown) => void calls.push(['first', view])
        const secondRef = (view: unknown) => void calls.push(['second', view])
        let swap: () => void = () => {}
        const App = () => {
            const [swapped, set] = useState(false)

            swap = () => set(true)

            return h(Wrapped, { swapped, ref: swapped ? secondRef : firstRef })
        }

        await mountApp(h(App))
        calls.length = 0
        swap()
        await settle()

        expect(calls.map(([name, view]) => [name, view === null])).toEqual([
            ['first', true],
            ['second', false],
        ])
    })
})

describe('withUnistyles', () => {
    it('passes the ref on', async () => {
        let received: unknown
        const Inner = (props: { ref?: unknown }) => {
            received = props.ref

            return null
        }
        const Wrapped = withUnistyles(Inner as never) as any
        const ref = { current: null }

        await mountApp(h(Wrapped, { ref }))

        expect(received).toBe(ref)
    })

    it('reads the theme only when the mappings use it', async () => {
        let renders = 0
        const Inner = (_: { size?: number }) => {
            renders++

            return null
        }
        const Wrapped = withUnistyles(
            Inner as never,
            ((_: Theme, rt: any) => ({ size: rt.screen.width })) as never,
        ) as any

        await mountApp(h(Wrapped))
        renders = 0
        setTheme('dark')
        await settle()

        expect(renders).toBe(0)
    })
})

describe('StyleSheet without themes', () => {
    it('works when it only reads the runtime', async () => {
        resetAll()
        StyleSheet.configure({ breakpoints: { xs: 0, md: 600 } } as never)

        const styles = create((_: Theme, rt: any) => ({ screen: { paddingTop: rt.insets.top + 4 } }))
        const controller = await mountApp(h(View, { style: styles.screen }))
        const [screen] = findAll(controller.view, 'View')

        expect(screen?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 4, 'NLPoint'])
    })
})

describe('renders', () => {
    it('renders every component once at mount, and after a change only the ones that need it', async () => {
        const styles = create((theme: Theme, rt: any) => ({ box: { background: theme.bg, paddingTop: rt.insets.top } }))
        const renders = { withoutView: 0, reader: 0, scoped: 0 }
        const Inner = (_: object) => {
            renders.withoutView++

            return null
        }
        const WithoutView = createUnistylesComponent(Inner as never, 'Other', { ref: false }) as any
        const Reader = () => {
            const { theme, rt } = useUnistyles()

            renders.reader++

            return h(View, { style: { width: (theme as Theme).gap + rt.screen.width } })
        }
        const Scoped = () => {
            renders.scoped++

            return h(ScopedTheme, { invertedAdaptive: true }, h(View, { style: styles.box }))
        }
        const controller = new FakeController()

        controller.view.safeAreaInsets = { top: 20, right: 0, bottom: 0, left: 0 }
        await mountApp(
            h(
                Fragment,
                null,
                h(WithoutView, { style: styles.box }),
                h(Reader),
                h(Scoped),
                h(View, { style: styles.box }),
            ),
            controller,
        )

        expect(renders).toEqual({ withoutView: 1, reader: 1, scoped: 1 })

        setTheme('dark')
        await settle()

        // the component that has no view to write to, and the one that read the theme
        expect(renders).toEqual({ withoutView: 2, reader: 2, scoped: 1 })
    })
})
