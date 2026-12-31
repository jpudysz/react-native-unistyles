import { parseBoxShadowString } from '../core/parseBoxShadow'

describe('parseBoxShadowString', () => {
    it('keeps a fully transparent color', () => {
        for (const color of ['transparent', '#00000000', 'rgba(0, 0, 0, 0)']) {
            expect(parseBoxShadowString(`0 2px 4px ${color}`)).toEqual([
                { offsetX: 0, offsetY: 2, blurRadius: 4, spreadDistance: 0, color },
            ])
        }
    })

    it('keeps a transparent color written first or after inset', () => {
        expect(parseBoxShadowString('transparent 1px 1px')).toEqual([
            { offsetX: 1, offsetY: 1, blurRadius: 0, spreadDistance: 0, color: 'transparent' },
        ])
        expect(parseBoxShadowString('inset 1px 1px transparent')).toEqual([
            { inset: true, offsetX: 1, offsetY: 1, blurRadius: 0, spreadDistance: 0, color: 'transparent' },
        ])
    })

    it('still leaves out a color that is not valid', () => {
        expect(parseBoxShadowString('0 2px 4px notacolor')).toEqual([
            { offsetX: 0, offsetY: 2, blurRadius: 4, spreadDistance: 0 },
        ])
    })
})
