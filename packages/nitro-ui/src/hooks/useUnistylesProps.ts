import { ViewControllerContext } from 'nitro-ui-renderer'
import { useContext, useInsertionEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'

import type { RawStyle } from '../core/resolve'

import { useScopedTheme } from '../components/ScopedThemeContext'
import { Instance, prepare, type UserRef } from '../core/engine'
import { type HostKind } from '../core/host'
import { findScope } from './useUnistylesScope'

// For wrapped components (createUnistylesComponent): turns `style` into the props NitroUI takes and
// tracks the native view, so later changes are written to it without a render. The ref the wrapped
// component gets mounts and unmounts it.
export const useUnistylesProps = (
    kind: HostKind,
    style: unknown,
    base: RawStyle | undefined,
    layout: RawStyle | undefined,
    text: RawStyle | undefined,
    userRef: UserRef,
) => {
    'use no memo'

    const controller = useContext(ViewControllerContext)
    const scopedTheme = useScopedTheme()
    const [instance] = useState(() => new Instance(kind))

    // how the engine asks for a render: of a component without a view, or for a layout pass
    useSyncExternalStore(instance.subscribe, instance.getVersion, instance.getVersion)

    const frame = prepare(instance, style, base, layout, text, controller, scopedTheme, userRef, findScope)

    // after React has updated the view and before NitroUI lays it out
    useInsertionEffect(() => instance.commitFrame(frame), [frame])
    // the user's ref and what can make a component render, once React is done with the views
    useLayoutEffect(() => instance.afterCommit(frame), [frame])

    return instance
}

// For a component whose ref may not be a view that lives as long as it does: an effect mounts it too.
export const useUnistylesPropsWithEffect = (
    kind: HostKind,
    style: unknown,
    base: RawStyle | undefined,
    layout: RawStyle | undefined,
    text: RawStyle | undefined,
    userRef: UserRef,
) => {
    'use no memo'

    const instance = useUnistylesProps(kind, style, base, layout, text, userRef)

    useLayoutEffect(() => instance.mountEffect(), [instance])

    return instance
}
