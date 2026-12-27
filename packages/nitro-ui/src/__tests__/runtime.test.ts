// StyleSheet.configure, UnistylesRuntime and what `rt` tells a StyleSheet.
import { beforeEach, describe, expect, it, spyOn } from 'bun:test'

import type { Layer } from '../core/input'

import { matchesMq, mq } from '../core/mq'
import { configure, UnistylesRuntime } from '../core/runtime'
import { state } from '../core/state'
import { StyleSheet } from '../core/stylesheet'
import { createController, createPlatform, flushRenders, mountComponent, resetUnistyles } from './helpers'

const themes = {
    light: { background: 'white', text: 'black', gap: (value: number) => value * 8 },
    dark: { background: 'black', text: 'white', gap: (value: number) => value * 8 },
    sepia: { background: 'beige', text: 'brown', gap: (value: number) => value * 8 },
}

type Theme = (typeof themes)['light']

const create = (source: object | ((theme: Theme, rt: any) => object)) =>
    StyleSheet.create(source as never) as unknown as Record<string, Layer & ((...args: Array<unknown>) => Layer)> & {
        useVariants(variants: object): Record<string, Layer>
    }
const runtime = UnistylesRuntime as any

let platform: ReturnType<typeof createPlatform>

beforeEach(() => {
    platform = resetUnistyles()
})

describe('StyleSheet.configure', () => {
    it('selects the only theme when there is one', () => {
        configure({ themes: { light: themes.light } } as never)

        expect(runtime.themeName).toBe('light')
    })

    it('takes the initial theme as a name or as a function', () => {
        configure({ themes, settings: { initialTheme: () => 'sepia' } } as never)
        expect(runtime.themeName).toBe('sepia')

        configure({ settings: { initialTheme: 'dark' } } as never)
        expect(runtime.themeName).toBe('dark')
        expect(runtime.getTheme().background).toBe('black')
        expect(runtime.getTheme('sepia').background).toBe('beige')
    })

    it('rejects a configuration that can not work', () => {
        expect(() => configure({ themes, settings: { initialTheme: 'nope' } } as never)).toThrow(
            '"nope" is not registered',
        )
        expect(() =>
            configure({ themes: { sepia: themes.sepia }, settings: { adaptiveThemes: true } } as never),
        ).toThrow('"light" and "dark"')
        expect(() => configure({ themes, settings: { adaptiveThemes: true, initialTheme: 'light' } } as never)).toThrow(
            "can't be set together",
        )
        expect(() => configure({ breakpoints: { sm: 100, md: 600 } } as never)).toThrow('has to start at 0')
    })

    it('registers breakpoints and reports the current one', () => {
        const controller = createController({ width: 700, height: 400 })

        configure({ themes, breakpoints: { xs: 0, md: 600, xl: 1200 }, settings: { initialTheme: 'light' } } as never)
        mountComponent(() => ({ opacity: 1 }), { controller })

        expect(runtime.breakpoints).toEqual({ xs: 0, md: 600, xl: 1200 })
        expect(runtime.breakpoint).toBe('md')
        expect(runtime.screen).toEqual({ width: 700, height: 400 })
        expect(runtime.isLandscape).toBe(true)
        expect(runtime.isPortrait).toBe(false)

        controller.setSize({ width: 400, height: 700 })

        expect(runtime.breakpoint).toBe('xs')
        expect(runtime.isPortrait).toBe(true)
    })
})

describe('UnistylesRuntime', () => {
    beforeEach(() => {
        configure({ themes, settings: { initialTheme: 'light' } } as never)
    })

    it('does nothing for the theme that is already selected, and rejects one that is not registered', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        const box = mountComponent(() => styles.box as Layer)

        runtime.setTheme('light')
        expect(box.view.writes).toEqual([])
        expect(() => runtime.setTheme('nope')).toThrow('"nope" is not registered')
        expect(() => runtime.updateTheme('nope', (theme: Theme) => theme)).toThrow('"nope" is not registered')
    })

    it('keeps a change to a theme that is not selected for when it is', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        const box = mountComponent(() => styles.box as Layer)

        runtime.setTheme('dark')
        runtime.setTheme('light')
        box.view.writes = []
        // the dark result is cached, and has to go
        runtime.updateTheme('dark', (theme: Theme) => ({ ...theme, background: 'navy' }))

        expect(box.view.writes).toEqual([])

        runtime.setTheme('dark')

        expect(box.view.style).toEqual({ background: 'navy' })
    })

    it('ignores setTheme while adaptive themes are on, with a warning', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        runtime.setAdaptiveThemes(true)
        runtime.setTheme('sepia')

        expect(runtime.themeName).toBe('light')
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
    })

    it('follows the color scheme only while adaptive themes are on', () => {
        const styles = create((theme: Theme, rt: any) => ({
            box: { background: theme.background, opacity: rt.hasAdaptiveThemes ? 1 : 0.5 },
        }))
        const box = mountComponent(() => styles.box as Layer)

        platform.setColorScheme('dark')
        expect(runtime.colorScheme).toBe('dark')
        expect(box.view.style).toEqual({ background: 'white', opacity: 0.5 })

        runtime.setAdaptiveThemes(true)
        expect(runtime.hasAdaptiveThemes).toBe(true)
        expect(box.view.style).toEqual({ background: 'black', opacity: 1 })

        platform.setColorScheme('light')
        expect(box.view.style).toEqual({ background: 'white', opacity: 1 })

        runtime.setAdaptiveThemes(false)
        platform.setColorScheme('dark')
        expect(runtime.themeName).toBe('light')
        expect(box.view.style).toEqual({ background: 'white', opacity: 0.5 })
        expect(box.renders).toBe(1)
    })

    it('refuses adaptive themes without a light and a dark theme', () => {
        resetUnistyles()
        configure({ themes: { sepia: themes.sepia }, settings: { initialTheme: 'sepia' } } as never)

        expect(() => runtime.setAdaptiveThemes(true)).toThrow('"light" and "dark"')
    })

    it('reports the insets of the screen that reports the size', () => {
        const controller = createController()

        controller.setInsets({ top: 47, bottom: 34 })
        mountComponent(() => ({ opacity: 1 }), { controller })
        controller.setKeyboardInset(300)

        expect(runtime.insets.top).toBe(47)
        expect(runtime.insets.bottom).toBe(34)
        expect(runtime.insets.left).toBe(0)
        expect(runtime.insets.right).toBe(0)
        expect(runtime.insets.ime).toBe(300)
        expect(runtime.miniRuntime.themeName).toBe('light')
        expect(runtime.miniRuntime.insets.top).toBe(47)
    })

    it('reports a style that a view rejects when the change came from the platform, instead of throwing into it', () => {
        const error = spyOn(console, 'error').mockImplementation(() => {})
        const report = spyOn(globalThis, 'reportError').mockImplementation(() => {})
        const styles = create((_: Theme, rt: any) => ({ box: { paddingTop: rt.insets.top } }))
        const controller = createController()
        const box = mountComponent(() => styles.box as Layer, { controller })

        Object.defineProperty(box.view, 'layout', {
            value: new Proxy(
                {},
                {
                    set() {
                        throw new Error('bad value')
                    },
                },
            ),
        })

        expect(() => controller.setInsets({ top: 20 })).not.toThrow()
        expect(error).toHaveBeenCalledTimes(1)
        // NitroUI hands it to the app's crash reporter
        expect(report).toHaveBeenCalledTimes(1)
        error.mockRestore()
        report.mockRestore()
    })
})

describe('the screen that reports the size', () => {
    beforeEach(() => {
        configure({ themes, breakpoints: { xs: 0, md: 600 }, settings: { initialTheme: 'light' } } as never)
    })

    it('is the visible one of two tabs when the device rotates, as the hidden tab does not hear about it', () => {
        const styles = create({ row: { flexDirection: { xs: 'column', md: 'row' } } })
        const home = createController({ width: 402, height: 874 })
        const variants = createController({ width: 402, height: 874 })
        const onHome = mountComponent(() => styles.row as Layer, { controller: home })
        const onVariants = mountComponent(() => styles.row as Layer, { controller: variants })

        // only the visible tab is laid out, so only it is told the new size
        variants.setSize({ width: 874, height: 402 })

        expect(runtime.screen).toEqual({ width: 874, height: 402 })
        expect(runtime.breakpoint).toBe('md')
        expect(runtime.isLandscape).toBe(true)
        // both tabs are ready for the new size
        expect(onVariants.view.layout).toEqual({ flexDirection: 'row' })
        expect(onHome.view.layout).toEqual({ flexDirection: 'row' })

        // the other tab is shown, and learns the size everyone already uses
        home.setSize({ width: 874, height: 402 })
        expect(runtime.screen).toEqual({ width: 874, height: 402 })

        // and back, this time the other tab is the visible one
        home.setSize({ width: 402, height: 874 })
        expect(runtime.screen).toEqual({ width: 402, height: 874 })
        expect(runtime.breakpoint).toBe('xs')
    })

    it('does not follow a sheet, which starts as big as the screen behind it and then shrinks', () => {
        const main = createController({ width: 402, height: 874 })
        // NitroUI creates the sheet with the frame of the screen, its own height arrives a moment later
        const sheet = createController({ width: 402, height: 874 })

        mountComponent(() => ({ opacity: 1 }), { controller: main })
        mountComponent(() => ({ opacity: 1 }), { controller: sheet })

        sheet.setSize({ width: 402, height: 423 })
        expect(runtime.screen).toEqual({ width: 402, height: 874 })

        // the user drags the sheet to its full height, and back
        sheet.setSize({ width: 402, height: 800 })
        sheet.setSize({ width: 402, height: 423 })
        expect(runtime.screen).toEqual({ width: 402, height: 874 })
        expect(runtime.breakpoint).toBe('xs')
    })

    it('follows the screen that reports the size when the window is resized, and a screen that outgrows it', () => {
        const main = createController({ width: 1000, height: 800 })
        const sheet = createController({ width: 400, height: 300 })

        mountComponent(() => ({ opacity: 1 }), { controller: main })
        mountComponent(() => ({ opacity: 1 }), { controller: sheet })

        // a window that gets smaller (split view)
        main.setSize({ width: 500, height: 800 })
        expect(runtime.screen).toEqual({ width: 500, height: 800 })
        expect(runtime.breakpoint).toBe('xs')

        sheet.setSize({ width: 400, height: 500 })
        expect(runtime.screen).toEqual({ width: 500, height: 800 })

        // the biggest screen is the one that counts
        sheet.setSize({ width: 900, height: 800 })
        expect(runtime.screen).toEqual({ width: 900, height: 800 })
        expect(runtime.breakpoint).toBe('md')
    })
})

describe("the screen size where screens sit under the app's root view", () => {
    beforeEach(() => {
        configure({ themes, breakpoints: { xs: 0, md: 600 }, settings: { initialTheme: 'light' } } as never)
    })

    it('is the size of the root view: the window, whatever the screens under it measure', () => {
        let window = { width: 411, height: 914 }
        const root = { getFrame: () => window }
        // the content of a screen is smaller than the window: bars take their part
        const stack = createController({ width: 411, height: 730 }, root)
        const tab = createController({ width: 411, height: 810 }, root)
        const sheet = createController({ width: 411, height: 400 }, root)
        const styles = create({ row: { flexDirection: { xs: 'column', md: 'row' } } })
        const onStack = mountComponent(() => styles.row as Layer, { controller: stack })

        mountComponent(() => ({ opacity: 1 }), { controller: tab })
        mountComponent(() => ({ opacity: 1 }), { controller: sheet })

        expect(runtime.screen).toEqual({ width: 411, height: 914 })

        // The device is turned while the tab is visible. Its content is not the old one with width and
        // height swapped, and the screens that are not visible hear nothing.
        window = { width: 914, height: 411 }
        tab.setSize({ width: 914, height: 307 })

        expect(runtime.screen).toEqual({ width: 914, height: 411 })
        expect(runtime.breakpoint).toBe('md')
        expect(runtime.isLandscape).toBe(true)
        expect(onStack.view.layout).toEqual({ flexDirection: 'row' })

        // a sheet that changes its height says nothing about the window
        sheet.setSize({ width: 914, height: 200 })
        expect(runtime.screen).toEqual({ width: 914, height: 411 })

        window = { width: 411, height: 914 }
        sheet.setSize({ width: 411, height: 400 })
        expect(runtime.screen).toEqual({ width: 411, height: 914 })
        expect(runtime.breakpoint).toBe('xs')
    })
})

describe('rt in a StyleSheet', () => {
    beforeEach(() => {
        configure({ themes, breakpoints: { xs: 0, md: 600 }, settings: { initialTheme: 'light' } } as never)
    })

    it('updates a style when the value it read changes, and only then', () => {
        const styles = create((_: Theme, rt: any) => ({
            breakpoint: { opacity: rt.breakpoint === 'md' ? 1 : 0.5 },
            orientation: { opacity: rt.isLandscape ? 1 : 0.5, translateX: rt.isPortrait ? 1 : 2 },
            width: { translateX: rt.screen.width },
            scheme: { opacity: rt.colorScheme === 'dark' ? 1 : 0.5 },
            themeName: { opacity: rt.themeName === 'dark' ? 1 : 0.5 },
        }))
        const controller = createController({ width: 400, height: 800 })
        const mounted = Object.fromEntries(
            ['breakpoint', 'orientation', 'width', 'scheme', 'themeName'].map((name) => [
                name,
                mountComponent(() => styles[name] as Layer, { controller }),
            ]),
        ) as Record<string, ReturnType<typeof mountComponent>>
        const written = () =>
            Object.fromEntries(
                Object.entries(mounted).map(([name, component]) => [name, component.view.writes.splice(0)]),
            )

        // a bit wider, the same breakpoint and orientation
        controller.setSize({ width: 450, height: 800 })
        expect(written()).toEqual({
            breakpoint: [],
            orientation: [],
            width: ['style.translateX'],
            scheme: [],
            themeName: [],
        })

        // landscape, and across the breakpoint
        controller.setSize({ width: 800, height: 450 })
        expect(written()).toEqual({
            breakpoint: ['style.opacity'],
            orientation: ['style.opacity', 'style.translateX'],
            width: ['style.translateX'],
            scheme: [],
            themeName: [],
        })

        platform.setColorScheme('dark')
        expect(written()).toEqual({
            breakpoint: [],
            orientation: [],
            width: [],
            scheme: ['style.opacity'],
            themeName: [],
        })

        runtime.setTheme('dark')
        expect(written()).toEqual({
            breakpoint: [],
            orientation: [],
            width: [],
            scheme: [],
            themeName: ['style.opacity'],
        })
        expect(flushRenders()).toBe(0)
    })

    it('gives the theme as it is registered: functions, keys and nested values', () => {
        let seen: Record<string, unknown> = {}
        const styles = create((theme: Theme) => {
            seen = {
                keys: Object.keys(theme),
                hasGap: 'gap' in theme,
                copy: { ...theme }.background,
                descriptor: Object.getOwnPropertyDescriptor(theme, 'text')?.value,
            }

            return { box: { padding: theme.gap(2), background: theme.background } }
        })
        const box = mountComponent(() => styles.box as Layer)

        expect(box.view.layout).toEqual({ padding: 16 })
        expect(seen).toEqual({ keys: ['background', 'text', 'gap'], hasGap: true, copy: 'white', descriptor: 'black' })
    })

    it('says which theme is missing when a scoped theme is not registered', () => {
        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))

        expect(() => mountComponent(() => styles.box as Layer, { scopedTheme: 'nope' })).toThrow(
            '"nope" is not registered',
        )
    })
})

describe('media queries', () => {
    const matches = (query: symbol, width: number, height: number) => matchesMq(String(query), { width, height })

    beforeEach(() => {
        configure({ breakpoints: { xs: 0, md: 600, 'big tablet': 1000 } } as never)
    })

    it('match a width, a height, or both', () => {
        expect(matches(mq.only.width(100, 200), 150, 0)).toBe(true)
        expect(matches(mq.only.width(100, 200), 250, 0)).toBe(false)
        expect(matches(mq.only.height(100, 200), 0, 150)).toBe(true)
        expect(matches(mq.only.height(100, 200), 150, 250)).toBe(false)
        expect(matches(mq.width(100, 200).and.height(300, 400), 150, 350)).toBe(true)
        expect(matches(mq.width(100, 200).and.height(300, 400), 150, 500)).toBe(false)
        expect(matches(mq.height(300, 400).and.width(100, 200), 150, 350)).toBe(true)
        expect(matches(mq.height(300, 400).and.width(100, 200), 250, 350)).toBe(false)
    })

    it('are open at the end that is left out', () => {
        expect(matches(mq.only.width(600), 5000, 0)).toBe(true)
        expect(matches(mq.only.width(null, 600), 0, 0)).toBe(true)
        expect(matches(mq.only.width(null, 600), 601, 0)).toBe(false)
        expect(matches(mq.only.height(), 0, 123456)).toBe(true)
    })

    it('take breakpoint names, also with a space, and mixed with numbers', () => {
        expect(matches(mq.only.width('md' as never, 'big tablet' as never), 800, 0)).toBe(true)
        expect(matches(mq.only.width('md' as never, 'big tablet' as never), 1200, 0)).toBe(false)
        expect(matches(mq.only.width('big tablet' as never), 1200, 0)).toBe(true)
        expect(matches(mq.only.width(100, 'md' as never), 300, 0)).toBe(true)
    })

    it('never match when the range is upside down or the text is not a query', () => {
        expect(matches(mq.only.width(500, 100), 300, 0)).toBe(false)
        expect(matchesMq('md', { width: 800, height: 600 })).toBe(false)
        expect(matchesMq(':w[100]', { width: 100, height: 0 })).toBe(true)
        expect(matchesMq(':w[100]', { width: 101, height: 0 })).toBe(false)
    })

    it('decide a value in a StyleSheet and follow the screen', () => {
        configure({ themes, settings: { initialTheme: 'light' } } as never)

        const styles = create({
            box: {
                opacity: {
                    xs: 0.25,
                    [mq.only.height(500) as unknown as string]: 0.75,
                    [mq.width(700).and.height(700) as unknown as string]: 1,
                },
            },
        })
        const controller = createController({ width: 400, height: 400 })
        const box = mountComponent(() => styles.box as Layer, { controller })

        expect(box.view.style).toEqual({ opacity: 0.25 })

        controller.setSize({ width: 400, height: 600 })
        expect(box.view.style).toEqual({ opacity: 0.75 })

        controller.setSize({ width: 800, height: 800 })
        // the first query that matches wins, in the order they are written
        expect(box.view.style).toEqual({ opacity: 0.75 })
        expect(state.screen).toEqual({ width: 800, height: 800 })
    })
})
