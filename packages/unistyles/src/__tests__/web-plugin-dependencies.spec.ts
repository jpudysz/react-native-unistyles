import { UnistyleDependency } from '../specs/NativePlatform/NativePlatform.nitro'
import { UnistylesRegistry } from '../web/registry'
import { UnistylesRuntime } from '../web/runtime'
import { UnistylesShadowRegistry } from '../web/shadowRegistry'

jest.mock('../web/services', () => ({}))
// the Babel plugin adds uni__dependencies to every style
jest.mock('../core/trackDependencies', () => ({ TRACK_DEPENDENCIES: false }))

const theme = { gap: 10 }

type Listener = { dependencies: Array<UnistyleDependency>; listener: VoidFunction }

const createServices = () => {
    const listeners: Array<Listener> = []
    const stylesheetListeners: Array<Listener> = []
    const register = (entries: Array<Listener>) =>
        jest.fn((dependencies: Array<UnistyleDependency>, listener: VoidFunction) => {
            entries.push({ dependencies, listener })

            return () => {}
        })
    const services = {
        state: {
            CSSVars: false,
            hasAdaptiveThemes: false,
            themeName: 'light',
            themes: new Map<string, object>([['light', theme]]),
            cssThemes: new Map<string, object>([['light', theme]]),
        },
        listener: {
            emitChange: jest.fn(),
            emitChanges: jest.fn(),
            addListeners: register(listeners),
            addStylesheetListeners: register(stylesheetListeners),
        },
    } as Record<string, any>

    services.shadowRegistry = new UnistylesShadowRegistry(services as never)
    services.runtime = new UnistylesRuntime(services as never)
    services.registry = new UnistylesRegistry(services as never)
    services.registry.applyStyles = jest.fn()
    // like the web listener, StyleSheet listeners run before the ones of views
    services.emit = (dependency: UnistyleDependency) =>
        [...stylesheetListeners, ...listeners]
            .filter((entry) => entry.dependencies.includes(dependency))
            .forEach((entry) => entry.listener())

    return { services, listeners }
}

const createStyle = (stylesheet: unknown, key: string) => ({
    [`unistyles_${key}`]: { __uni__key: key, __uni__stylesheet: stylesheet },
})

describe('web dependencies with the Babel plugin', () => {
    it('listens to the dependencies of every merged style', () => {
        const { services, listeners } = createServices()
        let width = 100
        const stylesheet = (t: typeof theme) => ({
            themed: { marginTop: t.gap, uni__dependencies: [UnistyleDependency.Theme] },
            size: { width, uni__dependencies: [UnistyleDependency.Dimensions] },
        })

        services.shadowRegistry.addStyles([createStyle(stylesheet, 'themed'), createStyle(stylesheet, 'size')])

        expect(listeners.map((entry) => entry.dependencies)).toEqual([
            [UnistyleDependency.Theme, UnistyleDependency.Dimensions],
        ])

        width = 400
        services.emit(UnistyleDependency.Dimensions)

        expect(services.registry.applyStyles).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ marginTop: 10, width: 400 }),
        )
    })

    it('listens once to a dependency that merged styles share', () => {
        const { services, listeners } = createServices()
        const stylesheet = () => ({
            width: { width: 100, uni__dependencies: [UnistyleDependency.Dimensions] },
            height: { height: 50, uni__dependencies: [UnistyleDependency.Dimensions, UnistyleDependency.Insets] },
        })

        services.shadowRegistry.addStyles([createStyle(stylesheet, 'width'), createStyle(stylesheet, 'height')])

        expect(listeners.map((entry) => entry.dependencies)).toEqual([
            [UnistyleDependency.Dimensions, UnistyleDependency.Insets],
        ])
    })
})
