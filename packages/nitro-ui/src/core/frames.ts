// Unistyles' own View, Text and Image render without hooks: each one gets a frame, its `style` resolved
// for its screen, as the `uni` prop of Unistyles' NitroUI view (host/views.ts). NitroUI calls the prop's
// setter only for a new frame, so a render that brings nothing new does no work at commit.

import type { RawStyle } from './resolve'

import { epoch } from './changes'
import { leaveLater, mount, setUserRef, Tracked, type UserRef } from './engine'
import { type HostKind } from './host'
import { flattenStyle, type Input, type Layer, type Resolved, resolveInput } from './input'
import { isHandle } from './sheet'
import { type Scope } from './state'
import { sameItems } from './utils'
import { type Buckets, sameBuckets, shallowEqual } from './vocabulary'
import { write } from './write'

export type HostFrame = {
    readonly kind: HostKind
    readonly input: Input
    readonly scope: Scope
    // the change counter it was resolved at
    epoch: number
    // replaced when the style starts to depend on something else and its values stay the same
    resolved: Resolved
}

// The frames a screen keeps (Scope.frames), so a component given the same style on a screen renders with
// the same frame, without resolving anything, and NitroUI calls no setter for it. They are found by the
// layers of the style, one level per layer: a StyleSheet style by itself, a dynamic function by the style
// it was called on, an inline object by INLINE. A screen keeps its own: a StyleSheet lives as long as the
// app, so a cache on it would keep every closed screen.
export type FrameSlot = { [kind in HostKind]?: HostFrame }

type FrameNode = { slot: FrameSlot | undefined; next: FrameCache | undefined }

export type FrameCache = WeakMap<object, FrameNode>

// the keys of the layers that are not one StyleSheet style
const INLINE = {}
const NO_STYLE = {}

const newFrame = (kind: HostKind, input: Input, scope: Scope): HostFrame => ({
    kind,
    input,
    scope,
    epoch,
    resolved: resolveInput(kind, input, scope),
})

const sameValues = (a: Buckets, b: Buckets) =>
    shallowEqual(a.layout, b.layout) && shallowEqual(a.style, b.style) && shallowEqual(a.text, b.text)

const nodeOf = (cache: FrameCache, key: object): FrameNode => {
    let node = cache.get(key)

    if (node === undefined) {
        node = { slot: undefined, next: undefined }
        cache.set(key, node)
    }

    return node
}

const keyOfLayer = (layer: Layer): object | undefined => {
    if (isHandle(layer)) {
        return layer.base ?? layer
    }

    // a function given as a style is not cached
    return typeof layer === 'object' ? INLINE : undefined
}

const slotOf = (layers: ReadonlyArray<Layer>, scope: Scope): FrameSlot | undefined => {
    let node: FrameNode | undefined

    if (layers.length === 0) {
        node = nodeOf(scope.frames, NO_STYLE)
    }

    for (const layer of layers) {
        const key = keyOfLayer(layer)

        if (key === undefined) {
            return undefined
        }

        node = nodeOf(node === undefined ? scope.frames : (node.next ??= new WeakMap()), key)
    }

    return ((node as FrameNode).slot ??= {})
}

// The levels of the cache already tell that both have the same StyleSheet styles at the same places.
const sameLayer = (cached: Layer, layer: Layer) => {
    if (cached === layer) {
        return true
    }

    if (isHandle(layer)) {
        return (
            isHandle(cached) &&
            cached.args !== undefined &&
            layer.args !== undefined &&
            sameItems(cached.args, layer.args)
        )
    }

    return !isHandle(cached) && shallowEqual(cached as RawStyle, layer as RawStyle)
}

const sameInput = (
    input: Input,
    layers: ReadonlyArray<Layer>,
    layout: RawStyle | undefined,
    text: RawStyle | undefined,
) =>
    input.layers.length === layers.length &&
    shallowEqual(input.layout, layout) &&
    shallowEqual(input.text, text) &&
    layers.every((layer, index) => sameLayer(input.layers[index] as Layer, layer))

const isPlain = (input: Input, style: object) =>
    input.layers.length === 1 && input.layers[0] === style && input.layout === undefined && input.text === undefined

// The cached frame, unless a change since it was resolved made a difference to it.
const refresh = (slot: FrameSlot, cached: HostFrame, scope: Scope): HostFrame => {
    if (cached.epoch === epoch) {
        return cached
    }

    const resolved = resolveInput(cached.kind, cached.input, scope)

    if (
        sameBuckets(resolved.buckets, cached.resolved.buckets) ||
        sameValues(resolved.buckets, cached.resolved.buckets)
    ) {
        // A change this style doesn't depend on: the same frame tells React there is nothing to do.
        // What it depends on can still have changed, and a view that mounts with it later needs that.
        cached.epoch = epoch

        if (resolved.mask !== cached.resolved.mask) {
            cached.resolved = { buckets: cached.resolved.buckets, mask: resolved.mask }
        }

        return cached
    }

    return (slot[cached.kind] = { kind: cached.kind, input: cached.input, scope, epoch, resolved })
}

// Called while a View, Text or Image renders.
export const frameFor = (
    kind: HostKind,
    style: unknown,
    layout: RawStyle | undefined,
    text: RawStyle | undefined,
    scope: Scope,
): HostFrame => {
    if (layout === undefined && text === undefined && isHandle(style) && style.args === undefined) {
        // `style={styles.card}`, the most common style, without allocating anything
        const slot = (nodeOf(scope.frames, style).slot ??= {})
        const cached = slot[kind]

        // the place is shared with `styles.card` given `layout`, and with `styles.card(1)` when it is a function
        if (cached === undefined || !isPlain(cached.input, style)) {
            return (slot[kind] = newFrame(kind, { layers: [style], layout: undefined, text: undefined }, scope))
        }

        return refresh(slot, cached, scope)
    }

    const layers = flattenStyle(style)
    const slot = slotOf(layers, scope)

    if (slot === undefined) {
        return newFrame(kind, { layers, layout, text }, scope)
    }

    const cached = slot[kind]

    // One frame per place in the cache: elements that share it with other values take turns.
    if (cached === undefined || !sameInput(cached.input, layers, layout, text)) {
        return (slot[kind] = newFrame(kind, { layers, layout, text }, scope))
    }

    return refresh(slot, cached, scope)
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

// Views that moved to another screen in this commit. One task retains the screens of all of them.
let moved: Array<HostInstance> = []

const retainMoved = () => {
    const instances = moved

    moved = []

    for (const instance of instances) {
        if (instance.mounted) {
            instance.retain(instance.scope.controller)
        }
    }
}

const retainLater = (instance: HostInstance) => {
    if (moved.push(instance) === 1) {
        queueMicrotask(retainMoved)
    }
}

const hostInstances = new WeakMap<object, HostInstance>()

// False once React has taken the ref of the view away: it is deleted, or hidden by <Activity>.
export const isAttached = (view: object) => {
    const instance = hostInstances.get(view)

    return instance !== undefined && instance.mounted && !instance.leaving
}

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
            // the view moved to another screen, or into a scoped theme. Retaining a screen can update other
            // views, so it waits until React is done with this commit.
            retainLater(instance)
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
                // the user's first: until it is done, the view is attached (see `isAttached`)
                try {
                    if (typeof cleanup === 'function') {
                        cleanup()
                    } else {
                        setUserRef(userRef, null)
                    }
                } finally {
                    detach?.()
                }
            }
        }

        mergedRefs.set(userRef, merged)
    }

    return merged
}
