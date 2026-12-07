// What Unistyles writes to a native view directly has to be what NitroUI itself would write.
// Every case here changes a style twice: once through Unistyles (a theme switch, no render) and once
// through NitroUI's own component rendered by React. The two native views have to end up the same.
import { beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { createElement as h, Fragment, useState } from 'react'

import { toBuckets } from '../core/vocabulary'
import { Image, StyleSheet, Text, UnistylesRuntime, View } from '../index'
import {
    type FakeView,
    Image as NitroImage,
    Text as NitroText,
    View as NitroView,
    resetNativeStats,
    nativeStats,
} from './react/fake-renderer'
import { findAll, mountApp, resetAll, settle } from './react/util'

const themes = { light: { isDark: false }, dark: { isDark: true } }

type Style = Record<string, unknown>

type Kind = 'View' | 'Text' | 'Image'

const components = {
    View: [View, NitroView],
    Text: [Text, NitroText],
    Image: [Image, NitroImage],
} as const

const gradient = (...colors: Array<string>) => ({ type: 'linear-gradient', colors })

// [what it is about, the kind of view, the style before, the style after]
const cases: Array<[string, Kind, Style, Style]> = [
    ['a color', 'View', { background: 'red' }, { background: 'blue' }],
    ['a color that goes away', 'View', { background: 'red', opacity: 0.5 }, {}],
    ['a color replaced by a gradient', 'View', { background: 'red' }, { background: gradient('red', 'blue') }],
    ['a gradient replaced by a color', 'View', { background: gradient('red', 'blue') }, { background: 'green' }],
    [
        'a gradient replaced by another',
        'View',
        { background: gradient('red', 'blue') },
        { background: gradient('blue', 'green') },
    ],
    ['a gradient that goes away', 'View', { background: gradient('red', 'blue') }, { opacity: 1 }],
    [
        'a shadow',
        'View',
        { background: 'white' },
        { background: 'white', boxShadow: [{ offsetX: 0, offsetY: 2, color: 'black' }] },
    ],
    [
        'a shadow that changes',
        'View',
        { boxShadow: [{ offsetX: 0, offsetY: 2, color: 'black' }] },
        { boxShadow: [{ offsetX: 1, offsetY: 4, blurRadius: 8, spreadDistance: 1, color: 'red', inset: true }] },
    ],
    [
        'a shadow drawn with the previous Android renderer',
        'View',
        { boxShadow: [{ offsetX: 0, offsetY: 2, color: 'black' }] },
        { boxShadow: [{ offsetX: 0, offsetY: 2, color: 'black' }], androidBoxShadowRenderer: 'renderEffect' },
    ],
    [
        'a shadow that goes away',
        'View',
        { boxShadow: [{ offsetX: 0, offsetY: 2, color: 'black' }] },
        { background: 'white' },
    ],
    ['a border', 'View', { borderWidth: 1, borderColor: 'red' }, { borderWidth: 2, borderColor: 'blue' }],
    ['a border that goes away', 'View', { borderWidth: 1, borderColor: 'red' }, {}],
    [
        'corners',
        'View',
        { cornerRadius: 8 },
        { cornerRadius: 16, cornerCurve: 'continuous', maskedCorners: ['topLeft', 'topRight'] },
    ],
    ['corners that go away', 'View', { cornerRadius: 16, cornerCurve: 'continuous', maskedCorners: ['topLeft'] }, {}],
    ['a translation, one axis at a time', 'View', { translateX: 10 }, { translateX: 10, translateY: 20 }],
    ['a translation that loses an axis', 'View', { translateX: 10, translateY: 20 }, { translateY: 20 }],
    ['a scale', 'View', { scale: 2 }, { scale: 2, scaleX: 3 }],
    ['a scale and a rotation that go away', 'View', { scale: 2, rotate: 45 }, {}],
    ['padding from a shorthand to one edge', 'View', { padding: 8 }, { paddingTop: 4 }],
    [
        'padding from one edge to a shorthand',
        'View',
        { paddingTop: 4, paddingHorizontal: 2 },
        { padding: 8, paddingLeft: 1 },
    ],
    ['margins', 'View', { margin: 8, marginVertical: 2 }, { marginLeft: 'auto', marginTop: 3 }],
    [
        'a size in points and in percent',
        'View',
        { width: 100, height: '50%' },
        { width: '100%', minHeight: 20, maxWidth: 300 },
    ],
    ['a size that goes away', 'View', { width: 100, height: 50, aspectRatio: 2 }, {}],
    [
        'flex',
        'View',
        { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
        { flexGrow: 2, flexShrink: 1, alignItems: 'center', justifyContent: 'space-between' },
    ],
    ['gaps', 'View', { gap: 8 }, { rowGap: 4, columnGap: 2 }],
    ['a position', 'View', { position: 'absolute', top: 0, left: 10 }, { position: 'relative', bottom: 5 }],
    ['overflow', 'View', { overflow: 'hidden' }, { alignSelf: 'flex-end' }],
    [
        'text',
        'Text',
        { color: 'red', fontSize: 20 },
        { color: 'blue', fontSize: 24, fontWeight: 'bold', textAlign: 'center', lineHeight: 30 },
    ],
    [
        'text that goes back to the defaults',
        'Text',
        { color: 'red', fontSize: 20, fontWeight: 'bold', textAlign: 'center', lineHeight: 30 },
        {},
    ],
    [
        'a text with a background and padding',
        'Text',
        { color: 'red', background: 'white', padding: 4 },
        { color: 'blue', background: 'black', padding: 8, opacity: 0.5 },
    ],
    ['a tint', 'Image', { tintColor: 'red' }, { tintColor: 'blue', opacity: 0.5 }],
    ['a tint that goes away', 'Image', { tintColor: 'red', width: 20 }, { width: 24 }],
    [
        'a drop shadow',
        'Image',
        { width: 20 },
        { width: 20, filter: [{ dropShadow: { offsetX: 0, offsetY: 2, standardDeviation: 4, color: 'black' } }] },
    ],
    [
        'a drop shadow that goes away',
        'Image',
        { filter: [{ dropShadow: { offsetX: 0, offsetY: 2, color: 'black' } }] },
        { tintColor: 'red' },
    ],
]

const snapshot = (view: FakeView | undefined) => ({ state: { ...view?.state }, layout: { ...view?.layoutValues } })

beforeEach(() => {
    resetAll()
    StyleSheet.configure({ themes, settings: { initialTheme: 'light' } } as never)
})

describe('a direct write leaves the view as NitroUI would', () => {
    for (const [name, kind, before, after] of cases) {
        it(name, async () => {
            const styles = StyleSheet.create(((theme: { isDark: boolean }) => ({
                box: theme.isDark ? after : before,
            })) as never) as any
            const [Unistyles, Nitro] = components[kind]
            let setIsDark: (isDark: boolean) => void = () => {}
            let renders = 0
            const Direct = () => {
                renders++

                return h(Unistyles as never, { style: styles.box })
            }
            // NitroUI's own component, given the same style the way NitroUI takes it
            const Reference = () => {
                const [isDark, set] = useState(false)
                const { layout, style, text } = toBuckets(isDark ? after : before, 'strict')

                setIsDark = set

                return h(Nitro as never, { layout, style, ...text })
            }
            const controller = await mountApp(h(Fragment, null, h(Direct), h(Reference)))
            const [direct, reference] = findAll(controller.view, kind)

            expect(snapshot(direct)).toEqual(snapshot(reference))

            UnistylesRuntime.setTheme('dark' as never)
            setIsDark(true)
            await settle()

            expect(snapshot(direct)).toEqual(snapshot(reference))

            // and back, which also covers every property that is added again
            UnistylesRuntime.setTheme('light' as never)
            setIsDark(false)
            await settle()

            expect(snapshot(direct)).toEqual(snapshot(reference))
            // the Unistyles component was never rendered for it, unless the layout had to run again
            expect(renders).toBe(1)
        })
    }
})

describe('direct writes', () => {
    it('tell the view once that it was updated, and only when something was written', async () => {
        const styles = StyleSheet.create(((theme: { isDark: boolean }) => ({
            changing: {
                background: theme.isDark ? 'black' : 'white',
                opacity: theme.isDark ? 0.5 : 1,
                translateX: theme.isDark ? 4 : 0,
            },
            same: { background: 'red', boxShadow: [{ offsetX: 0, offsetY: theme.isDark ? 2 : 2, color: 'black' }] },
        })) as never) as any
        const controller = await mountApp(
            h(Fragment, null, h(View, { style: styles.changing }), h(View, { style: styles.same })),
        )
        const [changing, same] = findAll(controller.view, 'View')
        const before = [changing?.afterUpdates ?? 0, same?.afterUpdates ?? 0]

        resetNativeStats()
        UnistylesRuntime.setTheme('dark' as never)

        expect((changing?.afterUpdates ?? 0) - (before[0] as number)).toBe(1)
        expect((same?.afterUpdates ?? 0) - (before[1] as number)).toBe(0)
        // one call per property that changed, nothing for the view whose style came out the same
        expect(nativeStats.byName).toEqual({ setBackgroundColor: 1, opacity: 1, setTranslation: 1 })
    })

    it('never reach a view with a property it does not have', async () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})
        const styles = StyleSheet.create(((theme: { isDark: boolean }) => ({
            onView: { background: 'red', color: theme.isDark ? 'white' : 'black', tintColor: 'red' },
            onText: {
                color: 'red',
                boxShadow: [{ offsetX: 0, offsetY: theme.isDark ? 4 : 2, color: 'black' }],
                background: { type: 'linear-gradient', colors: ['red', 'blue'] },
            },
            onImage: { tintColor: theme.isDark ? 'white' : 'black', boxShadow: [], fontSize: 12 },
        })) as never) as any
        const controller = await mountApp(
            h(
                Fragment,
                null,
                h(View, { style: styles.onView }),
                h(Text, { style: styles.onText }, 'x'),
                h(Image as never, { style: styles.onImage }),
            ),
        )

        resetNativeStats()
        UnistylesRuntime.setTheme('dark' as never)
        await settle()

        const [view] = findAll(controller.view, 'View')
        const [text] = findAll(controller.view, 'Text')
        const [image] = findAll(controller.view, 'Image')

        expect(view?.state.color).toBeUndefined()
        expect(view?.state.tintColor).toBeUndefined()
        expect(text?.state.boxShadows).toBeUndefined()
        expect(typeof text?.state.background).not.toBe('object')
        expect(image?.state.boxShadows).toBeUndefined()
        expect(image?.state.fontSize).toBeUndefined()
        // the only thing that changed and that its view understands
        expect(nativeStats.byName).toEqual({ setTintColor: 1 })
        expect(warn).toHaveBeenCalled()
        warn.mockRestore()
    })
})
