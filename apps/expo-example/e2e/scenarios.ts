import { Platform } from 'react-native'
import { UnistylesRuntime } from 'react-native-unistyles'
import { screens } from '../consts'
import { THEME_NAMES, type ThemeName } from '../themes'
import type { Orientation, ScenarioId } from './protocol'

export type Actions = {
    flip: (theme: ThemeName) => Promise<void>,
    followSystem: () => Promise<void>,
    // Appearance.setColorScheme, waits until colorScheme and the theme are `expected`
    colorScheme: (scheme: 'light' | 'dark' | 'unspecified', expected: 'light' | 'dark') => Promise<void>,
    // OS appearance via the host
    appearance: (scheme: 'light' | 'dark') => Promise<void>,
    // The device turned by the host, waits until UnistylesRuntime.orientation follows
    orientation: (orientation: Orientation) => Promise<void>,
    back: () => Promise<void>,
    push: (href: string) => Promise<void>,
    // Runs a screen action registered with useE2EAction, the same code its buttons run
    act: (name: string, argument?: number | string) => Promise<void>,
    scroll: (target: string, y: number) => Promise<void>,
    // A touch by the host on the element with this testID, it waits for the press handler (see e2e/presses.ts)
    press: (testID: string) => Promise<void>,
    // Runs a check registered with useE2EAction, it returns a failure or nothing
    expect: (name: string) => Promise<void>,
    expectNoOrphans: () => void,
    // Holds the probe strip still for the host's pixel check
    checkpoint: () => Promise<void>,
    theme: () => ThemeName,
    random: () => number,
    readonly pathname: string,
    readonly hasHost: boolean
}

// With --taps the host taps the theme pills and the back button in these scenarios
export const TAP_SCENARIOS: Array<ScenarioId> = ['tour', 'frozen-flip', 'mount-after-flip']

const SHOWCASE = screens.map(screen => `/${screen.route}`)

const pick = <T>(a: Actions, items: ReadonlyArray<T>) => items[Math.floor(a.random() * items.length)]!

const otherTheme = (a: Actions) => pick(a, THEME_NAMES.filter(theme => theme !== a.theme()))

// Every scenario starts on home, logged in, light theme, adaptive themes off and the original themes
export const scenarios: Record<ScenarioId, (a: Actions) => Promise<void>> = {
    // Every showcase screen goes through every theme
    'tour': async a => {
        for (const href of SHOWCASE) {
            await a.push(href)
            await a.flip('dark')
            await a.flip('premium')
            await a.flip('light')
            await a.back()
        }

        await a.checkpoint()
    },
    // #1192: toggles after a theme change request values React already rendered under the old theme
    'shared-dynamic-fn': async a => {
        await a.push('/dynamic-functions')
        await a.flip('dark')
        await a.act('chips.toggle', 0)
        await a.act('chips.toggle', 1)
        await a.act('chips.count')
        await a.flip('light')
        await a.act('chips.toggle', 0)
        await a.flip('premium')
        await a.act('chips.toggle', 1)
        await a.act('chips.toggle', 2)
        await a.flip('dark')
        await a.act('chips.toggle', 2)
        await a.back()
        await a.checkpoint()
    },
    // #1262: frozen steps re-link with the arguments of the last caller of the shared dynamic functions
    'frozen-stack': async a => {
        await a.push('/session')
        await a.push('/session/step-2')
        await a.push('/session/step-3')
        await a.back()
        await a.back()
        await a.push('/session/step-2')
        await a.push('/session/step-3')
        await a.flip('dark')
        await a.back()
        await a.back()
        // a fresh step reads the StyleSheet cache, the re-links above must not mark it fresh (a8d51464)
        await a.push('/session/step-2')
        await a.flip('light')
        await a.back()
        await a.back()
        await a.checkpoint()
    },
    // Theme changes while home is frozen, home comes back with the new theme
    'frozen-flip': async a => {
        await a.push('/basics')
        await a.flip('dark')
        await a.back()
        await a.flip('premium')
        await a.push('/variants')
        await a.push('/dynamic-functions')
        await a.flip('light')
        await a.back()
        await a.back()
        await a.checkpoint()
    },
    // #1260: Suspense hides content and restores it, with theme changes in between
    'suspense': async a => {
        await a.push('/suspense')
        await a.act('suspense.suspend')
        await a.act('suspense.resume')
        await a.act('suspense.suspend')
        await a.flip('dark')
        await a.act('suspense.resume')
        await a.act('suspense.suspend')
        await a.flip('premium')
        await a.flip('light')
        await a.act('suspense.resume')
        await a.back()
        await a.checkpoint()
    },
    // <Activity> keeps rendering hidden content, theme changes and new arguments land while it's hidden
    'activity': async a => {
        await a.push('/activity')
        await a.act('activity.toggle')
        await a.flip('dark')
        await a.act('activity.toggle')
        await a.expect('activity.hook')
        await a.act('activity.toggle')
        await a.act('activity.bump')
        await a.flip('premium')
        await a.act('activity.bump')
        await a.act('activity.toggle')
        await a.expect('activity.hook')
        await a.act('activity.toggle')
        await a.flip('light')
        await a.act('activity.bump')
        await a.act('activity.toggle')
        await a.expect('activity.hook')
        await a.back()
        await a.checkpoint()
    },
    // #1252: restoring a big frozen screen, with and without a theme change while it's frozen
    'frozen-list': async a => {
        await a.push('/frozen-list')
        await a.push('/basics')
        await a.push('/variants')
        await a.act('frozen-list.watch')
        await a.back()
        await a.expect('frozen-list.stall')
        await a.push('/variants')
        await a.flip('dark')
        await a.act('frozen-list.watch')
        await a.back()
        await a.expect('frozen-list.stall')
        await a.back()
        await a.flip('light')
        await a.back()
        await a.checkpoint()
    },
    // useAnimatedVariantColor restored from a frozen stack after a theme change, then with the screen just below the top
    'animated-variant': async a => {
        await a.push('/animations')
        await a.act('animations.move')
        await a.expect('animations.variant-color')
        await a.expect('animations.worklet-styles')
        await a.push('/basics')
        await a.push('/variants')
        await a.flip('dark')
        await a.back()
        await a.back()
        await a.expect('animations.variant-color')
        await a.push('/basics')
        await a.flip('premium')
        await a.back()
        await a.expect('animations.variant-color')
        await a.flip('light')
        await a.expect('animations.variant-color')
        await a.back()
        await a.checkpoint()
    },
    // #1217 / #1179: log out while steps are frozen, free their families, log in and change the theme
    'frozen-unmount': async a => {
        await a.push('/session')
        await a.push('/session/step-2')
        await a.push('/session/step-3')
        await a.back()
        await a.back()
        await a.push('/session/step-2')
        await a.push('/session/step-3')
        await a.act('session.log-out')
        await a.act('session.churn')
        await a.act('session.log-in')
        await a.push('/session/step-2')
        await a.push('/session/step-3')
        await a.back()
        await a.back()
        await a.flip('dark')
        a.expectNoOrphans()
        await a.flip('light')
        await a.back()
        await a.checkpoint()
    },
    'scoped': async a => {
        await a.expect('scoped-probe.check')
        await a.expect('scoped-probe.runtime')
        await a.push('/scoped-theme')
        // #1412: children mounting and re-linking through their own state inside an already mounted ScopedTheme
        await a.act('scoped.late-child')
        await a.act('scoped.late-toggle')
        await a.act('scoped.late-toggle')
        await a.act('scoped.late-child')
        await a.flip('dark')
        await a.act('scoped.mount')
        await a.act('scoped.late-child')
        await a.act('scoped.late-toggle')
        await a.flip('premium')
        await a.expect('scoped-probe.runtime')
        await a.followSystem()
        await a.act('scoped.mount')
        await a.act('scoped.mount')
        await a.flip('light')
        await a.act('scoped.late-child')
        await a.expect('scoped-probe.check')
        await a.expect('scoped-probe.runtime')
        await a.back()
        await a.checkpoint()
    },
    'variants-after-flip': async a => {
        await a.push('/variants')
        await a.flip('dark')
        await a.act('variants.size')
        await a.act('variants.color')
        await a.flip('premium')
        await a.act('variants.outline')
        await a.act('variants.color')
        await a.act('variants.color')
        await a.act('variants.size')
        await a.act('variants.size')
        await a.flip('light')
        await a.act('variants.outline')
        await a.back()
        await a.checkpoint()
    },
    // Screens mounted into a theme that changed after their StyleSheets were created
    'mount-after-flip': async a => {
        await a.flip('dark')
        await a.push('/basics')
        await a.act('basics.toggle')
        await a.back()
        await a.push('/lists')
        await a.scroll('lists', 1200)
        await a.back()
        await a.flip('premium')
        await a.push('/with-unistyles')
        await a.act('with-unistyles.toggle')
        await a.back()
        await a.push('/animations')
        await a.act('animations.move')
        await a.back()
        await a.checkpoint()
    },
    'set-theme-on-mount': async a => {
        await a.push('/mount-theme?theme=dark')
        await a.back()
        await a.push('/mount-theme?theme=premium')
        await a.back()
        await a.checkpoint()
    },
    'update-theme': async a => {
        await a.push('/runtime')
        await a.act('runtime.shuffle')
        await a.flip('dark')
        await a.act('runtime.shuffle')
        await a.act('runtime.shuffle')
        await a.flip('light')
        await a.act('runtime.restore')
        await a.back()
        await a.checkpoint()
    },
    // #1254, useUnistyles re-renders for runtime changes no StyleSheet depends on
    'runtime-hooks': async a => {
        const scheme = UnistylesRuntime.colorScheme

        if (scheme !== 'light' && scheme !== 'dark') {
            return
        }

        if (a.theme() !== scheme) {
            await a.flip(scheme)
        }

        // the theme matches the OS, following it changes only hasAdaptiveThemes
        await a.followSystem()
        await a.expect('runtime-probe.check')
        await a.flip(scheme === 'light' ? 'premium' : 'light')
        await a.expect('runtime-probe.check')
        await a.flip(scheme)
        await a.followSystem()
        await a.expect('runtime-probe.check')
        await a.checkpoint()
    },
    // #1380: a theme change halfway through a Reanimated fade, React must not keep the opacity of that frame
    'settled-fade': async a => {
        await a.push('/animations')
        await a.act('animations.fade', 'dark')
        await a.expect('animations.settled-fade')
        await a.act('animations.fade', 'premium')
        await a.expect('animations.settled-fade')
        await a.back()
        await a.checkpoint()
    },
    // Unistyles commits while React yields in a transition render, React's new props must survive them
    'transition': async a => {
        await a.push('/transition')
        await a.act('transition.resize')
        await a.expect('transition.check')
        await a.act('transition.resize', 'quiet')
        await a.expect('transition.check')
        await a.act('transition.resize', 'quiet')
        await a.expect('transition.check')
        await a.act('transition.resize', 'flip')
        await a.expect('transition.check')
        await a.flip('light')
        await a.act('transition.resize', 'quiet')
        await a.expect('transition.check')
        await a.back()
        await a.checkpoint()
    },
    // Virtualized rows mounted after a theme change
    'lists-scroll': async a => {
        await a.push('/lists')
        await a.scroll('lists', 800)
        await a.flip('dark')
        await a.scroll('lists', 2000)
        await a.flip('premium')
        await a.scroll('lists', 0)
        await a.flip('light')
        await a.back()
        await a.checkpoint()
    },
    // TouchableHighlight re-renders itself to hide its underlay, with the style values React rendered last:
    // an older theme, or the global theme inside a ScopedTheme
    'touchable-highlight': async a => {
        if (!a.hasHost) {
            return
        }

        await a.push('/interactions')
        await a.press('interactions-scoped-highlight')
        await a.flip('premium')
        await a.press('interactions-highlight')
        await a.flip('dark')
        await a.press('interactions-highlight')
        await a.press('interactions-scoped-highlight')
        await a.flip('light')
        await a.press('interactions-highlight')
        await a.back()
        await a.checkpoint()
    },
    // Every interactive component pressed after theme changes, they re-render below Unistyles without its wrappers
    'interactions': async a => {
        if (!a.hasHost) {
            return
        }

        await a.push('/interactions')

        for (const theme of ['dark', 'premium'] as const) {
            await a.flip(theme)
            await a.press('interactions-highlight-variant')
            await a.press('interactions-highlight-fn')
            await a.press('interactions-opacity')
            await a.press('interactions-pressable')
            await a.press('interactions-pressable-fn')
            await a.press('interactions-text')
            await a.press('interactions-switch')
            await a.press('interactions-input')
            await a.act('interactions.blur')
            await a.press('interactions-scoped-pressable-fn')
            await a.press('interactions-scoped-highlight')
        }

        // new variants after the presses
        await a.act('interactions.tone')
        await a.press('interactions-highlight-variant')
        await a.flip('light')
        await a.press('interactions-highlight-variant')
        await a.press('interactions-pressable-fn')
        await a.back()
        await a.checkpoint()
    },
    // #1376: an inline style overrides a StyleSheet prop. A press re-links the node with new arguments after a theme change
    // committed native props, and below a ScopedTheme every link commits, the update must keep the inline value
    'inline-override': async a => {
        if (!a.hasHost) {
            return
        }

        await a.push('/interactions')
        await a.expect('interactions.inline-check')
        await a.expect('interactions.scoped-inline-check')
        await a.press('interactions-inline-fn')
        await a.expect('interactions.inline-check')

        for (const theme of ['dark', 'premium', 'light'] as const) {
            await a.flip(theme)
            await a.press('interactions-inline-fn')
            await a.expect('interactions.inline-check')
            await a.press('interactions-scoped-inline')
            await a.expect('interactions.scoped-inline-check')
        }

        await a.back()
        await a.checkpoint()
    },
    // A prop set in light and left undefined in the other themes, a theme change resets it like React does,
    // also on an element made in light (kept, like the React Compiler does) that mounts after the change
    'undefined-reset': async a => {
        await a.push('/undefined-props')
        await a.expect('undefined-props.check')
        await a.flip('dark')
        await a.expect('undefined-props.check')
        await a.act('undefined-props.mount-kept')
        await a.expect('undefined-props.check')
        await a.flip('premium')
        await a.expect('undefined-props.check')
        await a.flip('light')
        await a.expect('undefined-props.check')
        await a.flip('dark')
        await a.expect('undefined-props.check')
        await a.back()
        await a.checkpoint()
    },
    // #1428: a theme change resizes a text right after a commit from the UI thread, the footer around it must keep its new
    // height when React commits again
    'text-size': async a => {
        await a.push('/text-size')
        await a.act('text-size.resize', 'dark')
        await a.expect('text-size.check')
        await a.act('text-size.render')
        await a.expect('text-size.check')
        await a.act('text-size.resize', 'light')
        await a.act('text-size.render')
        await a.expect('text-size.check')
        await a.back()
        await a.checkpoint()
    },
    // Needs the host to flip the OS appearance
    // Appearance.setColorScheme overrides the app's color scheme (iOS key window, Android Activity uiMode),
    // adaptive themes follow it like the OS and go back to the OS once it is unspecified
    'rn-appearance': async a => {
        const system = UnistylesRuntime.colorScheme

        if (system !== 'light' && system !== 'dark') {
            return
        }

        const other = system === 'dark' ? 'light' : 'dark'

        await a.followSystem()
        await a.colorScheme(other, other)
        await a.push('/basics')
        await a.checkpoint()
        await a.colorScheme(system, system)
        await a.colorScheme(other, other)
        await a.back()
        await a.colorScheme('unspecified', system)
        await a.checkpoint()
    },
    // rt.rtl equals I18nManager.isRTL, run it with an RTL device language, forceRTL or allowRTL(false) to exercise it
    'rtl': async a => {
        await a.expect('runtime-probe.rtl')
        await a.flip('dark')
        await a.expect('runtime-probe.rtl')
        await a.push('/basics')
        await a.expect('runtime-probe.rtl')
        await a.back()
        await a.checkpoint()
    },
    // #1384: rt.insets.top follows the status bar whichever API hides it, below Android 11 each sets other window flags,
    // run it on API 29 too
    'status-bar': async a => {
        await a.push('/status-bar')
        await a.expect('status-bar.shown')

        // rn and system-bars go first: #1384 shows only until UnistylesRuntime hid the status bar once in the app's life
        for (const variant of ['rn', 'system-bars', 'unistyles', 'immersive']) {
            await a.act('status-bar.hide', variant)
            await a.expect('status-bar.hidden')
            await a.act('status-bar.show', variant)
            await a.expect('status-bar.shown')
        }

        // hidden by one API and shown by another
        await a.act('status-bar.hide', 'unistyles')
        await a.expect('status-bar.hidden')
        await a.act('status-bar.show', 'rn')
        await a.expect('status-bar.shown')
        await a.act('status-bar.hide', 'rn')
        await a.expect('status-bar.hidden')
        // styles rebuilt by a theme change read the hidden inset
        await a.flip('dark')
        await a.expect('status-bar.hidden')
        // shown while the screen is frozen, it's restored with the new inset
        await a.push('/basics')
        await a.act('status-bar.show', 'unistyles')
        await a.back()
        await a.expect('status-bar.shown')
        await a.flip('light')
        await a.back()
        await a.checkpoint()
    },
    // #1385: rt.insets agree with react-native-safe-area-context, which reads the same window on its own. Run it with
    // `--window desktop` too, Android 15 draws a caption bar over the top of a desktop window
    'safe-area': async a => {
        await a.push('/insets')
        await a.expect('insets.safe-area')
        // styles rebuilt by a theme change read the current insets
        await a.flip('dark')
        await a.expect('insets.safe-area')
        await a.flip('light')
        await a.back()
        await a.checkpoint()
    },
    'os-appearance': async a => {
        if (!a.hasHost) {
            return
        }

        await a.followSystem()

        const first = a.theme() === 'dark' ? 'light' : 'dark'
        const second = first === 'dark' ? 'light' : 'dark'

        await a.appearance(first)
        await a.push('/scoped-theme')
        await a.appearance(second)
        await a.back()
        await a.push('/basics')
        await a.appearance(first)
        await a.back()
        await a.checkpoint()
    },
    // #1378: StyleSheets with no mounted node while the window changed, their nodes mount after it. Needs the host to
    // turn the device, both orientations must be on other breakpoints for PADDING (a phone: sm and lg)
    'mount-on-resize': async a => {
        if (!a.hasHost) {
            return
        }

        await a.push('/mount-on-resize')
        await a.orientation('landscape')
        await a.expect('mount-on-resize.check')
        await a.back()
        // opened in landscape, the StyleSheets were mounted and unmounted again, then the window shrinks
        await a.push('/mount-on-resize')
        await a.orientation('portrait')
        await a.expect('mount-on-resize.check')
        await a.back()
        await a.checkpoint()
    },
    // The keyboard height in StyleSheets, useUnistyles and natively, on the screen and inside a Modal (#810), the
    // software keyboard must show up (an emulator without a hardware keyboard, a simulator without one connected)
    'ime': async a => {
        await a.push('/keyboard')
        await a.act('keyboard.focus')
        await a.expect('keyboard.shown')
        // styles rebuilt by a theme change read the current keyboard height
        await a.flip('dark')
        await a.expect('keyboard.shown')
        await a.act('keyboard.dismiss')
        await a.expect('keyboard.hidden')
        await a.act('keyboard.modal', 'open')
        await a.act('keyboard.focus')
        await a.expect('keyboard.shown')
        await a.act('keyboard.dismiss')
        await a.expect('keyboard.hidden')
        // closed with the keyboard up, it goes away with the Modal's window
        await a.act('keyboard.focus')
        await a.expect('keyboard.shown')
        await a.act('keyboard.modal', 'close')
        await a.expect('keyboard.hidden')

        // Android: a Modal closed below the one with the keyboard keeps it (iOS dismisses the Modals above it too)
        if (Platform.OS === 'android') {
            await a.act('keyboard.background-modal', 'open')
            await a.act('keyboard.modal', 'open')
            await a.act('keyboard.focus')
            await a.expect('keyboard.shown')
            await a.act('keyboard.background-modal', 'close')
            await a.expect('keyboard.shown')
            await a.act('keyboard.modal', 'close')
            await a.expect('keyboard.hidden')
        }

        await a.flip('light')
        await a.back()
        await a.checkpoint()
    },
    // Seeded combinations of flips, pushes, backs and screen actions
    'random-walk': async a => {
        let depth = 0

        for (let step = 0; step < 14; step++) {
            const roll = a.random()

            if (roll < 0.35) {
                await a.flip(otherTheme(a))
            } else if (roll < 0.6 && depth < 3) {
                await a.push(pick(a, SHOWCASE.filter(href => href !== a.pathname)))
                depth++
            } else if (roll < 0.8 && depth > 0) {
                await a.back()
                depth--
            } else if (a.pathname === '/dynamic-functions') {
                await a.act('chips.toggle', Math.floor(a.random() * 4))
            } else if (a.pathname === '/lists') {
                await a.scroll('lists', Math.floor(a.random() * 2400))
            } else if (a.pathname === '/variants') {
                await a.act(pick(a, ['variants.size', 'variants.color', 'variants.outline']))
            } else {
                await a.flip(otherTheme(a))
            }
        }

        while (depth > 0) {
            await a.back()
            depth--
        }

        await a.checkpoint()
    }
}
