// What the bundler plugin compiles `<View>`, `<Text>` and `<Image>` to. Not part of the public API: the
// plugin imports it by its path, and its names and arguments change with the plugin.

import type { RawStyle } from './core/resolve'

// for its side effects: NitroUI is the host
import './index'

export { hostProps } from './components/host'
export { frameFor, hostRef, refFor } from './core/frames'
export { useUnistylesScope as useUnistylesCompiledScope } from './hooks/useUnistylesScope'
export { IMAGE_TYPE, TEXT_TYPE, VIEW_TYPE } from './host/views'

// The typography props that are set, the way View, Text and Image skip undefined ones.
export const typography = (props: RawStyle): RawStyle | undefined => {
    let found: RawStyle | undefined

    for (const key in props) {
        const value = props[key]

        if (value !== undefined) {
            found ??= {}
            found[key] = value
        }
    }

    return found
}
