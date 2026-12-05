import { Image as NitroImage, Text as NitroText, View as NitroView } from 'nitro-ui-renderer'
import { type ComponentType, createElement, type JSXElementConstructor } from 'react'

import type { HostKind } from '../core/host'
import type { AppTheme, UnistylesMiniRuntime } from '../types'

import { requireTheme } from '../core/state'
import { lazyProxy, nameOf } from '../core/utils'
import { type Unistyles, useUnistyles } from '../hooks/useUnistyles'
import { type UnistylesProps, useStyledProps } from './createUnistylesComponent'
import { type AnyProps } from './props'

type Mappings<Mapped> = (theme: AppTheme, rt: UnistylesMiniRuntime) => Mapped

// the props the mappings provide don't have to be passed again
type PartialBy<Props, Keys> = Omit<Props, Keys & keyof Props> & Partial<Pick<Props, Keys & keyof Props>>

type WithUnistylesProps<Component extends JSXElementConstructor<any>, Mapped> = PartialBy<
    UnistylesProps<Component>,
    keyof Mapped
> & {
    /** Props computed from the theme and the mini runtime for this usage. They win over the mappings. */
    uniProps?: Mappings<Partial<UnistylesProps<Component>>>
}

// components from other libraries rarely expose a NitroUI view, so their styles are updated by rendering
const OPTIONS = { ref: false }

// NitroUI's own views get the properties they understand. Anything else gets all of them, as props.
const KINDS = new Map<unknown, HostKind>([
    [NitroView, 'View'],
    [NitroText, 'Text'],
    [NitroImage, 'Image'],
])

// The theme for the mappings. It is looked up when a property is read, and that is also when the
// component starts to follow the theme: mappings that only use `rt` don't render on a theme change.
const lazyTheme = (unistyles: Unistyles) =>
    lazyProxy<AppTheme>(() => (unistyles.theme as object | undefined) ?? requireTheme(undefined))

/**
 * Gives a component that is not from Unistyles access to the theme:
 * - `style` takes Unistyles styles and is passed on as NitroUI's `layout` and `style`
 * - `mappings` and `uniProps` compute any other props from the theme and the mini runtime
 *
 * The component re-renders when something the mappings read changes.
 */
export const withUnistyles = <
    Component extends JSXElementConstructor<any>,
    Mapped extends Partial<UnistylesProps<Component>> = {},
>(
    Component: Component,
    mappings?: Mappings<Mapped>,
): ComponentType<WithUnistylesProps<Component, Mapped>> => {
    const kind = KINDS.get(Component) ?? 'Any'

    const WithUnistyles = (props: AnyProps & { uniProps?: Mappings<AnyProps> }) => {
        'use no memo'

        const { uniProps, ...own } = props
        const unistyles = useUnistyles()
        let merged: AnyProps = own

        if (mappings !== undefined || uniProps !== undefined) {
            const theme = lazyTheme(unistyles)
            const mapped = mappings?.(theme, unistyles.rt) as AnyProps | undefined
            const fromProps = uniProps?.(theme, unistyles.rt)

            merged = { ...mapped, ...fromProps, ...own }

            if (
                mapped?.style !== undefined ||
                mapped?.layout !== undefined ||
                fromProps?.style !== undefined ||
                fromProps?.layout !== undefined
            ) {
                // Styles add up, the most specific one last. A mapped `layout` goes with them, so that
                // what the user of the component passes wins over what the mappings chose.
                merged.style = [mapped?.layout, mapped?.style, fromProps?.layout, fromProps?.style, own.style]
                merged.layout = own.layout
            }
        }

        return createElement(Component as ComponentType<any>, useStyledProps(kind, merged, OPTIONS))
    }

    WithUnistyles.displayName = `withUnistyles(${nameOf(Component)})`

    return WithUnistyles as unknown as ComponentType<WithUnistylesProps<Component, Mapped>>
}
