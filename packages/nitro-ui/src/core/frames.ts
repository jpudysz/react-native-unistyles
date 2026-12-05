// Unistyles' own View, Text and Image render without hooks: each one gets a frame, its `style` resolved
// for its screen, as the `uni` prop of Unistyles' NitroUI view (host/views.ts). NitroUI calls the prop's
// setter only for a new frame, so a render that brings nothing new does no work at commit.

import type { RawStyle } from './resolve'

import { epoch } from './changes'
import { leaveLater, mount, setUserRef, Tracked, type UserRef } from './engine'
import { type HostKind } from './host'
import { flattenStyle, type Input, type Resolved, resolveInput } from './input'
import { isHandle } from './sheet'
import { type Scope } from './state'
import { type Buckets, sameBuckets, shallowEqual } from './vocabulary'
import { write } from './write'

export type HostFrame = {
    readonly kind: HostKind
    readonly input: Input
    readonly scope: Scope
    // the change counter it was resolved at
    epoch: number
    readonly resolved: Resolved
}

type FrameSlot = { [kind in HostKind]?: HostFrame }

// The frames of `style={styles.card}`, the most common style, per screen and kind of view. Every
// component given the same style on a screen renders with the same frame, without resolving anything.
const staticFrames = new WeakMap<object, Map<Scope, FrameSlot>>()

const newFrame = (kind: HostKind, input: Input, scope: Scope): HostFrame => ({
    kind,
    input,
    scope,
    epoch,
    resolved: resolveInput(kind, input, scope),
})

const sameValues = (a: Buckets, b: Buckets) =>
    shallowEqual(a.layout, b.layout) && shallowEqual(a.style, b.style) && shallowEqual(a.text, b.text)

const slotOf = (style: object, scope: Scope): FrameSlot => {
    let byScope = staticFrames.get(style)

    if (byScope === undefined) {
        byScope = new Map()
        staticFrames.set(style, byScope)
    }

    let slot = byScope.get(scope)

    if (slot === undefined) {
        slot = {}
        byScope.set(scope, slot)
    }

    return slot
}

// Called while a View, Text or Image renders.
export const frameFor = (
    kind: HostKind,
    style: unknown,
    layout: RawStyle | undefined,
    text: RawStyle | undefined,
    scope: Scope,
): HostFrame => {
    if (layout !== undefined || text !== undefined || !isHandle(style) || style.args !== undefined) {
        return newFrame(kind, { layers: flattenStyle(style), layout, text }, scope)
    }

    const slot = slotOf(style, scope)
    const cached = slot[kind]

    if (cached === undefined) {
        return (slot[kind] = newFrame(kind, { layers: [style], layout: undefined, text: undefined }, scope))
    }

    if (cached.epoch === epoch) {
        return cached
    }

    const resolved = resolveInput(kind, cached.input, scope)

    if (
        sameBuckets(resolved.buckets, cached.resolved.buckets) ||
        sameValues(resolved.buckets, cached.resolved.buckets)
    ) {
        // A change this style doesn't depend on: the same frame tells React there is nothing to do.
        cached.epoch = epoch

        return cached
    }

    return (slot[kind] = { kind, input: cached.input, scope, epoch, resolved })
}

// A View, Text or Image of Unistyles. Only Unistyles writes its styles, so there is nothing to reconcile
// with React. It lives as long as its native view, whose ref mounts and unmounts it.
class HostInstance extends Tracked {
    detachRef: (() => void) | undefined = undefined

    constructor(kind: HostKind, view: unknown) {
        super(kind)
        this.view = view
    }

    attach() {
        this.leaving = false

        if (!this.mounted) {
            // the screen first: if its insets or size changed since the render, `mount` picks that up
            this.retain(this.scope.controller)
            mount(this)
        }
    }

    // <Activity> detaches the view of a component it hides and attaches it again when it shows it,
    // so unmounting waits until the end of the commit.
    detach() {
        this.leaving = true
        leaveLater(this)
    }
}

const hostInstances = new WeakMap<object, HostInstance>()

// The setter of the `uni` prop. NitroUI calls it when it creates the view and when a commit brings a new
// frame, next to the other props and before it lays the views out.
export const commitHost = (view: object, frame: HostFrame) => {
    let instance = hostInstances.get(view)

    if (instance === undefined) {
        instance = new HostInstance(frame.kind, view)
        hostInstances.set(view, instance)
    }

    // a dependency changed between the render and this commit
    const target = frame.epoch === epoch ? frame.resolved : resolveInput(frame.kind, frame.input, frame.scope)
    const previous = instance.actual

    instance.input = frame.input
    instance.mask = target.mask
    instance.epoch = epoch

    if (instance.scope !== frame.scope) {
        instance.scope = frame.scope

        if (instance.mounted) {
            // the view moved to another screen, or into a scoped theme
            instance.retain(frame.scope.controller)
        }
    }

    if (target.buckets === previous && instance.unknown === undefined) {
        return
    }

    instance.actual = target.buckets
    write(instance, view, target.buckets, previous, true)
}

// The ref of every View, Text and Image of Unistyles. One function for all of them, so React calls it
// only when a view is attached, and the cleanup it returns when the view is detached.
export const hostRef = (view: unknown) => {
    const instance = view === null || view === undefined ? undefined : hostInstances.get(view as object)

    if (instance === undefined) {
        return undefined
    }

    instance.attach()

    return (instance.detachRef ??= () => instance.detach())
}

const mergedRefs = new WeakMap<object, (view: unknown) => () => void>()

// `hostRef` together with the user's ref. The same function for the same user's ref.
export const refFor = (userRef: UserRef): ((view: unknown) => unknown) => {
    if (userRef === null || userRef === undefined) {
        return hostRef
    }

    let merged = mergedRefs.get(userRef)

    if (merged === undefined) {
        merged = (view: unknown) => {
            const detach = hostRef(view)
            const cleanup = setUserRef(userRef, view)

            return () => {
                detach?.()

                if (typeof cleanup === 'function') {
                    cleanup()
                } else {
                    setUserRef(userRef, null)
                }
            }
        }

        mergedRefs.set(userRef, merged)
    }

    return merged
}
