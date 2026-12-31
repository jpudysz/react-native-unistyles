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

    it('uses the nearest smaller breakpoint when a value has no entry for one', () => {
        expect(
            convertUnistyles(
                {
                    boxShadow: [{ offsetX: 0, offsetY: { sm: 2, md: 8 }, blurRadius: { sm: 4 }, color: 'red' }],
                } as never,
                runtime,
            ),
        ).toEqual({
            sm: { boxShadow: '0 2px 4px 0 red' },
            md: { boxShadow: '0 8px 4px 0 red' },
        })
    })

    it('converts shadows that use different breakpoints', () => {
        expect(
            convertUnistyles(
                {
                    boxShadow: [
                        { offsetX: 0, offsetY: { sm: 2 }, color: 'red' },
                        { offsetX: 0, offsetY: 1, blurRadius: { md: 16 }, color: { md: 'blue' } },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            sm: { boxShadow: '0 2px 0 0 red, 0 1px 0 0 #000' },
            md: { boxShadow: '0 2px 0 0 red, 0 1px 16px 0 blue' },
        })
    })

    it('uses the default below the first breakpoint of a value', () => {
        expect(
            convertUnistyles(
                {
                    boxShadow: [
                        {
                            offsetX: { md: 1 },
                            offsetY: { md: 8 },
                            blurRadius: { sm: 4 },
                            spreadDistance: { md: 2 },
                            color: { md: 'red' },
                            inset: { md: true },
                        },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            sm: { boxShadow: '0 0 4px 0 #000' },
            md: { boxShadow: 'inset 1px 8px 4px 2px red' },
        })
    })

    it('uses the default for a value without any entry', () => {
        expect(convertUnistyles({ boxShadow: [{ offsetX: 1, offsetY: {}, color: 'red' }] } as never, runtime)).toEqual({
            boxShadow: '1px 0 0 0 red',
        })
    })

    it('compares breakpoints by width, not by the order they are written in', () => {
        const unsortedRuntime = { breakpoints: { sm: 0, xl: 1200, md: 600, lg: 900 } } as never

        expect(
            convertUnistyles(
                {
                    boxShadow: [
                        { offsetX: 0, offsetY: { xl: 8, sm: 2 }, blurRadius: { lg: 9, sm: 1, md: 6 }, color: 'red' },
                    ],
                } as never,
                unsortedRuntime,
            ),
        ).toEqual({
            sm: { boxShadow: '0 2px 1px 0 red' },
            md: { boxShadow: '0 2px 6px 0 red' },
            lg: { boxShadow: '0 2px 9px 0 red' },
            xl: { boxShadow: '0 8px 9px 0 red' },
        })
    })

    it('uses the breakpoint at the min width of a media query', () => {
        // what mq.only.width(700) and mq.only.width(null, 500) return
        const wide = ':w[700, Infinity]'
        const narrow = ':w[0, 500]'

        expect(
            convertUnistyles(
                {
                    boxShadow: [
                        {
                            offsetX: 0,
                            offsetY: { sm: 2, md: 8 },
                            blurRadius: { [wide]: 16, [narrow]: 1 },
                            color: 'red',
                        },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            sm: { boxShadow: '0 2px 0 0 red' },
            md: { boxShadow: '0 8px 0 0 red' },
            [wide]: { boxShadow: '0 8px 16px 0 red' },
            [narrow]: { boxShadow: '0 2px 1px 0 red' },
        })
    })

    it('uses the breakpoint at 0 for a height media query and an orientation', () => {
        // what mq.only.height(700) returns
        const tall = ':h[700, Infinity]'

        expect(
            convertUnistyles(
                {
                    boxShadow: [
                        {
                            offsetX: 0,
                            offsetY: { sm: 2, md: 8 },
                            blurRadius: { [tall]: 16, landscape: 4 },
                            color: 'red',
                        },
                    ],
                } as never,
                runtime,
            ),
        ).toEqual({
            sm: { boxShadow: '0 2px 0 0 red' },
            md: { boxShadow: '0 8px 0 0 red' },
            [tall]: { boxShadow: '0 2px 16px 0 red' },
            landscape: { boxShadow: '0 2px 4px 0 red' },
        })
    })
})
