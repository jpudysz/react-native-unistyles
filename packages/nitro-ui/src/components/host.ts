import { createElement, memo } from 'react'

import type { UserRef } from '../core/engine'
import type { HostKind } from '../core/host'
import type { Scope } from '../core/state'

import { frameFor, refFor } from '../core/frames'
import { useUnistylesScope } from '../hooks/useUnistylesScope'
import { IMAGE_TYPE, TEXT_TYPE, VIEW_TYPE } from '../host/views'
import { type AnyProps, splitProps } from './props'

// The props of Unistyles' own NitroUI view (host/views.ts): `style`, `layout` and the typography of
// a Text become one frame, everything else passes untouched. A Text takes its content as `text`.
export const hostProps = (kind: HostKind, props: AnyProps, scope: Scope): Record<string, unknown> => {
    const passed: Record<string, unknown> = {}
    const text = splitProps(kind, props, passed, kind === 'Text' ? 'text' : 'children')

    passed.uni = frameFor(kind, props.style, props.layout, text, scope)
    passed.ref = refFor(props.ref as UserRef)

    return passed
}

// No hooks, only two context reads, and the frame comes from a cache shared by every component with the
// same style. memo: a parent that renders again with the same props doesn't render it at all.
const createHostComponent = (kind: HostKind, type: string) => {
    const UnistylesHost = (props: AnyProps) => {
        'use no memo'

        return createElement(type, hostProps(kind, props, useUnistylesScope()))
    }

    UnistylesHost.displayName = `Unistyles(${kind})`

    return memo(UnistylesHost)
}

export const HostView = createHostComponent('View', VIEW_TYPE)

export const HostText = createHostComponent('Text', TEXT_TYPE)

export const HostImage = createHostComponent('Image', IMAGE_TYPE)
