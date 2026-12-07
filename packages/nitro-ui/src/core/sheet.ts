import { type DependencyMask, EVERYTHING, PER_CONTROLLER, THEME, trackDependencies } from './dependencies'
import { type RawStyle, resolveStyle, type Variants } from './resolve'
import { getEffectiveThemeName, GLOBAL_SCOPE, type Scope, sheetRuntime, sheetTheme, state, withScope } from './state'
import { type Buckets, EMPTY_BUCKETS, shareBuckets, toBuckets } from './vocabulary'
import { warnOnce } from './warn'

export const HANDLE = Symbol.for('unistyles.style')

// What `styles.container` is: a reference to one style of a StyleSheet, with the variants and
// arguments it was asked for. It holds no values, they are resolved for the place it is used in.
export type Handle = {
    readonly [HANDLE]: true
    readonly sheet: Sheet
    readonly key: string
    readonly variants: Variants | undefined
    readonly variantsKey: string
    readonly args: ReadonlyArray<unknown> | undefined
    // the style a dynamic function was called on: `styles.box` of `styles.box(1)`
    readonly base: Handle | undefined
}

export const isHandle = (value: unknown): value is Handle =>
    (typeof value === 'object' || typeof value === 'function') && value !== null && (value as Handle)[HANDLE] === true

type HandleFields = Omit<Handle, typeof HANDLE>

// The marker is not enumerable, so `{ ...styles.card }` is not mistaken for the style it copied.
const defineHandle = <Target extends object>(target: Target, fields: HandleFields) =>
    Object.defineProperty(Object.assign(target, fields), HANDLE, { value: true }) as Target & Handle

// True for what is left of a style after it was spread or copied: its fields without the marker.
export const isCopiedHandle = (value: unknown) =>
    typeof value === 'object' &&
    value !== null &&
    !isHandle(value) &&
    (value as Partial<HandleFields>).sheet instanceof Sheet

type DynamicFunction = (...args: Array<any>) => RawStyle

export type RawSheet = Record<string, RawStyle | DynamicFunction>

export type SheetSource = RawSheet | ((theme: any, rt: any) => RawSheet)

export type Entry = {
    readonly buckets: Buckets
    readonly mask: DependencyMask
}

type Computed = {
    readonly raw: RawSheet
    readonly mask: DependencyMask
    // set when the StyleSheet has one result per theme, or per screen
    readonly themeName: string | undefined
    readonly controllerId: number | undefined
    readonly entries: Map<string, Entry>
    entriesMask: DependencyMask
    // The entries this result replaced. A style that comes out the same keeps the old objects,
    // so the views that use it are found unchanged without comparing their values.
    retired: Map<string, Entry> | undefined
}

// Sheets are held weakly: a StyleSheet replaced by Fast Refresh goes away with its last view.
const sheets = new Set<WeakRef<Sheet>>()

export const forEachSheet = (callback: (sheet: Sheet) => void) => {
    for (const reference of sheets) {
        const sheet = reference.deref()

        if (sheet === undefined) {
            sheets.delete(reference)
        } else {
            callback(sheet)
        }
    }
}

export const resetSheets = () => sheets.clear()

const isSorted = (names: Array<string>) => {
    for (let index = 1; index < names.length; index++) {
        if ((names[index - 1] as string) > (names[index] as string)) {
            return false
        }
    }

    return true
}

const variantsKeyOf = (variants: Variants | undefined) => {
    if (variants === undefined) {
        return ''
    }

    let key = ''
    const names = Object.keys(variants)

    // usually written in the same order every render, and often already sorted
    if (!isSorted(names)) {
        names.sort()
    }

    for (const name of names) {
        const value = variants[name]

        if (value !== undefined) {
            // separated by characters that no variant has in its name
            key += `${name}\u0001${String(value)}\u0002`
        }
    }

    return key
}

export class Sheet {
    // Results of running the StyleSheet. One, unless it reads the theme (then one per theme)
    // or the insets (then one per screen).
    private readonly computed = new Map<string, Computed>()
    // what `computed` held before it was dropped, by the same key
    private readonly retired = new Map<string, Computed>()
    private perTheme = false
    private perController = false
    private readonly variantStyles = new Map<string, object>()

    readonly styles: object

    constructor(private readonly source: SheetSource) {
        // read from globalThis: Hermes warns about a bare `WeakRef` when it compiles a release bundle
        sheets.add(new globalThis.WeakRef(this))
        this.styles = this.createStyles(undefined, '')
    }

    private keyOf(scope: Scope) {
        return `${this.perTheme ? (getEffectiveThemeName(scope) ?? '') : ''}|${this.perController ? (scope.controller?.id ?? '') : ''}`
    }

    private compute(scope: Scope): Computed {
        const cached = this.computed.get(this.keyOf(scope))

        if (cached !== undefined) {
            return cached
        }

        const source = this.source
        let raw: RawSheet
        let mask: DependencyMask = 0

        if (typeof source === 'function') {
            // `theme` and `rt` answer for `scope` and record what is read from them
            const tracked = withScope(scope, () => trackDependencies(() => source(sheetTheme, sheetRuntime)))

            raw = tracked.result
            mask = tracked.mask
        } else {
            raw = source
        }

        const perTheme = (mask & THEME) !== 0
        const perController = (mask & PER_CONTROLLER) !== 0

        if ((perTheme && !this.perTheme) || (perController && !this.perController)) {
            // results cached so far were not stored per theme or per screen
            this.perTheme ||= perTheme
            this.perController ||= perController
            this.computed.clear()
            this.retired.clear()
        }

        const key = this.keyOf(scope)
        const computed: Computed = {
            raw,
            mask,
            themeName: this.perTheme ? getEffectiveThemeName(scope) : undefined,
            controllerId: this.perController ? scope.controller?.id : undefined,
            entries: new Map(),
            entriesMask: 0,
            retired: this.retired.get(key)?.entries,
        }

        this.retired.delete(key)
        this.computed.set(key, computed)

        return computed
    }

    // The names of the styles, the same for every theme. Only needed to list them (Object.keys, `in`).
    private shape(): RawSheet {
        for (const computed of this.computed.values()) {
            return computed.raw
        }

        return this.compute(GLOBAL_SCOPE).raw
    }

    entry(scope: Scope, handle: Handle): Entry {
        const computed = this.compute(scope)
        const { key, variants, variantsKey, args } = handle
        const rawStyle = Object.hasOwn(computed.raw, key) ? computed.raw[key] : undefined

        if (typeof rawStyle === 'function') {
            if (args === undefined) {
                warnOnce(`the style "${key}" is a function, call it to get a style: styles.${key}(...).`)

                return { buckets: EMPTY_BUCKETS, mask: computed.mask }
            }

            // Not cached, every call can have different arguments. It runs for `scope`, so the theme
            // and `rt.insets` read inside are those of the place the style is used in.
            const tracked = withScope(scope, () =>
                trackDependencies(() => toBuckets(resolveStyle(rawStyle(...args), variants), state.mode)),
            )

            return { buckets: tracked.result, mask: computed.mask | tracked.mask }
        }

        const cacheKey = variantsKey === '' ? key : `${key}|${variantsKey}`
        const cached = computed.entries.get(cacheKey)

        if (cached !== undefined) {
            return cached
        }

        let buckets = EMPTY_BUCKETS
        let mask = computed.mask

        if (rawStyle === undefined || rawStyle === null) {
            warnOnce(`the style "${key}" does not exist in its StyleSheet, it is ignored.`)
        } else {
            // for `scope`, like a dynamic function: a getter in the style can read the theme
            const tracked = withScope(scope, () =>
                trackDependencies(() => toBuckets(resolveStyle(rawStyle, variants), state.mode)),
            )
            const retired = computed.retired?.get(cacheKey)

            buckets = retired === undefined ? tracked.result : shareBuckets(tracked.result, retired.buckets)
            mask |= tracked.mask

            if ((tracked.mask & ~computed.mask & (THEME | PER_CONTROLLER)) !== 0) {
                // A getter read what the StyleSheet itself didn't, and the cache is not kept per theme
                // or screen for that. It is resolved again every time, like a dynamic function.
                return { buckets, mask }
            }
        }

        const entry: Entry = { buckets, mask }

        computed.entries.set(cacheKey, entry)
        computed.entriesMask |= mask

        return entry
    }

    // Drops cached results that read something that has just changed, and only those.
    invalidate(mask: DependencyMask, themeName: string | undefined, controllerId: number | undefined) {
        if (mask === EVERYTHING) {
            // also the results that depend on nothing: the mode or the breakpoints can have changed
            this.computed.clear()
            this.retired.clear()

            return
        }

        for (const [key, computed] of this.computed) {
            if (themeName !== undefined && computed.themeName !== undefined && computed.themeName !== themeName) {
                continue
            }

            if (
                controllerId !== undefined &&
                computed.controllerId !== undefined &&
                computed.controllerId !== controllerId
            ) {
                continue
            }

            if ((computed.mask & mask) !== 0) {
                this.computed.delete(key)
                this.retired.set(key, computed)

                continue
            }

            if ((computed.entriesMask & mask) === 0) {
                continue
            }

            let remaining: DependencyMask = 0

            for (const [entryKey, entry] of computed.entries) {
                if ((entry.mask & mask) !== 0) {
                    computed.entries.delete(entryKey)
                    ;(computed.retired ??= new Map()).set(entryKey, entry)
                } else {
                    remaining |= entry.mask
                }
            }

            computed.entriesMask = remaining
        }
    }

    // A screen is gone: nothing computed for it is needed again.
    forgetController(controllerId: number) {
        for (const cache of [this.computed, this.retired]) {
            for (const [key, computed] of cache) {
                if (computed.controllerId === controllerId) {
                    cache.delete(key)
                }
            }
        }
    }

    private readonly useVariants = (variants: Variants | undefined) => {
        const variantsKey = variantsKeyOf(variants)

        if (variantsKey === '') {
            return this.styles
        }

        // the same variants give the same object, so the styles in it keep their identity between renders
        let styles = this.variantStyles.get(variantsKey)

        if (styles === undefined) {
            styles = this.createStyles({ ...variants }, variantsKey)
            this.variantStyles.set(variantsKey, styles)
        }

        return styles
    }

    private createStyles(variants: Variants | undefined, variantsKey: string): object {
        const handles = new Map<string, Handle>()
        // Every style can be called, so reading `styles.card` never has to run the StyleSheet to learn
        // whether `card` is a function. It runs when a component resolves the style, which is also
        // when the theme and the screen are known.
        const getHandle = (key: string) => {
            let handle = handles.get(key)

            if (handle === undefined) {
                const fields = { sheet: this, key, variants, variantsKey }
                const base = defineHandle(
                    (...args: Array<unknown>) =>
                        defineHandle({}, { sheet: this, key, variants, variantsKey, args, base }),
                    { ...fields, args: undefined, base: undefined },
                )

                handle = base
                handles.set(key, handle)
            }

            return handle
        }

        return new Proxy(
            {},
            {
                get: (_, key) => {
                    // read on every render of every component, so a style read before is found first
                    const known = handles.get(key as string)

                    if (known !== undefined) {
                        return known
                    }

                    if (typeof key !== 'string') {
                        return undefined
                    }

                    if (key === 'useVariants') {
                        return this.useVariants
                    }

                    if (key in Object.prototype) {
                        // toString, valueOf, hasOwnProperty...: the styles object behaves like an object
                        return Reflect.get(Object.prototype, key)
                    }

                    // asked by promises, React and JSON.stringify to learn what kind of object this is
                    return key === 'then' || key === '$$typeof' || key === 'toJSON' ? undefined : getHandle(key)
                },
                has: (_, key) => typeof key === 'string' && (key === 'useVariants' || Object.hasOwn(this.shape(), key)),
                ownKeys: () => Object.keys(this.shape()),
                getOwnPropertyDescriptor: (_, key) =>
                    typeof key === 'string' && Object.hasOwn(this.shape(), key)
                        ? { enumerable: true, configurable: true, writable: false, value: getHandle(key) }
                        : undefined,
            },
        )
    }
}
