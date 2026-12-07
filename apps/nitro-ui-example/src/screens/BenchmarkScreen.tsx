import { createContext, useContext, useLayoutEffect, useState } from 'react'
import { Text as NitroText, View as NitroView } from 'nitro-ui-renderer'
import { StyleSheet, Text, UnistylesRuntime, View } from 'unistyles'
import { darkTheme, lightTheme } from '../unistyles'
import { Body, Button, Card, Screen } from '../ui'

// The same rows three ways: NitroUI with fixed values, NitroUI themed through a React context (how an app
// without Unistyles would do it), and Unistyles. The rows opt out of the React Compiler ('use no memo'),
// so every render really renders them in all three variants.

const ROWS = 300 // a View and two Texts each: 900 native views
const RUNS = 20
const DESCRIPTION = 'A row with a title and a description.'

type Variant = 'raw' | 'rawThemed' | 'unistyles'
type BenchState = { variant: Variant | undefined; tick: number; theme: typeof lightTheme }

const RawThemeContext = createContext(lightTheme)

function RawRow({ index }: { index: number; tick: number }) {
  'use no memo'

  return (
    <NitroView layout={{ padding: 16, gap: 4 }} style={{ background: '#ffffff', cornerRadius: 16 }}>
      <NitroText fontSize={17} fontWeight="semibold" color="#1c1c1e">{`Row ${index}`}</NitroText>
      <NitroText fontSize={14} lineHeight={19} color="#6b6b70">
        {DESCRIPTION}
      </NitroText>
    </NitroView>
  )
}

function RawThemedRow({ index }: { index: number; tick: number }) {
  'use no memo'

  const theme = useContext(RawThemeContext)

  return (
    <NitroView layout={{ padding: 16, gap: 4 }} style={{ background: theme.colors.card, cornerRadius: 16 }}>
      <NitroText fontSize={17} fontWeight="semibold" color={theme.colors.text}>{`Row ${index}`}</NitroText>
      <NitroText fontSize={14} lineHeight={19} color={theme.colors.muted}>
        {DESCRIPTION}
      </NitroText>
    </NitroView>
  )
}

function UnistylesRow({ index }: { index: number; tick: number }) {
  'use no memo'

  return (
    <View style={styles.row}>
      <Text style={styles.title}>{`Row ${index}`}</Text>
      <Text style={styles.description}>{DESCRIPTION}</Text>
    </View>
  )
}

const rowByVariant = { raw: RawRow, rawThemed: RawThemedRow, unistyles: UnistylesRow }

let setBench: ((next: (state: BenchState) => BenchState) => void) | undefined
let onCommit: ((at: number) => void) | undefined

function Bench() {
  'use no memo'

  const [state, setState] = useState<BenchState>({ variant: undefined, tick: 0, theme: lightTheme })
  const Row = state.variant === undefined ? undefined : rowByVariant[state.variant]
  const rows = []

  if (Row !== undefined) {
    for (let index = 0; index < ROWS; index++) {
      rows.push(<Row key={index} index={index} tick={state.tick} />)
    }
  }

  useLayoutEffect(() => {
    setBench = setState

    return () => {
      setBench = undefined
    }
  }, [])

  // runs after React has written to the views and NitroUI has laid them out
  useLayoutEffect(() => {
    const done = onCommit

    onCommit = undefined
    done?.(performance.now())
  })

  return (
    <RawThemeContext.Provider value={state.theme}>
      <NitroView layout={{ gap: 8 }}>{rows}</NitroView>
    </RawThemeContext.Provider>
  )
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// From the state update to the end of the commit, layout included.
const timeUpdate = (update: (state: BenchState) => BenchState) =>
  new Promise<number>((resolve) => {
    const start = performance.now()

    onCommit = (end) => resolve(end - start)
    setBench?.(update)
  })

type Samples = Record<string, Array<number>>

const addSample = (samples: Samples, name: string, value: number) => {
  ;(samples[name] ??= []).push(value)
}

const show = (variant: Variant | undefined) => timeUpdate((state) => ({ ...state, variant, tick: 0 }))

async function runOnce(samples: Samples, variant: Variant) {
  await show(undefined)
  await sleep(30)
  addSample(samples, `mount ${variant}`, await show(variant))
  await sleep(30)

  for (let index = 0; index < 3; index++) {
    addSample(samples, `re-render ${variant}`, await timeUpdate((state) => ({ ...state, tick: state.tick + 1 })))
    await sleep(30)
  }

  if (variant === 'rawThemed') {
    for (const theme of [darkTheme, lightTheme]) {
      addSample(samples, `theme ${variant}`, await timeUpdate((state) => ({ ...state, theme })))
      await sleep(30)
    }
  }

  if (variant === 'unistyles') {
    for (const theme of ['dark', 'light'] as const) {
      // colors only: Unistyles writes them to the views without a render, before setTheme returns
      const start = performance.now()

      UnistylesRuntime.setTheme(theme)
      addSample(samples, `theme ${variant}`, performance.now() - start)
      await sleep(30)
    }
  }

  addSample(samples, `unmount ${variant}`, await show(undefined))
  await sleep(30)
}

const percentile = (values: Array<number>, p: number) => {
  const sorted = [...values].sort((a, b) => a - b)

  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] as number
}

async function runBenchmark(): Promise<Array<string>> {
  const variants: Array<Variant> = ['raw', 'rawThemed', 'unistyles']
  const samples: Samples = {}
  const baseline: Array<number> = []
  const adaptive = UnistylesRuntime.hasAdaptiveThemes

  UnistylesRuntime.setAdaptiveThemes(false)
  UnistylesRuntime.setTheme('light')

  // warm-up: the first mount of each variant loads code and fills caches
  for (const variant of variants) {
    await runOnce({}, variant)
  }

  for (let run = 0; run < RUNS; run++) {
    // what an update costs with nothing to render: scheduling and an empty commit
    await show(undefined)
    await sleep(30)
    baseline.push(await timeUpdate((state) => ({ ...state, tick: state.tick + 1 })))

    // a different variant goes first in every run
    for (let index = 0; index < variants.length; index++) {
      await runOnce(samples, variants[(run + index) % variants.length] as Variant)
    }
  }

  UnistylesRuntime.setAdaptiveThemes(adaptive)

  const lines = [`empty update: median ${percentile(baseline, 0.5).toFixed(2)} ms`]

  for (const [name, values] of Object.entries(samples).sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(
      `${name}: median ${percentile(values, 0.5).toFixed(2)} ms, p95 ${percentile(values, 0.95).toFixed(2)} ms (${values.length})`,
    )
  }

  console.log(`[benchmark] ${JSON.stringify({ rows: ROWS, runs: RUNS, results: lines })}`)

  return lines
}

export function BenchmarkScreen() {
  const [status, setStatus] = useState<'idle' | 'running' | Array<string>>('idle')

  const run = () => {
    if (status === 'running') {
      return
    }

    setStatus('running')
    runBenchmark().then(setStatus, (error: unknown) => setStatus([`failed: ${String(error)}`]))
  }

  return (
    <Screen>
      <Card title="Raw NitroUI vs Unistyles">
        <Body>{`${ROWS} rows (${ROWS * 3} views), ${RUNS} runs. Times run from the update to the end of the commit, layout included.`}</Body>
        <Button label={status === 'running' ? 'Running…' : 'Run benchmark'} onTap={run} />
        {Array.isArray(status) ? status.map((line) => <Body key={line}>{line}</Body>) : null}
      </Card>
      <Bench />
    </Screen>
  )
}

const styles = StyleSheet.create((theme) => ({
  row: {
    padding: 16,
    gap: 4,
    background: theme.colors.card,
    cornerRadius: 16,
  },
  title: {
    fontSize: 17,
    fontWeight: 'semibold',
    color: theme.colors.text,
  },
  description: {
    fontSize: 14,
    lineHeight: 19,
    color: theme.colors.muted,
  },
}))
