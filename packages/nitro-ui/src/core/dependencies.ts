// What a StyleSheet, a style or a hook can depend on. Bit flags, so a set of them is one number.
export const Dependency = {
    Theme: 1 << 0,
    ThemeName: 1 << 1,
    AdaptiveThemes: 1 << 2,
    Breakpoints: 1 << 3,
    ColorScheme: 1 << 4,
    Dimensions: 1 << 5,
    Orientation: 1 << 6,
    Insets: 1 << 7,
    Ime: 1 << 8,
} as const

export type DependencyMask = number

// Everything computed so far is out of date, also what depends on nothing (StyleSheet.configure).
export const EVERYTHING: DependencyMask = ~0

export const THEME: DependencyMask = Dependency.Theme | Dependency.ThemeName

// Belongs to one screen (view controller), not to the whole app.
export const PER_CONTROLLER: DependencyMask = Dependency.Insets | Dependency.Ime

// Like react-native-unistyles on web (src/web/dependencyTracker.ts): with no build step, Unistyles
// records what a StyleSheet reads while it runs.
const scopes: Array<DependencyMask> = []

export const recordDependency = (dependency: DependencyMask) => {
    const last = scopes.length - 1

    if (last >= 0) {
        scopes[last] = (scopes[last] as number) | dependency
    }
}

// Runs `fn` and returns every dependency it read.
export const trackDependencies = <T>(fn: () => T): { result: T; mask: DependencyMask } => {
    scopes.push(0)

    try {
        const result = fn()

        return { result, mask: scopes[scopes.length - 1] as number }
    } finally {
        scopes.pop()
    }
}
