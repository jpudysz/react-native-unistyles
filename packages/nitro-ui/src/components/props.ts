import type { UserRef } from '../core/engine'
import type { HostKind } from '../core/host'
import type { RawStyle } from '../core/resolve'

import { isTextProp } from '../core/typography'

export type AnyProps = Record<string, unknown> & { style?: unknown; layout?: RawStyle; ref?: UserRef }

// Copies the props that pass through untouched to `passed`, `children` under `childrenKey`. Typography
// given as props to a Text is returned instead: it wins over the style, like NitroUI's `layout` prop.
export const splitProps = (
    kind: HostKind,
    props: AnyProps,
    passed: Record<string, unknown>,
    childrenKey = 'children',
): RawStyle | undefined => {
    let text: RawStyle | undefined

    for (const key in props) {
        if (key === 'style' || key === 'layout' || key === 'ref') {
            continue
        }

        const value = props[key]

        if (kind === 'Text' && value !== undefined && isTextProp(key)) {
            ;(text ??= {})[key] = value
        } else {
            const target = key === 'children' ? childrenKey : key

            // `text` and `children` are one prop for a Text: an undefined one doesn't erase the other
            if (value !== undefined || passed[target] === undefined) {
                passed[target] = value
            }
        }
    }

    return text
}
