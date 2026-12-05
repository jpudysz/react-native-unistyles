import { processColor } from '@nitro/ColorValue'
import { RootContext } from '@nitro/contexts/RootContext'
import { renderRoot } from '@nitro/renderRoot'
import { applyStyleProps, containerStylePropSetters, imageStylePropSetters } from '@nitro/StylePropSetters'
import { viewPropsSetters } from '@nitro/ViewPropSetters'
import { registerView as registerNitroView } from '@nitro/ViewRegistry'
// Stands for the `nitro-ui-renderer` package in tests: NitroUI's real JavaScript over fake native objects.
// The components below are registered the way NitroUI registers its own (see its components/*.ts).
import { createElement } from 'react'

const registerView = registerNitroView as (type: string, factory: () => unknown, setters: object) => any
const scope = globalThis as any

export const nativeStats = { calls: 0, byName: {} as Record<string, number> }

const count = (name: string) => {
    nativeStats.calls++
    nativeStats.byName[name] = (nativeStats.byName[name] ?? 0) + 1
}

export const resetNativeStats = () => {
    nativeStats.calls = 0
    nativeStats.byName = {}
}

// A native view. It records every property write and every method call.
export class FakeView {
    layoutNodePtr: number = scope.__newLayoutNode()
    state: Record<string, unknown> = {}
    children: Array<FakeView> = []
    parent: FakeView | undefined
    safeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 }
    frame = { x: 0, y: 0, width: 400, height: 800 }
    afterUpdates = 0

    constructor(readonly type: string) {
        // properties NitroUI assigns (view.opacity = 1) land in `state`
        return new Proxy(this, {
            set(target: any, key: string, value) {
                if (key in target) {
                    target[key] = value
                } else {
                    target.state[key] = value
                    count(key)
                }

                return true
            },
            get(target: any, key: string | symbol) {
                if (typeof key === 'symbol' || key in target) {
                    return target[key]
                }

                return target.state[key]
            },
        })
    }

    get backgroundColor() {
        return this.state.background
    }

    setBackgroundColor(color?: number) {
        this.state.background = color
        count('setBackgroundColor')
    }

    setBackgroundGradient(gradient: object) {
        this.state.background = gradient
        count('setBackgroundGradient')
    }

    setBoxShadows(shadows: Array<object>) {
        this.state.boxShadows = shadows
        count('setBoxShadows')
    }

    setDropShadows(shadows: Array<object>) {
        this.state.dropShadows = shadows
        count('setDropShadows')
    }

    setTintColor(color?: number) {
        this.state.tintColor = color
        count('setTintColor')
    }

    setBorderColor(color?: number) {
        this.state.borderColor = color
        count('setBorderColor')
    }

    setTranslation(x: number, y: number, z: number) {
        this.state.translation = [x, y, z]
        count('setTranslation')
    }

    setScale(x: number, y: number, z: number) {
        this.state.scale = [x, y, z]
        count('setScale')
    }

    setRotation(degrees: number) {
        this.state.rotation = degrees
        count('setRotation')
    }

    setHidden() {}

    setGestureRecognizers() {}

    getFrame() {
        return this.frame
    }

    afterUpdate() {
        this.afterUpdates++
    }

    appendChild(child: FakeView) {
        child.parent = this
        this.children.push(child)
    }

    insertBefore(child: FakeView, before: FakeView) {
        child.parent = this
        this.children.splice(this.children.indexOf(before), 0, child)
    }

    removeChild(child: FakeView) {
        child.parent = undefined
        this.children.splice(this.children.indexOf(child), 1)
    }

    // what was written to this view's layout node, eg. { 'NLSetPadding:NLTop': ['NLTop', 8, 'NLPoint'] }
    get layoutValues(): Record<string, Array<unknown>> {
        return scope.nitroLayout.NLNodeFromHandle(this.layoutNodePtr).values
    }
}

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

export { processColor, registerView, renderRoot, viewPropsSetters }

// NitroUI's factories of native views, for the views Unistyles registers itself (host/views.ts)
export const Application = {
    createView: () => new FakeView('View'),
}

export class Label {
    constructor() {
        return new FakeView('Text')
    }
}

// Nitro installs this global before any JavaScript runs
scope.NitroModulesProxy = {
    getHybridClass: (name: string) => {
        if (name !== 'renderer.ImageView') {
            throw new Error(`no hybrid class ${name} in tests`)
        }

        return class {
            constructor() {
                return new FakeView('Image')
            }
        }
    },
}

// the real one creates a native window, tests mount with renderRoot
export const registerApp = () => {
    throw new Error('registerApp is not available in tests, use renderRoot')
}

export const ViewControllerContext = RootContext

export const View = registerView('View', () => new FakeView('View'), {
    ...viewPropsSetters,
    style: (view: any, style: any, previousStyle: any) =>
        applyStyleProps(view, style, previousStyle, containerStylePropSetters as any),
})

export const Text = registerView('Text', () => new FakeView('Text'), {
    ...viewPropsSetters,
    text: (view: any, text: any) => {
        view.text = text
    },
    children: (view: any, children: any) => {
        view.text = Array.isArray(children) ? children.join('') : children
    },
    color: (view: any, value: any) => {
        view.color = value === undefined ? 0x000000ff : processColor(value)
    },
    fontSize: (view: any, value: any) => {
        view.fontSize = value ?? 17
    },
    fontWeight: (view: any, value: any) => {
        view.fontWeight = value ?? 'regular'
    },
    font: (view: any, value: any) => {
        view.font = value
    },
    textAlign: (view: any, value: any) => {
        view.textAlign = value
    },
    lineHeight: (view: any, value: any) => {
        view.lineHeight = value
    },
})

export const Image = registerView('Image', () => new FakeView('Image'), {
    ...viewPropsSetters,
    style: (view: any, style: any, previousStyle: any) =>
        applyStyleProps(view, style, previousStyle, imageStylePropSetters as any),
})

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
