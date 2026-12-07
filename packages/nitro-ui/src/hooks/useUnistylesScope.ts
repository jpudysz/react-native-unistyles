import { ViewControllerContext } from 'nitro-ui-renderer'
import { useContext } from 'react'

import { useScopedTheme } from '../components/ScopedThemeContext'
import { observeController } from '../core/runtime'
import { getScope, type Scope } from '../core/state'

export const findScope = (controller: unknown, scopedTheme: string | undefined): Scope =>
    getScope(controller === undefined ? undefined : observeController(controller as never), scopedTheme)

/**
 * Where a component renders: its screen and its scoped theme. It only reads contexts, React keeps no
 * state for it. Called by Unistyles' View, Text and Image, and by code the bundler plugin compiles.
 */
export const useUnistylesScope = (): Scope => {
    'use no memo'

    return findScope(useContext(ViewControllerContext), useScopedTheme())
}
