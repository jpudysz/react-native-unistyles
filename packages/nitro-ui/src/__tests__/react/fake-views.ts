// NitroUI's native classes, faked. NitroUI's own components are created with them (see preload.ts), so tests
// compare Unistyles with the JavaScript NitroUI ships and not with a copy of it.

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
    nodeHandle: number = scope.__newLayoutNode()
    state: Record<string, unknown> = {}
    children: Array<FakeView> = []
    parent: FakeView | undefined
    safeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 }
    frame = { x: 0, y: 0, width: 400, height: 800 }
    afterUpdates = 0
    disposals = 0

    constructor(readonly type: string) {
        // properties NitroUI assigns (view.opacity = 1) land in `state`
        return new Proxy(this, {
            set(target: any, key: string, value) {
                target.assertAlive()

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

    get layoutNodePtr() {
        this.assertAlive()

        return this.nodeHandle
    }

    get backgroundColor() {
        return this.state.background
    }

    setBackgroundColor(color?: number) {
        this.assertAlive()
        this.state.background = color
        count('setBackgroundColor')
    }

    setBackgroundGradient(gradient: object) {
        this.assertAlive()
        this.state.background = gradient
        count('setBackgroundGradient')
    }

    setBoxShadows(shadows: Array<object>, renderEffectOnAndroid?: boolean) {
        this.assertAlive()
        this.state.boxShadows = shadows
        this.state.renderEffectOnAndroid = renderEffectOnAndroid
        count('setBoxShadows')
    }

    setDropShadows(shadows: Array<object>) {
        this.assertAlive()
        this.state.dropShadows = shadows
        count('setDropShadows')
    }

    setTintColor(color?: number) {
        this.assertAlive()
        this.state.tintColor = color
        count('setTintColor')
    }

    setBorderColor(color?: number) {
        this.assertAlive()
        this.state.borderColor = color
        count('setBorderColor')
    }

    setTranslation(x: number, y: number, z: number) {
        this.assertAlive()
        this.state.translation = [x, y, z]
        count('setTranslation')
    }

    setScale(x: number, y: number, z: number) {
        this.assertAlive()
        this.state.scale = [x, y, z]
        count('setScale')
    }

    setRotation(degrees: number) {
        this.assertAlive()
        this.state.rotation = degrees
        count('setRotation')
    }

    setHidden() {
        this.assertAlive()
    }

    setGestureRecognizers(_?: Array<object>) {
        this.assertAlive()
    }

    // like in Nitro, nothing can be called on a view after this
    dispose() {
        this.assertAlive()
        // past the proxy, which counts it as a write to a disposed view
        Object.defineProperty(this, 'disposals', { value: this.disposals + 1 })
    }

    assertAlive() {
        if (this.disposals > 0) {
            throw new Error(`the ${this.type} is disposed`)
        }
    }

    getFrame() {
        this.assertAlive()
        return this.frame
    }

    afterUpdate() {
        this.assertAlive()
        this.afterUpdates++
    }

    appendChild(child: FakeView) {
        this.assertAlive()
        child.parent = this
        this.children.push(child)
    }

    insertBefore(child: FakeView, before: FakeView) {
        this.assertAlive()
        child.parent = this
        this.children.splice(this.children.indexOf(before), 0, child)
    }

    removeChild(child: FakeView) {
        this.assertAlive()
        child.parent = undefined
        this.children.splice(this.children.indexOf(child), 1)
    }

    // what was written to this view's layout node, eg. { 'NLSetPadding:NLTop': ['NLTop', 8, 'NLPoint'] }
    get layoutValues(): Record<string, Array<unknown>> {
        return scope.nitroLayout.NLNodeFromHandle(this.nodeHandle).values
    }
}

// a native image, made for an SF Symbol
export const ImageFactory = {
    loadFromSymbol: (name: string, options: { weight?: string; scale?: string }) => {
        count('loadFromSymbol')

        return { symbol: name, ...options }
    },
}

export const Application = {
    createView: () => new FakeView('View'),
}

export class Label {
    constructor(iosRenderer?: string) {
        // set by the constructor, so it isn't a recorded write
        return Object.defineProperty(new FakeView('Text'), 'iosRenderer', { value: iosRenderer ?? 'label' })
    }
}

export class ImageView {
    constructor() {
        return new FakeView('Image')
    }
}
