import { beforeEach, describe, expect, it, spyOn } from 'bun:test'

import { matchesMq, mq } from '../core/mq'
import { resolveStyle } from '../core/resolve'
import { configure } from '../core/runtime'
import { state } from '../core/state'
import { mergeBuckets, shallowEqual, toBuckets, translateCompat } from '../core/vocabulary'
import { resetUnistyles } from './helpers'

const ALL_CORNERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']

beforeEach(() => {
    resetUnistyles()
})

const setScreen = (width: number, height: number) => {
    state.screen = { width, height }
}

describe('breakpoints', () => {
    beforeEach(() => {
        configure({ breakpoints: { xs: 0, md: 500, xl: 1200 } })
    })

    it('uses the closest breakpoint at or below the current one', () => {
        const style = { padding: { xs: 8, md: 16 }, gap: { xl: 4 } }

        setScreen(300, 800)
        expect(resolveStyle(style, undefined)).toEqual({ padding: 8 })

        setScreen(900, 800)
        expect(resolveStyle(style, undefined)).toEqual({ padding: 16 })

        setScreen(1300, 800)
        expect(resolveStyle(style, undefined)).toEqual({ padding: 16, gap: 4 })
    })

    it('prefers a matching media query over breakpoints', () => {
        const style = { padding: { xs: 8, [mq.only.width(200, 400) as unknown as string]: 99 } }

        setScreen(300, 800)
        expect(resolveStyle(style, undefined)).toEqual({ padding: 99 })

        setScreen(450, 800)
        expect(resolveStyle(style, undefined)).toEqual({ padding: 8 })
    })

    it('builds media queries from numbers and breakpoint names', () => {
        expect(String(mq.only.width('md' as never, 'xl' as never))).toBe(':w[md, xl]')
        expect(String(mq.width(100).and.height(null, 300))).toBe(':w[100, Infinity]:h[0, 300]')
    })

    it('looks breakpoint names up when the query is matched', () => {
        const query = String(mq.only.width('md' as never, 'xl' as never))

        expect(matchesMq(query, { width: 800, height: 600 })).toBe(true)
        expect(matchesMq(query, { width: 400, height: 600 })).toBe(false)

        // registered later, eg. a StyleSheet object created before StyleSheet.configure ran
        configure({ breakpoints: { xs: 0, md: 900, xl: 1200 } })

        expect(matchesMq(query, { width: 800, height: 600 })).toBe(false)
        expect(matchesMq(query, { width: 1000, height: 600 })).toBe(true)
    })

    it('never matches a query with a breakpoint that is not registered', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        expect(matchesMq(String(mq.only.width('tablet' as never)), { width: 800, height: 600 })).toBe(false)
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
    })

    it('takes decimal numbers in media queries', () => {
        const style = { padding: { xs: 8, [mq.only.width(299.5, 400.5) as unknown as string]: 99 } }

        setScreen(300, 800)
        expect(resolveStyle(style, undefined)).toEqual({ padding: 99 })

        setScreen(299, 800)
        expect(resolveStyle(style, undefined)).toEqual({ padding: 8 })
    })

    it('ignores the orientation once breakpoints are registered, like react-native-unistyles', () => {
        const style = { padding: { landscape: 1, portrait: 2 }, gap: { md: 3, landscape: 4 } }

        setScreen(300, 800)
        expect(resolveStyle(style, undefined)).toEqual({})

        setScreen(800, 300)
        expect(resolveStyle(style, undefined)).toEqual({ gap: 3 })

        setScreen(450, 300)
        expect(resolveStyle(style, undefined)).toEqual({})
    })

    it('resolves breakpoints inside shadows', () => {
        const style = { boxShadow: [{ offsetX: 0, offsetY: { xs: 1, md: 4 }, color: 'black' }] }

        setScreen(900, 800)
        expect(resolveStyle(style, undefined)).toEqual({ boxShadow: [{ offsetX: 0, offsetY: 4, color: 'black' }] })
    })

    it('leaves objects that are not breakpoints alone', () => {
        const gradient = { type: 'linear-gradient', colors: ['red', 'blue'], start: { x: 0, y: 0 } }

        expect(resolveStyle({ background: gradient }, undefined).background).toBe(gradient)
    })
})

describe('orientation', () => {
    it('is used when no breakpoints are registered', () => {
        const style = { flexDirection: { portrait: 'column', landscape: 'row' } }

        setScreen(400, 800)
        expect(resolveStyle(style, undefined)).toEqual({ flexDirection: 'column' })

        setScreen(800, 400)
        expect(resolveStyle(style, undefined)).toEqual({ flexDirection: 'row' })
    })
})

describe('variants', () => {
    const style = {
        padding: 4,
        variants: {
            size: {
                small: { padding: 8 },
                big: { padding: 24 },
                default: { padding: 12 },
            },
            isPrimary: {
                true: { background: 'blue' },
                false: { background: 'gray' },
            },
        },
        compoundVariants: [{ size: 'big', isPrimary: true, styles: { borderWidth: 2 } }],
    }

    it('keeps the base value when a variant has none for the current breakpoint', () => {
        configure({ breakpoints: { xs: 0, md: 500 } })

        const responsive = { padding: 4, gap: 2, variants: { size: { big: { padding: { md: 24 }, gap: undefined } } } }

        setScreen(300, 800)
        // `gap: undefined` is there on purpose, so it removes the base value
        expect(resolveStyle(responsive, { size: 'big' })).toEqual({ padding: 4 })

        setScreen(900, 800)
        expect(resolveStyle(responsive, { size: 'big' })).toEqual({ padding: 24 })
    })

    it('uses the default option of a group named like an Object method', () => {
        const named = { variants: { toString: { default: { padding: 2 }, big: { padding: 6 } } } }

        expect(resolveStyle(named, undefined)).toEqual({ padding: 2 })
        expect(resolveStyle(named, { toString: 'big' })).toEqual({ padding: 6 })
    })

    it('uses the default option when nothing is selected', () => {
        expect(resolveStyle(style, undefined)).toEqual({ padding: 12 })
        expect(resolveStyle(style, { size: undefined })).toEqual({ padding: 12 })
    })

    it('applies nothing for a selected option the style does not have, like the native parser', () => {
        expect(resolveStyle(style, { size: 'unknown' })).toEqual({ padding: 4 })
        expect(resolveStyle(style, { size: 'toString' })).toEqual({ padding: 4 })
    })

    it('lets a compound variant ask for the default option', () => {
        const withDefault = {
            variants: { size: { big: { padding: 24 }, default: { padding: 12 } } },
            compoundVariants: [{ size: 'default', styles: { borderWidth: 1 } }],
        }

        expect(resolveStyle(withDefault, undefined)).toEqual({ padding: 12, borderWidth: 1 })
        expect(resolveStyle(withDefault, { size: 'big' })).toEqual({ padding: 24 })
    })

    it('ignores an object that is neither a value nor values per breakpoint', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        configure({ breakpoints: { xs: 0, md: 500 } })

        expect(resolveStyle({ padding: {}, margin: { xl: 4 }, background: { xl: 'red' }, gap: 2 }, undefined)).toEqual({
            gap: 2,
        })
        expect(warn).toHaveBeenCalledTimes(3)
        warn.mockRestore()
    })

    it('applies the selected variants over the base style', () => {
        expect(resolveStyle(style, { size: 'small', isPrimary: false })).toEqual({ padding: 8, background: 'gray' })
    })

    it('applies a compound variant only when every condition matches', () => {
        expect(resolveStyle(style, { size: 'big', isPrimary: true })).toEqual({
            padding: 24,
            background: 'blue',
            borderWidth: 2,
        })
        expect(resolveStyle(style, { size: 'big', isPrimary: false })).toEqual({ padding: 24, background: 'gray' })
    })
})

describe('strict mode', () => {
    it('routes properties to layout, style and text', () => {
        expect(
            toBuckets(
                { padding: 8, flex: 1, background: 'red', cornerRadius: 4, fontSize: 20, color: 'white' },
                'strict',
            ),
        ).toEqual({
            layout: { padding: 8, flex: 1 },
            style: { background: 'red', cornerRadius: 4 },
            text: { fontSize: 20, color: 'white' },
        })
    })

    it('warns about React Native names and drops them', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        expect(toBuckets({ backgroundColor: 'red', padding: 8 }, 'strict')).toEqual({
            layout: { padding: 8 },
            style: undefined,
            text: undefined,
        })
        expect(warn).toHaveBeenCalledTimes(1)
        expect(String(warn.mock.calls[0]?.[0])).toContain("mode: 'compat'")
        warn.mockRestore()
    })
})

describe('compat mode', () => {
    it('renames React Native properties', () => {
        expect(translateCompat({ backgroundColor: 'red', borderCurve: 'continuous', marginStart: 4, end: 2 })).toEqual({
            background: 'red',
            cornerCurve: 'continuous',
            marginLeft: 4,
            right: 2,
        })
    })

    it('still takes the NitroUI names', () => {
        expect(translateCompat({ background: 'red', cornerRadius: 8 })).toEqual({ background: 'red', cornerRadius: 8 })
    })

    it('turns a transform array into flat properties', () => {
        expect(
            translateCompat({
                transform: [{ translateX: 10 }, { scale: 2 }, { rotate: '45deg' }, { rotateZ: `${Math.PI}rad` }],
            }),
        ).toEqual({ translateX: 10, scale: 2, rotate: 180 })
    })

    it('maps one radius to all corners and per-corner radii to masked corners', () => {
        expect(translateCompat({ borderRadius: 12 })).toEqual({ cornerRadius: 12, maskedCorners: ALL_CORNERS })
        expect(translateCompat({ borderTopLeftRadius: 8, borderTopRightRadius: 8 })).toEqual({
            cornerRadius: 8,
            maskedCorners: ['topLeft', 'topRight'],
        })
    })

    it('lets a later style round every corner again', () => {
        const top = toBuckets({ borderTopLeftRadius: 8, borderTopRightRadius: 8 }, 'compat')
        const all = toBuckets({ borderRadius: 8 }, 'compat')

        expect(mergeBuckets(top, all).style).toEqual({ cornerRadius: 8, maskedCorners: ALL_CORNERS })
        expect(mergeBuckets(top, toBuckets({ borderRadius: 0 }, 'compat')).style).toEqual({
            cornerRadius: 0,
            maskedCorners: ALL_CORNERS,
        })
    })

    it("takes NitroUI's radius next to a React Native radius of one corner", () => {
        expect(translateCompat({ cornerRadius: 12, borderTopLeftRadius: 0 })).toEqual({
            cornerRadius: 12,
            maskedCorners: ['topRight', 'bottomLeft', 'bottomRight'],
        })
    })

    it('warns about a radius that is not a number', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        expect(translateCompat({ borderRadius: '50%' })).toEqual({ cornerRadius: 0, maskedCorners: ALL_CORNERS })
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
    })

    it('sets nothing for a property that is undefined', () => {
        expect(translateCompat({ inset: 10, top: undefined })).toEqual({ top: 10, right: 10, bottom: 10, left: 10 })
        expect(translateCompat({ backgroundColor: 'red', background: undefined })).toEqual({ background: 'red' })
    })

    it('is not confused by names that every object has', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        expect(translateCompat({ fontWeight: 'toString', textAlign: 'constructor' })).toEqual({
            fontWeight: 'toString',
            textAlign: 'constructor',
        })
        expect(toBuckets({ toString: 1 }, 'strict')).toEqual({ layout: undefined, style: undefined, text: undefined })
        expect(String(warn.mock.calls[0]?.[0])).toContain('has no equivalent')
        warn.mockRestore()
    })

    it('lets single edges win over inset, wherever they are written', () => {
        expect(translateCompat({ top: 5, inset: 0 })).toEqual({ top: 5, right: 0, bottom: 0, left: 0 })
        expect(translateCompat({ inset: 0, left: 5 })).toEqual({ top: 0, right: 0, bottom: 0, left: 5 })
    })

    it('reads every angle unit React Native has', () => {
        expect(translateCompat({ transform: [{ rotate: '0.5turn' }] })).toEqual({ rotate: 180 })
        expect(translateCompat({ transform: [{ rotate: '100grad' }] })).toEqual({ rotate: 90 })
        expect(translateCompat({ transform: [{ rotate: '-90deg' }] })).toEqual({ rotate: -90 })
        expect(translateCompat({ transform: [{ rotate: 30 }] })).toEqual({ rotate: 30 })
    })

    it('drops an angle or an aspect ratio it can not read, with a warning', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        expect(translateCompat({ transform: [{ rotate: 'half' }] })).toEqual({})
        expect(translateCompat({ aspectRatio: 'auto' })).toEqual({})
        expect(translateCompat({ aspectRatio: '16/0' })).toEqual({})
        expect(warn).toHaveBeenCalledTimes(3)
        warn.mockRestore()

        expect(translateCompat({ aspectRatio: '16 / 9' })).toEqual({ aspectRatio: 16 / 9 })
        expect(translateCompat({ aspectRatio: '1.5' })).toEqual({ aspectRatio: 1.5 })
    })

    it('maps font weights and text alignment', () => {
        expect(translateCompat({ fontWeight: '600', textAlign: 'right' })).toEqual({
            fontWeight: 'semibold',
            textAlign: 'end',
        })
        expect(translateCompat({ fontWeight: 'bold', textAlign: 'center' })).toEqual({
            fontWeight: 'bold',
            textAlign: 'center',
        })
    })

    it('routes a translated style like a strict one', () => {
        expect(toBuckets({ flex: 1, backgroundColor: 'red', borderRadius: 4, fontWeight: 700 }, 'compat')).toEqual({
            layout: { flex: 1 },
            style: { background: 'red', cornerRadius: 4, maskedCorners: ALL_CORNERS },
            text: { fontWeight: 'bold' },
        })
    })

    it('warns about properties NitroUI can not express', () => {
        const warn = spyOn(console, 'warn').mockImplementation(() => {})

        expect(toBuckets({ zIndex: 2, padding: 1 }, 'compat')).toEqual({
            layout: { padding: 1 },
            style: undefined,
            text: undefined,
        })
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
    })
})

describe('comparing styles', () => {
    it('tells a property that is undefined from one that is missing', () => {
        expect(shallowEqual({ padding: undefined }, { margin: undefined })).toBe(false)
        expect(shallowEqual({ padding: undefined }, { padding: undefined })).toBe(true)
        expect(
            shallowEqual(
                { background: { colors: ['red'], start: undefined } },
                { background: { colors: ['red'], end: undefined } },
            ),
        ).toBe(false)
    })

    it('compares gradients and shadows by what they hold', () => {
        expect(
            shallowEqual({ boxShadow: [{ offsetX: 0, color: 'red' }] }, { boxShadow: [{ offsetX: 0, color: 'red' }] }),
        ).toBe(true)
        expect(
            shallowEqual({ boxShadow: [{ offsetX: 0, color: 'red' }] }, { boxShadow: [{ offsetX: 1, color: 'red' }] }),
        ).toBe(false)
    })
})
