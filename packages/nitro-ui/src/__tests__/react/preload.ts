// Loaded before every test file (see bunfig.toml).
//
// The hooks, the components and host/nitro.ts import `nitro-ui-renderer`, which needs NitroUI's native
// runtime. Here it is replaced with NitroUI's own JavaScript (its React host config and its prop
// setters, read from node_modules) running over fake native views and a fake layout engine.
// So these tests exercise real React and the real NitroUI diffing, without a device.
import { mock } from 'bun:test'

import * as fakeViews from './fake-views'

const scope = globalThis as any

scope.__DEV__ = true
// installed by NitroUI's runtime: it hands uncaught errors to the native side
scope.reportError = () => {}

export const layoutStats = { writes: 0, solves: 0, applies: 0 }

const NULL_NODE = { isNull: true }
const nodes = new Map<number, { children: Array<unknown>; values: Record<string, unknown> }>()
let nextPointer = 1

scope.__newLayoutNode = () => {
    const pointer = nextPointer++

    nodes.set(pointer, { children: [], values: {} })

    return pointer
}

const structure: Record<string, (...args: Array<any>) => unknown> = {
    NLNodeFromHandle: (pointer: number) => nodes.get(pointer),
    NLNullNode: () => NULL_NODE,
    NLFirstChild: (node) => node.children[0] ?? NULL_NODE,
    NLChildCount: (node) => node.children.length,
    NLAppendChild: (parent, child) => void parent.children.push(child),
    NLInsertBefore: (parent, child, before) => {
        const from = parent.children.indexOf(child)

        if (from >= 0) {
            parent.children.splice(from, 1)
        }

        parent.children.splice(parent.children.indexOf(before), 0, child)
    },
    NLRemoveChild: (parent, child) => {
        const index = parent.children.indexOf(child)

        if (index >= 0) {
            parent.children.splice(index, 1)
        }
    },
    NLSolve: () => void layoutStats.solves++,
    NLApplyLayout: () => void layoutStats.applies++,
    NLSetHidden: () => {},
}

// NitroUI's layout engine: tree edits work, every NLSet* call is recorded on its node.
scope.nitroLayout = new Proxy(
    {},
    {
        get(_, name: string) {
            if (name in structure) {
                return structure[name]
            }

            if (name.startsWith('NLSet')) {
                return (node: { values: Record<string, unknown> }, ...args: Array<unknown>) => {
                    // edge setters (NLSetPadding(node, edge, value, unit)) are stored per edge
                    const edge = typeof args[0] === 'string' && args.length > 1 ? `:${args[0]}` : ''

                    node.values[`${name}${edge}`] = args
                    layoutStats.writes++
                }
            }

            // constants: NLRow, NLPoint, NLLeft, ...
            return name
        },
    },
)

// NitroUI logs every layout pass
const log = console.log

console.log = (...args: Array<unknown>) => {
    if (typeof args[0] === 'string' && args[0].startsWith('Layout ')) {
        return
    }

    log(...args)
}

const factory = () => require('./fake-renderer.ts')

mock.module('nitro-ui-renderer', factory)
mock.module(require.resolve('nitro-ui-renderer'), factory)

// the native classes NitroUI's own View, Text and Image are created with
const views = () => fakeViews

mock.module('nitro-ui-renderer/hybrids', views)

for (const path of ['hybrids', 'specs/Image/ImageView.nitro', 'specs/Image/ImageFactory.nitro']) {
    mock.module(require.resolve(`@nitro/${path}`), views)
}

// NitroUI's renderer reads the platform for its iOS-only behavior. Tests that need that switch it.
export const platform: { OS: 'ios' | 'android' } = { OS: 'android' }

mock.module('nitro-ui-core', () => ({ Platform: platform }))
