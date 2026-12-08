import { UnistyleDependency } from '../specs/NativePlatform'
import { Orientation } from '../specs/types'
import { UnistylesRuntime } from '../web/runtime'

jest.mock('../web/services', () => ({}))

type MockColorScheme = 'light' | 'dark' | 'unspecified'

const cleanupBrowserGlobals = () => {
    // @ts-expect-error cleanup of browser globals
    delete globalThis.window
    // @ts-expect-error cleanup of browser globals
    delete globalThis.document
    // @ts-expect-error cleanup of browser globals
    delete globalThis.screen
}

const createMockClassList = (initialClasses: Array<string> = []) => {
    const tokens = new Set(initialClasses)
    const assertValidToken = (token: string) => {
        if (token === '' || /\s/.test(token)) {
            const err = new Error('The token provided must not be empty or contain whitespace.')

            err.name = 'SyntaxError'
            throw err
        }
    }

    return {
        add: jest.fn((...items: Array<string>) => {
            items.forEach((item) => {
                assertValidToken(item)
                tokens.add(item)
            })
        }),
        remove: jest.fn((...items: Array<string>) => {
            items.forEach((item) => {
                assertValidToken(item)
                tokens.delete(item)
            })
        }),
        contains: (token: string) => tokens.has(token),
        values: () => Array.from(tokens),
    }
}

const createAdaptiveRuntime = (
    options: {
        initialScheme?: MockColorScheme
        initialTheme?: string
        hasAdaptiveThemes?: boolean
        CSSVars?: boolean
        initialClasses?: Array<string>
    } = {},
) => {
    const initialScheme = options.initialScheme ?? 'light'
    const initialTheme = 'initialTheme' in options ? options.initialTheme : 'light'
    const hasAdaptiveThemes = options.hasAdaptiveThemes ?? false
    const CSSVars = options.CSSVars ?? true
    const initialClasses =
        options.initialClasses ?? (CSSVars && !hasAdaptiveThemes && initialTheme ? [initialTheme] : [])
    let colorScheme = initialScheme
    const classList = createMockClassList(initialClasses)

    Object.assign(globalThis, {
        window: {
            matchMedia: (query: string) => ({
                get matches() {
                    if (query === '(prefers-color-scheme: light)') {
                        return colorScheme === 'light'
                    }

                    if (query === '(prefers-color-scheme: dark)') {
                        return colorScheme === 'dark'
                    }

                    return false
                },
            }),
        },
        document: {
            querySelector: (selector: string) => (selector === ':root' ? { classList } : null),
        },
    })

    const observedInListeners: Array<{
        dependency: UnistyleDependency
        hasAdaptiveThemes: boolean
        themeName: string | undefined
    }> = []

    const services = {
        state: {
            CSSVars,
            hasAdaptiveThemes,
            themeName: initialTheme,
        },
        listener: {
            emitChange: jest.fn(),
            emitChanges: jest.fn(),
        },
    } as Record<string, any>

    const runtime = new UnistylesRuntime(services as never)

    services.listener.emitChange.mockImplementation((dependency: UnistyleDependency) => {
        observedInListeners.push({
            dependency,
            hasAdaptiveThemes: runtime.hasAdaptiveThemes,
            themeName: runtime.themeName,
        })
    })
    services.listener.emitChanges.mockImplementation((dependencies: Array<UnistyleDependency>) => {
        dependencies.forEach((dependency) => {
            observedInListeners.push({
                dependency,
                hasAdaptiveThemes: runtime.hasAdaptiveThemes,
                themeName: runtime.themeName,
            })
        })
    })

    return {
        runtime,
        services,
        classList,
        observedInListeners,
        setColorScheme: (next: MockColorScheme) => {
            colorScheme = next
        },
    }
}

const mockBrowser = ({
    screenOrientation,
    viewportPortrait,
}: {
    screenOrientation?: string
    viewportPortrait: boolean
}) => {
    Object.assign(globalThis, {
        window: {
            matchMedia: (query: string) => ({
                matches: query === '(orientation: portrait)' ? viewportPortrait : false,
            }),
        },
        document: {
            querySelector: () => null,
        },
        screen: {
            orientation: screenOrientation ? { type: screenOrientation } : undefined,
        },
    })
}

describe('UnistylesRuntime web orientation', () => {
    afterEach(cleanupBrowserGlobals)

    it('reads orientation from the Screen Orientation API', () => {
        mockBrowser({ screenOrientation: 'landscape-primary', viewportPortrait: true })

        const runtime = new UnistylesRuntime({} as never)

        expect(runtime.orientation).toBe(Orientation.Landscape)
    })

    it('falls back to the viewport when the Screen Orientation API is missing', () => {
        mockBrowser({ viewportPortrait: false })

        const runtime = new UnistylesRuntime({} as never)

        expect(runtime.orientation).toBe(Orientation.Landscape)
        expect(runtime.isLandscape).toBe(true)

        mockBrowser({ viewportPortrait: true })

        expect(runtime.orientation).toBe(Orientation.Portrait)
        expect(runtime.isPortrait).toBe(true)
    })
})

describe('UnistylesRuntime web setAdaptiveThemes', () => {
    afterEach(cleanupBrowserGlobals)

    it('removes the manual class without leaking dark onto :root when switching from light to adaptive in dark mode', () => {
        const { runtime, services, classList, observedInListeners } = createAdaptiveRuntime({
            initialScheme: 'dark',
            initialTheme: 'light',
            hasAdaptiveThemes: false,
        })

        expect(classList.values()).toEqual(['light'])

        runtime.setAdaptiveThemes(true)

        expect(classList.values()).toEqual([])
        expect(classList.contains('dark')).toBe(false)
        expect(runtime.hasAdaptiveThemes).toBe(true)
        expect(runtime.themeName).toBe('dark')
        expect(services.state.themeName).toBe('dark')
        expect(services.listener.emitChange).toHaveBeenCalledTimes(1)
        expect(services.listener.emitChange).toHaveBeenCalledWith(UnistyleDependency.AdaptiveThemes)
        expect(services.listener.emitChanges).toHaveBeenCalledTimes(1)
        expect(services.listener.emitChanges).toHaveBeenCalledWith([
            UnistyleDependency.Theme,
            UnistyleDependency.ThemeName,
        ])
        expect(observedInListeners).toEqual([
            {
                dependency: UnistyleDependency.AdaptiveThemes,
                hasAdaptiveThemes: true,
                themeName: 'dark',
            },
            {
                dependency: UnistyleDependency.Theme,
                hasAdaptiveThemes: true,
                themeName: 'dark',
            },
            {
                dependency: UnistyleDependency.ThemeName,
                hasAdaptiveThemes: true,
                themeName: 'dark',
            },
        ])
    })

    it('clears :root classes when switching from a custom theme in dark mode or from dark in light mode', () => {
        const fromCustom = createAdaptiveRuntime({
            initialScheme: 'dark',
            initialTheme: 'darkZinc',
            hasAdaptiveThemes: false,
        })

        fromCustom.runtime.setAdaptiveThemes(true)

        expect(fromCustom.classList.values()).toEqual([])
        expect(fromCustom.runtime.hasAdaptiveThemes).toBe(true)
        expect(fromCustom.runtime.themeName).toBe('dark')

        const fromDark = createAdaptiveRuntime({
            initialScheme: 'light',
            initialTheme: 'dark',
            hasAdaptiveThemes: false,
        })

        fromDark.runtime.setAdaptiveThemes(true)

        expect(fromDark.classList.values()).toEqual([])
        expect(fromDark.runtime.hasAdaptiveThemes).toBe(true)
        expect(fromDark.runtime.themeName).toBe('light')
    })

    it('clears :root class without emitting redundant Theme changes when already on the matching scheme', () => {
        const { runtime, services, classList } = createAdaptiveRuntime({
            initialScheme: 'dark',
            initialTheme: 'dark',
            hasAdaptiveThemes: false,
        })

        runtime.setAdaptiveThemes(true)

        expect(classList.values()).toEqual([])
        expect(runtime.hasAdaptiveThemes).toBe(true)
        expect(runtime.themeName).toBe('dark')
        expect(services.listener.emitChange).toHaveBeenCalledTimes(1)
        expect(services.listener.emitChange).toHaveBeenCalledWith(UnistyleDependency.AdaptiveThemes)
        expect(services.listener.emitChanges).not.toHaveBeenCalled()
    })

    it('applies the current adaptive theme class onto :root when disabling adaptive themes after an OS scheme change', () => {
        const { runtime, services, classList, setColorScheme, observedInListeners } = createAdaptiveRuntime({
            initialScheme: 'light',
            initialTheme: 'light',
            hasAdaptiveThemes: true,
        })

        expect(classList.values()).toEqual([])

        setColorScheme('dark')
        runtime.setAdaptiveThemes(false)

        expect(runtime.hasAdaptiveThemes).toBe(false)
        expect(runtime.themeName).toBe('dark')
        expect(services.state.themeName).toBe('dark')
        expect(classList.values()).toEqual(['dark'])
        expect(services.listener.emitChange).toHaveBeenCalledWith(UnistyleDependency.AdaptiveThemes)
        expect(observedInListeners).toEqual([
            {
                dependency: UnistyleDependency.AdaptiveThemes,
                hasAdaptiveThemes: false,
                themeName: 'dark',
            },
        ])
    })

    it('does not throw when toggling adaptiveThemes with an undefined themeName', () => {
        const { runtime, classList } = createAdaptiveRuntime({
            initialScheme: 'dark',
            initialTheme: undefined,
            hasAdaptiveThemes: false,
            initialClasses: [],
        })

        expect(() => runtime.setAdaptiveThemes(true)).not.toThrow()
        expect(classList.remove).not.toHaveBeenCalled()
        expect(classList.add).not.toHaveBeenCalled()
        expect(classList.values()).toEqual([])
        expect(runtime.hasAdaptiveThemes).toBe(true)
        expect(runtime.themeName).toBe('dark')
    })

    it('does not touch :root classList in setTheme when CSSVars is false', () => {
        const { runtime, services, classList } = createAdaptiveRuntime({
            initialScheme: 'dark',
            initialTheme: 'light',
            hasAdaptiveThemes: false,
            CSSVars: false,
        })

        runtime.setTheme('dark' as never)

        expect(services.state.themeName).toBe('dark')
        expect(classList.add).not.toHaveBeenCalled()
        expect(classList.remove).not.toHaveBeenCalled()
        expect(classList.values()).toEqual([])
    })

    it('throws when calling setTheme while adaptiveThemes are enabled', () => {
        const { runtime } = createAdaptiveRuntime({
            initialScheme: 'dark',
            initialTheme: 'dark',
            hasAdaptiveThemes: true,
        })

        expect(() => runtime.setTheme('light' as never)).toThrow(
            "You're trying to set theme to: 'light', but adaptiveThemes are enabled.",
        )
    })
})
