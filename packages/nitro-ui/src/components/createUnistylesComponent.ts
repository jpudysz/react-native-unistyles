import {
    type ComponentProps,
    type ComponentType,
    createElement,
    type JSXElementConstructor,
    memo,
    type ReactNode,
} from 'react'

import type { Instance } from '../core/engine'
import type { HostKind } from '../core/host'
import type { RawStyle } from '../core/resolve'
import type { StyleProp, UnistylesStyle } from '../types'

import { nameOf } from '../core/utils'
import { useUnistylesProps, useUnistylesPropsWithEffect } from '../hooks/useUnistylesProps'
import { type AnyProps, splitProps } from './props'

// Omit for every member of a union of props, which keeps the props of each member
type OmitEach<Props, Key extends PropertyKey> = Props extends unknown ? Omit<Props, Key> : never

/** The props of a NitroUI component, with `style` taking Unistyles styles. */
export type UnistylesProps<Component extends JSXElementConstructor<any>> = OmitEach<
    ComponentProps<Component>,
    'style'
> & {
    /**
     * Styles from `StyleSheet.create`, inline styles, or an array of both.
     * Layout, appearance and text properties go in the same object, Unistyles routes them.
     */
    style?: StyleProp
}

/** What `createUnistylesComponent` makes a component take styles for. */
export type UnistylesComponentKind = 'View' | 'Text' | 'Image' | 'Other'

export type UnistylesComponentOptions<Props = Record<string, unknown>> = {
    /**
     * Styles the component always starts from, or a function of its props that returns them.
     * The function has to return the same object for the same answer.
     */
    base?: UnistylesStyle | ((props: Props) => UnistylesStyle | undefined)
    /**
     * Set it to false when the ref of the component is not its NitroUI view. The component is then
     * updated by rendering it, and its ref goes to whoever passed it.
     */
    ref?: boolean
}

const baseOf = (props: AnyProps, options: UnistylesComponentOptions<any>) =>
    (typeof options.base === 'function' ? options.base(props) : options.base) as RawStyle | undefined

// Adds what the last render resolved to. `ref` is Unistyles' own when it tracks the view.
const withResolved = (styled: Record<string, unknown>, instance: Instance, ref: unknown) => {
    const { layout, style, text } = instance.buckets

    for (const key in text) {
        styled[key] = text[key]
    }

    // a component that is not a NitroUI view may not expect these props at all
    if (layout !== undefined) {
        styled.layout = layout
    }

    if (style !== undefined) {
        styled.style = style
    }

    if (ref !== undefined) {
        styled.ref = ref
    }

    return styled
}

// NitroUI's View, Text or Image: the ref is the native view, attached as long as the component is.
const useHostStyledProps = (kind: HostKind, props: AnyProps, options: UnistylesComponentOptions<any>) => {
    'use no memo'

    const styled: Record<string, unknown> = {}
    const text = splitProps(kind, props, styled)
    const instance = useUnistylesProps(kind, props.style, baseOf(props, options), props.layout, text, props.ref)

    return withResolved(styled, instance, instance.ref)
}

// Any other component. Its ref may not be a view that lives as long as it does, so an effect mounts it too.
export const useStyledProps = (kind: HostKind, props: AnyProps, options: UnistylesComponentOptions<any>) => {
    'use no memo'

    // a component Unistyles knows nothing about is never written to directly
    const hasView = options.ref !== false && kind !== 'Any'
    const styled: Record<string, unknown> = {}
    const text = splitProps(kind, props, styled)
    const instance = useUnistylesPropsWithEffect(
        kind,
        props.style,
        baseOf(props, options),
        props.layout,
        text,
        hasView ? props.ref : undefined,
    )

    return withResolved(styled, instance, hasView ? instance.ref : props.ref)
}

/**
 * Makes a NitroUI component take Unistyles styles. Use it for your own native views too.
 * @param Component - a component that takes NitroUI's `layout` and `style` props
 * @param kind - `View`, `Text` or `Image` when the component is one of those views, otherwise `Other`
 */
export const createUnistylesComponent = <Component extends JSXElementConstructor<any>>(
    Component: Component,
    kind: UnistylesComponentKind = 'Other',
    options: UnistylesComponentOptions<UnistylesProps<Component>> = {},
): ComponentType<UnistylesProps<Component>> => {
    const isHost = options.ref !== false && (kind === 'View' || kind === 'Text' || kind === 'Image')
    // decided once, so every render calls the same hooks
    const useProps = isHost ? useHostStyledProps : useStyledProps
    const UnistylesComponent = (props: AnyProps): ReactNode => {
        'use no memo'

        return createElement(Component as ComponentType<any>, useProps(kind, props, options))
    }

    UnistylesComponent.displayName = `Unistyles(${nameOf(Component)})`

    // A view, a text or an image rendered again with the same props has nothing new: Unistyles already
    // wrote every change to it. The React Compiler memoizes the code it handles, memo the rest.
    return (isHost ? memo(UnistylesComponent) : UnistylesComponent) as unknown as ComponentType<
        UnistylesProps<Component>
    >
}
