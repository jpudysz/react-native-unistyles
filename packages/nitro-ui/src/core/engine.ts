// Keeps every styled view up to date. A view is tracked while it is mounted: when something its style
// depends on changes, the style is resolved again and only what differs is written to the view, without
// rendering React. Unistyles' own View, Text and Image are tracked through frames.ts, any other component
// through the hooks (Instance).

import type { DependencyMask } from './dependencies'
import type { RawStyle } from './resolve'

import {
    type Change,
    concernsScope,
    epoch,
    hasChangeListeners,
    missedSince,
    notifyListeners,
    recordChange,
    resetChanges,
    setChangeHandler,
} from './changes'
import { host, type HostKind } from './host'
import { flattenStyle, type Input, type Layer, type Resolved, resolveInput, sameInput, sameStyle } from './input'
import { forEachSheet } from './sheet'
import { type ControllerState, GLOBAL_SCOPE, type Scope } from './state'
import { noop } from './utils'
import { type Buckets, EMPTY_BUCKETS, sameBuckets, shallowEqual, shareBuckets } from './vocabulary'
import { warnOnce } from './warn'
import { bucketsAfterReact, write } from './write'

// The ref a component was given by its user: a function (that can return a cleanup) or an object.
export type UserRef = ((value: unknown) => unknown) | { current: unknown } | null | undefined

export const setUserRef = (ref: NonNullable<UserRef>, value: unknown): unknown => {
    if (typeof ref === 'function') {
        return ref(value)
    }

    ref.current = value

    return undefined
}

// What a screen needs while a component on it is mounted. Set by the runtime, which owns the screens.
type ControllerRetainer = {
    retain(controllerState: ControllerState): void
    release(controllerState: ControllerState): void
}

let controllers: ControllerRetainer | undefined

export const setControllerRetainer = (next: ControllerRetainer | undefined) => {
    controllers = next
}

// What Unistyles keeps for every view it styles.
export class Tracked {
    // the native view, or null for a component that has none to write to
    view: unknown = null
    mounted = false
    // what to resolve again when a dependency changes
    input: Input | undefined = undefined
    scope: Scope = GLOBAL_SCOPE
    // what the view has, so a later change writes only what differs
    actual: Buckets = EMPTY_BUCKETS
    mask: DependencyMask = 0
    // the change counter `actual` is up to date with
    epoch = 0
    // Set when a write failed half way: every property that can be on the view, so the next write
    // sets or removes each of them again.
    unknown: Buckets | undefined = undefined
    // its view was detached, it unmounts at the end of the commit unless one is attached again
    leaving = false
    // the screen it keeps observed while it is mounted
    retained: ControllerState | undefined = undefined

    constructor(readonly kind: HostKind) {}

    // Only a component rendered through hooks can render again.
    canRender() {
        return false
    }

    forceRender() {}

    unmountIfLeft() {
        if (this.leaving) {
            this.leaving = false
            this.unmountNow()
        }
    }

    unmountNow() {
        if (this.mounted) {
            unmount(this)
            this.retain(undefined)
        }
    }

    retain(controller: ControllerState | undefined) {
        const previous = this.retained

        if (controller === previous) {
            return
        }

        this.retained = controller

        if (controller !== undefined) {
            controllers?.retain(controller)
        }

        if (previous !== undefined) {
            controllers?.release(previous)
        }
    }
}

// One render of a component through the hooks: what it was given and what that resolved to. A render
// given the same as the last one gets the same frame, so React finds nothing to do in its effect.
export type Frame = {
    // the scope was found from these: the screen from NitroUI's context, and the scoped theme
    readonly controller: unknown
    readonly scopedTheme: string | undefined
    readonly style: unknown
    readonly base: RawStyle | undefined
    readonly layout: RawStyle | undefined
    readonly text: RawStyle | undefined
    readonly scope: Scope
    readonly userRef: UserRef
    readonly epoch: number
    readonly input: Input
    readonly resolved: Resolved
}

// A component rendered through hooks (useUnistylesProps). React writes what it renders, so Unistyles
// also keeps `rendered`: what React believes the view has.
//
// Its `ref` goes to the wrapped component. React calls it when the view is attached (mount), detached
// (unmount, or hidden by <Activity>), and when the component replaces its view.
export class Instance extends Tracked {
    rendered: Buckets = EMPTY_BUCKETS
    frame: Frame | undefined = undefined

    // what the component exposes through its ref: the view, or an imperative handle
    private handle: unknown = null
    // the handle the view in `actual` belongs to, kept while the component is hidden
    private lastHandle: unknown = null
    private replaced = false
    // Mounted by its own layout effect too: its ref may not be a view that lives as long as it does.
    private byEffect = false
    private userRef: UserRef = undefined
    // the user's ref syncUserRef last gave the handle to
    private appliedUserRef: UserRef = undefined
    private releaseUserRef: (() => void) | undefined = undefined
    private detachRef: (() => void) | undefined = undefined
    private version = 0
    private onVersion: () => void = noop

    override canRender() {
        return true
    }

    // The same function for the whole life of the component, so React calls it only on attach and detach.
    readonly ref = (handle: unknown) => {
        this.leaving = false
        this.attach(handle)

        if (!this.mounted) {
            this.mountNow()
        } else if (this.replaced) {
            // the component replaced its view in a commit that kept it mounted
            this.replaced = false
            mount(this, true)
        }

        return (this.detachRef ??= () => this.detach())
    }

    // What the last render resolved to: the props to pass to NitroUI.
    get buckets(): Buckets {
        return (this.frame as Frame).resolved.buckets
    }

    // Called when React commits a new frame (an insertion effect).
    // Only writes to the view: React is still changing the views, and nothing here may run the app's
    // code or schedule a render. The rest waits for afterCommit.
    commitFrame(frame: Frame) {
        commit(this, frame.input, frame.scope, frame.resolved, frame.epoch)
        // only remembered: React attaches the refs of this commit next, and they get the view
        this.userRef = frame.userRef
    }

    // Called after React attached the refs of the commit (a layout effect).
    afterCommit(frame: Pick<Frame, 'scope' | 'userRef'>) {
        this.userRef = frame.userRef

        if (this.appliedUserRef !== this.userRef) {
            this.syncUserRef()
        }

        if (!this.mounted) {
            return
        }

        const controller = frame.scope.controller

        if (controller !== this.retained) {
            // the component moved to another screen
            this.retain(controller)
        }

        if (this.view === null && this.epoch !== epoch) {
            // rendered with values that are out of date by now, and nothing asked it to render again
            refresh(this)
        }
    }

    mountEffect() {
        this.byEffect = true
        this.mountNow()

        return () => this.unmountNow()
    }

    // For useSyncExternalStore. An update made through it is synchronous for React, so the layout pass
    // it triggers runs in the same task as the direct writes.
    readonly subscribe = (onVersion: () => void) => {
        this.onVersion = onVersion

        return () => {
            if (this.onVersion === onVersion) {
                this.onVersion = noop
            }
        }
    }

    readonly getVersion = () => this.version

    override forceRender() {
        this.version++
        this.onVersion()
    }

    private attach(handle: unknown) {
        this.handle = handle

        if (handle === this.lastHandle) {
            // shown again after <Activity> hid it: `mount` catches up with what it missed
            this.syncUserRef()

            return
        }

        // a view attached after another one, or after the component had none while mounted
        const replaced = this.lastHandle !== null || this.mounted

        this.lastHandle = handle
        this.view = handle !== null && handle !== undefined && host?.isView(handle) !== false ? handle : null

        if (replaced) {
            // React created the new view with what the component was last rendered with
            this.actual = this.rendered
            this.unknown = undefined
            this.replaced = true
        }

        this.syncUserRef()
    }

    // The view is kept: it is needed to bring the view up to date when <Activity> shows it again.
    private detach() {
        this.handle = null
        this.syncUserRef()

        if (!this.byEffect) {
            this.leaving = true
            leaveLater(this)

            return
        }

        // Its effect decides when it unmounts, and <Activity> cleans that up before this. Still mounted
        // here, it lost its view: it is updated by rendering until it has one again.
        if (this.mounted) {
            this.view = null
            this.lastHandle = null
        }
    }

    private mountNow() {
        if (this.mounted) {
            return
        }

        // the screen first: if its insets or size changed since the render, `mount` picks that up
        this.retain(this.scope.controller)
        mount(this, this.replaced)
        this.replaced = false
    }

    // The user's ref follows what the component exposes, also when that changes later.
    private syncUserRef() {
        const release = this.releaseUserRef
        const ref = this.userRef

        this.appliedUserRef = ref
        this.releaseUserRef = undefined
        release?.()

        if (ref === undefined || ref === null || this.handle === null || this.handle === undefined) {
            return
        }

        const cleanup = setUserRef(ref, this.handle)

        this.releaseUserRef = typeof cleanup === 'function' ? (cleanup as () => void) : () => void setUserRef(ref, null)
    }
}

const instances = new Set<Tracked>()

// True when something on the screen can have been drawn with a value that changed.
export const hasMounted = () => instances.size > 0 || hasChangeListeners()

// Views detached in this commit. One task unmounts them all, a screen can unmount many.
let leaving: Array<Tracked> = []

const unmountLeft = () => {
    const left = leaving

    leaving = []

    for (const instance of left) {
        instance.unmountIfLeft()
    }
}

export const leaveLater = (instance: Tracked) => {
    if (leaving.push(instance) === 1) {
        queueMicrotask(unmountLeft)
    }
}

// Asks NitroUI for a layout pass after views were written to without React. Returns false when it
// can't (components/root.ts).
export type LayoutRequester = (asking: ReadonlyArray<Tracked>) => boolean

let layoutRequester: LayoutRequester | undefined

// returns the one it replaces
export const setLayoutRequester = (next: LayoutRequester | undefined) => {
    const previous = layoutRequester

    layoutRequester = next

    return previous
}

// NitroUI lays out a whole root at the end of every React commit, so one render is enough.
const renderOneOf = (candidates: Iterable<Tracked>) => {
    for (const instance of candidates) {
        if (instance.canRender()) {
            instance.forceRender()

            return true
        }
    }

    return false
}

const requestLayout = (asking: ReadonlyArray<Tracked>) => {
    if (layoutRequester?.(asking) === true || renderOneOf(asking) || renderOneOf(instances)) {
        return
    }

    warnOnce(
        'a style change moved or resized views, and NitroUI could not be asked to lay them out again. Register the app with registerApp from unistyles, or add the unistyles bundler plugin.',
    )
}

// Called while a component renders. A render given the same as the last one, with nothing changed
// since, gets the last frame back.
export const prepare = (
    instance: Instance,
    style: unknown,
    base: RawStyle | undefined,
    layout: RawStyle | undefined,
    text: RawStyle | undefined,
    controller: unknown,
    scopedTheme: string | undefined,
    userRef: UserRef,
    findScope: (controller: unknown, scopedTheme: string | undefined) => Scope,
): Frame => {
    const last = instance.frame

    // a mounted component keeps its screen observed, so the scope it found last time is still the one
    const sameScope =
        last !== undefined && instance.mounted && last.controller === controller && last.scopedTheme === scopedTheme

    if (
        sameScope &&
        last.epoch === epoch &&
        last.base === base &&
        last.userRef === userRef &&
        sameStyle(last.style, style) &&
        shallowEqual(last.layout, layout) &&
        shallowEqual(last.text, text)
    ) {
        return last
    }

    const scope = sameScope ? last.scope : findScope(controller, scopedTheme)
    const input: Input = { layers: flattenStyle(style, base === undefined ? [] : [base]), layout, text }
    const resolved = render(instance, input, scope)

    return (instance.frame = {
        controller,
        scopedTheme,
        style,
        base,
        layout,
        text,
        scope,
        userRef,
        epoch,
        input,
        resolved,
    })
}

export const render = (instance: Instance, input: Input, scope: Scope): Resolved => {
    if (
        instance.mounted &&
        instance.epoch === epoch &&
        instance.input !== undefined &&
        instance.scope === scope &&
        sameInput(instance.input, input)
    ) {
        // nothing new was asked for, so the answer is what the view already has
        return { buckets: instance.actual, mask: instance.mask }
    }

    return resolveInput(instance.kind, input, scope)
}

// Called when React has committed a render of the component, before NitroUI lays the views out.
export const commit = (instance: Instance, input: Input, scope: Scope, resolved: Resolved, renderEpoch: number) => {
    const view = instance.view
    const now = resolved.buckets
    const before = instance.rendered
    const onView = instance.actual

    instance.input = input
    instance.scope = scope
    instance.rendered = now

    if (view === null) {
        // The first commit (React has written `now`, and `mount` catches up with anything that changed
        // since the render), or a component without a view.
        // afterCommit renders it again if a change came after the render
        instance.actual = now
        instance.mask = resolved.mask
        instance.epoch = renderEpoch

        return
    }

    // a dependency changed between the render and this commit
    const target = renderEpoch === epoch ? resolved : resolveInput(instance.kind, input, scope)
    const goal = target.buckets

    instance.actual = goal
    instance.mask = target.mask
    instance.epoch = epoch

    if (instance.unknown !== undefined) {
        write(instance, view, goal, goal, false, now, before, onView)

        return
    }

    if (sameBuckets(onView, before) && sameBuckets(goal, now)) {
        // the usual case: React knew what the view had and wrote the difference
        return
    }

    // the view was updated without React since the last render, or this render is out of date
    write(instance, view, goal, bucketsAfterReact(now, before, onView, goal), false, now, before, onView)
}

// While one change is applied, views that use the same style the same way (the same StyleSheet style,
// scope, kind of view and values before) share the result. Most views share their styles with others.
type Refreshed = {
    readonly kind: HostKind
    readonly scope: Scope
    readonly previous: Buckets
    readonly buckets: Buckets
    readonly mask: DependencyMask
}

let refreshed: Map<Layer, Refreshed> | undefined

const resolveAgain = (instance: Tracked, input: Input): Refreshed => {
    const { kind, scope } = instance
    const previous = instance.actual
    const layer =
        input.layers.length === 1 && input.layout === undefined && input.text === undefined
            ? input.layers[0]
            : undefined
    const known = layer === undefined ? undefined : refreshed?.get(layer)

    if (known !== undefined && known.kind === kind && known.scope === scope && known.previous === previous) {
        return known
    }

    const next = resolveInput(kind, input, scope)
    // what came out the same keeps its objects, so nothing below sees a change
    const result = { kind, scope, previous, buckets: shareBuckets(next.buckets, previous), mask: next.mask }

    if (layer !== undefined) {
        refreshed?.set(layer, result)
    }

    return result
}

// Resolves the instance again and brings its view up to date. Returns true if a layout pass is needed.
const refresh = (instance: Tracked): boolean => {
    const next = resolveAgain(instance, instance.input as Input)
    const previous = instance.actual
    const buckets = next.buckets

    instance.mask = next.mask
    instance.epoch = epoch

    if (buckets === previous && instance.unknown === undefined) {
        return false
    }

    instance.actual = buckets

    if (instance.view === null) {
        // no access to its view, the only way to update it is to render it
        instance.forceRender()

        return false
    }

    return write(instance, instance.view, buckets, previous, false, previous)
}

export const mount = (instance: Tracked, replaced = false) => {
    instance.mounted = true
    instances.add(instance)

    // A new view was created with what the component was last rendered with, which can be older than
    // what the view it replaces had. Otherwise only a change it missed can make it out of date: one in
    // a layout effect of a sibling, or while <Activity> hid it.
    // A write that failed half way (`unknown`) is repaired too.
    const isOutOfDate =
        instance.input !== undefined &&
        (replaced || instance.unknown !== undefined || missedSince(instance.epoch, instance.mask, instance.scope))

    if (!isOutOfDate) {
        instance.epoch = epoch

        return
    }

    if (refresh(instance)) {
        requestLayout([instance])
    }
}

const unmount = (instance: Tracked) => {
    instance.mounted = false
    instances.delete(instance)
}

const onChange = (change: Change) => {
    if (change.invalidate !== 0) {
        forEachSheet((sheet) => sheet.invalidate(change.invalidate, change.themeName, change.controllerId))
    }

    recordChange(change)

    // views that may have moved or changed size, NitroUI lays them out once for all of them
    const needLayout: Array<Tracked> = []
    let failure: { error: unknown } | undefined

    refreshed = new Map()

    for (const instance of instances) {
        if (instance.input === undefined || !concernsScope(change, instance.mask, instance.scope)) {
            // it resolves to the same as before, so it stays up to date
            if (instance.epoch === epoch - 1) {
                instance.epoch = epoch
            }

            continue
        }

        try {
            if (refresh(instance)) {
                needLayout.push(instance)
            }
        } catch (error) {
            // one broken style must not leave the rest of the screen on the old theme
            failure ??= { error }
        }
    }

    refreshed = undefined

    if (needLayout.length > 0) {
        requestLayout(needLayout)
    }

    notifyListeners(change)

    if (failure !== undefined) {
        throw failure.error
    }
}

setChangeHandler(onChange)

export const resetEngine = () => {
    instances.clear()
    leaving = []
    resetChanges()
    setChangeHandler(onChange)
}
