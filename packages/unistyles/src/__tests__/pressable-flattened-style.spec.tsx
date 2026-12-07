// Animated.createAnimatedComponent flattens a Pressable's style array into one object, so the
// Unistyle's secret key arrives next to inline values that must reach the native view too (#1401)
import type React from 'react'

import { Pressable } from '../components/native/Pressable.native'

jest.mock('../specs', () => ({
    UnistylesShadowRegistry: {
        add: () => {},
        remove: () => {},
        getScopedTheme: () => undefined,
        setScopedTheme: () => {},
    },
}))

// the component is rendered as a plain function, outside of React
jest.mock('react', () => {
    const actual = jest.requireActual('react')

    return {
        ...actual,
        useContext: () => null,
        useRef: (value: unknown) => ({ current: value }),
        useLayoutEffect: () => {},
    }
})

type Element = React.ReactElement<{ style: (state: { pressed: boolean }) => Record<string, unknown> }>

const unistyle = {
    uni__getStyles: () => ({ alignItems: 'center', flexDirection: 'row' }),
}

const render = (style: Record<string, unknown>) =>
    (Pressable as unknown as { render: (props: unknown, ref: unknown) => Element }).render({ style }, null)

describe('Pressable (native) with a flattened style', () => {
    it('keeps the inline values next to the Unistyle', () => {
        const element = render({
            unistyles_shape: unistyle,
            backgroundColor: 'red',
            padding: 16,
            opacity: 0.5,
        })

        expect(element.props.style({ pressed: false })).toEqual({
            backgroundColor: 'red',
            padding: 16,
            opacity: 0.5,
            alignItems: 'center',
            flexDirection: 'row',
            unistyles_shape: unistyle,
        })
    })

    it("lets the Unistyle's live values win over the flattened copies", () => {
        const element = render({
            unistyles_shape: unistyle,
            alignItems: 'stretch',
            backgroundColor: 'red',
        })

        expect(element.props.style({ pressed: false })).toMatchObject({
            alignItems: 'center',
            backgroundColor: 'red',
        })
    })

    it('passes a style without a Unistyle through unchanged', () => {
        const style = { backgroundColor: 'red', padding: 16 }

        expect(render(style).props.style({ pressed: false })).toBe(style)
    })
})
