import type { ReactElement } from 'react'

import { renderRoot, resetLayoutAnchors } from '../../components/root'
import { resetEngine } from '../../core/engine'
import { setHost } from '../../core/host'
import { resetRuntime, setPlatform } from '../../core/runtime'
import { resetSheets } from '../../core/sheet'
import { resetState } from '../../core/state'
import { resetWarnings } from '../../core/warn'
import { nitroHost, nitroPlatform } from '../../host/nitro'
import { FakeController, type FakeView, fakeAppearance, resetNativeStats } from './fake-renderer'

// React flushes default-priority work in a later task
export const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

export const settle = async () => {
    for (let index = 0; index < 5; index++) {
        await tick()
    }
}

// Unlike resetUnistyles() in helpers.ts, this keeps the real NitroUI binding in place.
export const resetAll = () => {
    resetState()
    resetRuntime()
    resetSheets()
    resetEngine()
    resetLayoutAnchors()
    resetWarnings()
    resetNativeStats()
    fakeAppearance.setThrows(false)
    fakeAppearance.set('light')
    setHost(nitroHost)
    setPlatform(nitroPlatform)
}

// Unistyles' renderRoot, as an app gets it from registerApp or from the bundler plugin
export const mountApp = async (element: ReactElement, controller = new FakeController()) => {
    renderRoot(element, controller as never)
    await settle()

    return controller
}

export const findAll = (root: FakeView, type?: string): Array<FakeView> => {
    const found: Array<FakeView> = []
    const walk = (view: FakeView) => {
        if (type === undefined || view.type === type) {
            found.push(view)
        }

        view.children.forEach(walk)
    }

    root.children.forEach(walk)

    return found
}
