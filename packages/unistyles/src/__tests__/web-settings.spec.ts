import { UnistylesState } from '../web/state'

jest.mock('../web/services', () => ({}))

const createState = () => {
    const services = {
        runtime: { colorScheme: 'light' },
        listener: { initListeners: jest.fn() },
        registry: { css: { addTheme: jest.fn() } },
    }

    return new UnistylesState(services as never)
}

const themes = { light: { colors: {} }, dark: { colors: {} } }

describe('StyleSheet.configure settings on web', () => {
    it('throws on a settings key it does not know, like native', () => {
        const state = createState()

        expect(() => state.init({ themes, settings: { adaptiveTheme: true } as never })).toThrow(
            "StyleSheet.configure's settings received unexpected key: 'adaptiveTheme'",
        )
    })

    it('accepts every documented settings key, including the native-only one', () => {
        const state = createState()

        expect(() =>
            state.init({
                themes,
                settings: { initialTheme: 'light', CSSVars: false, nativeBreakpointsMode: 'points' } as never,
            }),
        ).not.toThrow()
        expect(state.themeName).toBe('light')
    })
})
