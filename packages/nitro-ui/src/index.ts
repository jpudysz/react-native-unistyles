import { setHost } from './core/host'
import { setPlatform } from './core/runtime'
import { nitroHost, nitroPlatform } from './host/nitro'

// Unistyles writes to NitroUI's native views and follows NitroUI's color scheme.
setHost(nitroHost)
setPlatform(nitroPlatform)

export { StyleSheet } from './core/stylesheet'
export { UnistylesRuntime, type UnistylesConfig, type UnistylesSettingsConfig } from './core/runtime'
export { mq } from './core/mq'
export { useUnistyles } from './hooks/useUnistyles'
export {
    Image,
    List,
    type ListProps,
    MaskedView,
    ScrollView,
    ScrollViewContent,
    Text,
    TextInput,
    View,
} from './components'
export {
    createUnistylesComponent,
    type UnistylesComponentKind,
    type UnistylesComponentOptions,
    type UnistylesProps,
} from './components/createUnistylesComponent'
export { withUnistyles } from './components/withUnistyles'
export { registerApp, renderRoot } from './components/root'
export { ScopedTheme } from './components/ScopedTheme'
export { Display, Hide } from './components/Display'
export type { UnistylesBreakpoints, UnistylesSettings, UnistylesThemes } from './global'
export type {
    AppBreakpoint,
    AppTheme,
    AppThemeName,
    CompatStyle,
    StrictStyle,
    StyleProp,
    Unistyle,
    UnistylesMiniRuntime,
    UnistylesStyle,
    UnistylesValues,
    UnistylesVariants,
} from './types'
