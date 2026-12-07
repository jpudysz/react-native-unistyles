import { Appearance, type ColorValue, processColor, viewPropsSetters } from 'nitro-ui-renderer'

import type { Host, HostKind } from '../core/host'
import type { RawStyle } from '../core/resolve'
import type { Platform } from '../core/runtime'

import { sameValue } from '../core/vocabulary'

// Only the parts of NitroUI's native views that Unistyles writes to directly.
type NativeView = Parameters<NonNullable<typeof viewPropsSetters.layout>>[0]

type Gradient = { type?: string; colors: ReadonlyArray<ColorValue>; [option: string]: unknown }

type Shadow = { color: ColorValue; [option: string]: unknown }

type ContainerView = NativeView & {
    setBackgroundGradient(gradient: object): void
    setBoxShadows(shadows: Array<object>, renderEffectOnAndroid?: boolean): void
}

type ImageView = NativeView & {
    setTintColor(color: number | undefined): void
    setDropShadows(shadows: Array<object>): void
}

type Label = NativeView & {
    color: number
    fontSize: number
    fontWeight: string
    font: string | undefined
    textAlign: string | undefined
    lineHeight: number | undefined
}

const isGradient = (value: unknown): value is Gradient =>
    typeof value === 'object' && value !== null && Array.isArray((value as Gradient).colors)

// The properties NitroUI's shared `style` setter doesn't know: they belong to one kind of view.
const isSpecial = (key: string, value: unknown) =>
    key === 'boxShadow' ||
    key === 'androidBoxShadowRenderer' ||
    key === 'tintColor' ||
    key === 'filter' ||
    (key === 'background' && isGradient(value))

const hasSpecial = (style: RawStyle | undefined) => {
    for (const key in style) {
        if (isSpecial(key, style[key])) {
            return true
        }
    }

    return false
}

const withoutSpecial = (style: RawStyle | undefined) => {
    if (style === undefined) {
        return undefined
    }

    const shared: RawStyle = {}

    for (const key in style) {
        if (!isSpecial(key, style[key])) {
            shared[key] = style[key]
        }
    }

    return shared
}

const color = (value: unknown) => (value === undefined ? undefined : processColor(value as ColorValue))

// Same defaults as NitroUI's own setters for View (StylePropSetters.ts).
const toBoxShadow = (shadow: Shadow) => ({
    offsetX: shadow.offsetX,
    offsetY: shadow.offsetY,
    blurRadius: shadow.blurRadius ?? 0,
    spreadDistance: shadow.spreadDistance ?? 0,
    color: processColor(shadow.color),
    inset: shadow.inset ?? false,
})

// Same defaults as NitroUI's own setters for Image.
const toDropShadow = ({ dropShadow }: { dropShadow: Shadow }) => ({
    offsetX: dropShadow.offsetX,
    offsetY: dropShadow.offsetY,
    standardDeviation: dropShadow.standardDeviation ?? 0,
    color: processColor(dropShadow.color),
})

const applyContainerStyle = (view: ContainerView, next: RawStyle | undefined, previous: RawStyle | undefined) => {
    const background = next?.background
    const previousBackground = previous?.background

    if (isGradient(background)) {
        if (!sameValue(background, previousBackground)) {
            // the same object NitroUI's own setter passes
            view.setBackgroundGradient({ ...background, colors: background.colors.map(processColor) })
        }
    } else if (isGradient(previousBackground) && background === undefined) {
        // a color replaces the gradient on its own, no background has to remove it
        view.setBackgroundColor(undefined)
    }

    const shadows = next?.boxShadow as Array<Shadow> | undefined
    const renderer = next?.androidBoxShadowRenderer

    // the renderer is sent with the shadows, so a view without shadows has nothing to send
    if (
        (shadows !== undefined || previous?.boxShadow !== undefined) &&
        (renderer !== previous?.androidBoxShadowRenderer || !sameValue(shadows, previous?.boxShadow))
    ) {
        view.setBoxShadows((shadows ?? []).map(toBoxShadow), renderer === 'renderEffect')
    }
}

const applyImageStyle = (view: ImageView, next: RawStyle | undefined, previous: RawStyle | undefined) => {
    if (next?.tintColor !== previous?.tintColor) {
        view.setTintColor(color(next?.tintColor))
    }

    if (!sameValue(next?.filter, previous?.filter)) {
        view.setDropShadows(((next?.filter as Array<{ dropShadow: Shadow }> | undefined) ?? []).map(toDropShadow))
    }
}

// Same defaults as NitroUI's own setters for Text (components/Text.tsx).
const TEXT_SETTERS: Record<string, (view: Label, value: unknown) => void> = {
    color: (view, value) => {
        view.color = color(value) ?? 0x000000ff
    },
    fontSize: (view, value) => {
        view.fontSize = (value as number | undefined) ?? 17
    },
    fontWeight: (view, value) => {
        view.fontWeight = (value as string | undefined) ?? 'regular'
    },
    font: (view, value) => {
        view.font = value as string | undefined
    },
    textAlign: (view, value) => {
        view.textAlign = value as string | undefined
    },
    lineHeight: (view, value) => {
        view.lineHeight = value as number | undefined
    },
}

export const nitroHost: Host = {
    // Every NitroUI view has a layout node, an imperative handle of a custom component does not.
    // Asked with `in`: reading the property would call into native code for every view that mounts.
    isView: (candidate) => typeof candidate === 'object' && candidate !== null && 'layoutNodePtr' in candidate,
    applyLayout(view, next, previous) {
        viewPropsSetters.layout?.(view as NativeView, next, previous)
    },
    applyStyle(view, kind: HostKind, next, previous) {
        if (!hasSpecial(next) && !hasSpecial(previous)) {
            viewPropsSetters.style?.(view as NativeView, next, previous)

            return
        }

        const shared = withoutSpecial(next)
        const previousShared = withoutSpecial(previous)

        if (kind === 'View' && previousShared !== undefined && isGradient(next?.background)) {
            // a gradient replaces whatever the background was: the shared setter must not see a color
            // go away and clear it right before the gradient is set
            delete previousShared.background
        }

        // the shared setter first, so a gradient set below is not replaced by "no background color"
        viewPropsSetters.style?.(view as NativeView, shared, previousShared)

        if (kind === 'View') {
            applyContainerStyle(view as ContainerView, next, previous)
        } else if (kind === 'Image') {
            applyImageStyle(view as ImageView, next, previous)
        }
    },
    applyText(view, next, previous) {
        for (const key in TEXT_SETTERS) {
            const value = next?.[key]

            if (value !== previous?.[key]) {
                TEXT_SETTERS[key]?.(view as Label, value)
            }
        }
    },
    afterUpdate(view) {
        ;(view as NativeView).afterUpdate()
    },
}

export const nitroPlatform: Platform = {
    getColorScheme: () => Appearance.getColorScheme(),
    addColorSchemeListener: (listener) => Appearance.addOnColorSchemeChangedListener(listener),
}
