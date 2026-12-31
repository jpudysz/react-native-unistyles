import { convertUnistyles } from '../web/convert'

const runtime = { breakpoints: { sm: 0, md: 600 } } as never

describe('transform on web', () => {
    it('converts values without breakpoints', () => {
        expect(convertUnistyles({ transform: [{ translateX: 5 }, { scale: 2 }] }, runtime)).toEqual({
            transform: 'translateX(5px) scale(2)',
        })
    })

    it('keeps the order and the values without breakpoints next to ones set per breakpoint', () => {
        expect(convertUnistyles({ transform: [{ scale: { md: 2 } }, { translateX: 5 }] } as never, runtime)).toEqual({
            transform: 'translateX(5px)',
            md: { transform: 'scale(2) translateX(5px)' },
        })
    })

    it('uses the nearest smaller breakpoint when a value has no entry for one', () => {
        expect(
            convertUnistyles({ transform: [{ rotate: { sm: '45deg' } }, { translateX: { md: 5 } }] } as never, runtime),
        ).toEqual({
            transform: '',
            sm: { transform: 'rotate(45deg)' },
            md: { transform: 'rotate(45deg) translateX(5px)' },
        })
    })
})
