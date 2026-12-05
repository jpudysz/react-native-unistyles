import { useState } from 'react'
import { StyleSheet, Text, type UnistylesVariants, View } from 'unistyles'
import { Body, Button, Card, Row, Screen } from '../ui'

type Variants = UnistylesVariants<typeof styles>

export function VariantsScreen() {
  const [tone, setTone] = useState<Variants['tone']>('neutral')
  const [isBig, setIsBig] = useState(false)
  const variantStyles = styles.useVariants({ tone, isBig })

  return (
    <Screen>
      <Card title="Variants">
        <Body>Two styles share the variants: the badge and its label.</Body>
        <View style={variantStyles.badge}>
          <Text style={variantStyles.badgeLabel}>{`${tone ?? 'default'}${isBig ? ', big' : ''}`}</Text>
        </View>
        <Row>
          <Button
            label="Change tone"
            onTap={() => setTone(tone === 'neutral' ? 'accent' : tone === 'accent' ? undefined : 'neutral')}
          />
          <Button label="Change size" onTap={() => setIsBig(!isBig)} />
        </Row>
      </Card>

      <Card title="What to look for">
        <Body>Without a tone the default option is used. A big accent badge gets a border from a compound variant.</Body>
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create((theme) => ({
  badge: {
    alignSelf: 'flex-start',
    cornerRadius: 12,
    variants: {
      tone: {
        neutral: { background: theme.colors.background },
        accent: { background: theme.colors.accent },
        default: { background: theme.colors.border },
      },
      isBig: {
        true: { padding: theme.gap(3) },
        false: { padding: theme.gap(1) },
      },
    },
    compoundVariants: [{ tone: 'accent', isBig: true, styles: { borderWidth: 3, borderColor: theme.colors.text } }],
  },
  badgeLabel: {
    variants: {
      tone: {
        neutral: { color: theme.colors.text },
        accent: { color: theme.colors.onAccent },
        default: { color: theme.colors.muted },
      },
      isBig: {
        true: { fontSize: 28 },
        false: { fontSize: 15 },
      },
    },
  },
}))
