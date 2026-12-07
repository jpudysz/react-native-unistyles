import { ViewControllerContext } from 'nitro-ui-renderer'
import { useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react'

import type { AppTheme, UnistylesMiniRuntime } from '../types'

import { ScopedThemeContext } from '../components/ScopedThemeContext'
import { addChangeListener, concernsScope, epoch, missedSince } from '../core/changes'
import { Dependency, type DependencyMask, THEME } from '../core/dependencies'
import { matchesMq } from '../core/mq'
import { observeController, releaseController, retainController } from '../core/runtime'
import {
    createMiniRuntime,
    getEffectiveThemeName,
    getScope,
    requireTheme,
    type RuntimeSource,
    type Scope,
    state,
} from '../core/state'

// The screen and the scoped theme of the component that calls a hook. The screen is observed first,
// so everything read after this call sees its size and insets.
const useScope = () => {
    const controller = useContext(ViewControllerContext)
    const scopedTheme = useContext(ScopedThemeContext)
    const controllerState = controller === undefined ? undefined : observeController(controller)

    useLayoutEffect(() => {
        if (controllerState === undefined) {
            return
        }

        retainController(controllerState)

        return () => releaseController(controllerState)
    }, [controllerState])

    return getScope(controllerState, scopedTheme)
}

// What one render read, where it read it from, and the change counter it saw. Every render has its
// own, so a render React throws away leaves nothing behind in the one that is on the screen.
class Reads implements RuntimeSource {
    mask: DependencyMask = 0

    constructor(
        readonly scope: Scope,
        readonly epoch: number,
    ) {}

    record(dependency: DependencyMask) {
        this.mask |= dependency
    }
}

// What useSyncExternalStore subscribes to. Its renders are synchronous, so the component changes in the
// same task as the views Unistyles updates without React.
class Tracker {
    private version = 0
    private notify: (() => void) | undefined = undefined
    // the change counter up to which this component is known to be up to date
    private seen: number

    // what the render that is on the screen has read
    constructor(private committed: Reads) {
        this.seen = committed.epoch
    }

    readonly getVersion = () => this.version

    readonly subscribe = (onStoreChange: () => void) => {
        const remove = addChangeListener((change) => {
            if (concernsScope(change, this.committed.mask, this.committed.scope)) {
                this.update()
            }

            this.seen = epoch
        })

        this.notify = onStoreChange
        // React subscribes after the commit, and again when <Activity> shows the component
        this.catchUp()

        return () => {
            remove()

            if (this.notify === onStoreChange) {
                this.notify = undefined
            }
        }
    }

    // Called in a layout effect, when a render is committed.
    commit(reads: Reads) {
        this.committed = reads
        this.seen = reads.epoch
        this.catchUp()
    }

    // Something the component read can have changed while nothing was listening for it: between the
    // render and the commit, in a layout effect of another component, or while it was hidden.
    private catchUp() {
        if (missedSince(this.seen, this.committed.mask, this.committed.scope)) {
            this.update()
        }

        this.seen = epoch
    }

    private update() {
        this.version++
        this.notify?.()
    }
}

export type Unistyles = { readonly theme: AppTheme; readonly rt: UnistylesMiniRuntime }

/**
 * The current theme and mini runtime, for values that can't live in a StyleSheet.
 * The component re-renders only when something it has read changes. A read after the render
 * (in an effect or an event handler) counts too, until the next render.
 * Prefer StyleSheet.create: styles are updated without a re-render.
 */
export const useUnistyles = (): Unistyles => {
    'use no memo'

    const scope = useScope()
    // every render starts with nothing read: a component that stops reading the theme stops following it
    const reads = new Reads(scope, epoch)
    const [tracker] = useState(() => new Tracker(reads))

    useSyncExternalStore(tracker.subscribe, tracker.getVersion, tracker.getVersion)

    useLayoutEffect(() => {
        tracker.commit(reads)
    })

    let rt: UnistylesMiniRuntime | undefined

    return {
        get theme() {
            reads.record(THEME)

            // the same error as a StyleSheet when no theme is selected
            return requireTheme(getEffectiveThemeName(reads.scope)) as AppTheme
        },
        get rt() {
            return (rt ??= createMiniRuntime(reads) as UnistylesMiniRuntime)
        },
    }
}

const subscribeToScreen = (onChange: () => void) =>
    addChangeListener((change) => {
        if ((change.affect & Dependency.Dimensions) !== 0) {
            onChange()
        }
    })

// True while the screen matches the media query. Re-renders only when the answer changes.
export const useMedia = (mq: symbol) => {
    'use no memo'

    useScope()

    const query = String(mq)
    const matches = () => matchesMq(query, state.screen)

    return useSyncExternalStore(subscribeToScreen, matches, matches)
}
