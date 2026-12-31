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
})
