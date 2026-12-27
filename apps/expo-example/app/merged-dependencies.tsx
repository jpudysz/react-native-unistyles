import React from 'react'
import { View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'

export default function MergedDependenciesScreen() {
    return (
        <View>
            <View testID="single" style={styles.size} />
            <View testID="merged" style={[styles.themed, styles.size]} />
        </View>
    )
}

const styles = StyleSheet.create((theme, rt) => ({
    themed: {
        marginTop: theme.gap(1)
    },
    size: {
        height: 50,
        width: rt.screen.width > 600 ? 400 : 100,
        backgroundColor: 'tomato'
    }
}))
