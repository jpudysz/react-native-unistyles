// Test only: a footer as tall as the text inside it. A theme change resizes the text but no layout style of the views
// around it, the footer has to keep its new height when React commits again
import React, { useRef, useState } from 'react'
import { Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { StyleSheet, UnistylesRuntime } from 'react-native-unistyles'
import { useE2EAction } from '../e2e/actions'
import { sleep } from '../e2e/settle'
import type { ThemeName } from '../themes'

const BAR_MS = 200

type ViewRef = React.RefObject<React.ComponentRef<typeof View> | null>

const measureHeight = (ref: ViewRef) => new Promise<number>(resolve => {
    ref.current?.measure((_x, _y, _width, height) => resolve(height))
})

type FooterProps = {
    footerRef: ViewRef,
    contentRef: ViewRef
}

// Memoized, so only Unistyles resizes the text, a React render would measure the footer again by itself
const Footer = React.memo(({ footerRef, contentRef }: FooterProps) => (
    <View ref={footerRef} style={styles.footer}>
        <View ref={contentRef} style={styles.content}>
            <Text style={styles.label}>
                A label long enough to wrap to more lines once its font gets bigger
            </Text>
        </View>
    </View>
))

export default function TextSizeScreen() {
    const [renders, setRenders] = useState(0)
    const footerRef = useRef<React.ComponentRef<typeof View>>(null)
    const contentRef = useRef<React.ComponentRef<typeof View>>(null)
    const barWidth = useSharedValue(40)
    const barStyle = useAnimatedStyle(() => ({
        width: barWidth.value
    }))

    // Reanimated commits from the UI thread, so React's node of the footer stops following the committed one,
    // then the theme changes before React commits again
    const resize = async (theme: ThemeName) => {
        barWidth.value = withTiming(barWidth.value === 40 ? 200 : 40, { duration: BAR_MS })
        await sleep(BAR_MS * 2)
        UnistylesRuntime.setTheme(theme)
    }

    useE2EAction('text-size.resize', theme => resize(theme as ThemeName))
    useE2EAction('text-size.render', () => setRenders(count => count + 1))
    // the footer has no padding, so it's as tall as its content
    useE2EAction('text-size.check', async () => {
        const footer = await measureHeight(footerRef)
        const content = await measureHeight(contentRef)

        return Math.abs(footer - content) > 1
            ? { prop: 'footer height', expected: content.toFixed(2), actual: footer.toFixed(2) }
            : undefined
    })

    return (
        <View style={styles.screen}>
            <Text style={styles.text}>Rendered {renders} times</Text>
            <Animated.View style={[styles.bar, barStyle]} />
            <Footer footerRef={footerRef} contentRef={contentRef} />
        </View>
    )
}

const styles = StyleSheet.create((theme, rt) => ({
    screen: {
        flex: 1,
        padding: theme.gap(2),
        gap: theme.gap(1)
    },
    text: {
        color: theme.colors.typography
    },
    bar: {
        height: 8,
        backgroundColor: theme.colors.secondary
    },
    footer: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: theme.colors.accent
    },
    content: {
        padding: theme.gap(2)
    },
    label: {
        fontSize: rt.themeName === 'light' ? 16 : 24,
        color: theme.colors.typography
    }
}))
