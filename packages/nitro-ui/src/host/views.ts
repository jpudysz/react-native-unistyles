import {
    Application,
    type ImageProps,
    loadSymbolImage,
    registerView,
    throwUnbundledMaterialSymbol,
    viewPropsSetters,
} from 'nitro-ui-renderer'
import { Label } from 'nitro-ui-renderer/hybrids'

import { commitHost, type HostFrame } from '../core/frames'
import { createImageView, settingGestures } from './images'

// NitroUI's View, Text (Label) and Image under other names, with one more prop: `uni`, the frame
// Unistyles resolved (core/frames.ts). Its setter writes layout, style and typography, so React never
// holds a stale copy of them. Other props go to NitroUI's `viewPropsSetters`, extensions included.

type Setters = Record<string, (view: any, value: any, previous?: any) => void>

const register = registerView as unknown as (type: string, factory: (props: any) => unknown, setters: object) => string

const withUni = (setters: Setters): object =>
    Object.assign(Object.create(viewPropsSetters) as object, setters, {
        uni: (view: object, frame: HostFrame) => commitHost(view, frame),
    })

type Interaction = {
    // the `isUserInteractionEnabled` prop, if set
    explicit: boolean | undefined
    hasGestures: boolean
}

const interactions = new WeakMap<object, Interaction>()

// A label takes touches only when it is asked to, so a Text with gestures asks for them. The prop wins
// over that, in whichever order NitroUI sets the two.
const updateInteraction = (view: { isUserInteractionEnabled: boolean }, change: Partial<Interaction>) => {
    const next: Interaction = { explicit: undefined, hasGestures: false, ...interactions.get(view), ...change }

    interactions.set(view, next)
    view.isUserInteractionEnabled = next.explicit ?? next.hasGestures
}

type ImageSource = ImageProps['image']

const toNativeImage = (source: ImageSource) => {
    if (source === undefined || source === null) {
        return source
    }

    if ('materialSymbol' in source) {
        // the plugin of nitro-ui-material-symbols replaces every one it finds with an imported image
        return throwUnbundledMaterialSymbol(source)
    }

    // NitroUI keeps one native image per symbol, so equal sources give the same one
    return 'sfSymbol' in source ? loadSymbolImage(source) : source
}

const isSymbol = (source: ImageSource) => source !== undefined && source !== null && 'sfSymbol' in source

export const VIEW_TYPE = register('UnistylesView', () => Application.createView(), withUni({}))

// Text takes its content as `text`: NitroUI treats string children as content only for its own Text.
// The rest is what NitroUI's Text does (components/Text.tsx), typography excepted, Unistyles writes it.
export const TEXT_TYPE = register(
    'UnistylesText',
    // the iOS renderer is picked when the label is created
    (props) => new Label(props.iosRenderer),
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
        iosRenderer: (view, value) => {
            if (__DEV__ && (value ?? 'label') !== view.iosRenderer) {
                throw new Error(
                    `Text cannot change iosRenderer from "${view.iosRenderer}" to "${value ?? 'label'}" after it mounts. ` +
                        'Give the Text a different key to create it again with the new renderer.',
                )
            }
        },
        isUserInteractionEnabled: (view, value) => {
            updateInteraction(view, { explicit: value })
        },
        gestureRecognizers: (view, value) => {
            updateInteraction(view, { hasGestures: value !== undefined && value !== null && value.length > 0 })
            viewPropsSetters.gestureRecognizers?.(view, value)
        },
    }),
)

// the props of NitroUI's Image (components/Image/Image.tsx)
export const IMAGE_TYPE = register(
    'UnistylesImage',
    createImageView,
    withUni({
        gestureRecognizers: (view, value) => {
            settingGestures(() => viewPropsSetters.gestureRecognizers?.(view, value))
        },
        image: (view, value: ImageSource, previous: ImageSource) => {
            const image = toNativeImage(value)

            // a new object for the same symbol, eg. an inline one, keeps the image
            if (isSymbol(value) && isSymbol(previous) && toNativeImage(previous) === image) {
                return
            }

            view.image = image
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
        androidEnableHardwareBitmap: (view, value) => {
            view.androidEnableHardwareBitmap = value
        },
    }),
)
