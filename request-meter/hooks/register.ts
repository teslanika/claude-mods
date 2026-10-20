import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, TurnUsage } from 'claude-code'

export type Tokens = { input: number; cacheRead: number; cacheWrite: number; output: number }
// What the tools handed over: `opened` is the tool's own output, `seen` the part the model read
// back. They differ when core spills a large result to disk, which is exactly the case where
// token counts stop describing how much a store made the session open.
export type Opened = { calls: number; opened: number; seen: number; byTool: Record<string, number> }

const ZERO: Tokens = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
const NONE: Opened = { calls: 0, opened: 0, seen: 0, byTool: {} }

const n = atom({ plugin: 'request-meter', key: 'n' } as const, 0)
const prompt = atom({ plugin: 'request-meter', key: 'prompt' } as const, '')
// Subagent turns finish inside the request that spawned them; their cost is added to it.
const agents = atom({ plugin: 'request-meter', key: 'agents' } as const, ZERO)
const tools = atom({ plugin: 'request-meter', key: 'tools' } as const, NONE)
const totals = atom({ plugin: 'request-meter', key: 'totals' } as const, { ...ZERO, seconds: 0 })
const toolTotals = atom({ plugin: 'request-meter', key: 'toolTotals' } as const, NONE)

export const tokensOf = (usage: TurnUsage | undefined): Tokens =>
  usage
    ? {
        input: usage.input_tokens,
        cacheRead: usage.cache_read_input_tokens,
        cacheWrite: usage.cache_creation_input_tokens,
        output: usage.output_tokens,
      }
    : ZERO

export const add = (a: Tokens, b: Tokens): Tokens => ({
  input: a.input + b.input,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  output: a.output + b.output,
})

export const addOpened = (a: Opened, b: Opened): Opened => {
  const byTool = { ...a.byTool }
  for (const [name, count] of Object.entries(b.byTool)) byTool[name] = (byTool[name] ?? 0) + count

  return { calls: a.calls + b.calls, opened: a.opened + b.opened, seen: a.seen + b.seen, byTool }
}

// Every string in a tool's own record, so a Bash `stdout` counts whole even where the model
// reads a truncated copy. Depth is capped: a record is shallow, a cycle is not worth the walk.
export const chars = (value: unknown, depth = 0): number => {
  if (typeof value === 'string') return value.length
  if (value === null || typeof value !== 'object' || depth >= 6) return 0

  return Object.values(value as Record<string, unknown>).reduce<number>(
    (sum, each) => sum + chars(each, depth + 1),
    0,
  )
}

export const k = (count: number): string =>
  count < 1000
    ? `${count}`
    : count < 1_000_000
      ? `${(count / 1000).toFixed(count < 10_000 ? 1 : 0)}K`
      : `${(count / 1_000_000).toFixed(1)}M`

export const duration = (seconds: number): string =>
  seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m${seconds % 60}s`

export const formatTools = (t: Opened): string =>
  t.calls === 0 ? '0 tools' : `${t.calls} tools / ${k(t.opened)} chars`

export const formatRequest = (
  index: number,
  seconds: number,
  t: Tokens,
  model: string,
  opened: Opened = NONE,
): string =>
  `#${index} · ${duration(seconds)} · ${formatTools(opened)} · in ${k(t.input)} · cache ${k(t.cacheRead)} read / ${k(t.cacheWrite)} write · out ${k(t.output)}` +
  (model ? ` · ${model.replace(/^claude-/, '')}` : '')

export const formatTotals = (
  count: number,
  t: Tokens & { seconds: number },
  opened: Opened = NONE,
): string =>
  `${count} requests · ${duration(t.seconds)} · ${formatTools(opened)} · in ${k(t.input)} · cache ${k(t.cacheRead)} read / ${k(t.cacheWrite)} write · out ${k(t.output)}`

const logPath = async ($: EngineInterface) => {
  const home = (await $.env.get('HOME')) ?? '.'
  const day = new Date(await $.clock.now()).toISOString().slice(0, 10)
  const session = (await $.session.id()).slice(0, 8)

  return `${home}/.claude/request-meter/${day}-${session}.jsonl`
}

const appendLog = async ($: EngineInterface, row: Record<string, unknown>) => {
  const path = await logPath($)
  const before = await $.fs.read(path).catch(() => '')
  await $.fs.write(path, `${before}${JSON.stringify(row)}\n`)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'meter',
      description: 'Request meter: totals for this session and where the log is',
    })

    return next(e)
  })

  on('command.run', { command: 'meter' }, async $ => {
    const count = await read($, n)
    const sum = await read($, totals)
    const opened = await read($, toolTotals)
    const byTool = Object.entries(opened.byTool)
      .sort((a, b) => b[1] - a[1])
      .map(([name, calls]) => `${name} ${calls}`)
      .join(', ')

    return {
      text:
        `${formatTotals(count, sum, opened)}\n` +
        (byTool === '' ? '' : `Tools: ${byTool}\n`) +
        `Log: ${await logPath($)}`,
    }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.command === undefined) {
      await update($, prompt, () => e.text.replace(/\s+/g, ' ').slice(0, 120))
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    // A subagent's own tools raise `tool.call` and are counted there, so the Agent call's
    // result (its report) would be the same text a second time.
    if (e.tool === 'Agent') return result

    const seen = result.text?.length ?? 0
    const own = chars(result.result)
    await update($, tools, sum =>
      addOpened(sum, {
        calls: 1,
        opened: Math.max(own, seen),
        seen,
        byTool: { [e.tool]: 1 },
      }),
    ).catch(() => undefined)

    return result
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const own = tokensOf(e.usage)

    if (e.agentId !== undefined) {
      await update($, agents, sum => add(sum, own))

      return next(e)
    }

    const fromAgents = await read($, agents)
    const used = add(own, fromAgents)
    const opened = await read($, tools)
    const seconds = Math.round(e.durationMs / 1000)
    const model = e.usage?.model ?? ''
    await update($, agents, () => ZERO)
    await update($, tools, () => NONE)
    await update($, n, count => count + 1)
    await update($, totals, sum => ({ ...add(sum, used), seconds: sum.seconds + seconds }))
    await update($, toolTotals, sum => addOpened(sum, opened))
    const index = await read($, n)

    $.ui.status(formatRequest(index, seconds, used, model, opened))
    await appendLog($, {
      n: index,
      at: new Date(await $.clock.now()).toISOString(),
      prompt: await read($, prompt),
      seconds,
      ...used,
      agents: fromAgents,
      ...opened,
      model,
      reason: e.reason,
    }).catch(() => $.ui.toast('request-meter: could not write the log'))

    return next(e)
  })
}
