import type { RolldownMagicString } from 'rolldown'

import { realpathSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { type Node, transformModule } from './transform'

/**
 * The bundler plugin of Unistyles for NitroUI. List it in app.json:
 *
 * ```json
 * { "bundler": { "plugins": ["unistyles/bundler"] } }
 * ```
 *
 * Or with options: `["unistyles/bundler", { "inline": false }]`.
 *
 * - `registerApp` and `renderRoot` from `nitro-ui-renderer` become Unistyles' own, which add what
 *   Unistyles needs to each root.
 * - `<View>`, `<Text>` and `<Image>` from `unistyles` become NitroUI views in the components that render
 *   them, so they cost what NitroUI's own views cost. `inline: false` turns this off.
 */
export type UnistylesBundlerOptions = {
    /** Compiles View, Text and Image to NitroUI views where that can't change what they do. Defaults to true. */
    inline?: boolean
}

// The parts of NitroUI's bundler (a Rolldown plugin) this uses. Rolldown is only a type here: the plugin edits the
// RolldownMagicString Rolldown passes in `meta`, so it never loads a copy of Rolldown of its own. Rolldown takes a
// returned RolldownMagicString only if it is an instance of its own class, and then builds the source map itself.
type TransformContext = { parse(code: string, options: { lang: string }): unknown }

type TransformMeta = { moduleType?: string; magicString?: RolldownMagicString }

const LANGS = new Set(['js', 'jsx', 'ts', 'tsx'])

const SRC = dirname(dirname(realpathSync(fileURLToPath(import.meta.url))))

const ROOT_MODULE = join(SRC, 'components', 'root.ts')

const COMPILED_MODULE = join(SRC, 'compiled.ts')

// Unistyles and NitroUI themselves are left as they are; `\0` marks a virtual module.
const isSkipped = (id: string) =>
    id.startsWith('\0') || id.startsWith(SRC + sep) || id.includes(`${sep}nitro-ui-renderer${sep}`)

// what this uses of the context NitroUI passes to a plugin
type PluginContext = { target?: string }

export default function unistylesBundlerPlugin(context: PluginContext | undefined, options?: UnistylesBundlerOptions) {
    // the plugins of an app also run for its home screen widgets, which have no React and no NitroUI views
    if (context?.target === 'widget') {
        return null
    }

    const inline = options?.inline !== false

    return {
        name: 'unistyles',
        transform: {
            filter: { code: /nitro-ui-renderer|unistyles/ },
            handler(this: TransformContext, code: string, id: string, meta?: TransformMeta) {
                const lang = meta?.moduleType

                if (lang === undefined || !LANGS.has(lang) || isSkipped(id)) {
                    return null
                }

                const magicString = meta?.magicString

                if (magicString === undefined) {
                    throw new Error(
                        'unistyles/bundler needs the RolldownMagicString Rolldown passes to transform hooks. Run it in NitroUI 0.8 or newer.',
                    )
                }

                let program: Node

                try {
                    program = this.parse(code, { lang }) as Node
                } catch {
                    // the bundler parses it again and reports the error, in the module it belongs to
                    return null
                }

                const output = transformModule(code, magicString, program, {
                    rootModule: ROOT_MODULE,
                    compiledModule: COMPILED_MODULE,
                    inline,
                })

                return output === undefined ? null : { code: output }
            },
        },
    }
}
