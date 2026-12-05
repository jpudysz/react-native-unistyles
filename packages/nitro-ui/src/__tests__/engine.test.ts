import { beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'

import { setLayoutRequester } from '../core/engine'
import { type Layer } from '../core/input'
import { configure, UnistylesRuntime } from '../core/runtime'
import { StyleSheet } from '../core/stylesheet'
import { createController, createPlatform, flushRenders, mountComponent, resetUnistyles } from './helpers'

const themes = {
    light: { background: 'white', text: 'black', gap: 8 },
    dark: { background: 'black', text: 'white', gap: 8 },
}

type Theme = (typeof themes)['light']

// tests build StyleSheets with themes that are not registered in the types
const create = (source: object | ((theme: Theme, rt: any) => object)) =>
    StyleSheet.create(source as never) as unknown as Record<string, Layer & ((...args: Array<unknown>) => Layer)> & {
        useVariants(variants: object): Record<string, Layer>
    }

let platform: ReturnType<typeof createPlatform>

beforeEach(() => {
    platform = resetUnistyles()
    configure({ themes, settings: { initialTheme: 'light' } })
})

describe('StyleSheet.create', () => {
    it('runs nothing until a style is used', () => {
        const source = mock((theme: Theme) => ({ box: { background: theme.background } }))

        create(source)
        expect(source).not.toHaveBeenCalled()
    })

    it('gives the same style object on every read', () => {
        const styles = create({ box: { padding: 1 } })

        expect(styles.box).toBe(styles.box)
        expect(Object.keys(styles)).toEqual(['box'])
    })

    it('gives the same styles for the same variants', () => {
        const styles = create({ box: { variants: { size: { big: { padding: 20 } } } } })

        expect(styles.useVariants({ size: 'big' })).toBe(styles.useVariants({ size: 'big' }))
        expect(styles.useVariants({ size: 'big' }).box).not.toBe(styles.box)
        expect(styles.useVariants({})).toBe(styles as never)
    })

    it('does not run the StyleSheet to hand out a style', () => {
        const source = mock((theme: Theme) => ({
            box: { background: theme.background },
            sized: (width: number) => ({ width }),
        }))
        const styles = create(source)

        expect(typeof styles.box).toBe('function')
        expect(styles.sized?.(10)).not.toBe(styles.sized?.(10))
        expect(source).not.toHaveBeenCalled()
    })

    it('is not mistaken for a promise, a React element or something with its own JSON', () => {
        const styles = create({ box: { padding: 1 } }) as Record<string, unknown>

        expect(styles.then).toBeUndefined()
        expect(styles.$$typeof).toBeUndefined()
        expect(JSON.stringify(styles)).toBe('{}')
        expect(String(styles)).toBe('[object Object]')
    })

    it('warns about a style that does not exist', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})
        const styles = create({ box: { padding: 1 } })
        const box = mountComponent(() => [styles.box as Layer, styles.nope as Layer])

        expect(box.view.layout).toEqual({ padding: 1 })
        expect(warn).toHaveBeenCalledTimes(1)
        expect(String(warn.mock.calls[0]?.[0])).toContain('"nope" does not exist')
        warn.mockRestore()
    })

    it('runs a StyleSheet that only takes the runtime without any theme', () => {
        resetUnistyles()

        const styles = create((_: Theme, rt: any) => ({ box: { paddingTop: rt.insets.top + 4 } }))
        const box = mountComponent(() => styles.box as Layer)

        expect(box.view.layout).toEqual({ paddingTop: 4 })
    })

    it('follows the theme whatever the StyleSheet function looks like, and only when it reads it', () => {
        const fallback = themes.light
        const withDefault = mock((theme: Theme = fallback) => ({ box: { background: theme.background } }))
        const runtimeOnly = mock((_: Theme, rt: any) => ({ box: { paddingTop: rt.insets.top + 4 } }))
        const inFunction = mock((theme: Theme) => ({
            box: (extra: number) => ({ padding: theme.gap + extra, background: theme.background }),
        }))
        const first = mountComponent(() => create(withDefault).box as Layer)
        const second = mountComponent(() => create(runtimeOnly).box as Layer)
        const dynamic = create(inFunction)
        const third = mountComponent(() => dynamic.box?.(1) as Layer)

        UnistylesRuntime.setTheme('dark')

        expect(first.view.style).toEqual({ background: 'black' })
        expect(third.view.style).toEqual({ background: 'black' })
        // it never read the theme, so there is nothing to compute again and nothing to write
        expect(second.view.writes).toEqual([])

        first.rerender()
        second.rerender()
        third.rerender()

        // mountComponent creates the first two StyleSheets again on every render
        expect(inFunction).toHaveBeenCalledTimes(1)
    })

    it('says which theme is missing', () => {
        const platformless = create((theme: Theme) => ({ box: { background: theme.background } }))

        resetUnistyles()
        expect(() => mountComponent(() => platformless.box as Layer)).toThrow('no theme is selected')
    })
})

describe('first render', () => {
    it('passes NitroUI the split style', () => {
        const styles = create((theme: Theme) => ({
            box: { padding: theme.gap, background: theme.background, cornerRadius: 4 },
        }))
        const box = mountComponent(() => styles.box as Layer)

        expect(box.view.layout).toEqual({ padding: 8 })
        expect(box.view.style).toEqual({ background: 'white', cornerRadius: 4 })
        expect(box.renders).toBe(1)
    })

    it('merges an array of styles, later ones win', () => {
        const styles = create({ box: { padding: 8, background: 'red' }, active: { background: 'green' } })
        const box = mountComponent(() => [styles.box as Layer, styles.active as Layer, { opacity: 0.5 }])

        expect(box.view.style).toEqual({ background: 'green', opacity: 0.5 })
        expect(box.view.layout).toEqual({ padding: 8 })
    })

    it('calls dynamic functions with their arguments', () => {
        const styles = create((theme: Theme) => ({
            box: (width: number) => ({ width, background: theme.background }),
        }))
        const box = mountComponent(() => styles.box?.(120) as Layer)

        expect(box.view.layout).toEqual({ width: 120 })
    })

    it('ignores a style that was spread, with a warning', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})
        const styles = create({ box: { padding: 8 }, active: { opacity: 0.5 } })
        const box = mountComponent(() => [
            { ...(styles.box as object), ...(styles.active as object) } as Layer,
            styles.active as Layer,
        ])

        expect(box.view.layout).toEqual({})
        expect(box.view.style).toEqual({ opacity: 0.5 })
        expect(warn).toHaveBeenCalledTimes(1)
        expect(String(warn.mock.calls[0]?.[0])).toContain('Combine styles with an array')
        warn.mockRestore()
    })

    it('keeps text properties away from views', () => {
        const styles = create({ label: { fontSize: 20, padding: 4 } })
        const text = mountComponent(() => styles.label as Layer, { kind: 'Text' })
        const view = mountComponent(() => styles.label as Layer, { kind: 'View' })

        expect(text.view.text).toEqual({ fontSize: 20 })
        expect(view.view.text).toEqual({})
        expect(view.view.layout).toEqual({ padding: 4 })
    })
})

describe('theme change', () => {
    it('writes only what changed to the view and renders nothing', () => {
        const styles = create((theme: Theme) => ({
            box: { padding: theme.gap, background: theme.background, cornerRadius: 4 },
        }))
        const box = mountComponent(() => styles.box as Layer)

        UnistylesRuntime.setTheme('dark')

        expect(box.view.style).toEqual({ background: 'black', cornerRadius: 4 })
        expect(box.view.writes).toEqual(['style.background'])
        expect(box.view.afterUpdates).toBe(1)
        expect(flushRenders()).toBe(0)
        expect(box.renders).toBe(1)
    })

    it('runs the StyleSheet once per theme, switching back is free', () => {
        const source = mock((theme: Theme) => ({ box: { background: theme.background } }))
        const styles = create(source)
        const box = mountComponent(() => styles.box as Layer)

        UnistylesRuntime.setTheme('dark')
        UnistylesRuntime.setTheme('light')
        UnistylesRuntime.setTheme('dark')

        expect(source).toHaveBeenCalledTimes(2)
        expect(box.view.style).toEqual({ background: 'black' })
    })

    it('leaves static StyleSheets alone', () => {
        const styles = create({ box: { background: 'red' } })
        const box = mountComponent(() => styles.box as Layer)

        UnistylesRuntime.setTheme('dark')

        expect(box.view.writes).toEqual([])
    })

    it('updates dynamic functions with the arguments they were called with', () => {
        const styles = create((theme: Theme) => ({
            box: (opacity: number) => ({ opacity, background: theme.background }),
        }))
        const box = mountComponent(() => styles.box?.(0.5) as Layer)

        UnistylesRuntime.setTheme('dark')

        expect(box.view.style).toEqual({ opacity: 0.5, background: 'black' })
    })

    it('updateTheme recomputes only that theme', () => {
        const source = mock((theme: Theme) => ({ box: { background: theme.background } }))
        const styles = create(source)
        const box = mountComponent(() => styles.box as Layer)

        UnistylesRuntime.updateTheme('dark', (theme: Theme) => ({ ...theme, background: 'navy' }))
        expect(box.view.writes).toEqual([])
        expect(source).toHaveBeenCalledTimes(1)

        UnistylesRuntime.updateTheme('light', (theme: Theme) => ({ ...theme, background: 'ivory' }))
        expect(box.view.style).toEqual({ background: 'ivory' })
    })

    it('renders a component that does not expose its view', () => {
        const styles = create((theme: Theme) => ({ list: { background: theme.background } }))
        const list = mountComponent(() => styles.list as Layer, { hasView: false })

        UnistylesRuntime.setTheme('dark')

        expect(flushRenders()).toBe(1)
        expect(list.view.style).toEqual({ background: 'black' })
    })

    it('keeps updating the other views when one of them fails, and repairs that one later', () => {
        const styles = create((theme: Theme) => ({
            box: { background: theme.background, opacity: theme.text === 'white' ? 0.5 : 1 },
        }))
        const first = mountComponent(() => styles.box as Layer)
        const broken = mountComponent(() => styles.box as Layer)
        const last = mountComponent(() => styles.box as Layer)
        const writes: Array<string> = []

        // a native setter that rejects a value: `background` is written, `opacity` never arrives
        Object.defineProperty(broken.view, 'style', {
            value: new Proxy(
                {},
                {
                    set(target, key, value) {
                        if (key === 'opacity' && value === 0.5) {
                            throw new Error('bad value')
                        }

                        writes.push(String(key))

                        return Reflect.set(target, key, value)
                    },
                },
            ),
        })

        expect(() => UnistylesRuntime.setTheme('dark')).toThrow('bad value')
        expect(first.view.style).toEqual({ background: 'black', opacity: 0.5 })
        expect(last.view.style).toEqual({ background: 'black', opacity: 0.5 })

        writes.length = 0
        UnistylesRuntime.setTheme('light')

        // everything is written again, also `background`, which the failed update had left half done
        expect(writes.sort()).toEqual(['background', 'opacity'])
        expect(broken.view.style).toEqual({ background: 'white', opacity: 1 })
    })

    it('writes nothing when a StyleSheet that ran again gives the same values', () => {
        configure({ breakpoints: { xs: 0, md: 600 } })

        const styles = create((theme: Theme, rt: any) => ({
            card: {
                padding: rt.screen.width > 500 ? 16 : 8,
                background: { type: 'linear-gradient', colors: [theme.background, theme.text] },
                boxShadow: [{ offsetX: 0, offsetY: 2, color: theme.text }],
            },
        }))
        const controller = createController({ width: 400, height: 800 })
        const card = mountComponent(() => styles.card as Layer, { controller })

        // the StyleSheet reads the screen, so it runs again and builds a new gradient and a new shadow
        controller.setSize({ width: 450, height: 800 })

        expect(card.view.writes).toEqual([])
        expect(card.view.afterUpdates).toBe(0)
        expect(flushRenders()).toBe(0)

        controller.setSize({ width: 700, height: 800 })

        expect(card.view.writes).toEqual(['layout.padding'])
    })

    it('repairs a view after a write that failed while a render was committed', () => {
        const styles = create((theme: Theme) => ({
            a: { background: theme.background, opacity: 1 },
            b: { background: theme.text, opacity: 0.5 },
        }))
        let useB = false
        const box = mountComponent(() => (useB ? styles.b : styles.a) as Layer)
        let isBroken = false

        Object.defineProperty(box.view, 'style', {
            value: new Proxy(
                {},
                {
                    set(target, key, value) {
                        if (isBroken && key === 'background') {
                            throw new Error('bad value')
                        }

                        return Reflect.set(target, key, value)
                    },
                },
            ),
        })

        // the view is black now, and React still remembers white
        UnistylesRuntime.setTheme('dark')
        useB = true
        // `b` is white in the dark theme, so React writes no background. Unistyles has to, and that fails.
        expect(() =>
            box.rerender(() => {
                isBroken = true
            }),
        ).toThrow('bad value')
        expect(box.view.style.background).toBe('black')

        isBroken = false
        // a change that gives the same values: without the failure before it, nothing would be written
        UnistylesRuntime.updateTheme('dark' as never, ((theme: Theme) => ({ ...theme })) as never)

        expect(box.view.style).toEqual({ background: 'white', opacity: 0.5 })
    })

    it('stops updating a component after it unmounts', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        const box = mountComponent(() => styles.box as Layer)

        box.unmount()
        UnistylesRuntime.setTheme('dark')

        expect(box.view.writes).toEqual([])
    })
})

describe('layout changes', () => {
    it('asks one component to render when no root can lay the views out', () => {
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap } }))
        const controller = createController()
        const boxes = Array.from({ length: 5 }, () => mountComponent(() => styles.box as Layer, { controller }))

        UnistylesRuntime.updateTheme('light', (theme: Theme) => ({ ...theme, gap: 16 }))

        for (const box of boxes) {
            expect(box.view.layout).toEqual({ padding: 16 })
        }

        expect(flushRenders()).toBe(1)
        expect(boxes.reduce((renders, box) => renders + box.renders, 0)).toBe(6)
    })

    it('asks the roots for a layout pass instead of rendering a component', () => {
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap } }))
        const boxes = Array.from({ length: 3 }, () => mountComponent(() => styles.box as Layer))
        let asked = 0

        const previous = setLayoutRequester(() => {
            asked++

            return true
        })

        try {
            UnistylesRuntime.updateTheme('light', (theme: Theme) => ({ ...theme, gap: 16 }))
        } finally {
            setLayoutRequester(previous)
        }

        expect(asked).toBe(1)
        expect(flushRenders()).toBe(0)
        expect(boxes.every((box) => box.renders === 1)).toBe(true)
    })

    it('treats a font size change as a layout change', () => {
        const styles = create((theme: Theme) => ({ label: { fontSize: theme.gap, color: theme.text } }))
        const label = mountComponent(() => styles.label as Layer, { kind: 'Text' })

        UnistylesRuntime.setTheme('dark')
        expect(label.view.text).toEqual({ fontSize: 8, color: 'white' })
        expect(flushRenders()).toBe(0)

        UnistylesRuntime.updateTheme('dark', (theme: Theme) => ({ ...theme, gap: 20 }))
        expect(label.view.text).toEqual({ fontSize: 20, color: 'white' })
        expect(flushRenders()).toBe(1)
    })
})

describe('rendering after an update that skipped React', () => {
    it('keeps the directly written values when nothing new is asked for', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background, opacity: 1 } }))
        const box = mountComponent(() => styles.box as Layer)

        UnistylesRuntime.setTheme('dark')
        box.rerender()

        expect(box.view.style).toEqual({ background: 'black', opacity: 1 })
    })

    it('writes a value React would skip because it matches what React rendered before', () => {
        // light: plain = white. dark: plain = black, inverted = white.
        const styles = create((theme: Theme) => ({
            plain: { background: theme.background },
            inverted: { background: theme.text },
        }))
        let isInverted = false
        const box = mountComponent(() => (isInverted ? styles.inverted : styles.plain) as Layer)

        // written to the view directly, React still remembers "white"
        UnistylesRuntime.setTheme('dark')
        expect(box.view.style).toEqual({ background: 'black' })

        // React is asked for "white" again and sees no change from its side
        isInverted = true
        box.rerender()

        expect(box.view.style).toEqual({ background: 'white' })
    })

    it('removes a directly written property that the next render no longer has', () => {
        const styles = create((theme: Theme) => ({
            box: theme.background === 'black' ? { opacity: 0.5, background: 'black' } : { background: 'white' },
            empty: {},
        }))
        let isEmpty = false
        const box = mountComponent(() => (isEmpty ? styles.empty : styles.box) as Layer)

        UnistylesRuntime.setTheme('dark')
        expect(box.view.style).toEqual({ opacity: 0.5, background: 'black' })

        isEmpty = true
        box.rerender()

        expect(box.view.style).toEqual({})
    })
})

describe('scoped theme', () => {
    it('uses its own theme and ignores the app theme', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        const scoped = mountComponent(() => styles.box as Layer, { scopedTheme: 'dark' })
        const plain = mountComponent(() => styles.box as Layer)

        expect(scoped.view.style).toEqual({ background: 'black' })
        expect(plain.view.style).toEqual({ background: 'white' })

        UnistylesRuntime.setTheme('dark')

        expect(scoped.view.writes).toEqual([])
        expect(plain.view.style).toEqual({ background: 'black' })
    })
})

describe('a component without a view', () => {
    it('renders again when what it was rendered with is out of date at the commit', () => {
        const styles = create((theme: Theme) => ({ plain: { opacity: 0.5 }, themed: { background: theme.background } }))
        let isThemed = false
        const box = mountComponent(() => (isThemed ? styles.themed : styles.plain) as Layer, { hasView: false })

        isThemed = true
        // The theme changes after the render and before the commit. The style the component had so far
        // does not read the theme, so the change itself asks nobody to render.
        box.rerender(() => UnistylesRuntime.setTheme('dark'))

        expect(flushRenders()).toBe(1)
        expect(box.view.style).toEqual({ background: 'black' })
    })
})

describe('an inline style or a layout prop', () => {
    it('tells a property that is set to undefined from one that is missing', () => {
        const styles = create({ box: { padding: 8, margin: 12 } })
        let layout: Record<string, unknown> = { padding: undefined }
        const box = mountComponent(() => [styles.box as Layer, layout as Layer])

        layout = { margin: undefined }
        box.rerender()

        // both objects have one key with the value undefined, and they are not the same style
        expect(box.instance.input?.layers[1]).toBe(layout as never)
    })
})

describe('a view that mounts late', () => {
    it('catches up with a change that landed between its render and its mount', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        // like a layout effect of a sibling that restores the saved theme
        const box = mountComponent(() => styles.box as Layer, { beforeMount: () => UnistylesRuntime.setTheme('dark') })

        expect(box.view.style).toEqual({ background: 'black' })
    })
})

describe('adaptive themes', () => {
    it('follow the system color scheme', () => {
        resetUnistyles()
        platform = createPlatform('dark')

        const { setPlatform } = require('../core/runtime') as typeof import('../core/runtime')

        setPlatform(platform)
        configure({ themes, settings: { adaptiveThemes: true } })

        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        const box = mountComponent(() => styles.box as Layer)

        expect(UnistylesRuntime.themeName).toBe('dark')
        expect(box.view.style).toEqual({ background: 'black' })

        platform.setColorScheme('light')

        expect(UnistylesRuntime.themeName).toBe('light')
        expect(box.view.style).toEqual({ background: 'white' })
        expect(box.renders).toBe(1)
    })
})

describe('screens', () => {
    it('gives each screen its own insets and updates only that screen', () => {
        const styles = create((_: Theme, rt: any) => ({ header: { paddingTop: rt.insets.top + 8 } }))
        const first = createController()
        const second = createController()

        second.setInsets({ top: 44 })

        const onFirst = mountComponent(() => styles.header as Layer, { controller: first })
        const onSecond = mountComponent(() => styles.header as Layer, { controller: second })

        expect(onFirst.view.layout).toEqual({ paddingTop: 8 })
        expect(onSecond.view.layout).toEqual({ paddingTop: 52 })

        first.setInsets({ top: 20 })

        expect(onFirst.view.layout).toEqual({ paddingTop: 28 })
        expect(onSecond.view.writes).toEqual([])
    })

    it('follows the keyboard', () => {
        const styles = create((_: Theme, rt: any) => ({ footer: { paddingBottom: rt.insets.bottom + rt.insets.ime } }))
        const controller = createController()
        const footer = mountComponent(() => styles.footer as Layer, { controller })

        controller.setKeyboardInset(300)

        expect(footer.view.layout).toEqual({ paddingBottom: 300 })
    })

    it('recomputes breakpoints when the screen resizes', () => {
        configure({ breakpoints: { xs: 0, md: 600 } })

        const styles = create({ box: { padding: { xs: 4, md: 24 } } })
        const controller = createController({ width: 400, height: 800 })
        const box = mountComponent(() => styles.box as Layer, { controller })

        expect(box.view.layout).toEqual({ padding: 4 })
        expect(UnistylesRuntime.breakpoint).toBe('xs')

        controller.setSize({ width: 900, height: 400 })

        expect(UnistylesRuntime.breakpoint).toBe('md')
        expect(box.view.layout).toEqual({ padding: 24 })
    })

    it('does not touch styles without breakpoints when the screen resizes', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        const controller = createController()
        const box = mountComponent(() => styles.box as Layer, { controller })

        controller.setSize({ width: 900, height: 400 })

        expect(box.view.writes).toEqual([])
    })
})

describe('compat mode', () => {
    it('translates React Native styles from a StyleSheet', () => {
        // the unit tests are compiled with the strict types
        configure({ settings: { mode: 'compat' as never } })

        const styles = create((theme: Theme) => ({
            box: { backgroundColor: theme.background, borderRadius: 12, padding: 8 },
        }))
        const box = mountComponent(() => styles.box as Layer)

        const maskedCorners = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']

        expect(box.view.style).toEqual({ background: 'white', cornerRadius: 12, maskedCorners })

        UnistylesRuntime.setTheme('dark')

        expect(box.view.style).toEqual({ background: 'black', cornerRadius: 12, maskedCorners })
        expect(box.view.writes).toEqual(['style.background'])
    })
})
