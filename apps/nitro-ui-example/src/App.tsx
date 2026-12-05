import './unistyles'

import { Platform } from 'nitro-ui-core'
import { createBottomTabNavigator, createStackNavigator, NavigationContainer } from 'nitro-ui-navigation'
import exploreIcon from './assets/icons/explore.svg'
import homeIcon from './assets/icons/home.svg'
import { type DemoRoutes, demos } from './demos'
import { HomeScreen } from './screens/HomeScreen'
import { RuntimeScreen } from './screens/RuntimeScreen'

const Tab = createBottomTabNavigator<{ Demos: undefined; Runtime: undefined }>()
const Stack = createStackNavigator<DemoRoutes>()

function DemosStack() {
  return (
    <Stack.Navigator initialRouteName="Home">
      <Stack.Screen name="Home" component={HomeScreen} options={{ title: 'Unistyles' }} />
      {demos.map(({ route, title, screen, options }) => (
        <Stack.Screen key={route} name={route} component={screen} options={{ title, ...options }} />
      ))}
    </Stack.Navigator>
  )
}

export function App() {
  return (
    <NavigationContainer>
      <Tab.Navigator>
        <Tab.Screen
          name="Demos"
          component={DemosStack}
          options={{ tabBarIcon: Platform.select({ ios: { sfSymbol: 'square.grid.2x2' }, android: homeIcon }) }}
        />
        <Tab.Screen
          name="Runtime"
          component={RuntimeScreen}
          options={{
            tabBarIcon: Platform.select({
              ios: { sfSymbol: 'gauge.with.dots.needle.50percent' },
              android: exploreIcon,
            }),
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  )
}
