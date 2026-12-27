// On iOS, NitroUI frees the bitmap of its own Image as soon as React deletes it. Unistyles does the same for
// the image views it creates (host/images.ts), at a moment NitroUI is done with them.
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import {
    Activity as ReactActivity,
    createElement as h,
    createRef,
    type ReactNode,
    StrictMode,
    useEffect,
    useRef,
    useState,
} from 'react'

import { Image, StyleSheet, UnistylesRuntime, View } from '../index'
import { type FakeView, Image as NitroImage } from './react/fake-renderer'
import { platform } from './react/preload'
import { findAll, mountApp, resetAll, settle } from './react/util'

const themes = { light: { tint: '#ff0000' }, dark: { tint: '#0000ff' } }

const Activity = ReactActivity as any
const gesture = {} as never

beforeEach(() => {
    platform.OS = 'ios'
    resetAll()
    StyleSheet.configure({ themes, settings: { initialTheme: 'light' } } as never)
})

afterEach(() => {
    platform.OS = 'android'
})

const stateful = <State>(initial: State, render: (state: State) => ReactNode) => {
    const app = {
        set: (_: State) => {},
        App: () => {
            const [state, set] = useState(initial)

            app.set = set

            return render(state)
        },
    }

    return app
}

const kinds = { "NitroUI's": NitroImage, "Unistyles'": Image } as Record<string, any>

for (const name in kinds) {
    const Kind = kinds[name]

    describe(`${name} Image`, () => {
        // rendered again before it goes: React then tells NitroUI twice that it is deleted
        for (const [how, updates] of [
            ['right after it mounted', 0],
            ['after an update', 2],
        ] as const) {
            it(`is disposed once when it is deleted ${how}, also inside a deleted parent`, async () => {
                const app = stateful(0, (state) =>
                    h(
                        View,
                        null,
                        state < 10 && h(Kind, { recyclingKey: `a${state}` }),
                        state < 10 &&
                            h(View, null, h(Kind, { recyclingKey: `b${state}`, gestureRecognizers: [gesture] })),
                    ),
                )
                const controller = await mountApp(h(app.App))
                const images = findAll(controller.view, 'Image')

                for (let update = 1; update <= updates; update++) {
                    app.set(update)
                    await settle()
                }

                expect(images.map((image) => image.disposals)).toEqual([0, 0])

                app.set(10)
                await settle()

                expect(findAll(controller.view, 'Image')).toEqual([])
                expect(images.map((image) => image.disposals)).toEqual([1, 1])
            })
        }

        it('is not disposed on Android', async () => {
            platform.OS = 'android'

            const app = stateful(true, (shown) => h(View, null, shown && h(Kind)))
            const controller = await mountApp(h(app.App))
            const [image] = findAll(controller.view, 'Image')

            app.set(false)
            await settle()

            expect(image?.disposals).toBe(0)
        })

        it('stays alive while <Activity> hides it, also when it loses its gestures there', async () => {
            const app = stateful({ mode: 'visible', tappable: true, shown: true }, (state) =>
                h(
                    View,
                    null,
                    state.shown &&
                        h(
                            Activity,
                            { mode: state.mode },
                            h(Kind, state.tappable ? { gestureRecognizers: [gesture] } : {}),
                        ),
                ),
            )
            const controller = await mountApp(h(app.App))
            const [image] = findAll(controller.view, 'Image')

            app.set({ mode: 'hidden', tappable: true, shown: true })
            await settle()
            app.set({ mode: 'hidden', tappable: false, shown: true })
            await settle()
            app.set({ mode: 'visible', tappable: false, shown: true })
            await settle()

            expect(image?.disposals).toBe(0)

            app.set({ mode: 'hidden', tappable: false, shown: true })
            await settle()
            app.set({ mode: 'hidden', tappable: false, shown: false })
            await settle()

            expect(image?.disposals).toBe(1)
        })
    })
}

describe("Unistyles' Image, while it is mounted", () => {
    it('is not disposed when its owner removes the gestures through a ref', async () => {
        const ref = createRef<FakeView>()

        await mountApp(h(Image, { ref: ref as never, gestureRecognizers: [gesture] }))
        ref.current?.setGestureRecognizers(undefined)
        await settle()

        expect(ref.current?.disposals).toBe(0)
    })

    // a new function on every render, so React detaches the old one and attaches the new one to the same view
    const clearingRef = () => (view: FakeView) => () => view.setGestureRecognizers(undefined)

    it('is disposed only when it is deleted, also when the cleanup of its ref removes the gestures', async () => {
        const app = stateful(0, (state) => h(View, null, state < 2 && h(Image, { ref: clearingRef() as never })))
        const controller = await mountApp(h(app.App))
        const [image] = findAll(controller.view, 'Image')

        app.set(1)
        await settle()

        expect(image?.disposals).toBe(0)

        app.set(2)
        await settle()

        expect(image?.disposals).toBe(1)
    })

    it('is not disposed when StrictMode runs the cleanup of its ref', async () => {
        let cleanups = 0
        const ref = (view: FakeView) => () => {
            cleanups++
            view.setGestureRecognizers(undefined)
        }
        // StrictMode repeats refs only for what mounts after the first render of the root
        const app = stateful(false, (shown) =>
            h(View, null, shown && h(StrictMode, null, h(Image, { ref: ref as never }))),
        )
        const controller = await mountApp(h(app.App))

        app.set(true)
        await settle()

        expect(cleanups).toBe(1)
        expect(findAll(controller.view, 'Image').map((image) => image.disposals)).toEqual([0])
    })

    it('survives <Activity> when the cleanup of an effect removes the gestures', async () => {
        const Tappable = () => {
            const ref = useRef<FakeView>(null)

            useEffect(() => {
                const view = ref.current

                view?.setGestureRecognizers([gesture])

                return () => view?.setGestureRecognizers(undefined)
            }, [])

            return h(Image, { ref: ref as never })
        }
        const app = stateful<string | undefined>('visible', (mode) =>
            h(View, null, mode !== undefined && h(Activity, { mode }, h(Tappable))),
        )
        const controller = await mountApp(h(app.App))
        const [image] = findAll(controller.view, 'Image')

        app.set('hidden')
        await settle()
        app.set('visible')
        await settle()

        expect(image?.disposals).toBe(0)

        app.set(undefined)
        await settle()

        expect(image?.disposals).toBe(1)
    })

    it('is not written to after it is disposed', async () => {
        const styles = StyleSheet.create(((theme: { tint: string }) => ({ icon: { tintColor: theme.tint } })) as never)
        const app = stateful(true, (shown) => h(View, null, shown && h(Image, { style: (styles as any).icon })))

        await mountApp(h(app.App))
        app.set(false)
        // in the same task, before React has deleted it, and after
        UnistylesRuntime.setTheme('dark' as never)
        await settle()

        expect(() => UnistylesRuntime.setTheme('light' as never)).not.toThrow()
    })
})
