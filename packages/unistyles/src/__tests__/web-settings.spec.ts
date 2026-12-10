import { UnistylesState } from '../web/state'

jest.mock('../web/services', () => ({}))

const createServices = () => ({
    runtime: { colorScheme: 'light' },
    listener: { initListeners: jest.fn() },
    registry: { css: { addTheme: jest.fn() } },
})

const createState = (services = createServices()) => new UnistylesState(services as never)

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

    it('registers nothing when a key is unexpected, so a corrected configure still applies', () => {
        const services = createServices()
        const state = createState(services)

        expect(() => state.init({ themes, settings: { adaptiveTheme: true } as never })).toThrow()
        expect(state.isInitialized).toBe(false)
        expect(state.themes.size).toBe(0)
        expect(services.registry.css.addTheme).not.toHaveBeenCalled()

        state.init({ themes, settings: { initialTheme: 'dark' } as never })

        expect(state.isInitialized).toBe(true)
        expect(state.themeName).toBe('dark')
    })
})
