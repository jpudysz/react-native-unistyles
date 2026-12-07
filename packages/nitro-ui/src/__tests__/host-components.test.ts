// View, Text and Image: Unistyles' own NitroUI views, rendered by a component with no hooks.
import { beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { Fragment, createElement as h, createRef, useLayoutEffect, useState } from 'react'

import { Image, StyleSheet, Text, UnistylesRuntime, View } from '../index'
import { FakeController, type FakeView, nativeStats, processColor, renderRoot } from './react/fake-renderer'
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
