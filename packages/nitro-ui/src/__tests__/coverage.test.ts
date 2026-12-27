import type { LayoutStyleProps } from '@nitro/types/LayoutStyleProps'

// Unistyles registers its own View, Text and Image and splits styles itself, so it has to know every prop
// and every style property NitroUI has. These fail after a NitroUI update that adds one.
import { containerStylePropSetters, imageStylePropSetters, stylePropSetters } from '@nitro/StylePropSetters'
import { viewRegistry } from '@nitro/ViewRegistry'
import { describe, expect, it, spyOn } from 'bun:test'

import { toBuckets } from '../core/vocabulary'
import { IMAGE_TYPE, TEXT_TYPE, VIEW_TYPE } from '../host/views'

const setters = viewRegistry.propSetters as Record<string, Record<string, unknown>>

const bucketOf = (key: string) => {
    // it warns about the ones it doesn't know, which is what is being asked here
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const buckets = toBuckets({ [key]: 1 }, 'strict')

    warn.mockRestore()

    return (['layout', 'style', 'text'] as const).find((name) => buckets[name] !== undefined)
}

// `satisfies` makes the type check fail when NitroUI adds a layout property
const LAYOUT = {
    position: 1,
    top: 1,
    right: 1,
    bottom: 1,
    left: 1,
    flex: 1,
    flexDirection: 1,
    flexWrap: 1,
    gap: 1,
    rowGap: 1,
    columnGap: 1,
    flexShrink: 1,
    flexGrow: 1,
    justifyContent: 1,
    alignItems: 1,
    alignSelf: 1,
    width: 1,
    height: 1,
    aspectRatio: 1,
    minWidth: 1,
    maxWidth: 1,
    minHeight: 1,
    maxHeight: 1,
    margin: 1,
    marginHorizontal: 1,
    marginVertical: 1,
    marginTop: 1,
    marginBottom: 1,
    marginLeft: 1,
    marginRight: 1,
    padding: 1,
    paddingTop: 1,
    paddingBottom: 1,
    paddingLeft: 1,
    paddingRight: 1,
    paddingHorizontal: 1,
    paddingVertical: 1,
    overflow: 1,
    borderWidth: 1,
} satisfies Record<keyof LayoutStyleProps, 1>

describe('Unistyles knows everything NitroUI has', () => {
    for (const [name, type] of [
        ['View', VIEW_TYPE],
        ['Text', TEXT_TYPE],
        ['Image', IMAGE_TYPE],
    ] as const) {
        it(`the props of ${name}`, () => {
            const known = setters[type] as Record<string, unknown>
            // `uni` carries these: styles, and the typography of a Text. Its children are passed as `text`.
            const carried = (prop: string) =>
                prop === 'style' ||
                prop === 'layout' ||
                (name === 'Text' && (prop === 'children' || bucketOf(prop) === 'text'))
            const missing = Object.keys(setters[name] ?? {}).filter((prop) => !carried(prop) && !(prop in known))

            expect(Object.keys(setters[name] ?? {}).length).toBeGreaterThan(3)
            expect(missing).toEqual([])
        })
    }

    it('the style properties', () => {
        const names = [...containerStylePropSetters.keys(), ...imageStylePropSetters.keys()]

        expect(names.filter((name) => bucketOf(name) !== 'style')).toEqual([])
    })

    // host/nitro.ts writes these itself. One that is missing here is missing there too.
    it('the style properties of only a View or only an Image', () => {
        const shared = new Set<string>(stylePropSetters.keys())
        const special = (names: Iterable<string>) => [...names].filter((name) => !shared.has(name)).sort()

        expect(special(containerStylePropSetters.keys())).toEqual(['androidBoxShadowRenderer', 'boxShadow'])
        expect(special(imageStylePropSetters.keys())).toEqual(['filter', 'tintColor'])
    })

    it('the layout properties', () => {
        expect(Object.keys(LAYOUT).filter((name) => bucketOf(name) !== 'layout')).toEqual([])
    })
})
