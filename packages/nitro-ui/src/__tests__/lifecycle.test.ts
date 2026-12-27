// Screens, refs, hooks and wrapped components over time: mounting late, hiding, revealing, unmounting.
// Real React over NitroUI's real host code, see react/preload.ts.
import { beforeEach, describe, expect, it, spyOn } from 'bun:test'
import {
    Activity,
    createElement as h,
    Fragment,
    memo,
    type ReactNode,
    StrictMode,
    useImperativeHandle,
    useLayoutEffect,
    useState,
} from 'react'

import { state } from '../core/state'
import {
    createUnistylesComponent,
    List,
    StyleSheet,
    Text,
    UnistylesRuntime,
    useUnistyles,
    View,
    withUnistyles,
} from '../index'
import {
    FakeController,
    fakeAppearance,
    nativeStats,
    Image as NitroImage,
    Text as NitroText,
    View as NitroView,
    processColor,
    resetNativeStats,
    ViewControllerContext,
} from './react/fake-renderer'
import { findAll, mountApp, resetAll, settle } from './react/util'

const themes = {
    light: { bg: '#ffffff', fg: '#000000', gap: 8 },
    dark: { bg: '#000000', fg: '#ffffff', gap: 24 },
}

type Theme = (typeof themes)['light']

const WHITE = processColor('#ffffff')
const BLACK = processColor('#000000')

const create = (source: object | ((theme: Theme, rt: any) => object)) => StyleSheet.create(source as never) as any
const setTheme = (name: 'light' | 'dark') => UnistylesRuntime.setTheme(name as never)
const microtasks = async () => {
    for (let index = 0; index < 10; index++) {
        await Promise.resolve()
    }
}
const onScreen = (controller: FakeController, children: ReactNode) =>
    h(ViewControllerContext.Provider, { value: controller as never }, children)

// a switch for <Activity>, around whatever is passed in
const createTabs = () => {
    const tabs = {
        setMode: (_: 'visible' | 'hidden') => {},
        Tabs: ({ children }: { children: ReactNode }) => {
            const [mode, set] = useState<'visible' | 'hidden'>('visible')

            tabs.setMode = set

            return h(Activity, { mode, children })
        },
    }

    return tabs
}

beforeEach(() => {
    resetAll()
    StyleSheet.configure({ themes, settings: { initialTheme: 'light' } } as never)
})

describe('useUnistyles', () => {
    it('changes in the same task as the views that are updated without React', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        const Reader = () => {
            const { theme } = useUnistyles() as { theme: Theme }

            return h(View, { style: { background: theme.bg } })
        }
        const controller = await mountApp(h(Fragment, null, h(View, { style: styles.box }), h(Reader)))
        const [fromSheet, fromHook] = findAll(controller.view, 'View')

        setTheme('dark')
        await microtasks()

        expect(fromSheet?.state.background).toBe(BLACK)
        expect(fromHook?.state.background).toBe(BLACK)
    })

    it('renders once when the app starts in dark mode and iOS tells the color scheme late', async () => {
        resetAll()
        fakeAppearance.setThrows(true)
        fakeAppearance.set('dark')
        StyleSheet.configure({ themes, settings: { adaptiveThemes: true } } as never)
        fakeAppearance.setThrows(false)

        const seen: Array<string> = []
        const Reader = () => {
            const { theme } = useUnistyles() as { theme: Theme }

            seen.push(theme.bg)

            return null
        }
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        const controller = await mountApp(h(Fragment, null, h(View, { style: styles.box }), h(Reader), h(Reader)))

        expect(seen).toEqual(['#000000', '#000000'])
        expect(findAll(controller.view, 'View')[0]?.state.background).toBe(BLACK)
    })

    it('renders again for a change it missed at its mount only when it read what changed', async () => {
        const renders = { theme: 0, insets: 0 }
        const ThemeReader = () => {
            const { theme } = useUnistyles() as { theme: Theme }

            renders.theme++

            return h(Text, null, theme.bg)
        }
        const InsetsReader = () => {
            const { rt } = useUnistyles()

            renders.insets++

            return h(Text, null, String(rt.insets.top))
        }
        const controller = new FakeController()
        // a later sibling changes the insets in a layout effect, before the readers are listening
        const Late = () => {
            useLayoutEffect(() => controller.setInsets({ top: 30 }), [])

            return null
        }

        await mountApp(h(Fragment, null, h(ThemeReader), h(InsetsReader), h(Late)), controller)

        expect(findAll(controller.view, 'Text').map((view) => view.state.text)).toEqual(['#ffffff', '30'])
        expect(renders).toEqual({ theme: 1, insets: 2 })
    })

    it('does not render a component that read nothing when it is revealed after a change', async () => {
        let renders = 0
        const Idle = memo(() => {
            useUnistyles()
            renders++

            return null
        })
        const { Tabs, setMode } = (() => {
            const tabs = createTabs()

            return { Tabs: tabs.Tabs, setMode: (mode: 'visible' | 'hidden') => tabs.setMode(mode) }
        })()
        const controller = await mountApp(h(Tabs, null, h(Idle)))

        setMode('hidden')
        await settle()
        controller.setKeyboardInset(200)
        setMode('visible')
        await settle()

        expect(renders).toBe(1)
    })
})

describe('StyleSheet.configure called again', () => {
    it('translates a static StyleSheet again for the new mode', async () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})
        const styles = create({ box: { backgroundColor: 'red' } })
        const controller = await mountApp(h(View, { style: styles.box }))
        const [box] = findAll(controller.view, 'View')

        // strict mode has no `backgroundColor`
        expect(box?.state.background).toBeUndefined()

        StyleSheet.configure({ settings: { mode: 'compat' } } as never)
        await settle()
        warn.mockRestore()

        expect(box?.state.background).toBe(processColor('red'))
    })

    it('resolves a static StyleSheet again when breakpoints are registered', async () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})
        const styles = create({ box: { opacity: { xs: 0.25, md: 0.75 } } })
        const controller = await mountApp(h(View, { style: styles.box }))

        StyleSheet.configure({ breakpoints: { xs: 0, md: 600 } } as never)
        await settle()
        warn.mockRestore()

        expect(findAll(controller.view, 'View')[0]?.state.opacity).toBe(0.25)
    })
})

describe('a value that is not a style', () => {
    for (const value of [true, 5, 'box'] as const) {
        it(`style={${JSON.stringify(value)}} is ignored`, async () => {
            const warn = spyOn(console, 'warn').mockImplementation(() => {})
            const error = spyOn(console, 'error').mockImplementation(() => {})
            const controller = await mountApp(h(View, { style: value as never }))

            expect(error).not.toHaveBeenCalled()
            expect(warn).toHaveBeenCalledTimes(value === true ? 0 : 1)
            expect(findAll(controller.view, 'View').length).toBe(1)
            warn.mockRestore()
            error.mockRestore()
        })
    }
})

describe('screens', () => {
    it('keeps one record and one set of listeners per screen through hide and reveal', async () => {
        const styles = create((_: Theme, rt: any) => ({ box: { paddingTop: rt.insets.top } }))
        let bump: () => void = () => {}
        const Stable = () => h(View, { style: styles.box })
        const Changing = () => {
            const [, set] = useState(0)

            bump = () => set((count) => count + 1)

            return h(View, { style: styles.box })
        }
        const tabs = createTabs()
        const screen = new FakeController()
        const root = await mountApp(h(tabs.Tabs, null, onScreen(screen, h(Fragment, null, h(Stable), h(Changing)))))
        const listenersWhenVisible = screen.listenerCount

        tabs.setMode('hidden')
        await settle()
        tabs.setMode('visible')
        await settle()
        bump()
        await settle()

        expect(screen.listenerCount).toBe(listenersWhenVisible)
        expect(state.controllers.size).toBe(1)

        screen.setInsets({ top: 30 })
        await settle()

        expect(findAll(root.view, 'View').map((view) => view.layoutValues['NLSetPadding:NLTop']?.[1])).toEqual([30, 30])
    })

    it('does not create a second record when a hidden part is revealed after the last visible component left', async () => {
        const styles = create((_: Theme, rt: any) => ({ box: { paddingTop: rt.insets.top } }))
        // memoised: React reveals it without rendering it again
        const Hidden = memo(() => h(View, { style: styles.box }))
        const tabs = createTabs()
        let setStep: (step: number) => void = () => {}
        const Screen = () => {
            const [step, set] = useState(0)

            setStep = set

            return h(
                Fragment,
                null,
                step === 0 ? h(View, { key: 'first', style: styles.box }) : null,
                h(tabs.Tabs, null, h(Hidden)),
                step === 2 ? h(View, { key: 'late', style: styles.box }) : null,
            )
        }
        const screen = new FakeController()
        const listenersBefore = screen.listenerCount

        await mountApp(onScreen(screen, h(Screen)))

        const listenersOfOneScreen = screen.listenerCount - listenersBefore

        tabs.setMode('hidden')
        await settle()
        // the last visible component of the screen leaves: Unistyles stops listening to it
        setStep(1)
        await settle()
        expect(screen.listenerCount).toBe(listenersBefore)

        tabs.setMode('visible')
        await settle()
        setStep(2)
        await settle()

        expect(state.controllers.size).toBe(1)
        expect(screen.listenerCount - listenersBefore).toBe(listenersOfOneScreen)
    })

    it('reports the size of the biggest screen, not of a sheet that mounts first', async () => {
        StyleSheet.configure({ breakpoints: { xs: 0, md: 600 } } as never)

        const styles = create({ box: { width: 10 } })
        const main = new FakeController()
        const sheet = new FakeController()

        main.view.frame = { x: 0, y: 0, width: 800, height: 600 }
        sheet.view.frame = { x: 0, y: 0, width: 350, height: 400 }

        const seen: Array<number> = []
        const Reader = () => {
            seen.push(useUnistyles().rt.screen.width)

            return null
        }

        // the view of the sheet is a child, so it mounts before the views of the main screen
        await mountApp(
            h(
                View,
                { style: styles.box },
                onScreen(sheet, h(Fragment, null, h(View, { style: styles.box }), h(Reader))),
                h(Reader),
            ),
            main,
        )

        expect(state.screen.width).toBe(800)
        expect(UnistylesRuntime.breakpoint).toBe('md' as never)
        // every component saw the same size, in the first render too
        expect(new Set(seen)).toEqual(new Set([800]))
    })

    it('reads a screen again when it was only rendered before and never mounted', async () => {
        const styles = create((_: Theme, rt: any) => ({ box: { paddingTop: rt.insets.top } }))
        const tabs = createTabs()
        const screen = new FakeController()
        let show: () => void = () => {}
        const Late = () => {
            const [shown, set] = useState(false)

            show = () => set(true)

            return shown ? onScreen(screen, h(View, { style: styles.box })) : null
        }

        tabs.Tabs = () => h(Activity, { mode: 'hidden', children: onScreen(screen, h(View, { style: styles.box })) })

        const root = await mountApp(h(Fragment, null, h(tabs.Tabs, null), h(Late)))

        // nothing listens to the screen yet, and its insets change
        screen.view.safeAreaInsets = { top: 44, right: 0, bottom: 0, left: 0 }
        show()
        await settle()

        const visible = findAll(root.view, 'View').at(-1)

        expect(visible?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 44, 'NLPoint'])
    })

    it('listens to the keyboard only once a style reads its inset', async () => {
        const plain = create((theme: Theme) => ({ box: { background: theme.bg, paddingTop: 4 } }))
        const lifted = create((_: Theme, rt: any) => ({ box: { paddingBottom: rt.insets.ime } }))
        let showLifted: () => void = () => {}
        const App = () => {
            const [lift, setLift] = useState(false)

            showLifted = () => setLift(true)

            return h(Fragment, null, h(View, { style: plain.box }), lift ? h(View, { style: lifted.box }) : null)
        }
        const screen = new FakeController()

        const root = await mountApp(onScreen(screen, h(App)))
        const withoutKeyboard = screen.listenerCount

        screen.keyboardInset = 300
        showLifted()
        await settle()

        // one more listener, and the inset of the keyboard that was already up
        expect(screen.listenerCount).toBe(withoutKeyboard + 1)

        const lifting = findAll(root.view, 'View').at(-1)

        expect(lifting?.layoutValues['NLSetPadding:NLBottom']).toEqual(['NLBottom', 300, 'NLPoint'])

        screen.setKeyboardInset(120)
        await settle()

        expect(lifting?.layoutValues['NLSetPadding:NLBottom']).toEqual(['NLBottom', 120, 'NLPoint'])
    })

    it('lets a closed screen go: nothing Unistyles keeps holds on to it', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg, padding: 4 } }))
        let collected = 0
        const registry = new FinalizationRegistry(() => {
            collected++
        })
        let setOpen: (open: boolean) => void = () => {}
        const Screen = () => {
            const [screen] = useState(() => {
                const controller = new FakeController()

                registry.register(controller, 'screen')

                return controller
            })

            // the cached frame of a static style, and an array that is resolved on every render
            return onScreen(screen, h(Fragment, null, h(View, { style: styles.box }), h(View, { style: [styles.box] })))
        }
        const App = () => {
            const [open, set] = useState(true)

            setOpen = set

            return h(NitroView, null, open ? h(Screen) : null)
        }

        await mountApp(h(App))

        // More screens than the changes Unistyles remembers. With 21, the engine could hold on to the last one
        // depending on which tests ran before. With 41 or 81 it let all of them go.
        for (let opened = 1; opened < 41; opened++) {
            setOpen(false)
            await settle()
            setOpen(true)
            await settle()
        }

        setOpen(false)
        await settle()

        for (let attempt = 0; attempt < 20 && collected < 41; attempt++) {
            Bun.gc(true)
            await settle()
        }

        expect(collected).toBe(41)
    })
})

describe('the ref of the user', () => {
    it('is set when the wrapped component creates its view later', async () => {
        let show: () => void = () => {}
        const Late = (props: object) => {
            const [isReady, set] = useState(false)

            show = () => set(true)

            return isReady ? h(NitroView as never, props) : null
        }
        const Wrapped = createUnistylesComponent(Late as never) as any
        const ref = { current: null as unknown }
        const controller = await mountApp(h(Wrapped, { ref, style: { opacity: 0.5 } }))

        expect(ref.current).toBeNull()

        show()
        await settle()

        const [view] = findAll(controller.view, 'View')

        expect(view).toBeDefined()
        expect(ref.current).toBe(view as never)
    })

    it('follows the view when the wrapped component replaces it, and the new view gets later changes', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        let swap: () => void = () => {}
        const Swapping = (props: object) => {
            const [key, set] = useState(0)

            swap = () => set((count) => count + 1)

            return h(NitroView as never, { ...props, key })
        }
        const Wrapped = createUnistylesComponent(Swapping as never, 'View') as any
        const ref = { current: null as unknown }
        const controller = await mountApp(h(Wrapped, { ref, style: styles.box }))
        const [first] = findAll(controller.view, 'View')

        setTheme('dark')
        swap()
        await settle()

        const [second] = findAll(controller.view, 'View')

        expect(second).not.toBe(first)
        expect(ref.current).toBe(second as never)
        // React created the new view with the light style it rendered last
        expect(second?.state.background).toBe(BLACK)

        setTheme('light')

        expect(second?.state.background).toBe(WHITE)
    })

    it('can be a handle that is not a native view: the component is then updated by rendering', async () => {
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap, background: theme.bg } }))
        const Fancy = ({ ref, ...props }: { ref?: never }) => {
            useImperativeHandle(ref, () => ({ focus() {} }), [])

            return h(NitroView as never, props)
        }
        const Wrapped = createUnistylesComponent(Fancy as never, 'View') as any
        const ref = { current: null as { focus(): void } | null }
        const controller = await mountApp(h(Wrapped, { ref, style: styles.box }))
        const [view] = findAll(controller.view, 'View')

        expect(typeof ref.current?.focus).toBe('function')
        expect(() => setTheme('dark')).not.toThrow()

        await settle()

        expect(view?.state.background).toBe(BLACK)
        expect(view?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 24, 'NLPoint'])
    })
})

describe('withUnistyles', () => {
    it('gives NitroUI views the properties of their kind', async () => {
        const styles = create((theme: Theme) => ({
            label: { color: theme.fg, fontSize: 20 },
            card: {
                background: { type: 'linear-gradient', colors: [theme.bg, theme.fg] },
                boxShadow: [{ offsetX: 0, offsetY: 2, color: theme.fg }],
            },
            icon: { tintColor: theme.fg },
        }))
        const Label = withUnistyles(NitroText as never) as any
        const Card = withUnistyles(NitroView as never) as any
        const Icon = withUnistyles(NitroImage as never) as any

        resetNativeStats()

        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(Label, { style: styles.label }, 'hi'),
                h(Card, { style: styles.card }),
                h(Icon, { style: styles.icon }),
            ),
        )
        const [label] = findAll(controller.view, 'Text')

        expect(label?.state.color).toBe(BLACK)
        expect(label?.state.fontSize).toBe(20)
        expect(nativeStats.byName.setBackgroundGradient).toBe(1)
        expect(nativeStats.byName.setBoxShadows).toBe(1)
        expect(nativeStats.byName.setTintColor).toBe(1)
    })

    it('passes every property on to a component it does not know', async () => {
        let received: Record<string, unknown> = {}
        const Custom = (props: Record<string, unknown>) => {
            received = props

            return null
        }
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap, opacity: 0.5, color: theme.fg } }))
        const Wrapped = withUnistyles(Custom as never) as any

        await mountApp(h(Wrapped, { style: styles.box }))

        expect(received).toEqual({ layout: { padding: 8 }, style: { opacity: 0.5 }, color: '#000000' })
    })

    it('lets what the user passes win over a layout from the mappings', async () => {
        const Wrapped = withUnistyles(
            NitroView as never,
            (() => ({ layout: { padding: 20, margin: 2 } })) as never,
        ) as any
        const controller = await mountApp(h(Wrapped, { style: { padding: 4 } }))
        const [view] = findAll(controller.view, 'View')

        expect(view?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 4, 'NLPoint'])
        expect(view?.layoutValues['NLSetMargin:NLTop']).toEqual(['NLTop', 2, 'NLPoint'])
    })

    it('says that a theme is missing when useUnistyles reads it, like a StyleSheet', async () => {
        resetAll()

        const error = spyOn(console, 'error').mockImplementation(() => {})
        const Reader = () => {
            const { theme } = useUnistyles()

            return h(View, { style: { opacity: (theme as Theme).gap } })
        }

        try {
            await mountApp(h(Reader))

            expect(error.mock.calls.flat().map(String).join(' ')).toContain('no theme is selected')
        } finally {
            error.mockRestore()
        }
    })

    it('says that a theme is missing when the mappings read it', async () => {
        resetAll()

        const error = spyOn(console, 'error').mockImplementation(() => {})
        const Wrapped = withUnistyles(
            NitroView as never,
            ((theme: Theme) => ({ style: { opacity: theme.gap } })) as never,
        ) as any

        await mountApp(h(Wrapped))

        expect(error.mock.calls.flat().map(String).join(' ')).toContain('no theme is selected')
        error.mockRestore()
    })
})

describe('Text', () => {
    it('keeps its text when the other one of text and children is undefined', async () => {
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(Text, { text: 'Hello', children: undefined } as never),
                h(Text, { children: 'Hi', text: undefined } as never),
            ),
        )

        expect(findAll(controller.view, 'Text').map((view) => view.state.text)).toEqual(['Hello', 'Hi'])
    })

    it('keeps a typography prop over the style after a theme change', async () => {
        const styles = create((theme: Theme) => ({ label: { color: theme.fg, fontSize: 20 } }))
        const controller = await mountApp(h(Text, { style: styles.label, color: 'red' } as never, 'hi'))
        const [label] = findAll(controller.view, 'Text')

        setTheme('dark')
        await settle()

        expect(label?.state.color).toBe(processColor('red'))
    })
})

describe('a parent that renders again', () => {
    it('does not render a view, text or image whose props are the same, and still updates it', async () => {
        const styles = create((theme: Theme) => ({ label: { color: theme.fg } }))
        let renders = 0
        const Counted = (props: object): ReactNode => {
            renders++

            return h(NitroText as never, props) as unknown as ReactNode
        }
        const CountedText = createUnistylesComponent(Counted, 'Text') as any
        let rerender: () => void = () => {}
        const Parent = () => {
            const [, set] = useState(0)

            rerender = () => set((value) => value + 1)

            return h(CountedText, { style: styles.label }, 'hi')
        }
        const controller = await mountApp(h(Parent))
        const [label] = findAll(controller.view, 'Text')

        rerender()
        await settle()

        expect(renders).toBe(1)

        setTheme('dark')
        await settle()

        expect(label?.state.color).toBe(WHITE)
        expect(renders).toBe(1)
    })

    it('unmounts every component that leaves in one commit', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        let hide: () => void = () => {}
        const App = () => {
            const [isShown, set] = useState(true)

            hide = () => set(false)

            return isShown
                ? h(
                      Fragment,
                      null,
                      h(View, { style: styles.box }),
                      h(View, { style: styles.box }),
                      h(Text, { style: styles.box }, 'a'),
                  )
                : null
        }

        await mountApp(h(App))

        expect(state.controllers.size).toBe(1)

        hide()
        await settle()

        expect(state.controllers.size).toBe(0)
    })
})

describe('Strict Mode', () => {
    it('mounts once, updates and cleans up', async () => {
        const styles = create((theme: Theme, rt: any) => ({ box: { background: theme.bg, paddingTop: rt.insets.top } }))
        let unmount: () => void = () => {}
        const Reader = () => {
            const { theme } = useUnistyles() as { theme: Theme }

            return h(View, { style: { background: theme.bg } })
        }
        const App = () => {
            const [isMounted, set] = useState(true)

            unmount = () => set(false)

            return isMounted
                ? h(
                      StrictMode,
                      null,
                      h(View, { style: styles.box }),
                      h(Reader),
                      h(List as never, { style: styles.box }),
                  )
                : null
        }
        const controller = new FakeController()
        const listenersBefore = controller.listenerCount

        await mountApp(h(App), controller)

        const [box, fromHook] = findAll(controller.view, 'View')
        const [list] = findAll(controller.view, 'List')

        setTheme('dark')
        controller.setInsets({ top: 20 })
        await settle()

        expect(box?.state.background).toBe(BLACK)
        expect(fromHook?.state.background).toBe(BLACK)
        expect(list?.state.background).toBe(BLACK)
        expect(box?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 20, 'NLPoint'])
        expect(state.controllers.size).toBe(1)

        unmount()
        await settle()

        expect(state.controllers.size).toBe(0)
        // NitroUI's own listener to the size of the root is the only one added since
        expect(controller.listenerCount - listenersBefore).toBe(1)
    })
})
