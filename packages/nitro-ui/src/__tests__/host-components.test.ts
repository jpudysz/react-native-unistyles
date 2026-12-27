// View, Text and Image: Unistyles' own NitroUI views, rendered by a component with no hooks.
import { beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { Fragment, createElement as h, createRef, useLayoutEffect, useState } from 'react'

import type { RawStyle } from '../core/resolve'

import { renderRoot as renderUnistylesRoot } from '../components/root'
import { frameFor, type HostFrame } from '../core/frames'
import { GLOBAL_SCOPE } from '../core/state'
import { state } from '../core/state'
import { Image, StyleSheet, Text, UnistylesRuntime, View } from '../index'
import {
    FakeController,
    type FakeView,
    Image as NitroImage,
    nativeStats,
    processColor,
    renderRoot,
    Text as NitroText,
    useWindowScene,
    ViewControllerContext,
} from './react/fake-renderer'
import { layoutStats } from './react/preload'
import { findAll, mountApp, resetAll, settle } from './react/util'

const themes = {
    light: { bg: '#ffffff', fg: '#000000', gap: 8 },
    dark: { bg: '#000000', fg: '#ffffff', gap: 8 },
}

type Theme = (typeof themes)['light']

const create = (source: (theme: Theme) => object) => StyleSheet.create(source as never) as any

beforeEach(() => {
    resetAll()
    StyleSheet.configure({ themes, settings: { initialTheme: 'light' } } as never)
})

describe('a view', () => {
    it('writes nothing for a theme change its style does not depend on', async () => {
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap } }))
        let renders = 0
        const App = () => {
            renders++

            return h(View, { style: styles.box }, h(View, { style: styles.box }))
        }
        const controller = await mountApp(h(App))
        const calls = nativeStats.calls
        const solves = layoutStats.solves

        UnistylesRuntime.setTheme('dark' as never)
        await settle()

        expect(findAll(controller.view, 'View')[1]?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 8, 'NLPoint'])
        expect(nativeStats.calls).toBe(calls)
        expect(layoutStats.solves).toBe(solves)
        expect(renders).toBe(1)
    })

    it('writes nothing when a parent renders it again with an equal inline style', async () => {
        let again: () => void = () => {}
        const App = () => {
            const [count, setCount] = useState(0)

            again = () => setCount(count + 1)

            return h(View, { style: { padding: 4, opacity: 0.5 } })
        }

        await mountApp(h(App))

        const calls = nativeStats.calls

        again()
        await settle()

        expect(nativeStats.calls).toBe(calls)
    })

    it('gives the native view to a ref, and keeps updating it', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg } }))
        const objectRef = createRef<FakeView>()
        const seen: Array<FakeView | null> = []
        let hide: () => void = () => {}
        const App = () => {
            const [shown, setShown] = useState(true)

            hide = () => setShown(false)

            return shown
                ? h(
                      View,
                      { style: styles.box },
                      h(View, { style: styles.box, ref: objectRef as never }),
                      h(View, { style: styles.box, ref: ((view: FakeView | null) => seen.push(view)) as never }),
                  )
                : null
        }
        const controller = await mountApp(h(App))
        const [, withObject, withCallback] = findAll(controller.view, 'View')

        expect(objectRef.current).toBe(withObject as never)
        expect(seen).toEqual([withCallback as never])

        UnistylesRuntime.setTheme('dark' as never)

        expect(withObject?.state.background).toBe(processColor('#000000'))
        expect(withCallback?.state.background).toBe(processColor('#000000'))

        hide()
        await settle()

        expect(objectRef.current).toBeNull()
        expect(seen).toEqual([withCallback as never, null])

        // and the views it no longer has are not written to
        const calls = nativeStats.calls

        UnistylesRuntime.setTheme('light' as never)

        expect(nativeStats.calls).toBe(calls)
    })
})

describe('a text', () => {
    it('takes its children as content and typography props over the style', async () => {
        const styles = create((theme: Theme) => ({ label: { color: theme.fg, fontSize: 12 } }))
        const controller = await mountApp(h(Text, { style: styles.label, fontSize: 30 } as never, 'hello', ' ', 2))
        const [label] = findAll(controller.view, 'Text')

        expect(label?.state).toMatchObject({ text: 'hello 2', fontSize: 30, color: processColor('#000000') })

        UnistylesRuntime.setTheme('dark' as never)

        expect(label?.state).toMatchObject({ fontSize: 30, color: processColor('#ffffff') })
    })
})

describe('laying the views out again', () => {
    const padded = () => create((theme: Theme) => ({ box: { padding: theme.gap } }))

    it('asks the root, and renders nothing', async () => {
        const styles = padded()
        let renders = 0
        const App = () => {
            renders++

            return h(View, { style: styles.box })
        }
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        try {
            const controller = await mountApp(h(App))
            const solves = layoutStats.solves

            UnistylesRuntime.updateTheme('light' as never, (theme: Theme) => ({ ...theme, gap: 20 }) as never)
            await settle()

            expect(findAll(controller.view, 'View')[0]?.layoutValues['NLSetPadding:NLTop']).toEqual([
                'NLTop',
                20,
                'NLPoint',
            ])
            expect(layoutStats.solves - solves).toBe(1)
            expect(renders).toBe(1)
            expect(warn).not.toHaveBeenCalled()
        } finally {
            warn.mockRestore()
        }
    })

    it('lays the views out after a change made while the root mounts', async () => {
        // a navigator attaches its screen in a layout effect, and the screen's insets arrive right away,
        // before the root's anchor subscribes
        const styles = padded()
        let solvesAtChange = 0
        const Change = () => {
            useLayoutEffect(() => {
                UnistylesRuntime.updateTheme('light' as never, (theme: Theme) => ({ ...theme, gap: 20 }) as never)
                solvesAtChange = layoutStats.solves
            }, [])

            return null
        }
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        try {
            const controller = await mountApp(h(Fragment, null, h(View, { style: styles.box }), h(Change)))

            expect(findAll(controller.view, 'View')[0]?.layoutValues['NLSetPadding:NLTop']).toEqual([
                'NLTop',
                20,
                'NLPoint',
            ])
            expect(layoutStats.solves).toBeGreaterThan(solvesAtChange)
            expect(warn).not.toHaveBeenCalled()
        } finally {
            warn.mockRestore()
        }
    })

    it('warns when the root was not made by Unistyles', async () => {
        const styles = padded()
        const controller = new FakeController()
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        try {
            // NitroUI's own renderRoot, as an app that kept its registerApp gets it
            renderRoot(h(View, { style: styles.box }), controller as never)
            await settle()

            UnistylesRuntime.updateTheme('light' as never, (theme: Theme) => ({ ...theme, gap: 20 }) as never)
            await settle()

            expect(findAll(controller.view, 'View')[0]?.layoutValues['NLSetPadding:NLTop']).toEqual([
                'NLTop',
                20,
                'NLPoint',
            ])
            expect(warn.mock.calls.join()).toContain('registerApp from unistyles')
        } finally {
            warn.mockRestore()
        }
    })
})

describe('props NitroUI added in 0.4.0', () => {
    it('creates the label with the iOS renderer of the Text', async () => {
        const controller = await mountApp(
            h(
                View,
                null,
                h(Text, { iosRenderer: 'core-text', numberOfLines: 1 } as never, 'one line'),
                h(Text, null, 'two'),
            ),
        )
        const [single, wrapping] = findAll(controller.view, 'Text') as Array<FakeView & { iosRenderer: string }>

        expect(single?.iosRenderer).toBe('core-text')
        expect(wrapping?.iosRenderer).toBe('label')
    })

    it('passes androidEnableHardwareBitmap to the image view', async () => {
        const controller = await mountApp(h(Image, { androidEnableHardwareBitmap: true } as never))

        expect(findAll(controller.view, 'Image')[0]?.state.androidEnableHardwareBitmap).toBe(true)
    })

    it('takes androidBoxShadowRenderer as a style', async () => {
        const styles = create(() => ({
            box: { boxShadow: [{ offsetX: 0, offsetY: 2, color: 'black' }], androidBoxShadowRenderer: 'renderEffect' },
        }))
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        try {
            const controller = await mountApp(h(View, { style: styles.box }))

            expect(findAll(controller.view, 'View')[0]?.state.renderEffectOnAndroid).toBe(true)
            expect(warn).not.toHaveBeenCalled()
        } finally {
            warn.mockRestore()
        }
    })
})

describe('props that behave like in NitroUI 0.8.0', () => {
    const tap = {} as never

    for (const [name, props] of [
        ['gestures', { gestureRecognizers: [tap] }],
        ['an empty list of gestures', { gestureRecognizers: [] }],
        ['gestures, and touches turned off', { gestureRecognizers: [tap], isUserInteractionEnabled: false }],
        ['touches turned off, and gestures', { isUserInteractionEnabled: false, gestureRecognizers: [tap] }],
        ['touches turned on', { isUserInteractionEnabled: true }],
    ] as Array<[string, object]>) {
        it(`a Text takes touches as NitroUI's does: ${name}`, async () => {
            const controller = await mountApp(
                h(Fragment, null, h(Text, props as never, 'text'), h(NitroText, props as never, 'text')),
            )
            const [ours, theirs] = findAll(controller.view, 'Text')

            expect(ours?.state.isUserInteractionEnabled).toBe(theirs?.state.isUserInteractionEnabled)
        })
    }

    it('shows an SF Symbol, and keeps the image when it is rendered again with an equal one', async () => {
        let set: (name: string) => void = () => {}
        const App = () => {
            const [name, setName] = useState('star')
            const image = { sfSymbol: name, weight: 'bold' }

            set = setName

            return h(Fragment, null, h(Image, { image } as never), h(NitroImage, { image } as never))
        }
        const controller = await mountApp(h(App))
        const [ours, theirs] = findAll(controller.view, 'Image')

        expect(ours?.state.image).toMatchObject({ symbol: 'star', weight: 'bold' })
        // NitroUI loads a symbol once, for every view that shows it
        expect(ours?.state.image).toBe(theirs?.state.image)

        set('heart')
        await settle()

        expect(ours?.state.image).toMatchObject({ symbol: 'heart' })
        expect(ours?.state.image).toBe(theirs?.state.image)
    })

    it('does not set the image again for a new object with the same symbol', async () => {
        let again: () => void = () => {}
        const App = () => {
            const [count, setCount] = useState(0)

            again = () => setCount(count + 1)

            return h(Image, { image: { sfSymbol: 'star' } } as never)
        }

        await mountApp(h(App))

        const writes = nativeStats.byName.image

        again()
        await settle()

        expect(nativeStats.byName.image).toBe(writes as number)
    })

    it('says how to add a Material Symbol the build did not include', async () => {
        const error = spyOn(console, 'error').mockImplementation(() => {})

        try {
            await mountApp(h(Image, { image: { materialSymbol: 'star' } } as never))

            expect(error.mock.calls.flat().map(String).join(' ')).toContain('nitro-ui-material-symbols/bundler')
        } finally {
            error.mockRestore()
        }
    })

    it('warns about scaleZ, which NitroUI removed', async () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        try {
            await mountApp(h(View, { style: { scaleZ: 2 } } as never))

            expect(warn.mock.calls.join()).toContain('scaleZ')
        } finally {
            warn.mockRestore()
        }
    })
})

describe('a window', () => {
    it('gives its scene to the app', async () => {
        const scene = { windows: [] }
        let found: unknown
        const App = () => {
            found = useWindowScene()

            return null
        }

        renderUnistylesRoot(h(App), new FakeController() as never, scene as never)
        await settle()

        expect(found).toBe(scene)
    })

    it('leaves nothing behind when it closes, and the next one is kept up to date', async () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.bg, padding: theme.gap } }))
        const first = new FakeController()
        const second = new FakeController()
        const open = (controller: FakeController) =>
            renderUnistylesRoot(
                h(ViewControllerContext, { value: controller as never }, h(View, { style: styles.box })),
                controller as never,
            )
        const close = open(first)

        await settle()

        const [closed] = findAll(first.view, 'View')

        close()
        await settle()

        expect(findAll(first.view)).toEqual([])
        expect(first.listenerCount).toBe(0)
        expect(state.controllers.size).toBe(0)

        open(second)
        await settle()

        const solves = layoutStats.solves

        UnistylesRuntime.updateTheme('light' as never, () => ({ bg: '#ff0000', fg: '#000000', gap: 20 }) as never)
        await settle()

        const [shown] = findAll(second.view, 'View')

        expect(shown?.state.background).toBe(processColor('#ff0000'))
        expect(shown?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 20, 'NLPoint'])
        expect(layoutStats.solves - solves).toBe(1)
        expect(closed?.state.background).toBe(processColor('#ffffff'))
    })
})

describe('the frame a view renders with', () => {
    const styles = () =>
        create((theme: Theme) => ({
            card: { padding: theme.gap, background: theme.bg },
            active: { opacity: 0.5 },
            sized: (size: number) => ({ width: size }),
        }))

    it('is the same for the same style, also given in a new array, a new inline object or a new call', () => {
        const s = styles()
        const twice = (style: () => unknown, layout?: () => RawStyle, text?: () => RawStyle) =>
            [0, 1].map(() => frameFor('View', style(), layout?.(), text?.(), GLOBAL_SCOPE))

        for (const [first, second] of [
            twice(() => undefined),
            twice(() => [s.card, false, s.active]),
            twice(() => [s.card, { flex: 1 }]),
            twice(() => ({ opacity: 1 })),
            twice(() => s.sized(10)),
            twice(() => [s.sized(10), s.active]),
            twice(
                () => s.card,
                () => ({ flex: 1 }),
            ),
            twice(
                () => s.card,
                undefined,
                () => ({ fontSize: 12 }),
            ),
        ]) {
            expect(second).toBe(first as HostFrame)
        }
    })

    it('is another one for other values, and never mixes up styles that share a place in the cache', () => {
        const s = styles()
        const frame = (style: unknown, layout?: RawStyle) => frameFor('View', style, layout, undefined, GLOBAL_SCOPE)
        const plain = frame(s.card)
        const withLayout = frame(s.card, { flex: 1 })
        const called = frame(s.sized(10))

        expect(frame(s.card)).not.toBe(withLayout)
        expect(frame(s.card).resolved.buckets.layout).toEqual(plain.resolved.buckets.layout)
        expect(frame(s.sized(20))).not.toBe(called)
        expect(frame(s.sized(20)).resolved.buckets.layout).toEqual({ width: 20 })
        expect(frame({ opacity: 1 })).not.toBe(frame({ opacity: 0.5 }))
        expect(frame([s.card, { opacity: 0.5 }]).resolved.buckets.style).toMatchObject({ opacity: 0.5 })
    })

    it('gives a view that mounts later what the style depends on now, also when its values stayed the same', async () => {
        // the insets count only in the dark theme, and are 0 when it switches
        const styles = StyleSheet.create(((theme: Theme, rt: any) => ({
            box: { paddingTop: theme.bg === '#000000' ? rt.insets.top : 0 },
        })) as never) as any
        let show: () => void = () => {}
        const App = () => {
            const [shown, set] = useState(false)

            show = () => set(true)

            return h(Fragment, null, h(View, { style: styles.box }), shown ? h(View, { style: styles.box }) : null)
        }
        const controller = new FakeController()

        await mountApp(h(App), controller)
        UnistylesRuntime.setTheme('dark' as never)
        await settle()
        show()
        await settle()
        controller.setInsets({ top: 20 })
        await settle()

        const [first, later] = findAll(controller.view, 'View')

        expect(first?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 20, 'NLPoint'])
        expect(later?.layoutValues['NLSetPadding:NLTop']).toEqual(['NLTop', 20, 'NLPoint'])
    })

    it('follows a change it depends on, and stays the same for one it does not', () => {
        const s = styles()
        const frame = () => frameFor('View', [s.card, s.active], undefined, undefined, GLOBAL_SCOPE)
        const light = frame()

        UnistylesRuntime.updateTheme('dark', (theme: Theme) => ({ ...theme }) as never)

        expect(frame()).toBe(light)

        UnistylesRuntime.setTheme('dark' as never)

        expect(frame()).not.toBe(light)
        expect(frame().resolved.buckets.style).toMatchObject({ background: '#000000' })
    })
})
