import type { RawStyle } from './resolve'

// Which NitroUI view a component renders, which decides the properties it understands.
// `Any` is a component Unistyles knows nothing about (withUnistyles): it gets every property as a prop
// and is never written to directly.
export type HostKind = 'View' | 'Text' | 'Image' | 'Other' | 'Any'

// Everything Unistyles does to a native view goes through here (host/nitro.ts, a fake in tests).
export type Host = {
    // false for an imperative handle a component exposes instead of its view
    isView(candidate: unknown): boolean
    applyLayout(view: unknown, next: RawStyle | undefined, previous: RawStyle | undefined): void
    applyStyle(view: unknown, kind: HostKind, next: RawStyle | undefined, previous: RawStyle | undefined): void
    applyText(view: unknown, next: RawStyle | undefined, previous: RawStyle | undefined): void
    afterUpdate(view: unknown): void
}

export let host: Host | undefined

export const setHost = (next: Host | undefined) => {
    host = next
}
