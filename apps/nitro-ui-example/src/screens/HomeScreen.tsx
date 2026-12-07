import { type StackNavigationProp, useNavigation } from 'nitro-ui-navigation'
import { StyleSheet, Text, View } from 'unistyles'
import { type DemoRoutes, demos } from '../demos'
import { Heading, Screen, useTap } from '../ui'

function DemoRow({ route, title, description }: (typeof demos)[number]) {
  const navigation = useNavigation<StackNavigationProp<DemoRoutes>>()

  return (
    <View style={styles.row} gestureRecognizers={useTap(() => navigation.push(route))}>
      <Heading>{title}</Heading>
      <Text style={styles.description}>{description}</Text>
    </View>
  )
}

export function HomeScreen() {
  return (
    <Screen>
      {demos.map((demo) => (
        <DemoRow key={demo.route} {...demo} />
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create((theme) => ({
  row: {
    padding: theme.gap(2),
    gap: theme.gap(0.5),
    background: theme.colors.card,
    cornerRadius: theme.radius,
    cornerCurve: 'continuous',
  },
  description: {
    fontSize: 14,
    lineHeight: 19,
    color: theme.colors.muted,
  },
}))
