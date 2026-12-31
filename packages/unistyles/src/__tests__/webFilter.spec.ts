import { convertUnistyles } from '../web/convert'

const runtime = { breakpoints: { sm: 0, md: 600 } } as never

describe('filter on web', () => {
    it('adds px only to blur', () => {
        expect(
            convertUnistyles(
                {
                    filter: [
                        { brightness: 0.5 },
                        { contrast: 2 },
                        { grayscale: 1 },
                        { invert: 1 },
                        { opacity: 0.3 },
                        { saturate: 2 },
                        { sepia: 0.5 },
                        { blur: 4 },
                    ],
                },
                runtime,
            ),
        ).toEqual({
            filter: 'brightness(0.5) contrast(2) grayscale(1) invert(1) opacity(0.3) saturate(2) sepia(0.5) blur(4px)',
        })
    })

    it('leaves a hueRotate number without a unit, React Native rejects it too', () => {
        expect(convertUnistyles({ filter: [{ hueRotate: 90 }] }, runtime)).toEqual({ filter: 'hue-rotate(90)' })
        expect(convertUnistyles({ filter: [{ hueRotate: '90deg' }] }, runtime)).toEqual({
            filter: 'hue-rotate(90deg)',
        })
    })

    it('keeps string values as they are', () => {
        expect(
            convertUnistyles({ filter: [{ brightness: '50%' }, { hueRotate: '0.5turn' }, { blur: '1rem' }] }, runtime),
        ).toEqual({
            filter: 'brightness(50%) hue-rotate(0.5turn) blur(1rem)',
        })
    })

    it('converts a number for each breakpoint', () => {
        expect(convertUnistyles({ filter: [{ brightness: { sm: 0.5, md: 1.5 } }] } as never, runtime)).toEqual({
            filter: '',
            sm: { filter: 'brightness(0.5)' },
            md: { filter: 'brightness(1.5)' },
        })
    })

    it('keeps filters without breakpoints next to ones set per breakpoint', () => {
        expect(convertUnistyles({ filter: [{ blur: 4 }, { brightness: { md: 0.5 } }] } as never, runtime)).toEqual({
            filter: 'blur(4px)',
            md: { filter: 'blur(4px) brightness(0.5)' },
        })
    })

    it('uses the nearest smaller breakpoint when a filter has no entry for one', () => {
        expect(
            convertUnistyles({ filter: [{ blur: { sm: 4 } }, { brightness: { md: 0.5 } }] } as never, runtime),
        ).toEqual({
            filter: '',
            sm: { filter: 'blur(4px)' },
            md: { filter: 'blur(4px) brightness(0.5)' },
        })
    })

    it('converts dropShadow values set per breakpoint', () => {
        expect(
            convertUnistyles(
                {
                    filter: [
                        { blur: 1 },
                        {
                            dropShadow: {
                                offsetX: 0,
                                offsetY: { sm: 2, md: 8 },
                                standardDeviation: { sm: 4 },
                                color: 'red',
                            },
                        },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            filter: 'blur(1px)',
            sm: { filter: 'blur(1px) drop-shadow(red 0 2px 4px)' },
            md: { filter: 'blur(1px) drop-shadow(red 0 8px 4px)' },
        })
    })

    it('converts a whole dropShadow set per breakpoint', () => {
        expect(
            convertUnistyles(
                {
                    filter: [
                        {
                            dropShadow: {
                                sm: { offsetX: 1, offsetY: 1, color: 'red' },
                                md: { offsetX: 2, offsetY: 2, color: 'red' },
                            },
                        },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            filter: '',
            sm: { filter: 'drop-shadow(red 1px 1px 0)' },
            md: { filter: 'drop-shadow(red 2px 2px 0)' },
        })
    })

    it('reads a media query next to breakpoints', () => {
        // what mq.only.width(700) returns
        const wide = ':w[700, Infinity]'

        expect(
            convertUnistyles(
                { filter: [{ blur: { sm: 1, md: 4 } }, { brightness: { [wide]: 0.5 } }] } as never,
                runtime,
            ),
        ).toEqual({
            filter: '',
            sm: { filter: 'blur(1px)' },
            md: { filter: 'blur(4px)' },
            [wide]: { filter: 'blur(4px) brightness(0.5)' },
        })
    })

    it('converts a dropShadow and a filter that use different breakpoints', () => {
        expect(
            convertUnistyles(
                {
                    filter: [{ dropShadow: { offsetX: 1, offsetY: { sm: 2 }, color: 'red' } }, { blur: { md: 4 } }],
                } as never,
                runtime,
            ),
        ).toEqual({
            filter: '',
            sm: { filter: 'drop-shadow(red 1px 2px 0)' },
            md: { filter: 'drop-shadow(red 1px 2px 0) blur(4px)' },
        })
    })

    it('uses the default for a dropShadow value without any entry', () => {
        expect(
            convertUnistyles({ filter: [{ dropShadow: { offsetX: 1, offsetY: {}, color: 'red' } }] } as never, runtime),
        ).toEqual({ filter: 'drop-shadow(red 1px 0 0)' })
    })

    it('leaves out a null filter', () => {
        expect(convertUnistyles({ filter: [{ blur: null }, { brightness: 0.5 }] } as never, runtime)).toEqual({
            filter: 'brightness(0.5)',
        })
    })
})
