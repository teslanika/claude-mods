import { expect, mock, test } from 'claude-code/testing'

import { addOpened, chars, formatRequest, formatTools, k } from './register'

const typed = (text: string) => ({ text, wait: false, origin: { kind: 'composer' as const } })
const METER = {
  command: 'meter',
  args: '',
  origin: { kind: 'composer' as const },
  presentation: { isFullscreen: false, columns: 120 },
}
const usage = (input: number, cacheRead: number, cacheWrite: number, output: number) => ({
  input_tokens: input,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: cacheWrite,
  output_tokens: output,
  model: 'claude-opus-5-5',
})
const turn = (durationMs: number, u: ReturnType<typeof usage>, agentId?: string) => ({
  answer: 'done',
  durationMs,
  isAborted: false,
  turnId: 't',
  reason: 'answer' as const,
  usage: u,
  ...(agentId ? { agentId } : {}),
})
const NONE = { calls: 0, opened: 0, seen: 0, byTool: {} }

test('formats token counts compactly', async () => {
  expect(k(812)).toBe('812')
  expect(k(1234)).toBe('1.2K')
  expect(k(84_321)).toBe('84K')
  expect(k(2_400_000)).toBe('2.4M')
  expect(formatRequest(3, 52, { input: 1200, cacheRead: 84_000, cacheWrite: 3000, output: 2100 }, 'claude-opus-5-5'))
    .toBe('#3 · 52s · 0 tools · in 1.2K · cache 84K read / 3.0K write · out 2.1K · opus-5-5')
})

test('a request that opened nothing says so', async () => {
  expect(formatTools(NONE)).toBe('0 tools')
  expect(formatTools({ calls: 3, opened: 58_779, seen: 26_998, byTool: { Bash: 2, Read: 1 } }))
    .toBe('3 tools / 59K chars')
})

test('counts every string in a tool record, not just the text the model read', async () => {
  expect(chars({ stdout: 'abcde', stderr: '' })).toBe(5)
  expect(chars({ a: { b: ['xx', 'yyy'] }, n: 42, nil: null })).toBe(5)
  expect(chars('plain')).toBe(5)
  expect(chars(undefined)).toBe(0)
  // A cycle must not hang the hook.
  const loop: Record<string, unknown> = { s: 'ab' }
  loop.self = loop
  expect(chars(loop)).toBeGreaterThan(0)
})

test('adds opened counts and merges the per-tool tally', async () => {
  expect(addOpened({ calls: 1, opened: 10, seen: 10, byTool: { Bash: 1 } },
                   { calls: 2, opened: 5, seen: 4, byTool: { Bash: 1, Read: 1 } }))
    .toEqual({ calls: 3, opened: 15, seen: 14, byTool: { Bash: 2, Read: 1 } })
})

test('measures each request, adds subagents to it, logs it', async ($, on) => {
  mock.clock(on, { now: Date.parse('2026-10-15T12:00:00Z') })
  mock.env(on, { HOME: '/Users/sd' })
  const files = new Map<string, string>()
  const lines: Array<string | undefined> = []
  on('session.id', () => ({ value: 'abcdef1234' }))
  on('fs.read', ($, e) => {
    const text = files.get(e.path)
    if (text === undefined) throw new Error('ENOENT')
    return { value: text }
  })
  on('fs.write', ($, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  on('prompt.submit', ($, e) => ({ text: e.text }))
  on('turn.complete', () => ({ text: 'done' }))
  on('command.run', () => ({ text: '' }))
  on('ui.status', ($, e) => {
    lines.push(e.text)
    return { value: undefined }
  })
  // Core answers the call: a full `stdout` record and the shorter text the model reads back.
  on('tool.call', () => ({ result: { stdout: 'x'.repeat(4000), stderr: '' }, text: 'x'.repeat(1500) }))

  await $.prompt.submit(typed('first   request'))
  await $.tool.call({ tool: 'Bash', command: 'cat *.md' })
  await $.tool.call({ tool: 'Read', file_path: '/a.md' })
  await $.turn.complete(turn(4_000, usage(100, 1000, 200, 50), 'agent-1'))
  await $.turn.complete(turn(12_400, usage(900, 9000, 800, 450)))
  expect(lines.at(-1)).toBe('#1 · 12s · 2 tools / 8.0K chars · in 1.0K · cache 10K read / 1.0K write · out 500 · opus-5-5')

  await $.prompt.submit(typed('second'))
  await $.turn.complete(turn(65_000, usage(10, 20, 30, 40)))
  expect(lines.at(-1)).toBe('#2 · 1m5s · 0 tools · in 10 · cache 20 read / 30 write · out 40 · opus-5-5')

  const rows = files.get('/Users/sd/.claude/request-meter/2026-10-15-abcdef12.jsonl')!.trim().split('\n').map(r => JSON.parse(r))
  expect(rows.length).toBe(2)
  expect(rows[0]).toMatchObject({ n: 1, prompt: 'first request', seconds: 12, input: 1000, output: 500 })
  expect(rows[0].agents).toEqual({ input: 100, cacheRead: 1000, cacheWrite: 200, output: 50 })
  expect(rows[0]).toMatchObject({ calls: 2, opened: 8000, seen: 3000, byTool: { Bash: 1, Read: 1 } })
  expect(rows[1]).toMatchObject({ n: 2, prompt: 'second', calls: 0, opened: 0, seen: 0 })

  const summary = await $.command.run(METER)
  expect(summary.text).toContain('2 requests · 1m17s · 2 tools / 8.0K chars · in 1.0K · cache 10K read / 1.0K write · out 540')
  expect(summary.text).toContain('Tools: Bash 1, Read 1')
})
