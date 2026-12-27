import { processColor } from '@nitro/ColorValue'
import { Image, loadSymbolImage, throwUnbundledMaterialSymbol } from '@nitro/components/Image/Image'
import { Text } from '@nitro/components/Text'
import { View } from '@nitro/components/View'
import { RootContext } from '@nitro/contexts/RootContext'
import { useWindowScene } from '@nitro/hooks/useWindowScene'
import { renderRoot } from '@nitro/renderRoot'
import { viewPropsSetters } from '@nitro/ViewPropSetters'
import { registerView as registerNitroView } from '@nitro/ViewRegistry'
// Stands for the `nitro-ui-renderer` package in tests: NitroUI's real JavaScript over fake native objects.
// View, Text and Image are NitroUI's own. The components below are registered the way NitroUI registers them.
import { createElement } from 'react'

import { Application, FakeView, ImageView, Label, nativeStats, resetNativeStats } from './fake-views'

const registerView = registerNitroView as (type: string, factory: () => unknown, setters: object) => any
type Listener = (value: any) => void

// A screen. Tests change its insets, keyboard and size like the system would.
export class FakeController {
    view = new FakeView('Root')
    keyboardInset = 0

    private listeners = { insets: new Set<Listener>(), keyboard: new Set<Listener>(), size: new Set<Listener>() }

    private subscribe(kind: 'insets' | 'keyboard' | 'size', listener: Listener) {
        this.listeners[kind].add(listener)

        return { remove: () => void this.listeners[kind].delete(listener) }
    }

    addOnSafeAreaInsetsChangedListener(listener: Listener) {
        return this.subscribe('insets', listener)
    }

    addOnKeyboardInsetChangedListener(listener: Listener) {
        return this.subscribe('keyboard', listener)
    }

    addOnSizeChangedListener(listener: Listener) {
        return this.subscribe('size', listener)
    }

    get listenerCount() {
        return this.listeners.insets.size + this.listeners.keyboard.size + this.listeners.size.size
    }

    setInsets(insets: Partial<FakeView['safeAreaInsets']>) {
        this.view.safeAreaInsets = { ...this.view.safeAreaInsets, ...insets }

        for (const listener of [...this.listeners.insets]) {
            listener(this.view.safeAreaInsets)
        }
    }

    setKeyboardInset(inset: number) {
        this.keyboardInset = inset

        for (const listener of [...this.listeners.keyboard]) {
            listener(inset)
        }
    }

    setSize(width: number, height: number) {
        this.view.frame = { x: 0, y: 0, width, height }

        for (const listener of [...this.listeners.size]) {
            listener({ width, height })
        }
    }
}

type ColorScheme = 'light' | 'dark'

let colorScheme: ColorScheme = 'light'
let colorSchemeThrows = false
const colorSchemeListeners = new Set<(scheme: ColorScheme) => void>()

export const fakeAppearance = {
    set(next: ColorScheme) {
        colorScheme = next

        for (const listener of [...colorSchemeListeners]) {
            listener(next)
        }
    },
    // iOS can't tell the color scheme until the first window exists
    setThrows(next: boolean) {
        colorSchemeThrows = next
    },
}

export const Appearance = {
    getColorScheme() {
        if (colorSchemeThrows) {
            throw new Error('no window yet')
        }

        return colorScheme
    },
    addOnColorSchemeChangedListener(listener: (scheme: ColorScheme) => void) {
        colorSchemeListeners.add(listener)

        return { remove: () => void colorSchemeListeners.delete(listener) }
    },
}

export {
    Application,
    FakeView,
    Image,
    ImageView,
    Label,
    loadSymbolImage,
    nativeStats,
    processColor,
    registerView,
    renderRoot,
    resetNativeStats,
    Text,
    throwUnbundledMaterialSymbol,
    useWindowScene,
    View,
    viewPropsSetters,
}

// the real one creates a native window, tests mount with renderRoot
export const registerApp = () => {
    throw new Error('registerApp is not available in tests, use renderRoot')
}

export const ViewControllerContext = RootContext

const ScrollViewHost = registerView('ScrollView', () => new FakeView('ScrollView'), viewPropsSetters)

// like NitroUI's ScrollView and TextInput: defaults merged under the caller's layout
export function ScrollView({ layout, ...props }: any) {
    return createElement(ScrollViewHost, { layout: { flex: 1, overflow: 'scroll', ...layout }, ...props })
}

const TextInputHost = registerView('TextInput', () => new FakeView('TextInput'), viewPropsSetters)

export function TextInput({ layout, multiline, ...props }: any) {
    return createElement(TextInputHost, {
        layout: { height: multiline ? 120 : 44, overflow: 'hidden', ...layout },
        ...props,
    })
}

export const ScrollViewContent = registerView(
    'ScrollViewContent',
    () => new FakeView('ScrollViewContent'),
    viewPropsSetters,
)

export const MaskedView = registerView('MaskedView', () => new FakeView('MaskedView'), viewPropsSetters)

const ListHost = registerView('List', () => new FakeView('List'), viewPropsSetters)

// like NitroUI's List: the caller's ref never reaches the native view
export function List({ ref: _, dataSource: __, renderers: ___, ...props }: any) {
    return createElement(ListHost, props)
}
