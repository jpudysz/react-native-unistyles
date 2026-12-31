import { convertUnistyles } from '../web/convert'

const runtime = { breakpoints: { sm: 0, md: 600 } } as never

describe('dropShadow string on web', () => {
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
})
