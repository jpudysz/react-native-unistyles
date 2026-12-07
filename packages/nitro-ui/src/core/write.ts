import type { Tracked } from './engine'
import type { RawStyle } from './resolve'

import { host, type HostKind } from './host'
import { type Buckets, EMPTY_BUCKETS, MEASURED_TEXT_KEYS, shallowEqual } from './vocabulary'

// Writes what differs between two states to the view. Returns true if its size or position can change.
const applyDiff = (view: unknown, kind: HostKind, next: Buckets, previous: Buckets, inCommit: boolean): boolean => {
    if (host === undefined) {
        return false
    }

    let touched = false
    let needsLayout = false

    if (!shallowEqual(next.layout, previous.layout)) {
        host.applyLayout(view, next.layout, previous.layout)
        touched = needsLayout = true
    }

    if (!shallowEqual(next.style, previous.style)) {
        host.applyStyle(view, kind, next.style, previous.style)
        touched = true
    }

    if (kind === 'Text' && !shallowEqual(next.text, previous.text)) {
        host.applyText(view, next.text, previous.text)
        touched = true
        needsLayout ||= MEASURED_TEXT_KEYS.some((key) => next.text?.[key] !== previous.text?.[key])
    }

    // in a commit, NitroUI calls it once it has set every prop
    if (touched && !inCommit) {
        host.afterUpdate(view)
    }

    return needsLayout
}

// "Some value that is not the one we want": makes the host write the property again.
const UNKNOWN = Symbol('unistyles.unknown')

// A previous state in which every property any of `states` has is unknown.
const unknownState = (...states: Array<RawStyle | undefined>): RawStyle | undefined => {
    let unknown: RawStyle | undefined

    for (const current of states) {
        for (const key in current) {
            ;(unknown ??= {})[key] = UNKNOWN
        }
    }

    return unknown
}

const unknownBuckets = (...states: Array<Buckets>): Buckets => ({
    layout: unknownState(...states.map((current) => current.layout)),
    style: unknownState(...states.map((current) => current.style)),
    text: unknownState(...states.map((current) => current.text)),
})

// Brings the view from `known` (what it holds) to `goal`. When a native setter throws, the view is left
// half written: every property of `involved` becomes unknown, so the next write sets or removes it again.
// Returns true if the size or the position of the view can change.
export const write = (
    instance: Tracked,
    view: unknown,
    goal: Buckets,
    known: Buckets,
    inCommit: boolean,
    ...involved: Array<Buckets>
): boolean => {
    const unknown = instance.unknown

    try {
        const previous = unknown === undefined ? known : unknownBuckets(unknown, goal, ...involved)
        const needsLayout = applyDiff(view, instance.kind, goal, previous, inCommit)

        instance.unknown = undefined

        return needsLayout
    } catch (error) {
        instance.unknown = unknownBuckets(unknown ?? EMPTY_BUCKETS, goal, ...involved)

        throw error
    }
}

// What one part of a view holds once React has committed `now` over `before`. React writes what differs
// between them, the rest keeps what the view had (`onView`). When React knew what the view had, or was
// asked for what it already has, that is `now`. Otherwise it is a mix that can't be told property by
// property (NitroUI derives paddingTop from padding, translation from translateX and translateY), so
// that part is written again in full. That is rare.
const afterReact = (
    now: RawStyle | undefined,
    before: RawStyle | undefined,
    onView: RawStyle | undefined,
    goal: RawStyle | undefined,
) => (shallowEqual(onView, before) || shallowEqual(onView, now) ? now : unknownState(now, before, onView, goal))

export const bucketsAfterReact = (now: Buckets, before: Buckets, onView: Buckets, goal: Buckets): Buckets => ({
    layout: afterReact(now.layout, before.layout, onView.layout, goal.layout),
    style: afterReact(now.style, before.style, onView.style, goal.style),
    text: afterReact(now.text, before.text, onView.text, goal.text),
})
