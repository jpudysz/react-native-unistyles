import type { UnistylesTheme, UnistylesValues } from '../types'

import { UnistyleDependency } from '../specs/NativePlatform'
import * as unistyles from '../web/services'

const { listener, registry, shadowRegistry, state } = unistyles.services

// A StyleSheet the way the Babel plugin leaves it, every style carries its dependencies
const createStyles = <T extends Record<string, () => object>>(styles: T) => {
    const stylesheet = () =>
        Object.fromEntries(Object.entries(styles).map(([key, getStyle]) => [key, getStyle()])) as never

    return Object.keys(styles).map((key) => ({
        [`unistyles_${key}`]: { __uni__key: key, __uni__stylesheet: stylesheet },
    })) as Array<UnistylesValues>
}

describe('web dependencies of merged styles', () => {
    let gap: number
    let width: number

    const themed = () => ({ marginTop: gap, uni__dependencies: [UnistyleDependency.Theme] })
    const sized = () => ({ width, uni__dependencies: [UnistyleDependency.Dimensions] })
    const getRule = (hash: string) =>
        registry.css
            .getStyles()
            .split('}')
            .find((rule) => rule.includes(`.${hash}{`))

    beforeEach(() => {
        gap = 10
        width = 100
        state.themes.set('light' as UnistylesTheme, {} as never)
        state.themeName = 'light' as UnistylesTheme
        state.CSSVars = false
    })

    afterEach(() => {
        shadowRegistry.reset()
        registry.reset()
        listener.reset()
    })

    it('updates styles that depend on different values', () => {
        const { hash } = shadowRegistry.addStyles(createStyles({ themed, sized }))

        width = 400
        listener.emitChange(UnistyleDependency.Dimensions)

        expect(getRule(hash)).toContain('width:400px')

        gap = 20
        listener.emitChange(UnistyleDependency.Theme)

        expect(getRule(hash)).toContain('margin-top:20px')
    })

    it('updates styles that depend on the same value', () => {
        const height = () => ({ height: width / 2, uni__dependencies: [UnistyleDependency.Dimensions] })
        const { hash } = shadowRegistry.addStyles(createStyles({ sized, height }))

        width = 400
        listener.emitChange(UnistyleDependency.Dimensions)

        expect(getRule(hash)).toContain('width:400px')
        expect(getRule(hash)).toContain('height:200px')
    })

    it('listens once to a dependency that merged styles share', () => {
        const addListeners = jest.spyOn(listener, 'addListeners')

        shadowRegistry.addStyles(createStyles({ themed, sized, other: () => ({ ...sized(), height: 50 }) }))

        expect(addListeners).toHaveBeenCalledTimes(1)
        expect(addListeners.mock.calls[0]?.[0]).toEqual([UnistyleDependency.Theme, UnistyleDependency.Dimensions])

        addListeners.mockRestore()
    })
})
