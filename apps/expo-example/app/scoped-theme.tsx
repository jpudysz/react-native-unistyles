import React, { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { ScopedTheme, StyleSheet } from 'react-native-unistyles'
import { Button, Screen, Section } from '../components'
import { useE2EAction } from '../e2e/actions'

const Card: React.FunctionComponent<{ label: string }> = ({ label }) => (
    <View style={styles.card}>
        <Text style={styles.text}>{label}</Text>
        <View style={styles.swatch(label.length)} />
    </View>
)

// Mounts and re-links through its own state while the ScopedTheme above it never renders again (#1412)
const LateChild: React.FunctionComponent = () => {
    const [isShown, setIsShown] = useState(false)
    const [isActive, setIsActive] = useState(false)

    useE2EAction('scoped.late-child', () => setIsShown(value => !value))
    useE2EAction('scoped.late-toggle', () => setIsActive(value => !value))

    return (
        <React.Fragment>
            <Button title={isShown ? 'Hide late child' : 'Show late child'} onPress={() => setIsShown(value => !value)} />
            {isShown ? (
                <React.Fragment>
                    <Pressable
                        onPress={() => setIsActive(value => !value)}
                        style={[styles.card, isActive && styles.active]}
                    >
                        <Text style={styles.text}>Late toggle</Text>
                        <View style={styles.swatch(11)} />
                    </Pressable>
                    <Pressable style={({ pressed }) => [styles.card, pressed && styles.active]}>
                        <Text style={styles.text}>Late press</Text>
                        <View style={styles.swatch(10)} />
                    </Pressable>
                </React.Fragment>
            ) : null}
        </React.Fragment>
    )
}

export default function ScopedThemeScreen() {
    const [isMounted, setIsMounted] = useState(false)

    useE2EAction('scoped.mount', () => setIsMounted(value => !value))

    return (
        <Screen>
            <Section title="Global theme">
                <Card label="Follows the app" />
            </Section>
            <Section title="Named scopes">
                <ScopedTheme name="dark">
                    <Card label="Always dark" />
                    <ScopedTheme name="premium">
                        <Card label="Nested premium" />
                    </ScopedTheme>
                    <ScopedTheme reset>
                        <Card label="Reset to the app" />
                    </ScopedTheme>
                </ScopedTheme>
            </Section>
            <Section title="Inverted adaptive" description="Inverts the system theme while adaptive themes are on">
                <ScopedTheme invertedAdaptive>
                    <Card label="Inverted" />
                </ScopedTheme>
            </Section>
            <Section title="Late child in scope">
                <ScopedTheme name="premium">
                    <LateChild />
                </ScopedTheme>
            </Section>
            <Section title="Mounted later">
                <Button title={isMounted ? 'Unmount scope' : 'Mount scope'} onPress={() => setIsMounted(value => !value)} />
                {isMounted ? (
                    <ScopedTheme name="light">
                        <Card label="Late light" />
                    </ScopedTheme>
                ) : null}
            </Section>
        </Screen>
    )
}

const styles = StyleSheet.create(theme => ({
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: theme.gap(1.5),
        borderRadius: 8,
        backgroundColor: theme.colors.background,
        borderWidth: 1,
        borderColor: theme.colors.border
    },
    active: {
        backgroundColor: theme.colors.primary
    },
    text: {
        color: theme.colors.typography
    },
    swatch: (size: number) => ({
        width: 12 + size,
        height: 24,
        borderRadius: 4,
        backgroundColor: theme.colors.accent
    })
}))
