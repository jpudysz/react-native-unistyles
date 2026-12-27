import { Platform } from 'nitro-ui-core'
import { ImageView } from 'nitro-ui-renderer/hybrids'

import { isAttached } from '../core/frames'

// On iOS an image view keeps its bitmap while its screen is hidden, and one deleted there gets no native
// signal. NitroUI disposes its own Image when React deletes it, but recognizes it by its type, "Image", so
// Unistyles disposes the ones it creates. Otherwise their bitmaps wait for the garbage collector.
//
// When NitroUI deletes a view it calls `setGestureRecognizers(undefined)` on it and then reads its layout
// node, twice if the view was updated before. Code that has a ref to a view can make the same call, also while
// <Activity> hides the view, but doesn't read the node. So only the two together, on a view React has taken
// the ref away from, mean that it is deleted. Disposing waits until NitroUI is done with the view.

type Gestures = Parameters<ImageView['setGestureRecognizers']>[0]

// lost their gestures in this task: deleted if their layout node is read before it ends
const suspects = new WeakSet<object>()

// set while the `gestureRecognizers` prop is written, also to a view that <Activity> hides
let isSettingProp = false

export const createImageView = (): ImageView => {
    const view = new ImageView()

    if (Platform.OS !== 'ios') {
        return view
    }

    const setGestureRecognizers = view.setGestureRecognizers

    // on the view itself, it hides the one of the prototype
    Object.defineProperty(view, 'setGestureRecognizers', {
        value(this: ImageView, gestures: Gestures) {
            setGestureRecognizers.call(this, gestures)

            // an attached view is in use: the call came from someone who has its ref
            if (gestures !== undefined || isSettingProp || suspects.has(this) || isAttached(this)) {
                return
            }

            const { layoutNodePtr } = this
            let isDeleted = false

            suspects.add(this)
            Object.defineProperty(this, 'layoutNodePtr', {
                configurable: true,
                get: () => {
                    isDeleted = true

                    return layoutNodePtr
                },
            })

            queueMicrotask(() => {
                suspects.delete(this)
                // back to the one of the prototype
                Reflect.deleteProperty(this, 'layoutNodePtr')

                if (isDeleted && !isAttached(this)) {
                    this.dispose()
                }
            })
        },
    })

    return view
}

export const settingGestures = (set: () => void) => {
    isSettingProp = true

    try {
        set()
    } finally {
        isSettingProp = false
    }
}
