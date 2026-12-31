import { getSelector } from '../web/css/sheet'
import { CSSState } from '../web/css/state'

type DOM = { window: Window & typeof globalThis }

// The React Native preset can't run in the jsdom environment, so the tests bring their own document
const { JSDOM } = jest.requireActual('jsdom') as { JSDOM: new () => DOM }

let dom: DOM

const createState = () => new CSSState({ runtime: { breakpoints: { xs: 0, md: 768 } } } as never)
// Pseudo-classes and breakpoints aren't part of the native style types
const add = (state: CSSState, hash: string, values: Record<string, unknown>) => state.add(hash, values as never)
const getTag = () => document.getElementById('unistyles-web') as HTMLStyleElement
const getSheet = () => getTag().sheet as CSSStyleSheet
const getGroup = (index: number) => getSheet().cssRules[index] as CSSMediaRule
const describeRule = (rule: CSSRule): string => {
    if (rule instanceof dom.window.CSSStyleRule) {
        return `${rule.selectorText}{${rule.style.cssText}}`
    }

    if (rule instanceof dom.window.CSSMediaRule) {
        return `@media ${rule.media.mediaText}{${Array.from(rule.cssRules, describeRule).join('')}}`
    }

    return rule.cssText
}
// Browsers serialize rules their own way, so the tests read what each rule holds
const describeSheet = () => Array.from(getSheet().cssRules, describeRule)
const childSelector = (hash: string, pseudo = '') =>
    `.${hash}_child > *${pseudo},.${hash}_child > :where([style^="display:contents"],[style^="display: contents"],[style*=";display:contents"],[style*="; display: contents"],.unistyles-contents):where(:not([class^="unistyles_"][class$="_child"])) > :where(:only-child)${pseudo}`

beforeEach(() => {
    dom = new JSDOM()
    globalThis.document = dom.window.document
})

afterAll(() => {
    // @ts-expect-error the node environment has no document
    delete globalThis.document
})

describe('Web CSS sheet', () => {
    it('writes styles as rules and leaves the tag text empty', () => {
        const state = createState()

        add(state, 'hash', { color: 'red' })

        expect(getTag().textContent).toBe('')
        expect(describeSheet()).toEqual(['@media all{.hash{color: red;}}'])
    })

    it('puts the base group before media queries even when a media query comes first', () => {
        const state = createState()

        add(state, 'first', { width: { xs: 100, md: 200 } })
        add(state, 'second', { width: 50 })

        expect(describeSheet()).toEqual([
            '@media all{.second{width: 50px;}}',
            '@media (min-width: 0px) and (max-width: 767.98px){.first{width: 100px;}}',
            '@media (min-width: 768px){.first{width: 200px;}}',
        ])
        expect(state.getStyles()).toBe(
            '.second{width:50px;}@media (min-width: 0px) and (max-width: 767.98px){.first{width:100px;}}@media (min-width: 768px){.first{width:200px;}}',
        )
    })

    describe('mq and breakpoints', () => {
        // what mq.only.width(700) and mq.only.width('md') return
        const wide = ':w[700, Infinity]'
        const fromMd = ':w[768, Infinity]'

        it('puts an mq after breakpoints that are first used later', () => {
            const state = createState()

            add(state, 'first', { width: { [wide]: 1 } })
            add(state, 'second', { width: { md: 2, [wide]: 3 } })
            add(state, 'third', { width: { xs: 4, md: 5 } })

            expect(describeSheet()).toEqual([
                '@media all{}',
                '@media (min-width: 768px){.second{width: 2px;}.third{width: 5px;}}',
                '@media (min-width: 0px) and (max-width: 767.98px){.third{width: 4px;}}',
                '@media all and (min-width: 700px){.first{width: 1px;}.second{width: 3px;}}',
            ])
            expect(state.getStyles()).toBe(
                '@media (min-width: 768px){.second{width:2px;}.third{width:5px;}}' +
                    '@media (min-width: 0px) and (max-width: 767.98px){.third{width:4px;}}' +
                    '@media all and (min-width: 700px){.first{width:1px;}.second{width:3px;}}',
            )
        })

        it('keeps an mq and a breakpoint that cover the same widths apart', () => {
            const state = createState()

            add(state, 'hash', { width: { [fromMd]: 1, md: 2 } })

            expect(state.getStyles()).toBe(
                '@media (min-width: 768px){.hash{width:2px;}}@media all and (min-width: 768px){.hash{width:1px;}}',
            )
        })

        it('puts an mq last in pseudo-classes too', () => {
            const state = createState()

            add(state, 'hash', { _hover: { width: { [wide]: 1, md: 2 } } })

            expect(state.getStyles()).toBe(
                '@media (min-width: 768px){.hash:hover{width:2px;}}@media all and (min-width: 700px){.hash:hover{width:1px;}}',
            )
        })

        it('keeps the order in hydrated styles and in a new sheet', () => {
            const state = createState()
            const expected = [
                '@media all{}',
                '@media (min-width: 768px){.second{width: 2px;}}',
                '@media all and (min-width: 700px){.first{width: 1px;}}',
            ]

            state.hydrate({
                mainState: [
                    ['', []],
                    ['@media all and (min-width: 700px)', [['first', [['width', '1px']]]]],
                    ['@media (min-width: 768px)', [['second', [['width', '2px']]]]],
                ],
                mqState: [],
                config: {} as never,
            })
            expect(describeSheet()).toEqual(expected)

            getTag().textContent = ''
            // Any change fills a rewritten tag again
            state.remove('missing')
            expect(describeSheet()).toEqual(expected)
        })
    })

    it('edits the rule of a re-applied style in place and drops what the style no longer has', () => {
        const state = createState()

        add(state, 'hash', { color: 'red', _hover: { color: 'blue' } })

        const rule = getGroup(0).cssRules[0]

        add(state, 'hash', { color: 'green' })

        expect(getGroup(0).cssRules[0]).toBe(rule)
        expect(describeSheet()).toEqual(['@media all{.hash{color: green;}}'])
        expect(state.getStyles()).toBe('.hash{color:green;}')
    })

    it('keeps the previous declarations when a re-applied style fails to convert', () => {
        const state = createState()

        add(state, 'hash', { color: 'red', _hover: { color: 'blue' } })

        expect(() =>
            add(state, 'hash', {
                get color() {
                    throw new Error('conversion failed')
                },
            }),
        ).toThrow('conversion failed')
        expect(state.getStyles()).toBe('.hash{color:red;}.hash:hover{color:blue;}')
        expect(describeSheet()).toEqual(['@media all{.hash{color: red;}.hash:hover{color: blue;}}'])
    })

    it('leaves the sheet alone when a style is re-applied with the same values', () => {
        const state = createState()

        add(state, 'hash', { color: 'red', _hover: { color: 'blue' } })

        const group = getGroup(0)
        const rule = group.cssRules[0] as CSSStyleRule
        const insertRule = jest.spyOn(group, 'insertRule')
        const deleteRule = jest.spyOn(group, 'deleteRule')
        const setCSSText = jest.spyOn(rule.style, 'cssText', 'set')

        add(state, 'hash', { color: 'red', _hover: { color: 'blue' } })

        expect(insertRule).not.toHaveBeenCalled()
        expect(deleteRule).not.toHaveBeenCalled()
        expect(setCSSText).not.toHaveBeenCalled()
    })

    it('keeps the order of the other rules in a group when a style is re-applied', () => {
        const state = createState()

        add(state, 'parent_child > *', { color: 'red' })
        add(state, 'child', { color: 'blue' })
        add(state, 'parent_child > *', { color: 'green' })

        expect(describeSheet()).toEqual([`@media all{${childSelector('parent')}{color: green;}.child{color: blue;}}`])
    })

    it('deletes the right rules when styles are removed from different places in a group', () => {
        const state = createState()

        add(state, 'first', { color: 'red' })
        add(state, 'second', { color: 'red' })
        add(state, 'third', { color: 'red' })
        add(state, 'fourth', { color: 'red' })
        state.remove('second')
        state.remove('fourth')
        add(state, 'fifth', { color: 'red' })
        state.remove('first')

        expect(describeSheet()).toEqual(['@media all{.third{color: red;}.fifth{color: red;}}'])
    })

    it('removes the pseudo and children rules together with the style', () => {
        const state = createState()

        add(state, 'hash', { color: 'red', _hover: { color: 'blue' }, pointerEvents: 'box-none' })
        add(state, 'other', { color: 'black' })
        state.remove('hash')

        expect(describeSheet()).toEqual(['@media all{.other{color: black;}}'])
        expect(state.getStyles()).toBe('.other{color:black;}')
    })

    it('removes the pseudo, children and media query rules of a hydrated style', () => {
        const state = createState()

        state.hydrate({
            mainState: [
                [
                    '',
                    [
                        ['hash', [['color', 'red']]],
                        ['hash:hover', [['color', 'blue']]],
                        [':where(.hash)>*', [['pointer-events', 'auto']]],
                        ['other', [['color', 'black']]],
                    ],
                ],
                ['@media (min-width: 768px)', [['hash', [['color', 'green']]]]],
            ],
            mqState: [],
            config: {} as never,
        })
        state.remove('hash')

        expect(describeSheet()).toEqual(['@media all{.other{color: black;}}', '@media (min-width: 768px){}'])
        expect(state.getStyles()).toBe('.other{color:black;}@media (min-width: 768px){}')
    })

    it('replaces a hydrated style when it is re-applied', () => {
        const state = createState()

        state.hydrate({
            mainState: [
                [
                    '',
                    [
                        ['hash', [['color', 'red']]],
                        ['hash:hover', [['color', 'blue']]],
                    ],
                ],
            ],
            mqState: [],
            config: {} as never,
        })
        add(state, 'hash', { color: 'green' })

        expect(describeSheet()).toEqual(['@media all{.hash{color: green;}}'])
        expect(state.getStyles()).toBe('.hash{color:green;}')
    })

    it('keeps the styles of a forChild hash when its class name is removed', () => {
        const state = createState()

        // The registry caches forChild styles under the whole hash and removes the class name, so removing them
        // here would leave a cached hash without styles
        state.hydrate({
            mainState: [
                [
                    '',
                    [
                        ['server_child > *', [['color', 'red']]],
                        ['server_child > *:hover', [['color', 'blue']]],
                    ],
                ],
            ],
            mqState: [],
            config: {} as never,
        })
        add(state, 'parent_child > *', { color: 'red', _hover: { color: 'blue' } })
        state.remove('server_child')
        state.remove('parent_child')

        expect(describeSheet()).toEqual([
            `@media all{${childSelector('server')}{color: red;}${childSelector('server', ':hover')}{color: blue;}${childSelector('parent')}{color: red;}${childSelector('parent', ':hover')}{color: blue;}}`,
        ])
    })

    it('updates a theme without touching the styles', () => {
        const state = createState()

        state.addTheme('light', { colors: { background: '#ffffff' } })
        add(state, 'hash', { color: 'red' })

        const group = getGroup(2)

        state.addTheme('light', { colors: { background: '#000000' } })

        expect(getGroup(0)).toBe(group)
        expect(describeSheet()).toEqual([
            '@media all{.hash{color: red;}}',
            '@media (prefers-color-scheme: light){:root,[data-unistyles-reset]{--colors-background: #000000;}}',
            ':root.light,:root.light [data-unistyles-reset],[data-unistyles-theme="light"]{--colors-background: #000000;}',
        ])
    })

    it('puts an updated theme after the same theme of another runtime sharing the tag', () => {
        const host = createState()

        host.addTheme('premium', { colors: { background: '#ff9ff3' } })

        const widget = createState()

        widget.addTheme('premium', { colors: { background: '#ff9ff3' } })
        host.addTheme('premium', { colors: { background: '#000000' } })

        expect(describeSheet()).toEqual([
            ':root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: #ff9ff3;}',
            ':root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: #000000;}',
        ])
    })

    it('puts a theme updated with the same values after the same theme of another runtime again', () => {
        const host = createState()

        host.addTheme('premium', { colors: { background: '#000000' } })

        const widget = createState()

        widget.addTheme('premium', { colors: { background: '#ff9ff3' } })
        host.addTheme('premium', { colors: { background: '#000000' } })

        expect(describeSheet()).toEqual([
            ':root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: #ff9ff3;}',
            ':root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: #000000;}',
        ])
    })

    it('keeps the previous theme when the browser rejects the updated one, in a new sheet too', () => {
        const state = createState()
        const theme =
            ':root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: #ff9ff3;}'

        state.addTheme('premium', { colors: { background: '#ff9ff3' } })

        const sheet = getSheet()
        const insertSheetRule = sheet.insertRule.bind(sheet)

        // A value with } closes the rule early, so the browser rejects it
        jest.spyOn(sheet, 'insertRule').mockImplementation((rule, index) => {
            if (rule.includes('}body{')) {
                throw new SyntaxError('unexpected content after the rule')
            }

            return insertSheetRule(rule, index)
        })
        state.addTheme('premium', { colors: { background: 'red}body{display:none' } })

        expect(describeSheet()).toEqual([theme])

        getTag().textContent = '.foreign{color:blue}'
        add(state, 'hash', { color: 'red' })

        expect(describeSheet()).toEqual(['.foreign{color: blue;}', theme, '@media all{.hash{color: red;}}'])
    })

    it('keeps the rules of another runtime sharing the tag', () => {
        const host = createState()

        add(host, 'host', { color: 'red' })

        const widget = createState()

        add(widget, 'widget', { color: 'blue' })
        widget.remove('widget')
        widget.reset()
        add(host, 'later', { color: 'green' })

        expect(document.querySelectorAll('#unistyles-web')).toHaveLength(1)
        expect(describeSheet()).toEqual(['@media all{.host{color: red;}.later{color: green;}}'])
    })

    it('brings its rules back when the tag text is rewritten', () => {
        const state = createState()

        add(state, 'first', { color: 'red' })
        getTag().textContent = '.foreign{color:blue}'
        add(state, 'second', { color: 'green' })

        expect(describeSheet()).toEqual([
            '.foreign{color: blue;}',
            '@media all{.first{color: red;}.second{color: green;}}',
        ])
    })

    it('brings its rules back when the tag text is rewritten and a change syncs no class', () => {
        const state = createState()

        add(state, 'first', { color: 'red' })
        getTag().textContent = '.foreign{color:blue}'
        state.remove('unknown')

        expect(describeSheet()).toEqual(['.foreign{color: blue;}', '@media all{.first{color: red;}}'])

        getTag().textContent = '.foreign{color:blue}'
        add(state, 'empty', {})

        expect(describeSheet()).toEqual(['.foreign{color: blue;}', '@media all{.first{color: red;}}'])
    })

    it('refreshes the sheet only for a change that syncs no class', () => {
        const state = createState()
        const refresh = jest.spyOn(state['sheet'], 'refresh')

        add(state, 'hash', { color: 'red' })
        add(state, 'hash', { color: 'green' })
        state.remove('hash')

        expect(refresh).not.toHaveBeenCalled()

        state.remove('hash')
        add(state, 'empty', {})

        expect(refresh).toHaveBeenCalledTimes(2)
    })

    it('keeps server styles until the first style change and replaces them with the same styles', () => {
        document.head.innerHTML = '<style id="unistyles-web">.hash{color:red;}</style>'

        const state = createState()

        state.addTheme('premium', { colors: { background: '#ff9ff3' } })

        expect(getTag().textContent).toBe('.hash{color:red;}')

        state.hydrate({ mainState: [['', [['hash', [['color', 'red']]]]]], mqState: [], config: {} as never })

        expect(getTag().textContent).toBe('')
        expect(describeSheet()).toEqual([
            ':root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: #ff9ff3;}',
            '@media all{.hash{color: red;}}',
        ])
    })

    it("doesn't clear the tag again once another runtime replaced the server styles", () => {
        document.head.innerHTML = '<style id="unistyles-web">.hash{color:red;}</style>'

        const host = createState()
        const widget = createState()

        add(host, 'host', { color: 'red' })

        const setTextContent = jest.spyOn(getTag(), 'textContent', 'set')

        add(widget, 'widget', { color: 'blue' })

        expect(setTextContent).not.toHaveBeenCalled()
        expect(describeSheet()).toEqual(['@media all{.host{color: red;}}', '@media all{.widget{color: blue;}}'])
    })

    it("doesn't duplicate a theme added before the first style change once another runtime replaced the server styles", () => {
        document.head.innerHTML = '<style id="unistyles-web">.hash{color:red;}</style>'

        const host = createState()
        const widget = createState()
        const theme = (background: string) =>
            `:root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: ${background};}`

        add(host, 'host', { color: 'red' })
        widget.addTheme('premium', { colors: { background: '#ff9ff3' } })
        add(widget, 'widget', { color: 'blue' })
        widget.addTheme('premium', { colors: { background: '#000000' } })

        expect(describeSheet()).toEqual([
            '@media all{.host{color: red;}}',
            '@media all{.widget{color: blue;}}',
            theme('#000000'),
        ])
    })

    it('applies a theme update on top of the server styles until hydration', () => {
        document.head.innerHTML = '<style id="unistyles-web">.hash{color:red;}</style>'

        const state = createState()
        const theme = (background: string) =>
            `:root.premium,:root.premium [data-unistyles-reset],[data-unistyles-theme="premium"]{--colors-background: ${background};}`

        state.addTheme('premium', { colors: { background: '#ff9ff3' } })
        state.addTheme('premium', { colors: { background: '#000000' } })

        expect(getTag().textContent).toBe('.hash{color:red;}')
        expect(describeSheet()).toEqual(['.hash{color: red;}', theme('#000000')])

        state.hydrate({ mainState: [['', [['hash', [['color', 'red']]]]]], mqState: [], config: {} as never })

        expect(getTag().textContent).toBe('')
        expect(describeSheet()).toEqual([theme('#000000'), '@media all{.hash{color: red;}}'])
    })

    it('hydrates media query styles sent apart into the same groups', () => {
        const state = createState()

        state.hydrate({
            mainState: [['', [['hash', [['color', 'red']]]]]],
            mqState: [['@media (min-width: 768px)', [['hash', [['color', 'blue']]]]]],
            config: {} as never,
        })

        expect(describeSheet()).toEqual([
            '@media all{.hash{color: red;}}',
            '@media (min-width: 768px){.hash{color: blue;}}',
        ])
    })

    it('hydrates the same server state only once', () => {
        const state = createState()
        // useServerUnistyles hydrates with the same window.__UNISTYLES_STATE__ on every render
        const serverState: Parameters<CSSState['hydrate']>[0] = {
            mainState: [
                [
                    '',
                    [
                        ['hash', [['color', 'red']]],
                        ['removed', [['color', 'black']]],
                    ],
                ],
            ],
            mqState: [],
            config: {} as never,
        }

        state.hydrate(serverState)
        add(state, 'hash', { color: 'green' })
        state.remove('removed')
        state.hydrate(serverState)

        expect(describeSheet()).toEqual(['@media all{.hash{color: green;}}'])
        expect(state.getStyles()).toBe('.hash{color:green;}')
    })

    it('takes over the server styles on its own when nothing hydrates them', () => {
        // e.g. Expo Router's +html, which renders useServerUnistyles only on the server
        document.head.innerHTML =
            '<style id="unistyles-web">.hash{color:red;}</style><script id="unistyles-script"></script>'

        const serverState: Parameters<CSSState['hydrate']>[0] = {
            mainState: [['', [['hash', [['color', 'red']]]]]],
            mqState: [],
            config: {} as never,
        }

        window.__UNISTYLES_STATE__ = serverState

        try {
            const state = createState()

            expect(getTag().textContent).toBe('')
            expect(describeSheet()).toEqual(['@media all{.hash{color: red;}}'])
            expect(document.getElementById('unistyles-script')).toBeNull()

            // useServerUnistyles hydrating the same state later and another runtime sharing the tag change nothing
            state.hydrate(serverState)
            createState()

            expect(describeSheet()).toEqual(['@media all{.hash{color: red;}}'])
        } finally {
            Reflect.deleteProperty(window, '__UNISTYLES_STATE__')
        }
    })

    it('skips a rule the browser rejects and applies the rest', () => {
        const state = createState()

        add(state, 'first', { color: 'red' })
        jest.spyOn(getGroup(0), 'insertRule').mockImplementationOnce(() => {
            throw new SyntaxError('unsupported selector')
        })
        add(state, 'rejected', { color: 'blue' })
        add(state, 'last', { color: 'green' })
        state.remove('first')

        expect(describeSheet()).toEqual(['@media all{.last{color: green;}}'])
        expect(state.getStyles()).toBe('.rejected{color:blue;}.last{color:green;}')
    })

    it("doesn't insert a rejected rule again until its style is removed", () => {
        const state = createState()

        add(state, 'other', { color: 'black' })

        const group = getGroup(0)
        const insertGroupRule = group.insertRule.bind(group)
        const insertRule = jest.spyOn(group, 'insertRule').mockImplementation((rule, index) => {
            if (rule.startsWith('.hash::incorrect-pseudo')) {
                throw new SyntaxError('unsupported selector')
            }

            return insertGroupRule(rule, index)
        })
        const getRejectedInserts = () =>
            insertRule.mock.calls.filter(([rule]) => rule.startsWith('.hash::incorrect-pseudo')).length
        // Hydration takes class names as they come, and each call sends a new server state
        const hydrate = () =>
            state.hydrate({
                mainState: [
                    [
                        '',
                        [
                            ['hash', [['color', 'red']]],
                            ['hash::incorrect-pseudo', [['display', 'none']]],
                        ],
                    ],
                ],
                mqState: [],
                config: {} as never,
            })

        hydrate()
        hydrate()

        expect(getRejectedInserts()).toBe(1)

        state.remove('hash')
        hydrate()

        expect(getRejectedInserts()).toBe(2)
        expect(describeSheet()).toEqual(['@media all{.other{color: black;}.hash{color: red;}}'])
    })

    it('inserts a rejected rule once its declarations change', () => {
        const state = createState()

        add(state, 'other', { color: 'black' })

        const group = getGroup(0)
        const insertGroupRule = group.insertRule.bind(group)

        // A value with } closes the rule early, so the browser rejects it whatever the selector
        jest.spyOn(group, 'insertRule').mockImplementation((rule, index) => {
            if (rule.includes('}body{')) {
                throw new SyntaxError('unexpected content after the rule')
            }

            return insertGroupRule(rule, index)
        })
        add(state, 'hash', { color: 'red}body{display:none' })
        add(state, 'hash', { color: 'green' })

        expect(describeSheet()).toEqual(['@media all{.other{color: black;}.hash{color: green;}}'])
    })
})

describe('Web CSS forChild selector', () => {
    const REACH_THROUGH =
        '_child > :where([style^="display:contents"],[style^="display: contents"],[style*=";display:contents"],[style*="; display: contents"],.unistyles-contents):where(:not([class^="unistyles_"][class$="_child"])) > :where(:only-child)'

    it('keeps the selector of a style that is not for a child', () => {
        expect(getSelector('hash')).toBe('.hash')
        expect(getSelector('hash:hover')).toBe('.hash:hover')
        expect(getSelector(':where(.hash)>*')).toBe(':where(.hash)>*')
    })

    it('also reaches the only child of a display: contents first child', () => {
        expect(getSelector('hash_child > *')).toBe(`.hash_child > *,.hash${REACH_THROUGH}`)
    })

    it('reaches through for pseudo-classes and the pointerEvents children rule', () => {
        expect(getSelector('hash_child > *:hover')).toBe(`.hash_child > *:hover,.hash${REACH_THROUGH}:hover`)
        expect(getSelector('hash_child > *::before')).toBe(`.hash_child > *::before,.hash${REACH_THROUGH}::before`)
        expect(getSelector(':where(.hash_child > *)>*')).toBe(
            `:where(.hash_child > *)>*,:where(.hash${REACH_THROUGH})>*`,
        )
    })

    it('keeps the specificity of the first child selector', () => {
        // .hash_child is the only class or pseudo-class outside :where(), like in .hash_child > *
        const reachThrough = getSelector('hash_child > *').split(',.hash_child')[1] as string

        expect(reachThrough.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '')).toBe(' >  > ')
    })
})
