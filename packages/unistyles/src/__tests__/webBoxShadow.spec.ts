import { convertUnistyles } from '../web/convert'

const runtime = { breakpoints: { sm: 0, md: 600 } } as never

describe('boxShadow array on web', () => {
    it('converts a shadow object', () => {
        expect(
            convertUnistyles(
                { boxShadow: [{ offsetX: 1, offsetY: 2, blurRadius: 3, spreadDistance: 4, color: 'red' }] },
                runtime,
            ),
        ).toEqual({ boxShadow: '1px 2px 3px 4px red' })
    })

    it('converts several shadows', () => {
        expect(
            convertUnistyles(
                {
                    boxShadow: [
                        { offsetX: 0, offsetY: 2, blurRadius: 4, color: 'rgba(0, 0, 0, 0.2)' },
                        { offsetX: 0, offsetY: 0, spreadDistance: 1, color: 'blue', inset: true },
                    ],
                },
                runtime,
            ),
        ).toEqual({ boxShadow: '0 2px 4px 0 rgba(0, 0, 0, 0.2), inset 0 0 0 1px blue' })
    })

    it('converts values set per breakpoint', () => {
        expect(
            convertUnistyles(
                {
                    boxShadow: [{ offsetX: 0, offsetY: { sm: 2, md: 8 }, blurRadius: { sm: 4, md: 16 }, color: 'red' }],
                } as never,
                runtime,
            ),
        ).toEqual({
            sm: { boxShadow: '0 2px 4px 0 red' },
            md: { boxShadow: '0 8px 16px 0 red' },
        })
    })
})
