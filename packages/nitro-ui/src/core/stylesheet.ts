import type {
    AppTheme,
    StyleSheetDefinition,
    UnistylesMiniRuntime,
    UnistylesStyleSheet,
    ValidatedStyleSheet,
} from '../types'

import { configure } from './runtime'
import { Sheet, type SheetSource } from './sheet'

export const StyleSheet = {
    /**
     * Creates a StyleSheet from an object, or from a function of the theme and the mini runtime.
     * Nothing runs here: styles are computed when a component first uses them.
     */
    create<const Definition extends StyleSheetDefinition>(
        // A valid StyleSheet is taken as it is, which keeps the literal types inside dynamic functions
        // (`flexDirection: 'row'` stays 'row'). An invalid one is compared with what it should be,
        // which is what puts the error on the property that is wrong.
        stylesheet: Definition extends ValidatedStyleSheet<Definition>
            ? Definition | ((theme: AppTheme, rt: UnistylesMiniRuntime) => Definition)
            :
                  | ValidatedStyleSheet<Definition>
                  | ((theme: AppTheme, rt: UnistylesMiniRuntime) => ValidatedStyleSheet<Definition>),
    ): UnistylesStyleSheet<Definition> {
        return new Sheet(stylesheet as SheetSource).styles as UnistylesStyleSheet<Definition>
    },
    /** Registers themes, breakpoints and settings. Call it before the first render. */
    configure,
    absoluteFill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const,
}
