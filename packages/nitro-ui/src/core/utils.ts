export const noop = () => {}

// `style={[styles.a, styles.b]}` and `styles.sized(120)` are new arrays on every render
export const sameItems = (a: ReadonlyArray<unknown>, b: ReadonlyArray<unknown>) => {
    if (a === b) {
        return true
    }

    if (a.length !== b.length) {
        return false
    }

    for (let index = 0; index < a.length; index++) {
        if (!Object.is(a[index], b[index])) {
            return false
        }
    }

    return true
}

// An object that forwards every read to whatever `target()` returns at that moment.
export const lazyProxy = <Target extends object>(target: () => object): Target =>
    new Proxy(
        {},
        {
            get: (_, key) => Reflect.get(target(), key),
            has: (_, key) => Reflect.has(target(), key),
            ownKeys: () => Reflect.ownKeys(target()),
            getOwnPropertyDescriptor: (_, key) => {
                const descriptor = Reflect.getOwnPropertyDescriptor(target(), key)

                // a proxy may only report properties that its own (empty) target could have
                return descriptor === undefined ? undefined : { ...descriptor, configurable: true }
            },
        },
    ) as Target

export const nameOf = (Component: unknown) => {
    if (typeof Component === 'string') {
        return Component
    }

    const { displayName, name } = Component as { displayName?: string; name?: string }

    return displayName || name || 'Component'
}
