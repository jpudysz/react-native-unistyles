import { Dependency, type DependencyMask, EVERYTHING, THEME } from './dependencies'
import { getEffectiveThemeName, type Scope } from './state'

export type Change = {
    // views and hooks that depend on any of these are updated
    affect: DependencyMask
    // cached StyleSheet results that read any of these are dropped
    invalidate: DependencyMask
    // only this theme changed (updateTheme)
    themeName?: string
    // only this screen changed (insets, keyboard). Its id, not the screen: the last changes are kept for a
    // while, and must not keep a closed screen alive.
    controllerId?: number
}

type ChangeHandler = (change: Change) => void

let handler: ChangeHandler | undefined

// The engine handles changes. Registered at runtime, so state and runtime don't import it.
export const setChangeHandler = (next: ChangeHandler | undefined) => {
    handler = next
}

export const emitChange = (change: Change) => {
    handler?.(change)
}

// Grows with every change. Whoever remembers an older value has missed something.
export let epoch = 0

// Whoever was not listening for a while (a component between its render and its mount, or hidden by
// <Activity>) asks the last changes whether it missed one that matters to it.
const RECENT_CHANGES = 16

const recent: Array<{ at: number; change: Change }> = []

export const recordChange = (change: Change) => {
    epoch++
    recent.push({ at: epoch, change })

    if (recent.length > RECENT_CHANGES) {
        recent.shift()
    }
}

// True when `what` (what a change touched) matters to something that depends on `mask` in `scope`.
const touches = (change: Change, what: DependencyMask, mask: DependencyMask, scope: Scope) => {
    if (what === EVERYTHING) {
        return true
    }

    let touched = mask & what

    // A theme forced by <ScopedTheme /> doesn't follow the app's theme: selecting another theme,
    // without replacing one, changes nothing for it.
    if (scope.scopedTheme !== undefined && (change.invalidate & Dependency.Theme) === 0) {
        touched &= ~THEME
    }

    if (touched === 0) {
        return false
    }

    const controller = scope.controller

    if (change.controllerId !== undefined && controller !== undefined && controller.id !== change.controllerId) {
        return false
    }

    return change.themeName === undefined || getEffectiveThemeName(scope) === change.themeName
}

// True when the change can alter what depends on `mask` in `scope`.
export const concernsScope = (change: Change, mask: DependencyMask, scope: Scope) =>
    touches(change, change.affect, mask, scope)

// True when what depends on `mask` in `scope`, and was up to date at `since`, is out of date now.
export const missedSince = (since: number, mask: DependencyMask, scope: Scope) => {
    if (since === epoch) {
        return false
    }

    const oldest = recent[0]

    if (oldest === undefined || oldest.at > since + 1) {
        // more has happened than is remembered
        return true
    }

    // a change that updated nobody (`invalidate` only) still made earlier results out of date
    return recent.some(
        ({ at, change }) => at > since && touches(change, change.affect | change.invalidate, mask, scope),
    )
}

type ChangeListener = (change: Change) => void

const listeners = new Set<ChangeListener>()

export const hasChangeListeners = () => listeners.size > 0

export const addChangeListener = (listener: ChangeListener) => {
    listeners.add(listener)

    return () => {
        listeners.delete(listener)
    }
}

export const notifyListeners = (change: Change) => {
    if (listeners.size === 0) {
        return
    }

    // a listener can remove itself, or add another one, while it runs
    for (const listener of [...listeners]) {
        listener(change)
    }
}

export const resetChanges = () => {
    epoch = 0
    recent.length = 0
    listeners.clear()
}
