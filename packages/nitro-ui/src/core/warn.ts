// oxlint-disable-next-line no-underscore-dangle -- the name React Native bundlers define
declare const __DEV__: boolean | undefined

export const isDev = () => typeof __DEV__ === 'undefined' || __DEV__ === true

const warned = new Set<string>()

// Warns once per message, in development only.
export const warnOnce = (message: string) => {
    if (!isDev() || warned.has(message)) {
        return
    }

    warned.add(message)
    console.warn(`Unistyles: ${message}`)
}

export const resetWarnings = () => warned.clear()

export const error = (message: string) => new Error(`Unistyles: ${message}`)
