import type { DependencyMask } from './dependencies'
import type { HostKind } from './host'
import type { RawStyle } from './resolve'

import { type Handle, isCopiedHandle, isHandle } from './sheet'
import { type Scope, state, type StyleMode } from './state'
import { sameItems } from './utils'
import { type Buckets, EMPTY_BUCKETS, mergeBuckets, shallowEqual, toBuckets } from './vocabulary'
import { warnOnce } from './warn'

export type Layer = Handle | RawStyle

// What a component was given: its `style`, flattened, and the NitroUI props next to it, which win.
export type Input = {
    readonly layers: ReadonlyArray<Layer>
    readonly layout: RawStyle | undefined
    readonly text: RawStyle | undefined
}

export type Resolved = {
    readonly buckets: Buckets
    readonly mask: DependencyMask
}

export const flattenStyle = (style: unknown, layers: Array<Layer> = []): Array<Layer> => {
    // `condition && styles.active` leaves false behind, `condition || styles.active` leaves true
    if (!style || style === true) {
        return layers
    }

    if (Array.isArray(style)) {
        for (const item of style) {
            flattenStyle(item, layers)
        }

        return layers
    }

    if (typeof style === 'object' || typeof style === 'function') {
        layers.push(style as Layer)
    } else {
        warnOnce(`\`${String(style)}\` is not a style, it is ignored.`)
    }

    return layers
}

const inlineCache = new WeakMap<object, { mode: StyleMode; buckets: Buckets }>()

const inlineBuckets = (style: RawStyle): Buckets => {
    const cached = inlineCache.get(style)

    if (cached !== undefined && cached.mode === state.mode) {
        return cached.buckets
    }

    const buckets = toBuckets(style, state.mode)

    inlineCache.set(style, { mode: state.mode, buckets })

    return buckets
}

// The properties of `style` that only another kind of view has. Almost every style has none, so
// nothing is allocated until one is found.
const unsupportedKeys = (kind: HostKind, style: RawStyle): Array<string> | undefined => {
    let unsupported: Array<string> | undefined

    if (kind !== 'View') {
        if (typeof style.background === 'object') {
            ;(unsupported ??= []).push('background')
        }

        if ('boxShadow' in style) {
            ;(unsupported ??= []).push('boxShadow')
        }
    }

    if (kind !== 'Image') {
        if ('tintColor' in style) {
            ;(unsupported ??= []).push('tintColor')
        }

        if ('filter' in style) {
            ;(unsupported ??= []).push('filter')
        }
    }

    return unsupported
}

const omit = (style: RawStyle, omitted: ReadonlyArray<string>) => {
    const copy: RawStyle = {}

    for (const key in style) {
        if (!omitted.includes(key)) {
            copy[key] = style[key]
        }
    }

    return copy
}

// NitroUI's views throw on or ignore properties they don't have, so those never reach them.
const sanitize = (kind: HostKind, buckets: Buckets): Buckets => {
    if (kind === 'Any') {
        return buckets
    }

    let { style, text } = buckets

    if (text !== undefined && kind !== 'Text') {
        warnOnce('text properties (color, fontSize, ...) only work on <Text />, they are ignored on other components.')
        text = undefined
    }

    const unsupported = style === undefined ? undefined : unsupportedKeys(kind, style)

    if (style !== undefined && unsupported !== undefined) {
        warnOnce(`${unsupported.join(', ')} ${unsupported.length > 1 ? 'are' : 'is'} not supported by this component.`)
        style = omit(style, unsupported)
    }

    return style === buckets.style && text === buckets.text ? buckets : { layout: buckets.layout, style, text }
}

export const resolveInput = (kind: HostKind, input: Input, scope: Scope): Resolved => {
    let buckets = EMPTY_BUCKETS
    let mask: DependencyMask = 0

    for (const layer of input.layers) {
        let next: Buckets

        if (isHandle(layer)) {
            const entry = layer.sheet.entry(scope, layer)

            mask |= entry.mask
            next = entry.buckets
        } else if (isCopiedHandle(layer)) {
            warnOnce(
                'a style from StyleSheet.create was spread or copied, so it is ignored. Combine styles with an array: style={[styles.a, styles.b]}.',
            )

            continue
        } else {
            next = inlineBuckets(layer)
        }

        buckets = buckets === EMPTY_BUCKETS ? next : mergeBuckets(buckets, next)
    }

    if (input.layout !== undefined || input.text !== undefined) {
        buckets = mergeBuckets(buckets, { layout: input.layout, style: undefined, text: input.text })
    }

    return { buckets: sanitize(kind, buckets), mask }
}

const sameArgs = (a: ReadonlyArray<unknown> | undefined, b: ReadonlyArray<unknown> | undefined) =>
    a === b || (a !== undefined && b !== undefined && sameItems(a, b))

const sameLayer = (a: Layer, b: Layer) => {
    if (a === b) {
        return true
    }

    const isHandleA = isHandle(a)

    if (isHandleA !== isHandle(b)) {
        return false
    }

    if (!isHandleA) {
        return shallowEqual(a as RawStyle, b as RawStyle)
    }

    // a dynamic function gives a new object on every call: `styles.sized(120)`
    const handle = a as Handle
    const other = b as Handle

    return (
        handle.sheet === other.sheet &&
        handle.key === other.key &&
        handle.variantsKey === other.variantsKey &&
        sameArgs(handle.args, other.args)
    )
}

export const sameInput = (a: Input, b: Input) => {
    if (a.layers.length !== b.layers.length || !shallowEqual(a.layout, b.layout) || !shallowEqual(a.text, b.text)) {
        return false
    }

    for (let index = 0; index < a.layers.length; index++) {
        if (!sameLayer(a.layers[index] as Layer, b.layers[index] as Layer)) {
            return false
        }
    }

    return true
}

// The `style` prop of two renders, before it is flattened.
export const sameStyle = (a: unknown, b: unknown) =>
    a === b || (Array.isArray(a) && Array.isArray(b) && sameItems(a, b))
