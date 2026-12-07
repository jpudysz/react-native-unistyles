import type { FrameCache } from './frames'

import { Dependency, type DependencyMask, recordDependency } from './dependencies'
import { lazyProxy } from './utils'
import { error } from './warn'

export type ColorScheme = 'light' | 'dark'

export type StyleMode = 'strict' | 'compat'

export type Size = { width: number; height: number }

export type Insets = { top: number; right: number; bottom: number; left: number }

export type Subscription = { remove(): void }

// A native view, as far as Unistyles looks at it: how big it is and what it is inside of.
export type ViewLike = {
    getFrame(): Size
    readonly parent?: ViewLike | undefined
}

// The part of NitroUI's ViewController that Unistyles reads. Each navigation screen has its own.
export type ControllerLike = {
    readonly view: ViewLike & { readonly safeAreaInsets: Insets }
    readonly keyboardInset: number
    addOnKeyboardInsetChangedListener(listener: (inset: number) => void): Subscription
    addOnSafeAreaInsetsChangedListener(listener: (insets: Insets) => void): Subscription
    addOnSizeChangedListener(listener: (size: Size) => void): Subscription
}

// What Unistyles knows about one screen. There is one per ViewController, for as long as it lives.
export type ControllerState = {
    id: number
    controller: ControllerLike
    size: Size
    insets: Insets
    ime: number
    retainCount: number
    subscriptions: Array<Subscription>
    // the scopes of this screen, by scoped theme
    scopes: Map<string, Scope>
    // its size and insets were read in the current task, which matters while nothing listens to it
    fresh: boolean
}

// Where a style is used: the screen it is on and the theme forced by <ScopedTheme />, if any.
export type Scope = {
    readonly key: string
    readonly scopedTheme: string | undefined
    readonly controller: ControllerState | undefined
    // the frames of the styles used on this screen (frames.ts), kept here so they go away with it
    readonly frames: FrameCache
}

export const ZERO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

export const state = {
    themes: new Map<string, unknown>(),
    themeName: undefined as string | undefined,
    hasAdaptiveThemes: false,
    breakpoints: undefined as Record<string, number> | undefined,
    // ascending by value
    sortedBreakpoints: [] as Array<[name: string, value: number]>,
    mode: 'strict' as StyleMode,
    colorScheme: 'light' as ColorScheme,
    screen: { width: 0, height: 0 } as Size,
    // screens with mounted Unistyles components
    controllers: new Set<ControllerState>(),
    // the controller whose view size is reported as the screen
    screenSource: undefined as ControllerState | undefined,
}

export const resetState = () => {
    state.themes = new Map()
    state.themeName = undefined
    state.hasAdaptiveThemes = false
    state.breakpoints = undefined
    state.sortedBreakpoints = []
    state.mode = 'strict'
    state.colorScheme = 'light'
    state.screen = { width: 0, height: 0 }
    state.controllers = new Set()
    state.screenSource = undefined
    scopedThemeScopes.clear()
    // the change counter starts again, so frames resolved before must not be taken for current ones
    ;(GLOBAL_SCOPE as { frames: FrameCache }).frames = new WeakMap()
    currentScope = GLOBAL_SCOPE
}

export const setBreakpoints = (breakpoints: Record<string, number> | undefined) => {
    state.breakpoints = breakpoints
    state.sortedBreakpoints = Object.entries(breakpoints ?? {}).sort(([, a], [, b]) => a - b)
}

// The registered breakpoint with the biggest value that still fits the width, like in react-native-unistyles.
export const getBreakpointForWidth = (width: number): string | undefined => {
    const sorted = state.sortedBreakpoints

    if (sorted.length === 0) {
        return undefined
    }

    let current = (sorted[0] as [string, number])[0]

    for (const [name, value] of sorted) {
        if (value > width) {
            break
        }

        current = name
    }

    return current
}

export const getCurrentBreakpoint = () => getBreakpointForWidth(state.screen.width)

export const isLandscape = (screen: Size = state.screen) => screen.width > screen.height

export const getEffectiveThemeName = (scope: Scope | undefined) => scope?.scopedTheme ?? state.themeName

export const getTheme = (name: string | undefined): unknown => (name === undefined ? undefined : state.themes.get(name))

// The theme registered under the name, or an error that says what is missing.
export const requireTheme = (name: string | undefined): object => {
    const theme = name === undefined ? undefined : state.themes.get(name)

    if (theme === undefined || theme === null) {
        throw error(
            name === undefined
                ? 'the theme was read, but no theme is selected. Call StyleSheet.configure with themes and initialTheme (or adaptiveThemes) before the first render.'
                : `the theme "${name}" is not registered. Add it to themes in StyleSheet.configure.`,
        )
    }

    return theme as object
}

// scopes of components that are on no screen
const scopedThemeScopes = new Map<string, Scope>()

export const GLOBAL_SCOPE: Scope = { key: '|', scopedTheme: undefined, controller: undefined, frames: new WeakMap() }

// Scopes are cached, so the same screen and scoped theme always give the same object.
// The scopes of a screen are kept on the screen itself and go away with it.
export const getScope = (controller: ControllerState | undefined, scopedTheme: string | undefined): Scope => {
    if (controller === undefined && scopedTheme === undefined) {
        return GLOBAL_SCOPE
    }

    const cache = controller === undefined ? scopedThemeScopes : controller.scopes
    const name = scopedTheme ?? ''
    let scope = cache.get(name)

    if (scope === undefined) {
        scope = { key: `${name}|${controller?.id ?? ''}`, scopedTheme, controller, frames: new WeakMap() }
        cache.set(name, scope)
    }

    return scope
}

export type MiniRuntime = {
    readonly themeName: string | undefined
    readonly hasAdaptiveThemes: boolean
    readonly colorScheme: ColorScheme
    readonly breakpoint: string | undefined
    readonly screen: Size
    readonly isPortrait: boolean
    readonly isLandscape: boolean
    readonly insets: Insets & { readonly ime: number }
}

let currentScope: Scope = GLOBAL_SCOPE

// Runs `fn` with `scope` as the place styles are resolved for. A StyleSheet and its dynamic functions read
// `rt` through it, so a function still gets the insets of the screen it is called for.
export const withScope = <T>(scope: Scope, fn: () => T): T => {
    const previous = currentScope

    currentScope = scope

    try {
        return fn()
    } finally {
        currentScope = previous
    }
}

export const getCurrentScope = () => currentScope

// The platform can tell the color scheme late (iOS: only once a window exists).
// The runtime registers how to ask for it, so every read gets the real value.
let readColorScheme = () => state.colorScheme

export const setColorSchemeReader = (reader: () => ColorScheme) => {
    readColorScheme = reader
}

// Nothing listens to the keyboard until something reads `rt.insets.ime`: on Android the keyboard reports
// a new inset on every frame of its animation. The runtime registers how to start listening.
let followKeyboard: (() => void) | undefined

export const setKeyboardFollower = (follow: (() => void) | undefined) => {
    followKeyboard = follow
}

// Where a runtime looks for the screen and the scoped theme, and what it tells about every read.
export type RuntimeSource = {
    readonly scope: Scope
    record(dependency: DependencyMask): void
}

// The `rt` of a StyleSheet or of useUnistyles(). Every read is recorded as a dependency.
export const createMiniRuntime = (source: RuntimeSource): MiniRuntime => {
    const readInset = (edge: keyof Insets) => {
        source.record(Dependency.Insets)

        return (source.scope.controller?.insets ?? state.screenSource?.insets ?? ZERO_INSETS)[edge]
    }
    const insets = {
        get top() {
            return readInset('top')
        },
        get right() {
            return readInset('right')
        },
        get bottom() {
            return readInset('bottom')
        },
        get left() {
            return readInset('left')
        },
        get ime() {
            source.record(Dependency.Ime)
            followKeyboard?.()

            return source.scope.controller?.ime ?? state.screenSource?.ime ?? 0
        },
    }

    return {
        get themeName() {
            source.record(Dependency.ThemeName)

            return getEffectiveThemeName(source.scope)
        },
        get hasAdaptiveThemes() {
            source.record(Dependency.AdaptiveThemes)

            return state.hasAdaptiveThemes
        },
        get colorScheme() {
            source.record(Dependency.ColorScheme)

            return readColorScheme()
        },
        get breakpoint() {
            source.record(Dependency.Breakpoints)

            return getCurrentBreakpoint()
        },
        get screen() {
            source.record(Dependency.Dimensions)

            return state.screen
        },
        get isPortrait() {
            source.record(Dependency.Orientation)

            return !isLandscape()
        },
        get isLandscape() {
            source.record(Dependency.Orientation)

            return isLandscape()
        },
        get insets() {
            return insets
        },
    }
}

// The one `rt` every StyleSheet gets. It answers for the scope set by withScope.
export const sheetRuntime = createMiniRuntime({
    get scope() {
        return currentScope
    },
    record: recordDependency,
})

const themeOfCurrentScope = () => {
    recordDependency(Dependency.Theme)

    return requireTheme(getEffectiveThemeName(currentScope))
}

// The one `theme` every StyleSheet gets. It looks the theme up on every read, for the scope set by
// withScope: that is how Unistyles learns which StyleSheets and dynamic functions read the theme, and why
// a function that kept `theme` from an earlier run still sees the current one.
export const sheetTheme = lazyProxy<object>(themeOfCurrentScope)
