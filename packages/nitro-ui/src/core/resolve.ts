import { Dependency, recordDependency } from './dependencies'
import { isUnistylesMq, matchesMq } from './mq'
import { getCurrentBreakpoint, isLandscape, state } from './state'
import { warnOnce } from './warn'

export type RawStyle = Record<string, unknown>

export type Variants = Record<string, string | boolean | undefined>

const ORIENTATIONS = new Set(['landscape', 'portrait'])

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

// An object is a set of per-breakpoint values when every key is a breakpoint name,
// a media query or an orientation. Anything else (a gradient, a shadow) is a value on its own.
const isBreakpointMap = (value: Record<string, unknown>) => {
    const keys = Object.keys(value)

    if (keys.length === 0) {
        return false
    }

    const breakpoints = state.breakpoints

    return keys.every(
        (key) =>
            (breakpoints !== undefined && Object.hasOwn(breakpoints, key)) ||
            ORIENTATIONS.has(key) ||
            isUnistylesMq(key),
    )
}

// Ported from react-native-unistyles (Parser::getValueFromBreakpoints): media queries win. Then, with
// no breakpoints registered, `landscape` and `portrait`. Otherwise the closest breakpoint at or below
// the current one.
const getValueFromBreakpoints = (value: Record<string, unknown>): unknown => {
    const screen = state.screen

    for (const key in value) {
        if (!isUnistylesMq(key)) {
            continue
        }

        recordDependency(Dependency.Dimensions)

        if (matchesMq(key, screen)) {
            return value[key]
        }
    }

    const sorted = state.sortedBreakpoints

    if (sorted.length === 0) {
        if (!('landscape' in value) && !('portrait' in value)) {
            return undefined
        }

        recordDependency(Dependency.Orientation)

        return value[isLandscape(screen) ? 'landscape' : 'portrait']
    }

    recordDependency(Dependency.Breakpoints)

    const current = getCurrentBreakpoint()

    for (let index = sorted.findIndex(([name]) => name === current); index >= 0; index--) {
        const name = (sorted[index] as [string, number])[0]

        if (Object.hasOwn(value, name)) {
            return value[name]
        }
    }

    return undefined
}

// Picks the value for the current screen, also inside arrays and objects (shadows, gradients, transforms).
const resolveValue = (value: unknown): unknown => {
    if (Array.isArray(value)) {
        let resolved: Array<unknown> | undefined

        for (let index = 0; index < value.length; index++) {
            const item = value[index]
            const next = resolveValue(item)

            if (next !== item && resolved === undefined) {
                resolved = value.slice(0, index)
            }

            resolved?.push(next)
        }

        return resolved ?? value
    }

    if (!isPlainObject(value)) {
        return value
    }

    if (isBreakpointMap(value)) {
        return resolveValue(getValueFromBreakpoints(value))
    }

    let resolved: Record<string, unknown> | undefined

    for (const key in value) {
        const item = value[key]
        const next = resolveValue(item)

        if (next !== item && resolved === undefined) {
            resolved = { ...value }
        }

        if (resolved !== undefined) {
            resolved[key] = next
        }
    }

    return resolved ?? value
}

// The only plain object that is a value on its own is a gradient. Shadows, corners and transforms are arrays.
const isObjectValue = (key: string, value: Record<string, unknown>) =>
    key === 'background' && Array.isArray(value.colors)

const assignResolved = (target: RawStyle, source: unknown) => {
    if (!isPlainObject(source)) {
        return
    }

    for (const key in source) {
        if (key === 'variants' || key === 'compoundVariants') {
            continue
        }

        const value = source[key]

        if (typeof value === 'function') {
            continue
        }

        let resolved: unknown

        if (!isPlainObject(value)) {
            resolved = resolveValue(value)
        } else if (isBreakpointMap(value)) {
            resolved = resolveValue(getValueFromBreakpoints(value))
        } else if (isObjectValue(key, value)) {
            resolved = resolveValue(value)
        } else {
            // eg. `padding: {}`, or a breakpoint that is not registered: it must not reach the native view
            warnOnce(
                `\`${key}\` got an object that is neither a value nor values per breakpoint (keys: ${Object.keys(value).join(', ') || 'none'}), it is ignored.`,
            )

            continue
        }

        // No value for the current breakpoint: what is already there stays, eg. the base value under
        // a variant. A value that is `undefined` on purpose still removes it.
        if (resolved !== undefined || value === undefined) {
            target[key] = resolved
        }
    }
}

type VariantGroups = Record<string, Record<string, unknown>>

type CompoundVariant = Record<string, unknown> & { styles?: unknown }

// Ported from react-native-unistyles (Parser::parseVariants and Parser::shouldApplyCompoundVariants).
// A variant nothing was selected for uses `default`. A selected option the style does not have
// applies nothing. A compound variant applies when none of its conditions contradicts the selection.
const assignVariants = (target: RawStyle, raw: RawStyle, selected: Variants) => {
    // without a prototype: a group named `toString` is not there until it is chosen
    const effective: Record<string, string> = Object.create(null)
    let hasVariants = false

    for (const group in selected) {
        const choice = selected[group]

        if (choice !== undefined) {
            effective[group] = String(choice)
            hasVariants = true
        }
    }

    const groups = raw.variants

    if (isPlainObject(groups)) {
        for (const group in groups as VariantGroups) {
            const options = (groups as VariantGroups)[group]

            if (!isPlainObject(options)) {
                continue
            }

            const choice = (effective[group] ??= 'default')

            hasVariants = true

            if (Object.hasOwn(options, choice)) {
                assignResolved(target, options[choice])
            }
        }
    }

    const compound = raw.compoundVariants

    if (!hasVariants || !Array.isArray(compound)) {
        return
    }

    for (const entry of compound as Array<CompoundVariant>) {
        if (!isPlainObject(entry)) {
            continue
        }

        let matches = true

        for (const condition in entry) {
            const choice = effective[condition]

            if (condition === 'styles' || choice === undefined) {
                continue
            }

            const expected = entry[condition]

            if ((typeof expected === 'boolean' || typeof expected === 'string' ? String(expected) : '') !== choice) {
                matches = false

                break
            }
        }

        if (matches) {
            assignResolved(target, entry.styles)
        }
    }
}

// Turns one style from a StyleSheet into flat `property: value` pairs for the current screen and variants.
export const resolveStyle = (raw: RawStyle, variants: Variants | undefined): RawStyle => {
    const resolved: RawStyle = {}

    if (!isPlainObject(raw)) {
        // a dynamic function that returned nothing
        return resolved
    }

    assignResolved(resolved, raw)
    assignVariants(resolved, raw, variants ?? {})

    for (const key in resolved) {
        if (resolved[key] === undefined) {
            delete resolved[key]
        }
    }

    return resolved
}
