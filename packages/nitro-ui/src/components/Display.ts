import type { PropsWithChildren } from 'react'

import { useMedia } from '../hooks/useUnistyles'

type MediaProps = PropsWithChildren<{
    /** A media query from `mq`, eg. `mq.only.width('md')`. */
    mq: symbol
}>

/** Renders its children only while the screen matches the media query. */
export const Display = ({ mq, children }: MediaProps) => {
    'use no memo'

    return useMedia(mq) ? children : null
}

/** Renders its children except while the screen matches the media query. */
export const Hide = ({ mq, children }: MediaProps) => {
    'use no memo'

    return useMedia(mq) ? null : children
}
