import type { ComponentType } from 'react'
import type { StackNavigationOptions } from 'nitro-ui-navigation'
import { BenchmarkScreen } from './screens/BenchmarkScreen'
import { BreakpointsScreen } from './screens/BreakpointsScreen'
import { DynamicScreen } from './screens/DynamicScreen'
import { EffectsScreen } from './screens/EffectsScreen'
import { KeyboardScreen } from './screens/KeyboardScreen'
import { ScopedThemesScreen } from './screens/ScopedThemesScreen'
import { SheetScreen } from './screens/SheetScreen'
import { ThemesScreen } from './screens/ThemesScreen'
import { VariantsScreen } from './screens/VariantsScreen'
import { WrappedScreen } from './screens/WrappedScreen'

type DemoRoute =
  | 'Themes'
  | 'ScopedThemes'
  | 'Breakpoints'
  | 'Variants'
  | 'Dynamic'
  | 'Keyboard'
  | 'Effects'
  | 'Wrapped'
  | 'Sheet'
  | 'Benchmark'

export type DemoRoutes = Record<'Home' | DemoRoute, undefined>

type Demo = {
  route: DemoRoute
  title: string
  description: string
  screen: ComponentType
  options?: StackNavigationOptions
}

// The home screen lists them in this order, and each title is also the title of its screen.
export const demos: Array<Demo> = [
  {
    route: 'Themes',
    title: 'Themes',
    description: 'Switch, follow the system, or change a theme while the app runs.',
    screen: ThemesScreen,
  },
  {
    route: 'ScopedThemes',
    title: 'Scoped themes',
    description: 'A part of the screen with its own theme.',
    screen: ScopedThemesScreen,
  },
  {
    route: 'Breakpoints',
    title: 'Breakpoints',
    description: 'Values per breakpoint, orientation and media query.',
    screen: BreakpointsScreen,
  },
  {
    route: 'Variants',
    title: 'Variants',
    description: 'Variants, boolean variants and compound variants.',
    screen: VariantsScreen,
  },
  {
    route: 'Dynamic',
    title: 'Dynamic functions',
    description: 'Styles that take arguments.',
    screen: DynamicScreen,
  },
  {
    route: 'Keyboard',
    title: 'Insets and keyboard',
    description: 'A composer that follows the keyboard without rendering.',
    screen: KeyboardScreen,
  },
  {
    route: 'Effects',
    title: 'Gradients and shadows',
    description: 'Gradients, shadows, corners, transforms and image tint.',
    screen: EffectsScreen,
  },
  {
    route: 'Wrapped',
    title: 'Your own components',
    description: 'withUnistyles and createUnistylesComponent.',
    screen: WrappedScreen,
  },
  {
    route: 'Sheet',
    title: 'Sheet',
    description: 'A sheet has its own insets, and a small one never decides the breakpoint.',
    screen: SheetScreen,
    options: { presentation: 'modal', sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true },
  },
  {
    route: 'Benchmark',
    title: 'Benchmark',
    description: 'Raw NitroUI components against Unistyles: mount, re-render, theme change.',
    screen: BenchmarkScreen,
  },
]
