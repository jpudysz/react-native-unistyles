import { Application, registerView, viewPropsSetters } from 'nitro-ui-renderer'
import { Label } from 'nitro-ui-renderer/hybrids'

import { commitHost, type HostFrame } from '../core/frames'

// NitroUI's View, Text (Label) and Image under other names, with one more prop: `uni`, the frame
// Unistyles resolved (core/frames.ts). Its setter writes layout, style and typography, so React never
// holds a stale copy of them. Other props go to NitroUI's `viewPropsSetters`, extensions included.

type Setters = Record<string, (view: any, value: any, previous?: any) => void>

const register = registerView as unknown as (type: string, factory: () => unknown, setters: object) => string

const withUni = (setters: Setters): object =>
    Object.assign(Object.create(viewPropsSetters) as object, setters, {
        uni: (view: object, frame: HostFrame) => commitHost(view, frame),
    })

export const VIEW_TYPE = register('UnistylesView', () => Application.createView(), withUni({}))

// Text takes its content as `text`: NitroUI treats string children as content only for its own Text.
// The rest is what NitroUI's Text does (components/Text.tsx), typography excepted, Unistyles writes it.
export const TEXT_TYPE = register(
    'UnistylesText',
    () => new Label(),
    withUni({
        text: (view, value) => {
            view.text = Array.isArray(value) ? value.join('') : typeof value === 'number' ? String(value) : value
        },
        numberOfLines: (view, value) => {
            view.numberOfLines = value ?? 0
        },
        ellipsizeMode: (view, value) => {
            view.ellipsizeMode = value ?? 'tail'
        },
        gestureRecognizers: (view, value) => {
            // a label takes touches only when it is asked to
            view.isUserInteractionEnabled = value !== undefined && value !== null
            viewPropsSetters.gestureRecognizers?.(view, value)
        },
    }),
)

// NitroUI does not export its image view, so it is taken from Nitro, which installs it before any
// JavaScript runs. The name is the one NitroUI's generated code uses (ImageView.cjs).
let ImageView: (new () => unknown) | undefined

const createImageView = () => {
    ImageView ??= (
        globalThis as unknown as { NitroModulesProxy: { getHybridClass(name: string): new () => unknown } }
    ).NitroModulesProxy.getHybridClass('renderer.ImageView')

    return new ImageView()
}

// the props of NitroUI's Image (components/Image/Image.tsx)
export const IMAGE_TYPE = register(
    'UnistylesImage',
    createImageView,
    withUni({
        image: (view, value) => {
            view.image = value
        },
        recyclingKey: (view, value) => {
            view.recyclingKey = value
        },
        decodeSize: (view, value) => {
            view.decodeSize = value
        },
        resizeMode: (view, value) => {
            view.resizeMode = value
        },
    }),
)
