import { UnistyleDependency } from '../specs/NativePlatform'
import { Orientation } from '../specs/types'
import { UnistylesRuntime } from '../web/runtime'

jest.mock('../web/services', () => ({}))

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
    afterEach(() => {
        // @ts-expect-error cleanup of browser globals
        delete globalThis.window
        // @ts-expect-error cleanup of browser globals
        delete globalThis.document
        // @ts-expect-error cleanup of browser globals
        delete globalThis.screen
    })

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
    const mockAdaptiveBrowser = ({
        scheme,
        themeName,
        hasAdaptiveThemes,
        themes = ['light', 'dark'],
    }: {
        scheme: string
        themeName?: string
        hasAdaptiveThemes: boolean
        themes?: Array<string>
    }) => {
        const os = { scheme }
        const classes = new Set(hasAdaptiveThemes || !themeName ? [] : [themeName])
        const emitted: Array<{ dependencies: Array<UnistyleDependency>; hasAdaptiveThemes: boolean }> = []

        Object.assign(globalThis, {
            window: {
                matchMedia: (query: string) => ({
                    get matches() {
                        return query === `(prefers-color-scheme: ${os.scheme})`
                    },
                }),
            },
            document: {
                querySelector: () => ({
                    classList: {
                        toggle: (name: string, force: boolean) => {
                            if (!name) {
                                throw new SyntaxError('The token provided must not be empty.')
                            }

                            return force ? classes.add(name) : classes.delete(name)
                        },
                    },
                }),
            },
        })

        const services = {
            state: {
                CSSVars: true,
                hasAdaptiveThemes,
                themeName,
                themes: new Map(themes.map((name) => [name, { name }])),
            },
            listener: {
                emitChanges: (dependencies: Array<UnistyleDependency>) =>
                    emitted.push({ dependencies, hasAdaptiveThemes: runtime.hasAdaptiveThemes }),
            },
        }
        const runtime = new UnistylesRuntime(services as never)

        return { runtime, os, classes, emitted }
    }

    const themeChanged = [UnistyleDependency.AdaptiveThemes, UnistyleDependency.Theme, UnistyleDependency.ThemeName]

    afterEach(() => {
        // @ts-expect-error cleanup of browser globals
        delete globalThis.window
        // @ts-expect-error cleanup of browser globals
        delete globalThis.document
    })

    it("doesn't leave a theme class on :root, so it can't override prefers-color-scheme", () => {
        const { runtime, os, classes, emitted } = mockAdaptiveBrowser({
            scheme: 'dark',
            themeName: 'light',
            hasAdaptiveThemes: false,
        })

        runtime.setAdaptiveThemes(true)

        expect([...classes]).toEqual([])
        expect(runtime.themeName).toBe('dark')
        expect(emitted).toEqual([{ dependencies: themeChanged, hasAdaptiveThemes: true }])

        os.scheme = 'light'

        expect(runtime.themeName).toBe('light')
    })

    it('removes the theme class without a theme change when the theme already matches the color scheme', () => {
        const { runtime, classes, emitted } = mockAdaptiveBrowser({
            scheme: 'dark',
            themeName: 'dark',
            hasAdaptiveThemes: false,
        })

        runtime.setAdaptiveThemes(true)

        expect([...classes]).toEqual([])
        expect(emitted).toEqual([{ dependencies: [UnistyleDependency.AdaptiveThemes], hasAdaptiveThemes: true }])
    })

    it('enables adaptive themes without a selected theme', () => {
        const { runtime, classes, emitted } = mockAdaptiveBrowser({
            scheme: 'dark',
            themeName: undefined,
            hasAdaptiveThemes: false,
        })

        expect(() => runtime.setAdaptiveThemes(true)).not.toThrow()
        expect([...classes]).toEqual([])
        expect(runtime.themeName).toBe('dark')
        expect(emitted).toEqual([{ dependencies: themeChanged, hasAdaptiveThemes: true }])
    })

    it("doesn't enable adaptive themes without both light and dark themes, like on native", () => {
        const { runtime, classes, emitted } = mockAdaptiveBrowser({
            scheme: 'dark',
            themeName: 'brand',
            hasAdaptiveThemes: false,
            themes: ['brand', 'ocean', 'light'],
        })

        runtime.setAdaptiveThemes(true)

        expect(runtime.hasAdaptiveThemes).toBe(false)
        expect(runtime.themeName).toBe('brand')
        expect([...classes]).toEqual(['brand'])
        expect(emitted).toEqual([])
    })

    it('does nothing when adaptive themes are already in the requested state', () => {
        const { runtime, classes, emitted } = mockAdaptiveBrowser({
            scheme: 'dark',
            themeName: 'light',
            hasAdaptiveThemes: false,
        })

        runtime.setAdaptiveThemes(false)

        expect([...classes]).toEqual(['light'])
        expect(emitted).toEqual([])
    })

    it('keeps the theme in effect when adaptive themes are disabled after the color scheme changed', () => {
        const { runtime, os, classes, emitted } = mockAdaptiveBrowser({
            scheme: 'light',
            themeName: 'light',
            hasAdaptiveThemes: true,
        })

        os.scheme = 'dark'
        runtime.setAdaptiveThemes(false)

        expect(runtime.themeName).toBe('dark')
        expect([...classes]).toEqual(['dark'])
        expect(emitted).toEqual([{ dependencies: [UnistyleDependency.AdaptiveThemes], hasAdaptiveThemes: false }])
    })
})
