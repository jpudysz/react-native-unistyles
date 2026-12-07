// Input an app should not produce, and moments that are rare. None of them may crash or go stale.
import { beforeEach, describe, expect, it, spyOn } from 'bun:test'

import type { Layer } from '../core/input'

import { matchesMq, mq } from '../core/mq'
import { resolveStyle } from '../core/resolve'
import { configure, UnistylesRuntime } from '../core/runtime'
import { StyleSheet } from '../core/stylesheet'
import { shallowEqual, toBuckets, translateCompat } from '../core/vocabulary'
import { createController, createPlatform, flushRenders, mountComponent, resetUnistyles } from './helpers'

const themes = {
    light: { background: 'white', text: 'black', gap: 8 },
    dark: { background: 'black', text: 'white', gap: 16 },
}

type Theme = (typeof themes)['light']

const create = (source: object | ((theme: Theme, rt: any) => object)) =>
    StyleSheet.create(source as never) as unknown as Record<string, Layer & ((...args: Array<unknown>) => Layer)> & {
        useVariants(variants: object): Record<string, Layer>
    }
const runtime = UnistylesRuntime as any
const quietly = <T>(run: () => T): { result: T; warnings: Array<string> } => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})

    try {
        return { result: run(), warnings: warn.mock.calls.map((call) => String(call[0])) }
    } finally {
        warn.mockRestore()
    }
}

let platform: ReturnType<typeof createPlatform>

beforeEach(() => {
    platform = resetUnistyles()
    configure({ themes, settings: { initialTheme: 'light' } } as never)
})

describe('compat mode with styles it can only partly translate', () => {
    it('drops a transform that is not an array, and the entries it does not know', () => {
        const { result, warnings } = quietly(() => [
            translateCompat({ transform: 'rotate(45deg)', opacity: 1 }),
            translateCompat({ transform: [null, 5, { translateX: 4 }, { skewX: '10deg' }, { translateY: '50%' }] }),
        ])

        expect(result).toEqual([{ opacity: 1 }, { translateX: 4 }])
        expect(warnings.length).toBe(3)
    })

    it('uses the biggest radius when corners differ, and says so', () => {
        const { result, warnings } = quietly(() =>
            translateCompat({ borderRadius: 4, borderTopLeftRadius: 12, borderBottomEndRadius: 0 }),
        )

        expect(result).toEqual({ cornerRadius: 12, maskedCorners: ['topLeft', 'topRight', 'bottomLeft'] })
        expect(warnings.join()).toContain('one radius per view')
    })

    it('drops the values that are the default in NitroUI, and warns about display none', () => {
        const { result, warnings } = quietly(() =>
            translateCompat({ width: 'auto', height: 'auto', display: 'none', textAlign: 'auto', flex: 1 }),
        )

        expect(result).toEqual({ flex: 1, textAlign: undefined })
        expect(warnings.join()).toContain('display: none')
    })

    it('names the mode in the warning about a React Native name in strict mode', () => {
        const { result, warnings } = quietly(() =>
            toBuckets({ backgroundColor: 'red', borderRadius: 4, transform: [], padding: 1 }, 'strict'),
        )

        expect(result).toEqual({ layout: { padding: 1 }, style: undefined, text: undefined })
        expect(warnings.filter((warning) => warning.includes("mode: 'compat'")).length).toBe(3)
    })
})

describe('comparing values', () => {
    it('sees arrays of different lengths, an array next to an object, and native objects as different', () => {
        class Native {}

        expect(shallowEqual({ maskedCorners: ['topLeft'] }, { maskedCorners: ['topLeft', 'topRight'] })).toBe(false)
        expect(shallowEqual({ filter: [] }, { filter: {} })).toBe(false)
        expect(shallowEqual({ font: new Native() }, { font: new Native() })).toBe(false)
        expect(shallowEqual({ padding: 1 }, { padding: 1, margin: 2 })).toBe(false)
        expect(shallowEqual(undefined, {})).toBe(false)
    })
})

describe('a StyleSheet that is not written as expected', () => {
    it('ignores functions and broken variants inside a style', () => {
        const style = {
            padding: 4,
            onPress: () => {},
            variants: { size: 'big', tone: { accent: { opacity: 0.5 } } },
            compoundVariants: [null, 'nope', { tone: 'accent', styles: { margin: 2 } }],
        }

        expect(resolveStyle(style as never, { tone: 'accent' })).toEqual({ padding: 4, opacity: 0.5, margin: 2 })
        expect(resolveStyle(undefined as never, undefined)).toEqual({})
    })

    it('treats a dynamic function that returns nothing as an empty style', () => {
        const styles = create({ maybe: (isOn: boolean) => (isOn ? { opacity: 0.5 } : undefined) })
        const box = mountComponent(() => styles.maybe?.(false) as Layer)

        expect(box.view.style).toEqual({})
    })

    it('says so when a dynamic function is passed without calling it', () => {
        const styles = create({ sized: (width: number) => ({ width }) })
        const { result, warnings } = quietly(() => mountComponent(() => styles.sized as Layer))

        expect(result.view.layout).toEqual({})
        expect(warnings.join()).toContain('call it to get a style')
    })

    it('lists its styles like an object', () => {
        const styles = create((theme: Theme) => ({
            box: { padding: theme.gap },
            sized: (width: number) => ({ width }),
        }))

        expect('box' in styles).toBe(true)
        expect('nope' in styles).toBe(false)
        expect('useVariants' in styles).toBe(true)
        expect(Object.keys(styles)).toEqual(['box', 'sized'])
        expect(Object.getOwnPropertyDescriptor(styles, 'nope')).toBeUndefined()
        expect(Object.getOwnPropertyDescriptor(styles, 'box')?.value).toBe(styles.box)
        expect(styles.useVariants({ size: undefined })).toBe(styles as never)
    })

    it('gives the same styles for the same variants in any order', () => {
        const styles = create({
            box: { variants: { size: { big: { padding: 8 } }, tone: { dark: { background: 'black' } } } },
        })

        expect(styles.useVariants({ tone: 'dark', size: 'big' })).toBe(
            styles.useVariants({ size: 'big', tone: 'dark' }),
        )
        expect(styles.useVariants({ size: 'big' })).not.toBe(styles.useVariants({ size: 'big', tone: 'dark' }))
    })
})

describe('styles that depend on different things in one StyleSheet', () => {
    it('recomputes only the style that depends on what changed', () => {
        configure({ breakpoints: { xs: 0, md: 600 } } as never)

        // neither the theme nor `rt` is read in the body, so the StyleSheet itself never runs again
        const styles = create({
            responsive: { padding: { xs: 4, md: 24 } },
            rotating: { gap: { [mq.only.height(600)]: 1, [mq.only.height(0, 599)]: 2 } },
            fixed: { opacity: 0.5 },
        })
        const controller = createController({ width: 400, height: 800 })
        const responsive = mountComponent(() => styles.responsive as Layer, { controller })
        const rotating = mountComponent(() => styles.rotating as Layer, { controller })
        const fixed = mountComponent(() => styles.fixed as Layer, { controller })

        controller.setSize({ width: 500, height: 400 })

        expect(responsive.view.writes).toEqual([])
        expect(rotating.view.layout).toEqual({ gap: 2 })
        expect(fixed.view.writes).toEqual([])

        controller.setSize({ width: 700, height: 400 })

        expect(responsive.view.layout).toEqual({ padding: 24 })
    })
})

describe('properties a view does not have', () => {
    it('are kept away from it, each kind of view from the others', () => {
        const styles = create({
            all: {
                tintColor: 'red',
                filter: [],
                boxShadow: [],
                background: { type: 'linear-gradient', colors: ['red', 'blue'] },
                opacity: 0.5,
            },
        })
        const { result } = quietly(() => ({
            view: mountComponent(() => styles.all as Layer, { kind: 'View' }),
            image: mountComponent(() => styles.all as Layer, { kind: 'Image' }),
            other: mountComponent(() => styles.all as Layer, { kind: 'Other' }),
            any: mountComponent(() => styles.all as Layer, { kind: 'Any', hasView: false }),
        }))

        expect(Object.keys(result.view.view.style).sort()).toEqual(['background', 'boxShadow', 'opacity'])
        expect(Object.keys(result.image.view.style).sort()).toEqual(['filter', 'opacity', 'tintColor'])
        expect(Object.keys(result.other.view.style).sort()).toEqual(['opacity'])
        expect(Object.keys(result.any.view.style).sort()).toEqual([
            'background',
            'boxShadow',
            'filter',
            'opacity',
            'tintColor',
        ])
    })
})

describe('a render that asks for something else', () => {
    it('is told from one that asks for the same', () => {
        const styles = create((theme: Theme) => ({
            sized: (width: number, label?: string) => ({ width, opacity: label ? 1 : 0.5 }),
            a: { padding: theme.gap },
            b: { padding: 2 },
        }))
        let layers: Array<Layer> = [styles.sized?.(10) as Layer]
        const box = mountComponent(() => layers)
        const rendered = () => {
            box.view.writes = []
            box.rerender()

            return box.view.writes
        }

        expect(rendered()).toEqual([])

        layers = [styles.sized?.(10, 'x') as Layer]
        expect(rendered()).toEqual(['style.opacity'])

        layers = [styles.sized?.(10, 'x') as Layer, styles.a as Layer]
        expect(rendered()).toEqual(['layout.padding'])

        layers = [styles.sized?.(10, 'x') as Layer, styles.b as Layer]
        expect(rendered()).toEqual(['layout.padding'])

        layers = [styles.sized?.(10, 'x') as Layer, { padding: 2 }]
        expect(rendered()).toEqual([])
    })

    it('repairs the view when the write before it had failed', () => {
        const styles = create((theme: Theme) => ({
            box: { background: theme.background, opacity: theme.gap === 16 ? 0.5 : 1 },
        }))
        const box = mountComponent(() => styles.box as Layer)
        let isBroken = true

        Object.defineProperty(box.view, 'style', {
            value: new Proxy(
                {},
                {
                    set(target, key, value) {
                        if (isBroken && key === 'opacity') {
                            throw new Error('bad value')
                        }

                        return Reflect.set(target, key, value)
                    },
                },
            ),
        })

        expect(() => runtime.setTheme('dark')).toThrow('bad value')

        isBroken = false
        // a render with the same style: from React's side nothing changed, so React writes nothing
        box.rerender()

        expect(box.view.style).toEqual({ background: 'black', opacity: 0.5 })
    })

    it('repairs the view when it is shown again after a write failed', () => {
        const styles = create((theme: Theme) => ({ box: { opacity: theme.gap === 16 ? 0.5 : 1 } }))
        const box = mountComponent(() => styles.box as Layer)
        let isBroken = true

        Object.defineProperty(box.view, 'style', {
            value: new Proxy(
                {},
                {
                    set(target, key, value) {
                        if (isBroken) {
                            throw new Error('bad value')
                        }

                        return Reflect.set(target, key, value)
                    },
                },
            ),
        })

        expect(() => runtime.setTheme('dark')).toThrow('bad value')

        isBroken = false
        // hidden and shown again by <Activity>, with no change in between
        box.unmount()
        box.instance.ref(box.view)

        expect(box.view.style).toEqual({ opacity: 0.5 })
    })
})

describe('a layout change that nobody rendered for', () => {
    it('asks for a render when it reaches a view at its mount', () => {
        const styles = create((theme: Theme) => ({ box: { padding: theme.gap } }))
        const box = mountComponent(() => styles.box as Layer, { beforeMount: () => runtime.setTheme('dark') })

        expect(box.view.layout).toEqual({ padding: 16 })
        expect(flushRenders()).toBe(1)
    })
})

describe('the color scheme', () => {
    it('reaches what is already on the screen when the platform tells it late', async () => {
        resetUnistyles()

        let isReady = false
        const late = createPlatform('dark')
        const { setPlatform } = await import('../core/runtime')

        setPlatform({
            getColorScheme: () => {
                if (!isReady) {
                    throw new Error('no window yet')
                }

                return late.getColorScheme()
            },
            addColorSchemeListener: late.addColorSchemeListener,
        })
        configure({ themes, settings: { adaptiveThemes: true } } as never)

        const styles = create((theme: Theme) => ({ box: { background: theme.background } }))
        const box = mountComponent(() => styles.box as Layer)

        // drawn with the scheme that was assumed
        expect(box.view.style).toEqual({ background: 'white' })

        isReady = true
        expect(runtime.colorScheme).toBe('dark')
        await Promise.resolve()

        expect(box.view.style).toEqual({ background: 'black' })
        expect(box.renders).toBe(1)
        void platform
    })
})

describe('media queries built from changing numbers', () => {
    it('do not make the cache of parsed queries grow forever', () => {
        for (let width = 0; width < 1200; width++) {
            expect(matchesMq(String(mq.only.width(width, width + 10)), { width: width + 5, height: 0 })).toBe(true)
        }

        expect(matchesMq(String(mq.only.width(0, 10)), { width: 5, height: 0 })).toBe(true)
    })
})
