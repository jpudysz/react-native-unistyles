import type { UnistyleDependency } from '../../specs'

export type ListenerProps = {
    updateTheme: () => void
    updateRuntime(isThemeChangeOnly: boolean): void
    dependencies: Array<UnistyleDependency>
}
