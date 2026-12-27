// The bundler plugin: what it makes of a module, and that the app it makes renders the same.
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { RolldownMagicString, type RolldownLog, build } from 'rolldown'
import { parseAst } from 'rolldown/parseAst'

import unistylesBundlerPlugin from '../bundler'
import { type Node, transformModule } from '../bundler/transform'
import { StyleSheet, UnistylesRuntime } from '../index'
import { type FakeView, nativeStats } from './react/fake-renderer'
import { findAll, mountApp, resetAll, settle } from './react/util'

const OPTIONS = { rootModule: '/unistyles/root.ts', compiledModule: '/unistyles/compiled.ts', inline: true }

// what the plugin does with the RolldownMagicString Rolldown passes to it
const transform = (code: string, options = OPTIONS) =>
    transformModule(code, new RolldownMagicString(code), parseAst(code, { lang: 'tsx' }) as unknown as Node, options)

const compile = (code: string, options = OPTIONS) => transform(code, options)?.toString()

// the output must parse, and is returned without the import the plugin adds
const body = (code: string) => {
    const output = compile(code)

    if (output === undefined) {
        return undefined
    }

    expect(() => parseAst(output, { lang: 'tsx' })).not.toThrow()

    return output.replace(/^import \{ useUnistylesCompiledScope[^\n]*\n/m, '')
}

// whitespace the plugin leaves where it removed props doesn't matter
const squash = (code: string | undefined) => code?.replace(/\s+/g, ' ')

// the plugin in the build of an app
const appPlugin = () => unistylesBundlerPlugin(undefined) as NonNullable<ReturnType<typeof unistylesBundlerPlugin>>

const IMPORTS = `import { View, Text, Image } from 'unistyles'\n`

describe('registerApp and renderRoot', () => {
    it('come from Unistyles, and the rest of the import from NitroUI', () => {
        const output = compile(
            `import { registerApp, Application, type ViewController, renderRoot as render } from 'nitro-ui-renderer'\nregisterApp(App)`,
        )

        expect(output).toBe(
            `import { registerApp as registerApp, renderRoot as render } from "/unistyles/root.ts"; import { Application, type ViewController } from 'nitro-ui-renderer';\nregisterApp(App)`,
        )
    })

    it('leave a module that does not import them as it is', () => {
        expect(compile(`import { View } from 'nitro-ui-renderer'\nexport const A = () => <View />`)).toBeUndefined()
    })
})

describe('the build of a widget', () => {
    it('is left alone, it has no React and no NitroUI views', () => {
        expect(unistylesBundlerPlugin({ target: 'widget' })).toBeNull()
        expect(unistylesBundlerPlugin({ target: 'app' })).not.toBeNull()
    })
})

describe('the elements a component returns', () => {
    it('become NitroUI views, with one hook for the component', () => {
        const output = body(
            `${IMPORTS}export function Card({ title, onRef }) {\n    'use no memo'\n    return (\n        <View style={styles.card} layout={{ flex: 1 }}>\n            <Image style={styles.image} image={source} ref={onRef} />\n        </View>\n    )\n}`,
        )

        expect(squash(output)).toBe(
            squash(
                `${IMPORTS}export function Card({ title, onRef }) {\n    'use no memo'; const __unistylesScope = useUnistylesScope$();\n    return (\n        <__UnistylesView   uni={__unistylesFrame("View", (styles.card), ({ flex: 1 }), undefined, __unistylesScope)} ref={__unistylesHostRef}>\n            <__UnistylesImage uni={__unistylesFrame("Image", (styles.image), undefined, undefined, __unistylesScope)} image={source} ref={__unistylesRefFor((onRef))} />\n        </__UnistylesView>\n    )\n}`,
            ),
        )
    })

    it('gives a text its children as text, the way JSX reads them', () => {
        const output = body(
            `${IMPORTS}const Label = ({ count }) => (\n    <Text style={styles.label} fontSize={20} numberOfLines={1}>\n        Tom &amp; Jerry:\n        {count} {/* a comment */}\n    </Text>\n)`,
        )

        // the typography prop moved to the frame
        expect(output).not.toContain('fontSize={20}')
        expect(output).toContain(
            `uni={__unistylesFrame("Text", (styles.label), undefined, __unistylesTypography({ fontSize: (20) }), __unistylesScope)}`,
        )
        expect(output).toContain(`text={["Tom & Jerry:", (count), " "]}`)
        expect(output).toContain('numberOfLines={1}')
        expect(output).not.toContain('</Text>')
        expect(output).toContain('=> { const __unistylesScope = useUnistylesScope$(); return (')
    })

    it('next to its own import of what the plugin adds', () => {
        const output = compile(
            `import { useUnistylesCompiledScope, frameFor } from 'unistyles/compiled'\n${IMPORTS}const A = () => <View />`,
        )

        expect(() => parseAst(output as string, { lang: 'tsx' })).not.toThrow()
    })

    it('in a memo or forwardRef component too', () => {
        const output = body(
            `import { memo, forwardRef as withRef } from 'react'\n${IMPORTS}const Row = memo(withRef((props, ref) => <View ref={ref} />))`,
        )

        expect(output).toContain('<__UnistylesView')
        expect(output).toContain('__unistylesRefFor((ref))')
        expect(body(`import React from 'react'\n${IMPORTS}const Row = React.memo(() => <View />)`)).toContain(
            '<__UnistylesView',
        )
    })

    it("but not in a function given to a memo that is not React's, which may call it at once", () => {
        expect(body(`${IMPORTS}const memo = (fn) => fn()\nconst Card = memo(() => <View />)`)).toBeUndefined()
    })

    it('under fragments and conditions, and in every return', () => {
        const output = body(
            `${IMPORTS}function List({ items, empty }) {\n    if (empty) return <Text>none</Text>\n    return <>{items.length > 0 ? <View /> : null}{empty && <Image />}</>\n}`,
        )

        expect(output?.match(/__Unistyles(View|Text|Image)/g)).toEqual([
            '__UnistylesText',
            '__UnistylesView',
            '__UnistylesImage',
        ])
        expect(output?.match(/useUnistylesScope\$\(\)/g)?.length).toBe(1)
    })
})

describe('the props of a compiled element', () => {
    it('are replaced where the last prop Unistyles takes was, so the others keep their order', () => {
        expect(squash(body(`${IMPORTS}const A = () => <View onPress={a()} style={s.b(1)} id={c()} />`))).toContain(
            '<__UnistylesView onPress={a()} uni={__unistylesFrame("View", (s.b(1)), undefined, undefined, __unistylesScope)} ref={__unistylesHostRef} id={c()} />',
        )
    })

    it('may run in another order when every two that change places give the same in either order', () => {
        expect(
            squash(body(`${IMPORTS}const A = () => <Text fontSize={14} numberOfLines={1} style={s.t(1)}>a</Text>`)),
        ).toContain(
            '<__UnistylesText numberOfLines={1} uni={__unistylesFrame("Text", (s.t(1)), undefined, __unistylesTypography({ fontSize: (14) }), __unistylesScope)} ref={__unistylesHostRef} text={"a"} />',
        )
        expect(
            squash(
                body(`${IMPORTS}const A = () => <Text style={s.t} numberOfLines={2} fontSize={14} ref={r}>a</Text>`),
            ),
        ).toContain(
            '<__UnistylesText numberOfLines={2} uni={__unistylesFrame("Text", (s.t), undefined, __unistylesTypography({ fontSize: (14) }), __unistylesScope)} ref={__unistylesRefFor((r))} text={"a"} />',
        )
    })

    it('go through hostProps when one that changes places could see what another runs', () => {
        // `bump()` can change `size`, and `values.id` can be a getter
        expect(body(`${IMPORTS}const A = () => <Text fontSize={size} style={bump()}>a</Text>`)).toContain(
            '__unistylesHostProps',
        )
        expect(
            body(`${IMPORTS}const A = () => <View style={values.style} testID={values.id} layout={layout} />`),
        ).toContain('__unistylesHostProps')
        // the last one wins, and every one of them runs
        expect(body(`${IMPORTS}const A = () => <View style={s.a} style={s.b} />`)).toContain(
            '{ "style": (s.a), "style": (s.b), }',
        )
    })

    it('keep a key next to a spread as it is, which one wins depends on their order', () => {
        expect(body(`${IMPORTS}const A = (p) => <View {...p} key="k" style={s.a} />`)).toBeUndefined()
    })

    it('spread an expression in parentheses as one value', () => {
        expect(body(`${IMPORTS}const A = () => <View {...(a, b)} style={s.a} />`)).toContain('{ ...(a, b), ')
    })

    it('keep the source map of the expressions they had', () => {
        const code = `${IMPORTS}export const A = ({ title }) => (\n    <Text fontSize={20} style={s.title(1)}>\n        {title.trim()}\n    </Text>\n)`
        const output = transform(code)
        const generated = output?.toString() ?? ''
        const map = output?.generateDecodedMap({ hires: true }).mappings ?? []
        const original = (needle: string) => {
            const lines = generated.split('\n')
            const line = lines.findIndex((text) => text.includes(needle))
            const column = (lines[line] as string).indexOf(needle)
            const segment = map[line]?.find(([generatedColumn]) => generatedColumn === column)
            const [, , sourceLine = -1, sourceColumn = -1] = segment ?? []

            return code.split('\n')[sourceLine]?.slice(sourceColumn, sourceColumn + needle.length)
        }

        expect(original('s.title(1)')).toBe('s.title(1)')
        expect(original('title.trim()')).toBe('title.trim()')
    })
})

describe('the elements a list callback returns', () => {
    it('become NitroUI views, with the scope of the component', () => {
        const output = body(
            `${IMPORTS}const A = ({ items, rows }) => (\n    <View>\n        {items.map((item) => <View key={item.id} style={styles.item} />)}\n        {rows?.flatMap((row) => {\n            if (row.hidden) return []\n            return [<Text key={row.id}>{row.title}</Text>]\n        })}\n        {Array.from({ length: 3 }, (_, index) => <Image key={index} />)}\n    </View>\n)`,
        )

        expect(output?.match(/__Unistyles(View|Text|Image)\b/g)).toEqual([
            '__UnistylesView',
            '__UnistylesView',
            '__UnistylesText',
            '__UnistylesImage',
            '__UnistylesView',
        ])
        expect(output?.match(/useUnistylesScope\$\(\)/g)?.length).toBe(1)
        expect(output).toContain('<__UnistylesView key={item.id}')
    })

    it('but not one given by name, of another method, or under another component', () => {
        expect(body(`${IMPORTS}const A = ({ items }) => <View>{items.map(renderItem)}</View>`)).toContain(
            '{items.map(renderItem)}',
        )
        expect(body(`${IMPORTS}const A = ({ items }) => <>{items.forEach((item) => <View />)}</>`)).toBeUndefined()
        expect(body(`${IMPORTS}const A = ({ items }) => <>{items.map((item) => () => <View />)}</>`)).toBeUndefined()
        expect(
            body(
                `${IMPORTS}const A = ({ items }) => <ScopedTheme name="dark">{items.map(() => <View />)}</ScopedTheme>`,
            ),
        ).toBeUndefined()
        expect(body(`${IMPORTS}const A = ({ items }) => <>{items.map(async () => <View />)}</>`)).toBeUndefined()
    })
})

describe('the elements it leaves to the components', () => {
    it('inside another component, which could change their scope', () => {
        expect(body(`${IMPORTS}const A = () => <ScopedTheme name="dark"><View /></ScopedTheme>`)).toBeUndefined()
        expect(body(`${IMPORTS}const A = () => <Screen><View /></Screen>`)).toBeUndefined()
    })

    it('outside what the component returns', () => {
        expect(
            body(
                `${IMPORTS}const A = ({ items }) => {\n    const header = <View />\n    return <List header={<View />} render={() => <View />}>{items.map((item) => <View key={item} />)}</List>\n}`,
            ),
        ).toBeUndefined()
    })

    it("in a function the module calls as a plain function, where a hook would be its caller's", () => {
        expect(
            body(`${IMPORTS}function Row(item) { return <View /> }\nconst A = ({ items }) => <>{items.map(Row)}</>`),
        ).toBeUndefined()
        expect(body(`${IMPORTS}function Row(item) { return <View /> }\nexport const row = Row(1)`)).toBeUndefined()
        expect(
            body(
                `${IMPORTS}class Screen extends Component { render() { const Header = () => <View />; return Header() } }`,
            ),
        ).toBeUndefined()
        expect(body(`${IMPORTS}export const RENDER_EMPTY = () => <View />`)).toBeUndefined()
    })

    it('outside components, or when the name is not the import', () => {
        expect(body(`${IMPORTS}const render = () => <View />`)).toBeUndefined()
        expect(body(`${IMPORTS}const A = ({ View }) => <View />`)).toBeUndefined()
        expect(body(`import { View } from 'nitro-ui-renderer'\nconst A = () => <View />`)).toBeUndefined()
    })

    it('when inlining is turned off', () => {
        expect(compile(`${IMPORTS}const A = () => <View />`, { ...OPTIONS, inline: false })).toBeUndefined()
    })
})

describe("the elements with props the fast path can't take apart", () => {
    it("go through hostProps, as in Unistyles' own component, so a branch never changes their type", () => {
        const output = body(
            `${IMPORTS}const A = (props) => <View {...props} style={s.a} accessible onLayout={() => go()}><View /></View>`,
        )

        expect(squash(output)).toContain(
            `<__UnistylesView {...__unistylesHostProps("View", { ...(props), "style": (s.a), "accessible": true, "onLayout": (() => go()),}, __unistylesScope)}><__UnistylesView`,
        )
        expect(output).toContain('</__UnistylesView>) }')
    })

    it('give a text with elements or unusual whitespace its children the way JSX reads them', () => {
        expect(squash(body(`${IMPORTS}const A = () => <Text color="red">a <Text>b</Text></Text>`))).toContain(
            `<__UnistylesText {...__unistylesHostProps("Text", { "color": "red", "children": (<>a <Text>b</Text></>).props.children }, __unistylesScope)} />`,
        )
        expect(body(`${IMPORTS}const A = () => <Text>\n\t\ta\tb\n\t</Text>`)).toContain('text={"a\\tb"}')
        expect(body(`${IMPORTS}const A = () => <Text>a&nbsp;</Text>`)).toContain('(<>a&nbsp;</>).props.children')
    })

    it("decode every reference JSX knows, and leave the ones it doesn't as they are", () => {
        expect(body(`${IMPORTS}const A = () => <Text>&copy; &#65;&#x42; &foo; &#xZZ; &#99999999;</Text>`)).toContain(
            'text={"© AB &foo; &#xZZ; &#99999999;"}',
        )
        expect(body(`${IMPORTS}const A = (p) => <View {...p} title="&#0000000000065;" />`)).toContain(
            '"title": (<x value="&#0000000000065;" />).props.value,',
        )
    })

    it('still compile a component inside the text of another', () => {
        const output = body(
            `${IMPORTS}export function A({ items }) { return <Text>{items.map((item) => { const Icon = () => <View />; return item })}</Text> }`,
        )

        expect(output?.match(/useUnistylesScope\$\(\)/g)?.length).toBe(2)
    })
})

describe('the module around them', () => {
    it('gets its import after its directives and hashbang, also without a semicolon', () => {
        expect(compile(`'use no memo'\n${IMPORTS}export const A = () => <View />`)).toStartWith(
            `'use no memo'\nimport { useUnistylesCompiledScope`,
        )
        expect(compile(`#!/usr/bin/env node\n${IMPORTS}export const A = () => <View />`)).toStartWith(
            `#!/usr/bin/env node\nimport { useUnistylesCompiledScope`,
        )
        expect(body(`"use client" // a comment\n${IMPORTS}export const A = () => <View />`)).toBeDefined()
    })

    it('keeps an arrow function whole when a comment before its body has a `=>`', () => {
        expect(body(`${IMPORTS}export const A = (a: () => void) => /* => */ <View />`)).toContain(
            '(a: () => void) => { const __unistylesScope',
        )
        expect(body(`${IMPORTS}export const A = () => // returns =>\n    <View />`)).toContain(
            '() => { const __unistylesScope',
        )
    })

    it('redirects registerApp from a namespace import and from a re-export', () => {
        expect(compile(`import * as NitroUI from 'nitro-ui-renderer'\nNitroUI.registerApp(App)`)).toBe(
            `import * as NitroUI from 'nitro-ui-renderer';\nimport { registerApp as __unistylesRegisterApp, renderRoot as __unistylesRenderRoot } from "/unistyles/root.ts";\n__unistylesRegisterApp(App)`,
        )
        expect(compile(`export { registerApp as register, View } from 'nitro-ui-renderer'`)).toBe(
            `export { registerApp as register } from "/unistyles/root.ts"; export { View } from 'nitro-ui-renderer';`,
        )
        expect(compile(`export * from 'nitro-ui-renderer';`)).toBe(
            `export * from 'nitro-ui-renderer'; export { registerApp, renderRoot } from "/unistyles/root.ts";`,
        )
    })

    it('leaves a name the module exports itself to it, and keeps statements apart', () => {
        const output = compile(
            `export * from 'nitro-ui-renderer'\nexport * from 'nitro-ui-renderer'\nexport const registerApp = custom`,
        ) as string

        expect(output).toBe(
            `export * from 'nitro-ui-renderer';\nexport { renderRoot } from "/unistyles/root.ts";\nexport * from 'nitro-ui-renderer'\nexport const registerApp = custom`,
        )
        expect(() => parseAst(output, { lang: 'tsx' })).not.toThrow()
        expect(
            compile(`export * from 'nitro-ui-renderer'\nexport { registerApp, renderRoot } from './mine'`),
        ).toBeUndefined()
        // a type is gone at runtime: the value still comes from Unistyles
        expect(
            compile(
                `export * from 'nitro-ui-renderer';\nexport type { renderRoot } from './types'\nexport { type registerApp } from './types'`,
            ),
        ).toContain('export { registerApp, renderRoot } from "/unistyles/root.ts";')
    })
})

describe('the plugin', () => {
    const parse = (code: string, { lang }: { lang: string }) => parseAst(code, { lang: lang as 'tsx' })
    const meta = (code: string) => ({ moduleType: 'tsx', magicString: new RolldownMagicString(code) })

    it('skips Unistyles itself and NitroUI', () => {
        const plugin = appPlugin()
        const code = `${IMPORTS}export const A = () => <View />`
        const run = (id: string) => plugin.transform.handler.call({ parse }, code, id, meta(code))

        expect(run(join(import.meta.dir, '..', 'components', 'host.ts'))).toBeNull()
        expect(run('/app/node_modules/nitro-ui-renderer/src/index.ts')).toBeNull()
        expect(run('/app/src/App.tsx')?.code.toString()).toContain('<__UnistylesView')
    })

    it('returns the RolldownMagicString it was given, so Rolldown builds the source map', () => {
        const plugin = appPlugin()
        const code = `${IMPORTS}export const A = () => <View />`
        const given = meta(code)
        const result = plugin.transform.handler.call({ parse }, code, '/app/src/App.tsx', given)

        expect(result?.code).toBe(given.magicString)
        expect(result).not.toHaveProperty('map')
    })

    it("leaves a module it can't parse to the bundler, which reports the error", () => {
        const plugin = appPlugin()
        const code = `${IMPORTS}export const A = () => <View`

        expect(plugin.transform.handler.call({ parse }, code, '/app/A.tsx', meta(code))).toBeNull()
    })

    it('runs in a Rolldown build, which takes its code and source map', async () => {
        const entry = '/app/src/App.tsx'
        const code = `${IMPORTS}export const A = ({ title }) => (\n    <View style={s.card}>\n        <Text>{title}</Text>\n    </View>\n)`
        const logs: Array<RolldownLog> = []
        const { output } = await build({
            input: entry,
            external: (id) => id !== entry,
            plugins: [
                {
                    name: 'entry',
                    resolveId: (id) => (id === entry ? id : null),
                    load: (id) => (id === entry ? { code, moduleType: 'tsx' } : null),
                },
                unistylesBundlerPlugin(undefined),
            ],
            onLog: (_level, log) => {
                logs.push(log)
            },
            output: { sourcemap: true },
            write: false,
        })
        const [chunk] = output

        // Rolldown compiled the JSX the plugin wrote, with the names compiled.ts exports
        expect(chunk.code).toContain('jsx(VIEW_TYPE, {\n\t\tuni: frameFor("View", s.card')
        expect(chunk.code).toContain('jsx(TEXT_TYPE, {')
        expect(chunk.map?.sourcesContent).toEqual([code])
        expect(logs.map((log) => log.code)).not.toContain('SOURCEMAP_BROKEN')
    })
})

// The same screen, compiled and not, rendered in NitroUI's real host code.
describe('a compiled app', () => {
    const directory = join(import.meta.dir, '.compiled')
    const source = `import { createElement } from 'react'
import { Image, StyleSheet, Text, UnistylesRuntime, View } from 'unistyles'

const styles = StyleSheet.create((theme) => ({
    card: { padding: theme.gap, background: theme.bg },
    label: { color: theme.fg, fontSize: 12 },
    image: { width: 20, height: 20, tintColor: theme.fg },
}))

export const counts = { renders: 0 }

export function Screen({ count }) {
    counts.renders++

    return (
        <View style={styles.card}>
            <Text style={styles.label} fontSize={14}>
                Count: {count}
            </Text>
            <Image style={styles.image} image={undefined} />
            {[1, 2].map((item) => (
                <View key={item} style={styles.card} />
            ))}
        </View>
    )
}
`
    const load = async (name: string, code: string) => {
        mkdirSync(directory, { recursive: true })
        writeFileSync(join(directory, `${name}.tsx`), code)

        return import(join(directory, `${name}.tsx`))
    }
    const render = async (module: { Screen: (props: object) => unknown; counts: { renders: number } }) => {
        resetAll()
        StyleSheet.configure({
            themes: {
                light: { bg: '#ffffff', fg: '#000000', gap: 8 },
                dark: { bg: '#000000', fg: '#ffffff', gap: 12 },
            },
            settings: { initialTheme: 'light' },
        } as never)

        const controller = await mountApp(h(module.Screen as never, { count: 3 }))
        const snapshot = () =>
            findAll(controller.view).map((view: FakeView) => ({
                type: view.type,
                state: { ...view.state },
                layout: view.layoutValues,
            }))
        const before = snapshot()
        const calls = nativeStats.calls

        UnistylesRuntime.setTheme('dark' as never)
        await settle()

        return { before, after: snapshot(), themeCalls: nativeStats.calls - calls, renders: module.counts.renders }
    }

    beforeEach(() => resetAll())

    afterAll(() => rmSync(directory, { recursive: true, force: true }))

    it('renders and updates the same views as the components', async () => {
        const compiled = transform(source, {
            ...OPTIONS,
            compiledModule: join(import.meta.dir, '..', 'compiled.ts'),
        })?.toString()

        expect(compiled).toContain('__UnistylesText')
        // the card and the two in the list
        expect(compiled?.match(/<__UnistylesView/g)?.length).toBe(2)

        const plain = await render(await load('plain', source))
        const fast = await render(await load('compiled', compiled as string))

        expect(fast.before).toEqual(plain.before)
        expect(fast.after).toEqual(plain.after)
        expect(fast.themeCalls).toBe(plain.themeCalls)
        expect(fast.renders).toBe(1)
        expect(plain.before.find((view) => view.type === 'Text')?.state.text).toBe('Count: 3')
    })

    it("renders props it can't take apart the same, and keeps the views when a branch flips", async () => {
        const branches = `import { createElement } from 'react'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'unistyles'

const styles = StyleSheet.create((theme) => ({
    card: { padding: theme.gap, background: theme.bg },
    label: { color: theme.fg },
}))

export const controls = { flip: () => {} }

export function Screen() {
    const [spread, setSpread] = useState(false)
    const extra = { accessibilityLabel: 'extra', style: styles.label }

    controls.flip = () => setSpread((value) => !value)

    return (
        <View style={styles.card}>
            {spread ? <View {...extra} style={styles.card} /> : <View style={styles.card} />}
            <Text {...extra} fontSize={14} title="&#0000000000065;">
                Tom	&amp;&nbsp;Jerry <Text style={styles.label}>nested</Text>
            </Text>
        </View>
    )
}
`
        const compiled = transform(branches, {
            ...OPTIONS,
            compiledModule: join(import.meta.dir, '..', 'compiled.ts'),
        })?.toString() as string

        expect(compiled).toContain('__unistylesHostProps("View"')
        expect(compiled).toContain('__unistylesHostProps("Text"')

        const mount = async (name: string, code: string) => {
            const module = await load(name, code)

            resetAll()
            StyleSheet.configure({
                themes: { light: { bg: '#ffffff', fg: '#000000', gap: 8 } },
                settings: { initialTheme: 'light' },
            } as never)

            const controller = await mountApp(h(module.Screen as never))
            const views = () => findAll(controller.view)
            const snapshot = () =>
                views().map((view: FakeView) => ({
                    type: view.type,
                    state: { ...view.state },
                    layout: view.layoutValues,
                }))
            const before = snapshot()
            const flipped = views()[1]

            module.controls.flip()
            await settle()

            return { before, after: snapshot(), kept: views()[1] === flipped }
        }

        const plain = await mount('branches-plain', branches)
        const fast = await mount('branches-compiled', compiled)

        expect(fast.before).toEqual(plain.before)
        expect(fast.after).toEqual(plain.after)
        expect(plain.kept).toBe(true)
        expect(fast.kept).toBe(true)
    })
})
