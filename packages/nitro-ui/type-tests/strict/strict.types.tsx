// Type tests for `strict` mode (the default). Compiled by `bun run typecheck`, never run.
// Every `@ts-expect-error` must hide a real error: if the types stop catching it, the compile fails.
import { TextInput as NitroTextInput, View as NitroView } from 'nitro-ui-renderer'
import {
    createUnistylesComponent,
    mq,
    ScopedTheme,
    StyleSheet,
    Text,
    UnistylesRuntime,
    type UnistylesValues,
    type UnistylesVariants,
    useUnistyles,
    View,
    withUnistyles,
} from 'unistyles'

import { type AppBreakpoints, type AppThemes, breakpoints, darkTheme, lightTheme } from '../themes'
import inter from './Inter.ttf'

declare module 'unistyles' {
    export interface UnistylesThemes extends AppThemes {}
    export interface UnistylesBreakpoints extends AppBreakpoints {}
}

StyleSheet.configure({
    themes: { light: lightTheme, dark: darkTheme },
    breakpoints,
    settings: { initialTheme: 'light', mode: 'strict' },
})

// --- what strict mode accepts

const styles = StyleSheet.create((theme, rt) => ({
    container: {
        flex: 1,
        padding: theme.gap(2),
        paddingTop: rt.insets.top + rt.insets.ime,
        background: theme.colors.background,
        cornerRadius: 12,
        maskedCorners: ['topLeft', 'topRight'],
        translateX: 4,
        rotate: 45,
    },
    responsive: {
        padding: { xs: 8, md: 16 },
        gap: { [mq.only.width('md')]: 4 },
        flexDirection: { portrait: 'column', landscape: 'row' },
    },
    gradient: {
        background: { type: 'linear-gradient', colors: ['red', 'blue'] },
        boxShadow: [{ offsetX: 0, offsetY: 1, color: 'black' }],
    },
    title: { fontSize: 20, fontWeight: 'semibold', color: theme.colors.text, textAlign: 'center' },
    // an imported font file is a branded string
    custom: { font: inter, fontSize: { xs: 16, md: 20 } },
    sized: (width: number) => ({ width, opacity: rt.screen.width > 400 ? 1 : 0.5 }),
    button: {
        variants: {
            tone: { neutral: { opacity: 1 }, accent: { opacity: 0.5 } },
            isBig: { true: { padding: 24 }, false: { padding: 8 } },
        },
        compoundVariants: [{ tone: 'accent', isBig: true, styles: { borderWidth: 2 } }],
    },
    // the same variant in a second style, with another option
    label: {
        variants: {
            tone: { accent: { color: 'red' }, muted: { color: 'gray' } },
        },
    },
    // per-breakpoint values of properties that also take objects and arrays
    hero: {
        background: { xs: 'red', md: { type: 'linear-gradient', colors: ['red', 'blue'] } },
        boxShadow: { xs: [], md: [{ offsetX: 0, offsetY: 1, color: 'black' }] },
        maskedCorners: { [mq.only.width(600)]: ['topLeft'] },
    },
}))

export const usage = (
    <View style={[styles.container, styles.sized(10), { opacity: 1, background: 'red' }, false, null]}>
        <Text style={styles.title} numberOfLines={1}>
            Title
        </Text>
        <ScopedTheme name="dark">
            <View style={styles.useVariants({ tone: 'accent', isBig: true }).button} />
        </ScopedTheme>
    </View>
)

export const variants: UnistylesVariants<typeof styles> = { tone: 'neutral', isBig: false }
// an option that only one of the styles has
export const mutedVariants: UnistylesVariants<typeof styles> = { tone: 'muted' }
styles.useVariants({ tone: 'muted', isBig: undefined })
styles.useVariants({})

const plain = StyleSheet.create({ box: { padding: 1 } })

plain.useVariants({})
// @ts-expect-error a StyleSheet without variants has nothing to select
plain.useVariants({ tone: 'accent' })
// @ts-expect-error UnistylesVariants knows the variants of the StyleSheet
export const wrongVariants: UnistylesVariants<typeof styles> = { tone: 'wrong' }

export const Themed = () => {
    const { theme, rt } = useUnistyles()
    const breakpoint: 'xs' | 'md' | undefined = rt.breakpoint
    const themeName: 'light' | 'dark' | undefined = rt.themeName

    return <Text>{`${theme.colors.text} ${breakpoint} ${themeName}`}</Text>
}

UnistylesRuntime.setTheme('dark')
UnistylesRuntime.updateTheme('light', (theme) => ({ ...theme, gap: (value: number) => value * 4 }))
export const currentTheme: 'light' | 'dark' | undefined = UnistylesRuntime.themeName
export const currentBreakpoint: 'xs' | 'md' | undefined = UnistylesRuntime.breakpoint
export const accent: string = UnistylesRuntime.getTheme('dark').colors.text

// dynamic functions keep their literal types: in a StyleSheet function and in a StyleSheet object
export const dynamic = StyleSheet.create((theme) => ({
    row: (isReversed: boolean) => ({
        flexDirection: isReversed ? 'row-reverse' : 'row',
        background: theme.colors.background,
    }),
    label: (isBig: boolean) => ({
        fontSize: isBig ? 24 : 14,
        fontWeight: 'bold',
        color: theme.colors.text,
        textAlign: 'center',
    }),
    sheet: () => ({
        maskedCorners: ['topLeft', 'topRight'],
        background: { type: 'linear-gradient', colors: [theme.colors.background, theme.colors.text] },
    }),
}))

export const dynamicObject = StyleSheet.create({
    row: (isActive: boolean) => ({
        flexDirection: isActive ? 'row' : 'column',
        maskedCorners: ['topLeft', 'topRight'],
        background: { type: 'linear-gradient', colors: ['red', 'blue'] },
    }),
})

// values per breakpoint inside the items of an array, and an array that is readonly
const topCorners = ['topLeft', 'topRight'] as const

export const nested = StyleSheet.create({
    card: {
        boxShadow: [{ offsetX: 0, offsetY: { xs: 1, md: 4 }, color: 'black' }],
        maskedCorners: topCorners,
    },
})

// a style that is declared somewhere else and passed by reference
interface CardStyle {
    padding: number
    background: string
}

const sharedValues: UnistylesValues = { padding: 8, variants: { tone: { accent: { opacity: 0.5 } } } }
const sharedCard: CardStyle = { padding: 8, background: 'red' }

export const shared = StyleSheet.create((theme) => ({
    values: sharedValues,
    card: sharedCard,
    own: { ...sharedCard, padding: theme.gap(1) },
}))

// a compound variant can ask for the default option, also in a StyleSheet function
export const compound = StyleSheet.create((theme) => ({
    button: {
        padding: theme.gap(1),
        variants: {
            tone: { accent: { opacity: 0.5 }, default: { opacity: 1 } },
            isBig: { true: { padding: 24 } },
        },
        compoundVariants: [
            { tone: 'default', isBig: true, styles: { borderWidth: 2 } },
            { tone: 'accent', isBig: 'true', styles: { borderWidth: 1 } },
        ],
    },
}))

// withUnistyles: a prop the mappings provide does not have to be passed again
const Icon = (_: { name: string; color: string; size: number }) => null
const ThemedIcon = withUnistyles(Icon, (theme, rt) => ({
    color: theme.colors.text,
    size: rt.screen.width > 400 ? 24 : 16,
}))

export const icons = (
    <>
        <ThemedIcon name="home" />
        <ThemedIcon name="home" size={32} uniProps={(theme) => ({ color: theme.colors.background })} />
        {/* @ts-expect-error a prop the mappings don't provide is still required */}
        <ThemedIcon />
        {/* @ts-expect-error wrong type of a mapped prop */}
        <ThemedIcon name="home" size="big" />
    </>
)

// --- what strict mode rejects

// @ts-expect-error wrong value returned by a dynamic function
StyleSheet.create({ row: (isActive: boolean) => ({ flexDirection: isActive ? 'row' : 'diagonal' }) })
// @ts-expect-error a breakpoint that is not registered, as the only key, on a property that also takes an object
StyleSheet.create({ box: { background: { xl: 'red' } } })
// @ts-expect-error an object without keys is not a value
StyleSheet.create({ box: { padding: {} } })
// @ts-expect-error an object without keys is not a gradient
StyleSheet.create((theme) => ({ box: { padding: theme.gap(1), background: {} } }))
// @ts-expect-error a key a gradient does not have
StyleSheet.create({ box: { background: { type: 'linear-gradient', colors: ['red', 'blue'], angle: 45 } } })
// @ts-expect-error a key a shadow does not have
StyleSheet.create({ box: { boxShadow: [{ offsetX: 0, offsetY: 1, color: 'black', blurRadios: 3 }] } })
// @ts-expect-error a key a shadow does not have, under a breakpoint
StyleSheet.create({ box: { boxShadow: { md: [{ offsetX: 0, offsetY: 1, color: 'black', blurRadios: 3 }] } } })
// @ts-expect-error a corner that does not exist
StyleSheet.create((theme) => ({ box: { padding: theme.gap(1), maskedCorners: ['topLeft', 'middle'] } }))
// Mistakes inside a compound variant are reported on the property by TypeScript 5 and 6, and on the whole
// StyleSheet by TypeScript 7, so these are written on one line.

// @ts-expect-error an option the variant does not have, in a compound variant
StyleSheet.create({ box: { variants: { tone: { accent: {} } }, compoundVariants: [{ tone: 'acent', styles: {} }] } })
// @ts-expect-error an option the variant does not have, in a compound variant of a StyleSheet function
StyleSheet.create((theme) => ({
    box: {
        padding: theme.gap(1),
        variants: { tone: { accent: {} } },
        compoundVariants: [{ tone: 'acent', styles: { opacity: 1 } }],
    },
}))
// @ts-expect-error a value of a compound variant that is no option at all
StyleSheet.create({ box: { variants: { isBig: { true: {} } }, compoundVariants: [{ isBig: 123, styles: {} }] } })

// @ts-expect-error React Native name
StyleSheet.create({ box: { backgroundColor: 'red' } })
// @ts-expect-error React Native name next to NitroUI names
StyleSheet.create({ box: { padding: 1, borderRadius: 4 } })
// @ts-expect-error React Native transform array
StyleSheet.create({ box: { transform: [{ translateX: 1 }] } })
// @ts-expect-error React Native value of a shared property
StyleSheet.create({ label: { fontWeight: '600' } })
// @ts-expect-error React Native name in a StyleSheet function
StyleSheet.create((theme) => ({ box: { padding: theme.gap(1), backgroundColor: 'red' } }))
// @ts-expect-error React Native name returned by a dynamic function
StyleSheet.create({ box: (width: number) => ({ width, borderRadius: 2 }) })
// @ts-expect-error React Native name in a variant
StyleSheet.create({ box: { variants: { tone: { accent: { opacity: 1, borderRadius: 2 } } } } })
// @ts-expect-error React Native name in a compound variant
StyleSheet.create({ box: { variants: { t: { a: {} } }, compoundVariants: [{ t: 'a', styles: { borderRadius: 2 } }] } })
// @ts-expect-error a style made only of unsupported properties, next to a valid one, in a StyleSheet function
StyleSheet.create((theme) => ({ box: { padding: theme.gap(1) }, raised: { zIndex: 2, shadowColor: 'black' } }))
// @ts-expect-error a single unsupported property in a StyleSheet function
StyleSheet.create(() => ({ box: { zIndex: 2 } }))
// @ts-expect-error a style with only variants, which hold only unsupported properties
StyleSheet.create(() => ({ box: { variants: { size: { small: { zIndex: 16 } } } } }))
// @ts-expect-error a compound variant made only of unsupported properties
StyleSheet.create(() => ({
    box: { variants: { size: { small: {} } }, compoundVariants: [{ size: 'small', styles: { zIndex: 1 } }] },
}))
// @ts-expect-error `style` instead of `styles` in a compound variant
StyleSheet.create({ box: { variants: { tone: { accent: {} } }, compoundVariants: [{ tone: 'accent', style: {} }] } })
// @ts-expect-error a compound variant on a variant the style does not have
StyleSheet.create({ box: { variants: { tone: { accent: {} } }, compoundVariants: [{ tonee: 'accent', styles: {} }] } })
// @ts-expect-error breakpoint that is not registered, on a property that also takes an object
StyleSheet.create({ box: { background: { xs: 'red', xl: 'blue' } } })
// @ts-expect-error breakpoint that is not registered, on a property that takes an array
StyleSheet.create((theme) => ({ box: { padding: theme.gap(1), boxShadow: { xs: [], xl: [] } } }))
// @ts-expect-error wrong value under a breakpoint of a property that also takes an object
StyleSheet.create({ box: { background: { xs: 'red', md: { type: 'radial-gradient', colors: ['red', 'blue'] } } } })
// @ts-expect-error a style that is not an object
StyleSheet.create({ box: 5 })
// @ts-expect-error wrong value
StyleSheet.create({ box: { flexDirection: 'diagonal' } })
// @ts-expect-error breakpoint that is not registered
StyleSheet.create({ box: { padding: { xl: 1 } } })
// @ts-expect-error theme key that does not exist
StyleSheet.create((theme) => ({ box: { background: theme.colors.nope } }))
// @ts-expect-error React Native name in an inline style
export const inline = <View style={{ backgroundColor: 'red' }} />
// @ts-expect-error style that does not exist
export const missing = <View style={styles.nope} />
// @ts-expect-error variant value that does not exist
styles.useVariants({ tone: 'wrong' })
// @ts-expect-error wrong argument of a dynamic function
styles.sized('ten')
// @ts-expect-error theme that is not registered
UnistylesRuntime.setTheme('sepia')
// @ts-expect-error theme that is not registered
export const scoped = <ScopedTheme name="sepia">{null}</ScopedTheme>
// @ts-expect-error breakpoint that is not registered
mq.only.width('xxl')
// @ts-expect-error the types are in strict mode
StyleSheet.configure({ settings: { mode: 'compat' } })
// @ts-expect-error theme that is not registered
StyleSheet.configure({ settings: { initialTheme: 'sepia' } })
// @ts-expect-error adaptive themes select the theme, an initial theme can't be given too
StyleSheet.configure({ settings: { initialTheme: 'light', adaptiveThemes: true } })
StyleSheet.configure({ settings: { adaptiveThemes: true } })
StyleSheet.configure({ settings: { initialTheme: 'light', adaptiveThemes: false } })

// --- createUnistylesComponent

export const Card = createUnistylesComponent(NitroView, 'View', { base: { padding: 4 } })
export const Input = createUnistylesComponent(NitroTextInput, 'Other', {
    base: (props) => (props.multiline === true ? { height: 120 } : undefined),
})
// a component whose props are a union keeps the props of each member
const Badge = (_: ({ kind: 'title'; title: string } | { kind: 'count'; count: number }) & { style?: unknown }) => null
const StyledBadge = createUnistylesComponent(Badge, 'Other')

export const badges = [<StyledBadge kind="title" title="New" />, <StyledBadge kind="count" count={3} />]
// @ts-expect-error a member's own prop is still required
export const badgeWithoutTitle = <StyledBadge kind="title" />

// @ts-expect-error a kind of view Unistyles doesn't have
createUnistylesComponent(NitroView, 'Any')
// @ts-expect-error React Native name in the base styles
createUnistylesComponent(NitroView, 'View', { base: { backgroundColor: 'red' } })
