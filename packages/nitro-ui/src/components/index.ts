import type { ComponentType, ReactNode } from 'react'

import {
    Image as NitroImage,
    List as NitroList,
    type ListProps as NitroListProps,
    MaskedView as NitroMaskedView,
    ScrollView as NitroScrollView,
    ScrollViewContent as NitroScrollViewContent,
    Text as NitroText,
    TextInput as NitroTextInput,
    View as NitroView,
} from 'nitro-ui-renderer'

import type { StyleProp } from '../types'

import { createUnistylesComponent, type UnistylesProps } from './createUnistylesComponent'
import { HostImage, HostText, HostView } from './host'

// Unistyles' own NitroUI views, rendered without hooks (see host.ts)
export const View = HostView as unknown as ComponentType<UnistylesProps<typeof NitroView>>

export const Text = HostText as unknown as ComponentType<UnistylesProps<typeof NitroText>>

export const Image = HostImage as unknown as ComponentType<UnistylesProps<typeof NitroImage>>

// the same defaults NitroUI's ScrollView adds, so an update that skips React keeps them
export const ScrollView = createUnistylesComponent(NitroScrollView, 'Other', { base: { flex: 1, overflow: 'scroll' } })

export const ScrollViewContent = createUnistylesComponent(NitroScrollViewContent)

const INPUT_LAYOUT = { height: 44, overflow: 'hidden' } as const

const MULTILINE_INPUT_LAYOUT = { height: 120, overflow: 'hidden' } as const

// the same defaults NitroUI's TextInput adds
export const TextInput = createUnistylesComponent(NitroTextInput, 'Other', {
    base: (props) => (props.multiline ? MULTILINE_INPUT_LAYOUT : INPUT_LAYOUT),
})

export const MaskedView = createUnistylesComponent(NitroMaskedView)

export type ListProps<Types> = Omit<NitroListProps<Types>, 'style'> & { style?: StyleProp }

// NitroUI's List doesn't expose its native view, so it is updated through React.
export const List = createUnistylesComponent(NitroList, 'Other', { ref: false }) as unknown as <Types>(
    props: ListProps<Types>,
) => ReactNode
