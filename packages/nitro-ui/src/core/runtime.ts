import type {
    AppTheme,
    AppThemeName,
    CurrentBreakpoint,
    RegisteredBreakpoints,
    RegisteredThemes,
    ThemeOf,
    UnistylesMiniRuntime,
    UnistylesMode,
} from '../types'

import { emitChange } from './changes'
import { Dependency, EVERYTHING, PER_CONTROLLER, THEME } from './dependencies'
import { hasMounted, setControllerRetainer } from './engine'
import { forEachSheet } from './sheet'
import {
    type ColorScheme,
    type ControllerLike,
    type ControllerState,
    createMiniRuntime,
    getCurrentBreakpoint,
    getTheme,
    GLOBAL_SCOPE,
    type Insets,
    isLandscape,
    setBreakpoints,
    setColorSchemeReader,
    setKeyboardFollower,
    type Size,
    state,
    type Subscription,
    type ViewLike,
} from './state'
import { error, warnOnce } from './warn'

// Where the color scheme comes from: NitroUI's Appearance, a fake in tests.
export type Platform = {
    // throws on iOS until the first window exists
    getColorScheme(): ColorScheme
    addColorSchemeListener(listener: (colorScheme: ColorScheme) => void): Subscription
}

let platform: Platform | undefined
let colorSchemeSubscription: Subscription | undefined
let nextControllerId = 1

// One ControllerState per ViewController, for as long as the controller lives. A screen that was only
// rendered (hidden by <Activity>, or in a render React threw away) goes away with its controller.
let observed = new WeakMap<ControllerLike, ControllerState>()

// A style a view rejects makes the update throw. Started by the app (setTheme), the app gets the error.
// Started by the platform, nobody would catch it and it could take the app down, so it is logged and
// reported the way NitroUI reports an error a render threw.
const fromNative =
    <Value>(listener: (value: Value) => void) =>
    (value: Value) => {
        try {
            listener(value)
        } catch (failure) {
            console.error(failure)
            ;(globalThis as { reportError?: (error: unknown) => void }).reportError?.(failure)
        }
    }

const selectAdaptiveTheme = () => {
    if (state.hasAdaptiveThemes) {
        state.themeName = state.colorScheme
    }
}

const onColorSchemeChange = (colorScheme: ColorScheme) => {
    if (colorScheme === state.colorScheme) {
        return
    }

    state.colorScheme = colorScheme
    selectAdaptiveTheme()

    emitChange({
        affect: Dependency.ColorScheme | (state.hasAdaptiveThemes ? THEME : 0),
        invalidate: Dependency.ColorScheme,
    })
}

// Asks the platform for the color scheme if it has not answered yet, and starts to listen to it.
// Returns true when the scheme is not the one assumed so far. The caller tells everyone else.
const discoverColorScheme = (): boolean => {
    if (platform === undefined || colorSchemeSubscription !== undefined) {
        return false
    }

    let colorScheme: ColorScheme

    try {
        colorScheme = platform.getColorScheme()
    } catch {
        return false
    }

    colorSchemeSubscription = platform.addColorSchemeListener(fromNative(onColorSchemeChange))

    if (colorScheme === state.colorScheme) {
        return false
    }

    state.colorScheme = colorScheme
    selectAdaptiveTheme()

    return true
}

// Everything that reads the color scheme goes through here, so a late answer is never missed.
const followColorScheme = (): ColorScheme => {
    if (discoverColorScheme()) {
        // Whoever asked gets the real value from now on, so cached StyleSheet results have to go.
        // This can run while a component renders, so what is already on the screen (drawn with the
        // assumed scheme) is brought up to date right after. At startup nothing is, and nothing runs twice.
        emitChange({ affect: 0, invalidate: Dependency.ColorScheme })

        if (hasMounted()) {
            queueMicrotask(() =>
                emitChange({ affect: Dependency.ColorScheme | (state.hasAdaptiveThemes ? THEME : 0), invalidate: 0 }),
            )
        }
    }

    return state.colorScheme
}

setColorSchemeReader(followColorScheme)

export const setPlatform = (next: Platform | undefined) => {
    colorSchemeSubscription?.remove()
    colorSchemeSubscription = undefined
    platform = next
}

const sameInsets = (a: Insets, b: Insets) =>
    a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left

const copyInsets = ({ top, right, bottom, left }: Insets): Insets => ({ top, right, bottom, left })

const sameSize = (a: Size, b: Size) => a.width === b.width && a.height === b.height

const copySize = ({ width, height }: Size): Size => ({ width, height })

// the same screen after the device was turned: its width and height changed places
const isRotated = (before: Size, after: Size) => before.width === after.height && before.height === after.width

const areaOf = (controllerState: ControllerState) => controllerState.size.width * controllerState.size.height

// The view at the top of the tree a view is in.
const topOf = (view: ViewLike): ViewLike => {
    let top = view

    // a tree of native views is never this deep, the limit only guards against a cycle
    for (let depth = 0; depth < 64; depth++) {
        const parent = top.parent

        if (parent === undefined || parent === null) {
            break
        }

        top = parent
    }

    return top
}

// How big the place a screen lives in is. On Android it is the app's root view: as big as the window and
// laid out even while the screen is hidden. On iOS a screen has no parent, so it is the screen itself.
const measure = (controller: ControllerLike, reported?: Size): Size => {
    const top = topOf(controller.view)

    return top === controller.view ? (reported ?? controller.view.getFrame()) : top.getFrame()
}

const isInsideRoot = (controller: ControllerLike) =>
    controller.view.parent !== undefined && controller.view.parent !== null

const setScreen = (size: Size, silent: boolean) => {
    const previous = state.screen

    if (sameSize(previous, size)) {
        return
    }

    const previousBreakpoint = getCurrentBreakpoint()
    const wasLandscape = isLandscape(previous)

    state.screen = copySize(size)

    const mask =
        Dependency.Dimensions |
        (previousBreakpoint !== getCurrentBreakpoint() ? Dependency.Breakpoints : 0) |
        (wasLandscape !== isLandscape() ? Dependency.Orientation : 0)

    emitChange({ affect: silent ? 0 : mask, invalidate: mask })
}

// A screen reports the size while it has mounted components, or while it renders for the first time
// (its components mount at the end of the same task).
const canReportScreen = (controllerState: ControllerState) =>
    state.controllers.has(controllerState) || controllerState.fresh

// NitroUI has no window size, so `rt.screen` is the size of the biggest screen in use: a sheet or a
// sidebar never decides the breakpoint of the app. With equal sizes the current one stays.
const selectScreenSource = (silent: boolean) => {
    const current = state.screenSource
    let biggest = current !== undefined && canReportScreen(current) ? current : undefined

    for (const candidate of state.controllers) {
        if (biggest === undefined || areaOf(candidate) > areaOf(biggest)) {
            biggest = candidate
        }
    }

    state.screenSource = biggest

    if (biggest !== undefined) {
        setScreen(biggest.size, silent)
    }
}

const markFresh = (controllerState: ControllerState) => {
    if (controllerState.fresh) {
        return
    }

    controllerState.fresh = true
    queueMicrotask(() => {
        controllerState.fresh = false

        if (state.screenSource === controllerState && !state.controllers.has(controllerState)) {
            // it was rendered, but none of its components mounted
            selectScreenSource(false)
        }
    })
}

// Nothing listens to a screen without mounted components, so what is known about it can be out of date.
const readController = (controllerState: ControllerState) => {
    const { controller } = controllerState
    const size = measure(controller)
    const insets = controller.view.safeAreaInsets
    const ime = controller.keyboardInset

    if (!sameSize(size, controllerState.size)) {
        controllerState.size = copySize(size)
    }

    if (!sameInsets(insets, controllerState.insets) || ime !== controllerState.ime) {
        controllerState.insets = copyInsets(insets)
        controllerState.ime = ime
        // nothing of this screen is mounted, only cached StyleSheet results have to go
        emitChange({ affect: 0, invalidate: PER_CONTROLLER, controllerId: controllerState.id })
    }
}

// Called while a component renders. It adds no listeners (retainController does), but it can be the
// first to learn the size of the screen and the color scheme, which drops cached StyleSheet results.
export const observeController = (controller: ControllerLike): ControllerState => {
    let controllerState = observed.get(controller)

    if (controllerState === undefined) {
        controllerState = {
            id: nextControllerId++,
            controller,
            // the view is attached to its parent after the first render, so this can still be its own size
            size: copySize(measure(controller)),
            insets: copyInsets(controller.view.safeAreaInsets),
            ime: controller.keyboardInset,
            retainCount: 0,
            subscriptions: [],
            scopes: new Map(),
            fresh: false,
        }
        observed.set(controller, controllerState)
    } else if (controllerState.fresh || state.controllers.has(controllerState)) {
        // read in this task already, or kept up to date by its listeners
        return controllerState
    } else {
        readController(controllerState)
    }

    markFresh(controllerState)
    followColorScheme()

    if (state.controllers.size === 0) {
        // Nothing is mounted yet, so the first render uses the biggest screen it meets.
        // Nothing was drawn with another size, no view has to be updated.
        const current = state.screenSource

        if (
            current === undefined ||
            !current.fresh ||
            current === controllerState ||
            areaOf(controllerState) > areaOf(current)
        ) {
            state.screenSource = controllerState
            setScreen(controllerState.size, true)
        }
    }

    return controllerState
}

const onInsets = (controllerState: ControllerState, insets: Insets) => {
    if (sameInsets(insets, controllerState.insets)) {
        return
    }

    controllerState.insets = copyInsets(insets)
    emitChange({ affect: Dependency.Insets, invalidate: Dependency.Insets, controllerId: controllerState.id })
}

const onKeyboardInset = (controllerState: ControllerState, inset: number) => {
    if (inset === controllerState.ime) {
        return
    }

    controllerState.ime = inset
    emitChange({ affect: Dependency.Ime, invalidate: Dependency.Ime, controllerId: controllerState.id })
}

const onSize = (controllerState: ControllerState, reported: Size) => {
    const previous = controllerState.size
    const source = state.screenSource
    const size = measure(controllerState.controller, reported)

    if (!sameSize(previous, size)) {
        const next = copySize(size)
        const wasAsBigAsTheSource = source !== undefined && sameSize(source.size, previous)

        controllerState.size = next

        for (const other of state.controllers) {
            if (other === controllerState) {
                continue
            }

            if (isInsideRoot(other.controller)) {
                // it is measured by the root view, which is up to date for every screen under it
                other.size = copySize(measure(other.controller))
            } else if (wasAsBigAsTheSource && isRotated(previous, next) && sameSize(other.size, previous)) {
                // On iOS a hidden screen (another tab) learns its new size only when it is shown, and until
                // then it would still count as the biggest one. So when a screen as big as the source is
                // rotated, every screen of that size follows. Only a rotation means the window changed:
                // a sheet also starts as big as the screen behind it, then shrinks.
                other.size = next
            }
        }
    }

    selectScreenSource(false)
}

const listenToKeyboard = (controllerState: ControllerState) => {
    controllerState.subscriptions.push(
        controllerState.controller.addOnKeyboardInsetChangedListener(
            fromNative((inset) => onKeyboardInset(controllerState, inset)),
        ),
    )
}

// Set once something reads the keyboard inset, from then on every screen listens to the keyboard.
let followsKeyboard = false

const followKeyboard = () => {
    followsKeyboard = true
    // the getter calls nothing from now on
    setKeyboardFollower(undefined)

    for (const controllerState of state.controllers) {
        // nobody read it before, so nobody has to be told it changed
        controllerState.ime = controllerState.controller.keyboardInset
        listenToKeyboard(controllerState)
    }
}

// The first component on a screen starts listening to it, the last one to unmount stops.
export const retainController = (controllerState: ControllerState) => {
    controllerState.retainCount++

    if (state.controllers.has(controllerState)) {
        // it was released and retained again in the same commit, nothing was torn down
        return
    }

    const { controller } = controllerState

    state.controllers.add(controllerState)

    // NitroUI passes the new value to each listener, no need to read it back from the native side
    controllerState.subscriptions = [
        controller.addOnSafeAreaInsetsChangedListener(fromNative((insets) => onInsets(controllerState, insets))),
        controller.addOnSizeChangedListener(fromNative((size) => onSize(controllerState, size))),
    ]

    // values can have changed between the render and now
    onInsets(controllerState, controller.view.safeAreaInsets)
    onSize(controllerState, controller.view.getFrame())

    if (followsKeyboard) {
        listenToKeyboard(controllerState)
        onKeyboardInset(controllerState, controller.keyboardInset)
    } else {
        controllerState.ime = controller.keyboardInset
    }
}

const teardownController = (controllerState: ControllerState) => {
    if (controllerState.retainCount > 0 || !state.controllers.has(controllerState)) {
        return
    }

    for (const subscription of controllerState.subscriptions) {
        subscription.remove()
    }

    controllerState.subscriptions = []
    state.controllers.delete(controllerState)

    // It stays in `observed`: a component hidden by <Activity> retains it again when it is shown.
    forEachSheet((sheet) => sheet.forgetController(controllerState.id))
    // StyleSheets used outside of any screen read the insets of the screen that reports the size
    emitChange({ affect: 0, invalidate: PER_CONTROLLER, controllerId: controllerState.id })
    selectScreenSource(false)
}

export const releaseController = (controllerState: ControllerState) => {
    controllerState.retainCount--

    if (controllerState.retainCount > 0) {
        return
    }

    // A screen can lose its last component and get a new one in the same commit (also in Strict Mode),
    // so it is torn down once the commit is over.
    queueMicrotask(() => teardownController(controllerState))
}

setControllerRetainer({ retain: retainController, release: releaseController })

// The color scheme selects the theme when adaptiveThemes is on, so initialTheme can't be given too.
type ThemeSettings =
    | {
          // the theme selected at start, or a function that returns its name
          initialTheme?: AppThemeName | (() => AppThemeName)
          // follow the system color scheme, requires themes named `light` and `dark`
          adaptiveThemes?: false
      }
    | { adaptiveThemes: true; initialTheme?: never }

// `strict` (default) takes NitroUI's style names, `compat` also takes React Native's. It has to match
// `mode` in `UnistylesSettings`, which decides what the types accept. In compat it can't be left out:
// the app would run in strict and drop every React Native name.
type ModeSetting = UnistylesMode extends 'compat' ? { mode: 'compat' } : { mode?: 'strict' }

export type UnistylesSettingsConfig = ThemeSettings & ModeSetting

export type UnistylesConfig = {
    themes?: RegisteredThemes
    breakpoints?: RegisteredBreakpoints
} & (UnistylesMode extends 'compat' ? { settings: UnistylesSettingsConfig } : { settings?: UnistylesSettingsConfig })

const assertThemeRegistered = (themeName: string) => {
    if (!state.themes.has(themeName)) {
        throw error(`the theme "${themeName}" is not registered.`)
    }
}

const assertAdaptiveThemes = () => {
    if (!state.themes.has('light') || !state.themes.has('dark')) {
        throw error('adaptive themes need themes named "light" and "dark".')
    }
}

export const configure = (config: UnistylesConfig) => {
    const { themes, breakpoints, settings } = config

    if (themes !== undefined) {
        state.themes = new Map(Object.entries(themes as unknown as Record<string, object>))
    }

    if (breakpoints !== undefined) {
        // a user's `interface UnistylesBreakpoints` has no index signature, hence the cast
        const registered = breakpoints as unknown as Record<string, number>

        if (!Object.values(registered).includes(0)) {
            throw error('one of the breakpoints has to start at 0.')
        }

        setBreakpoints(registered)
    }

    if (settings?.mode !== undefined) {
        state.mode = settings.mode
    }

    if (settings?.adaptiveThemes === true && settings.initialTheme !== undefined) {
        throw error("initialTheme and adaptiveThemes can't be set together, the color scheme selects the theme.")
    }

    if (settings?.adaptiveThemes !== undefined) {
        state.hasAdaptiveThemes = settings.adaptiveThemes
    }

    // everything is told about the change below
    discoverColorScheme()

    if (state.hasAdaptiveThemes) {
        assertAdaptiveThemes()
        selectAdaptiveTheme()
    } else if (settings?.initialTheme !== undefined) {
        state.themeName = typeof settings.initialTheme === 'function' ? settings.initialTheme() : settings.initialTheme
    } else if (state.themeName === undefined && state.themes.size === 1) {
        state.themeName = state.themes.keys().next().value
    }

    if (state.themeName !== undefined) {
        assertThemeRegistered(state.themeName)
    }

    // configure can run again (Fast Refresh): everything is out of date, also what depends on nothing
    emitChange({ affect: EVERYTHING, invalidate: EVERYTHING })
}

const miniRuntime = createMiniRuntime({ scope: GLOBAL_SCOPE, record: () => {} })

export const UnistylesRuntime = {
    get themeName() {
        return state.themeName as AppThemeName | undefined
    },
    get hasAdaptiveThemes() {
        return state.hasAdaptiveThemes
    },
    get colorScheme() {
        return followColorScheme()
    },
    get breakpoints() {
        return (state.breakpoints ?? {}) as unknown as RegisteredBreakpoints
    },
    get breakpoint() {
        return getCurrentBreakpoint() as CurrentBreakpoint | undefined
    },
    // The size of the biggest screen with mounted components, until Unistyles has its own native module.
    get screen() {
        return state.screen
    },
    get isPortrait() {
        return !isLandscape()
    },
    get isLandscape() {
        return isLandscape()
    },
    // Insets of that same screen. In a StyleSheet `rt.insets` are the insets of the screen the style is used on.
    get insets() {
        return miniRuntime.insets
    },
    get miniRuntime() {
        return miniRuntime as UnistylesMiniRuntime
    },
    getTheme(themeName: AppThemeName | undefined = state.themeName as AppThemeName | undefined) {
        return getTheme(themeName) as AppTheme
    },
    setTheme(themeName: AppThemeName) {
        if (state.hasAdaptiveThemes) {
            warnOnce(
                `setTheme("${themeName}") was ignored, adaptive themes are enabled. Call setAdaptiveThemes(false) first.`,
            )

            return
        }

        assertThemeRegistered(themeName)

        if (themeName === state.themeName) {
            return
        }

        state.themeName = themeName
        // results are cached per theme, so nothing is dropped: switching back costs no StyleSheet run
        emitChange({ affect: THEME, invalidate: 0 })
    },
    setAdaptiveThemes(isEnabled: boolean) {
        if (isEnabled === state.hasAdaptiveThemes) {
            return
        }

        if (isEnabled) {
            assertAdaptiveThemes()
        }

        const previousTheme = state.themeName
        // one change tells about all of it
        const colorScheme = isEnabled && discoverColorScheme() ? Dependency.ColorScheme : 0

        state.hasAdaptiveThemes = isEnabled
        selectAdaptiveTheme()

        emitChange({
            affect: Dependency.AdaptiveThemes | colorScheme | (previousTheme !== state.themeName ? THEME : 0),
            invalidate: Dependency.AdaptiveThemes | colorScheme,
        })
    },
    updateTheme<Name extends AppThemeName>(themeName: Name, updater: (currentTheme: ThemeOf<Name>) => ThemeOf<Name>) {
        assertThemeRegistered(themeName)
        state.themes.set(themeName, updater(state.themes.get(themeName) as ThemeOf<Name>))
        emitChange({ affect: Dependency.Theme, invalidate: Dependency.Theme, themeName })
    },
}

export const resetRuntime = () => {
    setPlatform(undefined)
    nextControllerId = 1
    observed = new WeakMap()
    followsKeyboard = false
    setKeyboardFollower(followKeyboard)
}

setKeyboardFollower(followKeyboard)
