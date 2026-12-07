// Type tests for `compat` mode. Compiled by `bun run typecheck`, never run.
// Every `@ts-expect-error` must hide a real error: if the types stop catching it, the compile fails.
import { StyleSheet, Text, View } from 'unistyles'

import { type AppBreakpoints, type AppThemes, breakpoints, darkTheme, lightTheme } from '../themes'

declare module 'unistyles' {
    export interface UnistylesThemes extends AppThemes {}
    export interface UnistylesBreakpoints extends AppBreakpoints {}
    export interface UnistylesSettings {
        mode: 'compat'
    }
}

StyleSheet.configure({
    themes: { light: lightTheme, dark: darkTheme },
    breakpoints,
    settings: { adaptiveThemes: true, mode: 'compat' },
})

// --- what compat mode accepts: React Native names that NitroUI has an equivalent for

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        padding: theme.gap(2),
        marginStart: 4,
        paddingEnd: 8,
        inset: 0,
        width: 'auto',
        aspectRatio: '16/9',
        display: 'flex',
        backgroundColor: theme.colors.background,
        borderRadius: 12,
        borderTopLeftRadius: 4,
        borderCurve: 'continuous',
        transform: [{ translateX: 4 }, { scale: 2 }, { rotate: '45deg' }],
    },
    responsive: {
        backgroundColor: { xs: 'red', md: 'blue' },
        borderRadius: { portrait: 4, landscape: 8 },
    },
    title: { fontSize: 20, fontWeight: '600', color: theme.colors.text, textAlign: 'left' },
    bold: { fontWeight: 700 },
    normal: { fontWeight: 'normal', textAlign: 'auto' },
    // NitroUI's own names keep working
    native: { background: 'red', cornerRadius: 8, translateX: 4, fontWeight: 'semibold', textAlign: 'start' },
    sized: (width: number) => ({ width, backgroundColor: 'red' }),
    button: {
        variants: { tone: { accent: { backgroundColor: 'blue', borderRadius: 4 } } },
        compoundVariants: [{ tone: 'accent', styles: { backgroundColor: 'red' } }],
    },
}))

export const usage = (
    <View style={[styles.container, styles.sized(10), { backgroundColor: 'red', borderRadius: 4 }]}>
        <Text style={[styles.title, styles.bold, styles.normal, styles.native]}>Title</Text>
        <View style={styles.useVariants({ tone: 'accent' }).button} />
    </View>
)

// dynamic functions keep their literal types, with React Native names too
export const dynamic = StyleSheet.create((theme) => ({
    label: (isBold: boolean) => ({
        fontWeight: isBold ? '700' : 'normal',
        textAlign: 'left',
        color: theme.colors.text,
    }),
    moved: (x: number) => ({ transform: [{ translateX: x }, { rotate: '0.5turn' }], borderCurve: 'continuous' }),
    // NitroUI's radius next to a React Native per-corner radius, while a StyleSheet is moved over
    sheet: () => ({ cornerRadius: 12, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }),
}))

// --- what compat mode rejects: React Native properties NitroUI can't express

// @ts-expect-error a transform NitroUI can't express, returned by a dynamic function
StyleSheet.create({ box: (angle: string) => ({ transform: [{ rotateX: angle }] }) })
// @ts-expect-error a breakpoint that is not registered, as the only key
StyleSheet.create({ box: { backgroundColor: { xl: 'red' } } })

// @ts-expect-error no equivalent in NitroUI
StyleSheet.create({ box: { zIndex: 2 } })
// @ts-expect-error no equivalent, next to supported names
StyleSheet.create({ box: { padding: 1, backgroundColor: 'red', zIndex: 2 } })
// @ts-expect-error fonts are assets in NitroUI
StyleSheet.create({ label: { fontFamily: 'Inter' } })
// @ts-expect-error no letter spacing
StyleSheet.create({ label: { fontSize: 12, letterSpacing: 1 } })
// @ts-expect-error one border width per view
StyleSheet.create({ box: { borderWidth: 1, borderTopWidth: 2 } })
// @ts-expect-error no flex basis
StyleSheet.create({ box: { flex: 1, flexBasis: 10 } })
// @ts-expect-error views can't be hidden with a style
StyleSheet.create({ box: { display: 'none' } })
// @ts-expect-error legacy shadow properties
StyleSheet.create({ box: { opacity: 1, shadowColor: 'black' } })
// @ts-expect-error transform NitroUI can't express
StyleSheet.create({ box: { transform: [{ skewX: '10deg' }] } })
// @ts-expect-error a shadow-only style next to a valid one, in a StyleSheet function
StyleSheet.create((theme) => ({
    card: { backgroundColor: theme.colors.background },
    raised: { zIndex: 2, shadowColor: '#000', elevation: 3 },
}))
// @ts-expect-error web-only styles
StyleSheet.create(() => ({ card: { _web: { cursor: 'pointer' } } }))
// @ts-expect-error no equivalent in an inline style
export const inline = <View style={{ zIndex: 2 }} />
// @ts-expect-error the types are in compat mode
StyleSheet.configure({ settings: { mode: 'strict' } })
// @ts-expect-error compat has to be selected at runtime too, or the app runs in strict
StyleSheet.configure({ settings: { adaptiveThemes: true } })
// @ts-expect-error compat has to be selected at runtime too, or the app runs in strict
StyleSheet.configure({ themes: { light: lightTheme, dark: darkTheme } })
