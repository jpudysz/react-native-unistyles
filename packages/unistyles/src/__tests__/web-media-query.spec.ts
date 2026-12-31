import type { UnistylesRuntime } from '../web/runtime'

import { getMediaQuery } from '../web/utils/unistyle'

const runtime = { breakpoints: { xs: 0, sm: 576, md: 768, lg: 992 } } as unknown as UnistylesRuntime

describe('getMediaQuery for named breakpoints', () => {
    it('ends each range 0.02px below the next breakpoint so fractional viewport widths always match one range', () => {
        expect(getMediaQuery(runtime, 'xs', ['xs', 'md'])).toBe('@media (min-width: 0px) and (max-width: 767.98px)')
        expect(getMediaQuery(runtime, 'md', ['xs', 'md'])).toBe('@media (min-width: 768px)')
    })

    it('closes the range at the next breakpoint the style actually uses', () => {
        expect(getMediaQuery(runtime, 'xs', ['xs', 'lg'])).toBe('@media (min-width: 0px) and (max-width: 991.98px)')
        expect(getMediaQuery(runtime, 'sm', ['sm', 'md', 'lg'])).toBe(
            '@media (min-width: 576px) and (max-width: 767.98px)',
        )
        expect(getMediaQuery(runtime, 'lg', ['sm', 'md', 'lg'])).toBe('@media (min-width: 992px)')
    })
})

describe('getMediaQuery for mq', () => {
    it('differs from a breakpoint that covers the same widths', () => {
        // what mq.only.width('md') returns
        expect(getMediaQuery(runtime, ':w[768, Infinity]', [])).toBe('@media all and (min-width: 768px)')
    })

    it('keeps every limit', () => {
        expect(getMediaQuery(runtime, ':w[100, 500]:h[200, 600]', [])).toBe(
            '@media all and (min-width: 100px) and (max-width: 500px) and (min-height: 200px) and (max-height: 600px)',
        )
    })

    it('is valid without any limit', () => {
        expect(getMediaQuery(runtime, ':w[0, Infinity]', [])).toBe('@media all')
    })
})
