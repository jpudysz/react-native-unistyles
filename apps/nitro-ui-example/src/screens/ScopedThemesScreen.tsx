import { ScopedTheme } from 'unistyles'
import { Body, Card, Screen, ThemeButtons } from '../ui'

export function ScopedThemesScreen() {
  return (
    <Screen>
      <Card title="The app's theme">
        <Body>Everything outside of a ScopedTheme follows it.</Body>
        <ThemeButtons />
      </Card>

      <ScopedTheme name="dark">
        <Card title='name="dark"'>
          <Body>Always dark. A theme change does not touch these views.</Body>
          <ScopedTheme name="light">
            <Card title='name="light" inside it'>
              <Body>Scopes nest, the closest one wins.</Body>
              <ScopedTheme reset>
                <Card title="reset">
                  <Body>Back to the app's theme, inside two scopes.</Body>
                </Card>
              </ScopedTheme>
            </Card>
          </ScopedTheme>
        </Card>
      </ScopedTheme>

      <ScopedTheme invertedAdaptive>
        <Card title="invertedAdaptive">
          <Body>The opposite of the system color scheme, while the app follows the system. Otherwise the app's theme.</Body>
        </Card>
      </ScopedTheme>
    </Screen>
  )
}
