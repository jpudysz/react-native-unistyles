import { registerApp as registerNitroApp, renderRoot as renderNitroRoot, type ViewController } from 'nitro-ui-renderer'
import {
    type ComponentType,
    createElement,
    Fragment,
    type ReactElement,
    useInsertionEffect,
    useLayoutEffect,
    useSyncExternalStore,
} from 'react'

import { setLayoutRequester } from '../core/engine'
import { noop } from '../core/utils'

// NitroUI lays the views out only at the end of a React commit that changed something. When Unistyles
// moves or resizes a view without React, the anchor of each root renders again: a synchronous update
// (useSyncExternalStore) whose insertion effect is the change that makes NitroUI lay the root out.

let version = 0

const anchors = new Set<() => void>()

// An anchor subscribes after the commit that mounts it, so a change made during that commit (a navigator
// attaching its screen, whose insets arrive at once) finds no one to ask. The anchor comes before the
// app, so its layout effect runs first and counts it. Moving the version is then enough: React checks
// it when the anchor subscribes, and renders the anchor again if it moved.
let mountedAnchors = 0

const countAnchor = () => {
    mountedAnchors++

    return () => {
        mountedAnchors--
    }
}

const subscribe = (onChange: () => void) => {
    anchors.add(onChange)

    return () => {
        anchors.delete(onChange)
    }
}

const getVersion = () => version

const LayoutAnchor = () => {
    const current = useSyncExternalStore(subscribe, getVersion, getVersion)

    useInsertionEffect(noop, [current])
    useLayoutEffect(countAnchor, [])

    return null
}

setLayoutRequester(() => {
    if (anchors.size === 0 && mountedAnchors === 0) {
        return false
    }

    version++

    for (const onChange of [...anchors]) {
        onChange()
    }

    return true
})

// For tests, whose roots are never unmounted: only the roots mounted from now on are asked.
export const resetLayoutAnchors = () => {
    anchors.clear()
    mountedAnchors = 0
}

const withAnchor = (element: ReactElement) => createElement(Fragment, null, createElement(LayoutAnchor), element)

/**
 * NitroUI's `registerApp`, with what Unistyles needs in each window. Import it from `unistyles`, or
 * let the bundler plugin do it.
 */
export const registerApp = (App: ComponentType) => {
    const UnistylesApp = () => withAnchor(createElement(App))

    UnistylesApp.displayName = 'UnistylesApp'
    registerNitroApp(UnistylesApp)
}

/** NitroUI's `renderRoot`, with what Unistyles needs in the root. */
export const renderRoot = (element: ReactElement, rootViewController: ViewController) =>
    renderNitroRoot(withAnchor(element), rootViewController)
