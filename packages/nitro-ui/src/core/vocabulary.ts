import type { RawStyle } from './resolve'
import type { StyleMode } from './state'

import { warnOnce } from './warn'

// A resolved style, split the way NitroUI takes it: the `layout` prop, the `style` prop
// and the typography props of <Text />.
export type Buckets = {
    readonly layout: RawStyle | undefined
    readonly style: RawStyle | undefined
    readonly text: RawStyle | undefined
}

export const EMPTY_BUCKETS: Buckets = { layout: undefined, style: undefined, text: undefined }

type Bucket = 'layout' | 'style' | 'text'

const keys = (bucket: Bucket, names: string) => names.split(' ').map((name) => [name, bucket] as const)

// strict mode: the names NitroUI uses
const BUCKET_OF = new Map<string, Bucket>([
    ...keys(
        'layout',
        'position top right bottom left flex flexDirection flexWrap gap rowGap columnGap flexShrink flexGrow ' +
            'justifyContent alignItems alignSelf width height aspectRatio minWidth maxWidth minHeight maxHeight ' +
            'margin marginHorizontal marginVertical marginTop marginBottom marginLeft marginRight ' +
            'padding paddingTop paddingBottom paddingLeft paddingRight paddingHorizontal paddingVertical ' +
            'overflow borderWidth',
    ),
    ...keys(
        'style',
        'opacity cornerRadius maskedCorners cornerCurve borderColor background ' +
            'translateX translateY translateZ scale scaleX scaleY scaleZ rotate boxShadow androidBoxShadowRenderer ' +
            'tintColor filter',
    ),
    ...keys('text', 'color fontSize fontWeight font textAlign lineHeight'),
])

// text properties that change how big the label is
export const MEASURED_TEXT_KEYS = ['fontSize', 'fontWeight', 'font', 'lineHeight'] as const

const CORNERS = [
    ['topLeft', 'borderTopLeftRadius', 'borderTopStartRadius'],
    ['topRight', 'borderTopRightRadius', 'borderTopEndRadius'],
    ['bottomLeft', 'borderBottomLeftRadius', 'borderBottomStartRadius'],
    ['bottomRight', 'borderBottomRightRadius', 'borderBottomEndRadius'],
] as const

// Maps, not objects: a style can have any key and any value, also `toString`.
const RENAMED = new Map([
    ['backgroundColor', 'background'],
    ['borderCurve', 'cornerCurve'],
    ['marginStart', 'marginLeft'],
    ['marginEnd', 'marginRight'],
    ['paddingStart', 'paddingLeft'],
    ['paddingEnd', 'paddingRight'],
    ['start', 'left'],
    ['end', 'right'],
])

const FONT_WEIGHTS = new Map([
    ['normal', 'regular'],
    ['bold', 'bold'],
    ['100', 'regular'],
    ['200', 'regular'],
    ['300', 'regular'],
    ['400', 'regular'],
    ['500', 'medium'],
    ['600', 'semibold'],
    ['700', 'bold'],
    ['800', 'bold'],
    ['900', 'bold'],
])

const TEXT_ALIGNS = new Map<string, string | undefined>([
    ['left', 'start'],
    ['right', 'end'],
    // the default
    ['auto', undefined],
])

const CORNER_KEYS = new Set<string>([
    'borderRadius',
    ...CORNERS.flatMap(([, physical, logical]) => [physical, logical]),
])

const ANGLE = /^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(deg|rad|turn|grad)\s*$/i

const DEGREES_PER_UNIT: Record<string, number> = { deg: 1, rad: 180 / Math.PI, turn: 360, grad: 0.9 }

// React Native takes angles as strings with a unit, NitroUI as a number of degrees.
const toDegrees = (value: unknown): number | undefined => {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : undefined
    }

    const [, amount, unit] = (typeof value === 'string' ? ANGLE.exec(value) : null) ?? []

    return amount === undefined || unit === undefined
        ? undefined
        : Number(amount) * (DEGREES_PER_UNIT[unit.toLowerCase()] as number)
}

const TRANSFORM_NUMBERS = new Set(['translateX', 'translateY', 'scale', 'scaleX', 'scaleY'])

const translateTransform = (value: unknown, target: RawStyle) => {
    if (!Array.isArray(value)) {
        warnOnce('compat mode supports `transform` only as an array, eg. [{ translateX: 10 }].')

        return
    }

    for (const entry of value) {
        if (typeof entry !== 'object' || entry === null) {
            continue
        }

        for (const name in entry as Record<string, unknown>) {
            const amount = (entry as Record<string, unknown>)[name]

            if (TRANSFORM_NUMBERS.has(name) && typeof amount === 'number') {
                target[name] = amount
            } else if (name === 'rotate' || name === 'rotateZ') {
                const degrees = toDegrees(amount)

                if (degrees === undefined) {
                    warnOnce(
                        `\`${name}: ${String(amount)}\` is not an angle. Use a string with a unit, eg. '45deg' or '0.5turn'.`,
                    )
                } else {
                    target.rotate = degrees
                }
            } else {
                warnOnce(`NitroUI has no equivalent of the \`${name}\` transform (or of its value), it is ignored.`)
            }
        }
    }
}

const ALL_CORNERS = CORNERS.map(([corner]) => corner)

const toRadius = (value: unknown, fallback: number) => {
    if (typeof value === 'number') {
        return value
    }

    if (value !== undefined && value !== null) {
        warnOnce(`NitroUI takes a radius as a number of points, \`${String(value)}\` is ignored.`)
    }

    return fallback
}

const translateCorners = (source: RawStyle, target: RawStyle) => {
    // NitroUI's own name can stand next to React Native's per-corner radii while a StyleSheet is moved over
    const fallback = toRadius(source.borderRadius ?? source.cornerRadius, 0)
    const radii = CORNERS.map(([, physical, logical]) => toRadius(source[physical] ?? source[logical], fallback))
    const rounded = radii.filter((radius) => radius > 0)
    const radius = rounded.length === 0 ? 0 : Math.max(...rounded)

    if (rounded.some((value) => value !== radius)) {
        warnOnce('NitroUI draws one radius per view. Corners with different radii all get the biggest one.')
    }

    target.cornerRadius = radius
    // Always set, also when every corner is rounded: this style can come after one that rounds
    // only some corners, and it has to win over it as a whole.
    target.maskedCorners =
        rounded.length === 0 || rounded.length === CORNERS.length
            ? ALL_CORNERS
            : CORNERS.filter((_, index) => (radii[index] as number) > 0).map(([corner]) => corner)
}

// '16/9', '16 / 9' and '1.5', like in React Native
const toAspectRatio = (value: string): number | undefined => {
    const [width, height, ...rest] = value.split('/').map((part) => (part.trim() === '' ? Number.NaN : Number(part)))
    const ratio = height === undefined ? width : (width as number) / height

    return rest.length === 0 && ratio !== undefined && Number.isFinite(ratio) && ratio > 0 ? ratio : undefined
}

// compat mode: React Native names and values are translated to the ones NitroUI uses.
// Properties NitroUI can't express are dropped with a warning.
export const translateCompat = (source: RawStyle): RawStyle => {
    const target: RawStyle = {}
    let hasCorners = false

    if (source.inset !== undefined) {
        // first, so `top`, `left`... win over it wherever they are written, like in React Native
        target.top = target.right = target.bottom = target.left = source.inset
    }

    for (const key in source) {
        const value = source[key]

        if (value === undefined) {
            // `top: isOpen ? 20 : undefined` sets nothing, it does not take away what `inset` gave
            continue
        }

        if (CORNER_KEYS.has(key)) {
            hasCorners = true

            continue
        }

        if (key === 'transform') {
            translateTransform(value, target)

            continue
        }

        if (key === 'inset') {
            continue
        }

        if (key === 'fontWeight') {
            target.fontWeight = FONT_WEIGHTS.get(String(value)) ?? value

            continue
        }

        if (key === 'textAlign') {
            const align = String(value)

            target.textAlign = TEXT_ALIGNS.has(align) ? TEXT_ALIGNS.get(align) : value

            continue
        }

        if (key === 'aspectRatio' && typeof value === 'string') {
            const ratio = toAspectRatio(value)

            if (ratio === undefined) {
                warnOnce(`\`aspectRatio: '${value}'\` is not a ratio. Use a number, or a string like '16/9'.`)
            } else {
                target.aspectRatio = ratio
            }

            continue
        }

        if (key === 'display') {
            if (value === 'none') {
                warnOnce('NitroUI has no `display: none`. Render nothing or use <Hide /> instead.')
            }

            continue
        }

        if (value === 'auto' && (key === 'width' || key === 'height')) {
            continue
        }

        target[RENAMED.get(key) ?? key] = value
    }

    if (hasCorners) {
        translateCorners(source, target)
    }

    return target
}

const describeUnknown = (key: string, mode: StyleMode) =>
    mode === 'strict' && (RENAMED.has(key) || CORNER_KEYS.has(key) || key === 'transform')
        ? `\`${key}\` is a React Native style. Use NitroUI's name for it, or set \`mode: 'compat'\` in StyleSheet.configure.`
        : `NitroUI has no equivalent of \`${key}\`, it is ignored.`

// Splits a resolved style into what goes to `layout`, `style` and the text props.
export const toBuckets = (resolved: RawStyle, mode: StyleMode): Buckets => {
    const source = mode === 'compat' ? translateCompat(resolved) : resolved
    let layout: RawStyle | undefined
    let style: RawStyle | undefined
    let text: RawStyle | undefined

    for (const key in source) {
        const value = source[key]

        if (value === undefined) {
            continue
        }

        switch (BUCKET_OF.get(key)) {
            case 'layout':
                ;(layout ??= {})[key] = value
                break
            case 'style':
                ;(style ??= {})[key] = value
                break
            case 'text':
                ;(text ??= {})[key] = value
                break
            default:
                warnOnce(describeUnknown(key, mode))
        }
    }

    return { layout, style, text }
}

const mergeBucket = (base: RawStyle | undefined, top: RawStyle | undefined) =>
    base === undefined ? top : top === undefined ? base : { ...base, ...top }

// Later styles win, like in a style array.
export const mergeBuckets = (base: Buckets, top: Buckets): Buckets => ({
    layout: mergeBucket(base.layout, top.layout),
    style: mergeBucket(base.style, top.style),
    text: mergeBucket(base.text, top.text),
})

const isPlain = (value: object) => {
    const prototype = Object.getPrototypeOf(value)

    return prototype === Object.prototype || prototype === null
}

// Gradients, shadows and lists of corners are objects and arrays. A StyleSheet that runs again
// creates them again, so they are compared by what they hold. Anything else (a native object) by identity.
export const sameValue = (a: unknown, b: unknown): boolean => {
    if (a === b) {
        return true
    }

    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
        return false
    }

    if (Array.isArray(a)) {
        if (!Array.isArray(b) || a.length !== b.length) {
            return false
        }

        for (let index = 0; index < a.length; index++) {
            if (!sameValue(a[index], b[index])) {
                return false
            }
        }

        return true
    }

    if (Array.isArray(b) || !isPlain(a) || !isPlain(b)) {
        return false
    }

    let count = 0

    for (const key in a) {
        const value = (a as RawStyle)[key]

        // two objects with the same number of keys, all `undefined`, can still have different keys
        if (!sameValue(value, (b as RawStyle)[key]) || (value === undefined && !(key in b))) {
            return false
        }

        count++
    }

    for (const _ in b) {
        count--
    }

    return count === 0
}

export const shallowEqual = (a: RawStyle | undefined, b: RawStyle | undefined) => {
    if (a === b) {
        return true
    }

    if (a === undefined || b === undefined) {
        return false
    }

    let count = 0

    for (const key in a) {
        const value = a[key]
        const other = b[key]

        if (value !== other && (typeof value !== 'object' || !sameValue(value, other))) {
            return false
        }

        // `{ padding: undefined }` and `{ margin: undefined }` have equal values under every key
        if (value === undefined && !(key in b)) {
            return false
        }

        count++
    }

    for (const _ in b) {
        count--
    }

    return count === 0
}

export const sameBuckets = (a: Buckets, b: Buckets) => a.layout === b.layout && a.style === b.style && a.text === b.text

// Returns `next` with every part that holds the same values as in `previous` replaced by the object
// from `previous`. What did not change keeps its identity, so it is skipped by everything that follows.
export const shareBuckets = (next: Buckets, previous: Buckets): Buckets => {
    const layout = shallowEqual(next.layout, previous.layout) ? previous.layout : next.layout
    const style = shallowEqual(next.style, previous.style) ? previous.style : next.style
    const text = shallowEqual(next.text, previous.text) ? previous.text : next.text

    if (layout === previous.layout && style === previous.style && text === previous.text) {
        return previous
    }

    return layout === next.layout && style === next.style && text === next.text ? next : { layout, style, text }
}
