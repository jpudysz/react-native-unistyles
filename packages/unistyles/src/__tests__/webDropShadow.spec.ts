import { convertUnistyles } from '../web/convert'

const runtime = { breakpoints: { sm: 0, md: 600 } } as never

describe('dropShadow on web', () => {
    it('keeps a dropShadow string', () => {
        expect(convertUnistyles({ filter: [{ dropShadow: '2px 4px 1px red' }] }, runtime)).toEqual({
            filter: 'drop-shadow(2px 4px 1px red)',
        })
    })

    it('keeps a dropShadow string next to other filters', () => {
        expect(convertUnistyles({ filter: [{ blur: 2 }, { dropShadow: '2px 4px red' }] }, runtime)).toEqual({
            filter: 'blur(2px) drop-shadow(2px 4px red)',
        })
    })

    it('keeps a dropShadow string set per breakpoint', () => {
        expect(
            convertUnistyles({ filter: [{ dropShadow: { sm: '1px 1px red', md: '2px 2px blue' } }] } as never, runtime),
        ).toEqual({
            filter: '',
            sm: { filter: 'drop-shadow(1px 1px red)' },
            md: { filter: 'drop-shadow(2px 2px blue)' },
        })
    })

    it('still converts a dropShadow object', () => {
        expect(
            convertUnistyles({ filter: [{ dropShadow: { offsetX: 1, offsetY: 2, color: 'red' } }] }, runtime),
        ).toEqual({
            filter: 'drop-shadow(red 1px 2px 0)',
        })
    })

    it('keeps the order the filters are written in', () => {
        expect(convertUnistyles({ filter: [{ dropShadow: '2px 4px red' }, { blur: 2 }] }, runtime)).toEqual({
            filter: 'drop-shadow(2px 4px red) blur(2px)',
        })
    })

    it('converts every dropShadow', () => {
        expect(
            convertUnistyles(
                {
                    filter: [
                        { dropShadow: '1px 1px red' },
                        { blur: 2 },
                        { dropShadow: { offsetX: 3, offsetY: 4, color: 'blue' } },
                    ],
                },
                runtime,
            ),
        ).toEqual({
            filter: 'drop-shadow(1px 1px red) blur(2px) drop-shadow(blue 3px 4px 0)',
        })
    })

    it('converts several shadows set per breakpoint', () => {
        expect(
            convertUnistyles(
                {
                    filter: [
                        { dropShadow: { offsetX: 1, offsetY: { sm: 2, md: 8 }, color: 'red' } },
                        { dropShadow: { md: '3px 3px blue' } },
                        { dropShadow: '5px 5px green' },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            filter: 'drop-shadow(5px 5px green)',
            sm: { filter: 'drop-shadow(red 1px 2px 0) drop-shadow(5px 5px green)' },
            md: { filter: 'drop-shadow(red 1px 8px 0) drop-shadow(3px 3px blue) drop-shadow(5px 5px green)' },
        })
    })

    it('leaves out a dropShadow without a value', () => {
        expect(
            convertUnistyles(
                { filter: [{ dropShadow: undefined }, { dropShadow: null }, { blur: 2 }] } as never,
                runtime,
            ),
        ).toEqual({ filter: 'blur(2px)' })
    })

    it('leaves out a dropShadow without a value for a breakpoint', () => {
        expect(
            convertUnistyles(
                {
                    filter: [
                        { dropShadow: '1px 1px red' },
                        { dropShadow: { sm: undefined, md: '3px 3px blue' } },
                        { dropShadow: { sm: { offsetX: 5, offsetY: 5, color: 'green' }, md: null } },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            filter: 'drop-shadow(1px 1px red)',
            sm: { filter: 'drop-shadow(1px 1px red) drop-shadow(green 5px 5px 0)' },
            md: { filter: 'drop-shadow(1px 1px red) drop-shadow(3px 3px blue)' },
        })
    })
})
