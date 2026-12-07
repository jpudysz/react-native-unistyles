import { useState } from 'react'
import { Application } from 'nitro-ui-renderer'
import { Image, StyleSheet, View } from 'unistyles'
import logo from '../assets/logo.svg'
import { Body, Button, Card, Screen } from '../ui'

export function EffectsScreen() {
  const [isMoved, setIsMoved] = useState(false)
  const variantStyles = styles.useVariants({ isMoved })

  return (
    <Screen>
      <Card title="Gradient">
        <Body>A gradient from two theme colors. It changes with the theme like any other value.</Body>
        <View style={styles.gradient} />
      </Card>

      {Application.supportsShadows && (
        <Card title="Shadow">
          <View style={styles.shadow} />
        </Card>
      )}

      <Card title="Corners">
        <Body>One radius per view, on the corners you choose.</Body>
        <View style={styles.corners} />
      </Card>

      <Card title="Transform">
        <View style={variantStyles.moved} />
        <Button label={isMoved ? 'Move back' : 'Move'} onTap={() => setIsMoved(!isMoved)} />
      </Card>

      <Card title="Image tint">
        <Image image={logo} style={styles.icon} />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create((theme) => ({
  gradient: {
    height: 72,
    cornerRadius: theme.radius,
    background: { type: 'linear-gradient', colors: [theme.colors.accent, theme.colors.background] },
  },
  shadow: {
    height: 72,
    margin: theme.gap(1),
    cornerRadius: theme.radius,
    background: theme.colors.card,
    boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 16, color: theme.colors.shadow }],
  },
  corners: {
    height: 72,
    cornerRadius: 28,
    cornerCurve: 'continuous',
    maskedCorners: ['topLeft', 'bottomRight'],
    background: theme.colors.accent,
  },
  moved: {
    width: 56,
    height: 56,
    cornerRadius: 12,
    background: theme.colors.accent,
    variants: {
      isMoved: {
        true: { translateX: 96, rotate: 45, scale: 1.2 },
      },
    },
  },
  icon: {
    width: 64,
    height: 64,
    tintColor: theme.colors.accent,
  },
}))
