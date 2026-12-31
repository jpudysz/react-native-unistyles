import { parseBoxShadowString } from '../core/parseBoxShadow'

describe('parseBoxShadowString', () => {
    it('parses a shadow written on one line', () => {
        expect(parseBoxShadowString('0 2px 4px red')).toEqual([
            { offsetX: 0, offsetY: 2, blurRadius: 4, spreadDistance: 0, color: 'red' },
        ])
    })

    it('treats a newline between values as a space', () => {
        const expected = [{ offsetX: 0, offsetY: 2, blurRadius: 4, spreadDistance: 0, color: 'red' }]

        expect(parseBoxShadowString('0 2px\n4px red')).toEqual(expected)
        expect(parseBoxShadowString('0\n2px\n4px\nred')).toEqual(expected)
    })

    it('parses several shadows written on separate lines', () => {
        expect(parseBoxShadowString('0 0 0 1px red,\n0 0 0 2px blue')).toEqual([
            { offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 1, color: 'red' },
            { offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 2, color: 'blue' },
        ])
        expect(parseBoxShadowString('1px 1px 2px\nred,\ninset 0\n0 3px #fff')).toEqual([
            { offsetX: 1, offsetY: 1, blurRadius: 2, spreadDistance: 0, color: 'red' },
            { inset: true, offsetX: 0, offsetY: 0, blurRadius: 3, spreadDistance: 0, color: '#fff' },
        ])
    })
})
