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

    it('reads a media query next to breakpoints', () => {
        // what mq.only.width(700) returns
        const wide = ':w[700, Infinity]'

        expect(
            convertUnistyles(
                { transform: [{ translateX: { sm: 1, md: 5 } }, { scale: { [wide]: 2 } }] } as never,
                runtime,
            ),
        ).toEqual({
            transform: '',
            sm: { transform: 'translateX(1px)' },
            md: { transform: 'translateX(5px)' },
            [wide]: { transform: 'translateX(5px) scale(2)' },
        })
    })

    it('keeps a matrix next to a value set per breakpoint', () => {
        expect(
            convertUnistyles({ transform: [{ matrix: [1, 0, 0, 1, 0, 0] }, { scale: { md: 2 } }] } as never, runtime),
        ).toEqual({
            transform: 'matrix(1,0,0,1,0,0)',
            md: { transform: 'matrix(1,0,0,1,0,0) scale(2)' },
        })
    })

    it('leaves out a null transform', () => {
        expect(convertUnistyles({ transform: [{ scale: null }, { translateX: 5 }] } as never, runtime)).toEqual({
            transform: 'translateX(5px)',
        })
    })
})
