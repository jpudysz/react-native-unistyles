import type { RawStyle } from '../core/resolve'
import type { ColorScheme, ControllerLike, Insets, Size, ViewLike } from '../core/state'

import { resetLayoutAnchors } from '../components/root'
import { epoch } from '../core/changes'
import { commit, Instance, render, resetEngine } from '../core/engine'
import { type Host, type HostKind, setHost } from '../core/host'
import { type Input, type Layer } from '../core/input'
import { observeController, type Platform, resetRuntime, setPlatform } from '../core/runtime'
import { resetSheets } from '../core/sheet'
import { getScope, resetState } from '../core/state'
import { type Buckets, EMPTY_BUCKETS } from '../core/vocabulary'
import { resetWarnings } from '../core/warn'

// Stands for a native view: it remembers what it was told and how many times.
export type FakeView = {
    layout: RawStyle
    style: RawStyle
    text: RawStyle
    writes: Array<string>
    afterUpdates: number
}

const createView = (): FakeView => ({ layout: {}, style: {}, text: {}, writes: [], afterUpdates: 0 })

// The same rule NitroUI's setters follow: a property is written only when it differs from the previous value.
const applyBucket = (
    view: FakeView,
    bucket: 'layout' | 'style' | 'text',
    next: RawStyle | undefined,
    previous: RawStyle | undefined,
) => {
    if (next === previous) {
        return
    }

    for (const key of new Set([...Object.keys(next ?? {}), ...Object.keys(previous ?? {})])) {
        const value = next?.[key]

        if (value === previous?.[key]) {
            continue
        }

        if (value === undefined) {
            delete view[bucket][key]
        } else {
            view[bucket][key] = value
        }

        view.writes.push(`${bucket}.${key}`)
    }
}

export const fakeHost: Host = {
    isView: () => true,
    applyLayout: (view, next, previous) => applyBucket(view as FakeView, 'layout', next, previous),
    applyStyle: (view, _, next, previous) => applyBucket(view as FakeView, 'style', next, previous),
    applyText: (view, next, previous) => applyBucket(view as FakeView, 'text', next, previous),
    afterUpdate: (view) => {
        ;(view as FakeView).afterUpdates++
    },
}

export type FakeController = ControllerLike & {
    setInsets(insets: Partial<Insets>): void
    setKeyboardInset(inset: number): void
    setSize(size: Size): void
}

// Like NitroUI's ViewController: every listener gets the new value.
const createEvent = <Value>() => {
    const listeners = new Set<(value: Value) => void>()

    return {
        subscribe(listener: (value: Value) => void) {
            listeners.add(listener)

            return { remove: () => listeners.delete(listener) }
        },
        emit(value: Value) {
            for (const listener of [...listeners]) {
                listener(value)
            }
        },
    }
}

// `parent` is the view the screen is inside of, where the platform tells (Android): the app's root view
export const createController = (size: Size = { width: 400, height: 800 }, parent?: ViewLike): FakeController => {
    let frame = size
    let insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
    let keyboardInset = 0
    const onInsets = createEvent<Insets>()
    const onKeyboardInset = createEvent<number>()
    const onSize = createEvent<Size>()

    return {
        view: {
            getFrame: () => frame,
            get safeAreaInsets() {
                return insets
            },
            parent,
        },
        get keyboardInset() {
            return keyboardInset
        },
        addOnKeyboardInsetChangedListener: onKeyboardInset.subscribe,
        addOnSafeAreaInsetsChangedListener: onInsets.subscribe,
        addOnSizeChangedListener: onSize.subscribe,
        setInsets(next) {
            insets = { ...insets, ...next }
            onInsets.emit(insets)
        },
        setKeyboardInset(next) {
            keyboardInset = next
            onKeyboardInset.emit(next)
        },
        setSize(next) {
            frame = next
            onSize.emit(next)
        },
    }
}

type FakePlatform = Platform & { setColorScheme(colorScheme: ColorScheme): void }

export const createPlatform = (initial: ColorScheme = 'light'): FakePlatform => {
    let colorScheme = initial
    const listeners = new Set<(colorScheme: ColorScheme) => void>()

    return {
        getColorScheme: () => colorScheme,
        addColorSchemeListener: (listener) => {
            listeners.add(listener)

            return { remove: () => listeners.delete(listener) }
        },
        setColorScheme(next) {
            colorScheme = next

            for (const listener of [...listeners]) {
                listener(next)
            }
        },
    }
}

const pendingRenders = new Set<() => void>()

// React batches state updates and renders later, so does this.
export const flushRenders = () => {
    const renders = [...pendingRenders]

    pendingRenders.clear()

    for (const run of renders) {
        run()
    }

    return renders.length
}

type ComponentOptions = {
    kind?: HostKind
    controller?: ControllerLike
    scopedTheme?: string
    // false for a component that gives no access to its native view
    hasView?: boolean
    // runs after the first render was committed and before the component is mounted
    beforeMount?: () => void
}

// Stands for one mounted Unistyles component and for React + NitroUI rendering it.
export const mountComponent = (getStyle: () => Layer | Array<Layer>, options: ComponentOptions = {}) => {
    const { kind = 'View', controller, scopedTheme, hasView = true, beforeMount } = options
    const instance = new Instance(kind)
    const view = createView()
    // what React rendered last, NitroUI compares the next props with these
    let reactProps: Buckets = EMPTY_BUCKETS
    let renders = 0
    const controllerState = controller === undefined ? undefined : observeController(controller)

    // `beforeCommit` runs between the render and the commit, like something that happens while React
    // is still working on a render it started earlier
    const rerender = (beforeCommit?: () => void) => {
        renders++

        const style = getStyle()
        const input: Input = { layers: Array.isArray(style) ? style : [style], layout: undefined, text: undefined }
        const scope = getScope(controllerState, scopedTheme)
        const renderEpoch = epoch
        const resolved = render(instance, input, scope)

        applyBucket(view, 'layout', resolved.buckets.layout, reactProps.layout)
        applyBucket(view, 'style', resolved.buckets.style, reactProps.style)
        applyBucket(view, 'text', resolved.buckets.text, reactProps.text)
        reactProps = resolved.buckets
        beforeCommit?.()
        commit(instance, input, scope, resolved, renderEpoch)

        if (!instance.mounted) {
            beforeMount?.()

            // the same as in useUnistylesProps: the ref mounts it, or the effect when it has no view
            if (hasView) {
                instance.ref(view)
            } else {
                instance.mountEffect()
            }
        }

        // the layout effect
        instance.afterCommit({ scope, userRef: undefined })
    }

    const scheduled = () => rerender()

    instance.subscribe(() => pendingRenders.add(scheduled))
    rerender()
    view.writes = []

    return {
        instance,
        view,
        rerender,
        get renders() {
            return renders
        },
        unmount() {
            instance.unmountNow()
        },
    }
}

export const resetUnistyles = () => {
    resetState()
    resetRuntime()
    resetSheets()
    resetEngine()
    // the roots of earlier tests: without one, a component renders again to have the views laid out
    resetLayoutAnchors()
    resetWarnings()
    pendingRenders.clear()
    setHost(fakeHost)

    const platform = createPlatform()

    setPlatform(platform)

    return platform
}
