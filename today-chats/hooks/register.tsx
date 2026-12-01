import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface } from 'claude-code'

import type { Chat, ChatState } from '../types'

// v0.3 (2026-12-01): titles come from the chat's own transcript (the title VS Code
// shows on the tab), states from the session registry plus the transcript tail.
// No model calls: the v0.2 Haiku tags are gone.

const PANE = 'today-chats'
const POLL_MS = 15_000
const STALE_MS = 3 * 60 * 60 * 1000
// A read chat quiet this long, whose last reply asked nothing, is offered for closing.
const QUIET_MS = 2 * 60 * 60 * 1000
const TAIL_BYTES = 262_144
const COLLAPSED_ROWS = 6
// Links in the pane's list point here; the press is caught by the mod and never opened.
const HREF = 'https://today-chats.local/chat/'

// A running session's entry in ~/.claude/sessions/<pid>.json.
type Live = {
  pid: number
  sessionId: string
  cwd: string
  entrypoint?: string
  status?: string
  waitingFor?: string
  startedAt?: number
  statusUpdatedAt?: number
}

// What the tail of a transcript says.
type Peek = {
  title: string
  lastPrompt: string
  cwd: string
  entrypoint: string
  promptAt: number
  answerAt: number
  isQuestion: boolean
  isAsking: boolean
}

type Block = { type?: string; text?: unknown; name?: string }

const chats = atom({ plugin: 'today-chats', key: 'chats' } as const, [], { shape: 'chats-4' })
const selfId = atom({ plugin: 'today-chats', key: 'selfId' } as const, '')
const isExpanded = atom({ plugin: 'today-chats', key: 'isExpanded' } as const, false)
const tab = atom({ plugin: 'today-chats', key: 'tab' } as const, 'today')

// Tools that stop the turn until the person answers.
const ASKING = new Set(['AskUserQuestion', 'ExitPlanMode'])
// The summary a compaction injects is not something the person typed.
const COMPACTION = /^This session is being continued from a previous conversation/

// One icon per state; emoji keep their colour on every surface (native VS Code buttons drop Text colours).
const ICON: Record<ChatState, string> = {
  here: '📍',
  action: '✋',
  question: '❓',
  result: '💬',
  busy: '⏳',
  seen: '✓',
  closed: '💤',
}
// Claude Code deletes transcripts older than cleanupPeriodDays; the Earlier tab lists what is left.
const EARLIER_DAYS = 30

// Every word the pane shows, per language (the `language` option).
const WORDS = {
  en: {
    // The legend under the list names only the icons the list shows right now.
    meaning: {
      here: 'you are here',
      action: 'waiting for you',
      question: 'asks you',
      result: 'unread answer',
      busy: 'working',
      seen: 'read',
      closed: 'closed',
    } as Record<ChatState, string>,
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    month: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    yesterday: 'yesterday',
    hours: 'h',
    minutes: 'min',
    mb: 'MB',
    gb: 'GB',
    chats: (n: number) => `${n} ${n === 1 ? 'chat' : 'chats'}`,
    untitled: 'new chat, no title yet',
    youAreHere: 'You are in this chat',
    opening: (title: string) => `Opening in a new window: ${title}`,
    elsewhere: (title: string) => `This chat is open in another terminal window: ${title}`,
    copied: (id: string) => `Copied: claude --resume ${id}… (paste it in a terminal)`,
    today: 'Today',
    earlier: 'Earlier',
    noEarlier: 'No older chats. Claude Code deletes transcripts after cleanupPeriodDays (30 days by default).',
    noToday: 'No chats today yet.',
    now: 'now',
    memory: (open: string, held: string) => `Open: ${open} · ${held} of memory`,
    canClose: (n: number, freed: string) => ` · 🧹 can close ${n}: frees ~${freed}`,
    stale: '🔴 waiting a long time',
    closable: '🧹 MB = can close, frees this much memory (quiet for 2 h, not waiting for you)',
    more: (n: number) => `▾ ${n} more`,
    less: '▴ collapse',
  },
  ru: {
    meaning: {
      here: 'ты здесь',
      action: 'ждёт тебя',
      question: 'вопрос тебе',
      result: 'ответ не прочитан',
      busy: 'работает',
      seen: 'прочитан',
      closed: 'закрыт',
    } as Record<ChatState, string>,
    weekday: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
    month: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'нояб', 'дек'],
    yesterday: 'вчера',
    hours: 'ч',
    minutes: 'мин',
    mb: 'МБ',
    gb: 'ГБ',
    chats: (n: number) =>
      `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'чат' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'чата' : 'чатов'}`,
    untitled: 'новый чат, ещё без названия',
    youAreHere: 'Ты в этом чате',
    opening: (title: string) => `Открываю в новом окне: ${title}`,
    elsewhere: (title: string) => `Этот чат открыт в другом окне терминала: ${title}`,
    copied: (id: string) => `Скопировано: claude --resume ${id}… (вставь в терминал)`,
    today: 'Сегодня',
    earlier: 'Раньше',
    noEarlier: 'Старых чатов нет. Claude Code удаляет переписку старше cleanupPeriodDays (по умолчанию 30 дней).',
    noToday: 'Сегодня чатов ещё нет.',
    now: 'сейчас',
    memory: (open: string, held: string) => `Открыто ${open} · ${held} памяти`,
    canClose: (n: number, freed: string) => ` · 🧹 можно закрыть ${n}: освободится ~${freed}`,
    stale: '🔴 ждёт давно',
    closable: '🧹 МБ = можно закрыть, освободится столько памяти (2 ч тишины, тебя не ждёт)',
    more: (n: number) => `▾ ещё ${n}`,
    less: '▴ свернуть',
  },
}
// Set from the options when the module loads.
let T = WORDS.en

const baseName = (path: string) => path.split('/').filter(Boolean).pop() ?? path
// A project's short name: the initials of its first two words (knowledge-twin-pm -> KT),
// or the first two letters of a one-word name (studio -> ST).
const shortProject = (name: string) => {
  const words = name.split(/[-_ .]/).filter(Boolean)
  return (words.length >= 2 ? `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}` : name.slice(0, 2)).toUpperCase()
}

// Transcripts live under ~/.claude/projects/<cwd with every non-alphanumeric as ->.
const transcriptOf = (home: string, cwd: string, id: string) =>
  `${home}/.claude/projects/${cwd.replace(/[^A-Za-z0-9]/g, '-')}/${id}.jsonl`

const startOfToday = (now: number) => {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  return day
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const clock = (ms: number) => `${pad2(new Date(ms).getHours())}:${pad2(new Date(ms).getMinutes())}`
const ago = (ms: number) =>
  ms >= 3_600_000 ? `${Math.floor(ms / 3_600_000)} ${T.hours}` : `${Math.max(1, Math.floor(ms / 60_000))} ${T.minutes}`
const size = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} ${T.gb}` : `${mb} ${T.mb}`)
const quoted = (path: string) => `'${path.replace(/'/g, `'\\''`)}'`
const cut = (text: string, room: number) => (text.length <= room ? text : `${text.slice(0, Math.max(1, room - 1))}…`)

const isTyped = (block: Block) =>
  block.type === 'text' &&
  typeof block.text === 'string' &&
  block.text.trim() !== '' &&
  !block.text.trimStart().startsWith('<') &&
  !COMPACTION.test(block.text)

// Reads the transcript from its end until it has the title, the last prompt
// the person typed, the last reply and whether the turn stopped on a dialog.
function peekAt(text: string): Peek {
  const out: Peek = { title: '', lastPrompt: '', cwd: '', entrypoint: '', promptAt: 0, answerAt: 0, isQuestion: false, isAsking: false }
  let custom = ''
  let isTailRead = false
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    if ((out.title || custom) && out.promptAt && out.answerAt && isTailRead && out.cwd && out.entrypoint) break
    const line = lines[i] ?? ''
    if (!line.startsWith('{')) continue
    let entry: Record<string, unknown>
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const type = entry.type
    if (type === 'custom-title' && !custom) custom = String(entry.customTitle ?? entry.title ?? '')
    else if (type === 'ai-title' && !out.title) out.title = String(entry.aiTitle ?? '')
    else if (type === 'last-prompt' && !out.lastPrompt) out.lastPrompt = String(entry.lastPrompt ?? '')
    else if ((type === 'user' || type === 'assistant') && entry.isSidechain !== true) {
      if (!out.cwd && typeof entry.cwd === 'string') out.cwd = entry.cwd
      if (!out.entrypoint && typeof entry.entrypoint === 'string') out.entrypoint = entry.entrypoint
      const content = (entry.message as { content?: unknown } | undefined)?.content
      const blocks: Block[] = Array.isArray(content) ? content : [{ type: 'text', text: String(content ?? '') }]
      if (!isTailRead) {
        isTailRead = true
        out.isAsking = type === 'assistant' && blocks.some(block => block.type === 'tool_use' && ASKING.has(String(block.name)))
      }
      const at = Date.parse(String(entry.timestamp ?? '')) || 0
      if (type === 'assistant' && !out.answerAt) {
        const said = blocks
          .filter(block => block.type === 'text' && typeof block.text === 'string')
          .map(block => String(block.text))
          .join('')
          .trim()
        if (said) {
          out.answerAt = at
          out.isQuestion = /[?？]$/.test(said.replace(/[\s`*_)\]»"]+$/, ''))
        }
      }
      if (type === 'user' && !out.promptAt && entry.isMeta !== true && entry.isCompactSummary !== true && blocks.some(isTyped)) {
        out.promptAt = at
      }
    }
  }
  if (custom) out.title = custom
  return out
}

// Module variables start over on a reload; session.start sets them again.
let home = ''
const peeks = new Map<string, { mtime: number; peek: Peek }>()

const recordsDir = () => `${home}/.claude/today-chats`
const seenFile = () => `${recordsDir()}/seen.json`

async function readJson<T>($: EngineInterface, path: string) {
  try {
    return JSON.parse(await $.fs.read(path)) as T
  } catch {
    return undefined
  }
}

async function peekOf($: EngineInterface, id: string, path: string, mtime: number) {
  const kept = peeks.get(id)
  if (kept && kept.mtime === mtime) return kept.peek
  const tail = await $.process.run(['/usr/bin/tail', '-c', String(TAIL_BYTES), path]).catch(() => undefined)
  const peek = peekAt(tail?.stdout ?? '')
  peeks.set(id, { mtime, peek })
  return peek
}

function stateOf(live: Live | undefined, peek: Peek, seenAt: number, isMine: boolean): ChatState {
  if (isMine) return 'here'
  if (!live) return 'closed'
  if (peek.isAsking || live.status === 'waiting') return 'action'
  if (live.status === 'busy') return 'busy'
  if (peek.answerAt > seenAt) return peek.isQuestion ? 'question' : 'result'
  return 'seen'
}

async function refresh($: EngineInterface) {
  const now = await $.clock.now()
  const today = startOfToday(now)
  const mine = await read($, selfId)

  // Live sessions: the registry, checked against running processes.
  const entries = await $.fs.list(`${home}/.claude/sessions`).catch(() => [])
  const registered: Live[] = []
  for (const entry of entries) {
    if (!entry.name.endsWith('.json')) continue
    const live = await readJson<Live>($, `${home}/.claude/sessions/${entry.name}`)
    if (live?.sessionId) registered.push(live)
  }
  // Running processes, with the memory each one holds (resident size, MB).
  const running = new Map<string, number>()
  if (registered.length > 0) {
    const ps = await $.process
      .run(['/bin/ps', '-o', 'pid=,rss=', '-p', registered.map(one => one.pid).join(',')])
      .catch(() => undefined)
    for (const line of ps?.stdout.split('\n') ?? []) {
      const [pid, rss] = line.trim().split(/\s+/)
      if (pid) running.set(pid, Math.round(Number(rss ?? 0) / 1024))
    }
  }
  const liveById = new Map<string, Live>()
  for (const live of registered) if (running.has(String(live.pid))) liveById.set(live.sessionId, live)

  // Every transcript written in the last EARLIER_DAYS days (today's for the Today tab, the rest for
  // Earlier), plus the live chats, whenever they started.
  const since = new Date(today.getTime() - EARLIER_DAYS * 86_400_000)
  const stamp = `${since.getFullYear()}-${pad2(since.getMonth() + 1)}-${pad2(since.getDate())} 00:00`
  const found = await $.process
    .run(['/usr/bin/find', `${home}/.claude/projects`, '-maxdepth', '2', '-name', '*.jsonl', '-newermt', stamp])
    .catch(() => undefined)
  const paths = new Map<string, string>()
  for (const path of found?.stdout.split('\n') ?? []) {
    if (path.endsWith('.jsonl')) paths.set(baseName(path).replace(/\.jsonl$/, ''), path)
  }
  for (const live of liveById.values()) paths.set(live.sessionId, transcriptOf(home, live.cwd, live.sessionId))

  const seen = (await readJson<Record<string, number>>($, seenFile())) ?? {}
  const list: Chat[] = []
  for (const [id, path] of paths) {
    const live = liveById.get(id)
    const stat = await $.fs.stat(path).catch(() => undefined)
    if (!stat && !live) continue
    const peek = await peekOf($, id, path, stat?.mtimeMs ?? 0)
    const entrypoint = live?.entrypoint ?? peek.entrypoint
    if (entrypoint.startsWith('sdk')) continue // headless jobs, nobody's tab
    if (!live && !peek.promptAt) continue
    const isMine = id === mine
    const seenAt = Math.max(peek.promptAt, seen[id] ?? 0, live?.startedAt ?? 0)
    const state = stateOf(live, peek, seenAt, isMine)
    const cwd = live?.cwd ?? peek.cwd
    const lastActive = Math.max(stat?.mtimeMs ?? 0, live?.statusUpdatedAt ?? 0)
    list.push({
      id,
      title: peek.title || cut(peek.lastPrompt.replace(/\s+/g, ' '), 60) || T.untitled,
      project: baseName(cwd),
      cwd,
      entrypoint: entrypoint || 'cli',
      state,
      waitingFor: live?.status === 'waiting' ? (live.waitingFor ?? '') : '',
      lastActive,
      seenAt,
      isLive: !!live,
      // Red only where the chat holds something for you and you have not been back for a while.
      isStale: (state === 'action' || state === 'question' || state === 'result') && now - seenAt > STALE_MS,
      memoryMb: live ? (running.get(String(live.pid)) ?? 0) : 0,
      // Safe to close: running, not working, not waiting on you, last reply asks nothing, quiet for QUIET_MS.
      // An unread answer counts too: the chat stays in the list and reopens on a click.
      canClose:
        Boolean(live) && (state === 'seen' || state === 'result') && !peek.isQuestion && now - lastActive > QUIET_MS,
    })
  }
  // The chat you are in first, then the one you visited last.
  list.sort((a, b) => Number(b.state === 'here') - Number(a.state === 'here') || b.seenAt - a.seenAt)
  await update($, chats, () => list)
}

async function markSeen($: EngineInterface, id: string) {
  const seen = (await readJson<Record<string, number>>($, seenFile())) ?? {}
  seen[id] = await $.clock.now()
  await $.fs.write(seenFile(), JSON.stringify(seen, null, 2))
}

// Where a click takes you depends on where the chat lives and where you clicked:
// - a chat open in VS Code: its VS Code tab (opening it a second time elsewhere would give two
//   copies writing into one chat);
// - a closed chat clicked in the terminal: a new Ghostty window resuming it;
// - a closed chat clicked in VS Code: a VS Code tab resuming it;
// - a chat open in another terminal window: Ghostty comes forward, the toast names the chat.
async function switchTo($: EngineInterface, chat: Chat, surface: RenderSurface | undefined) {
  if (chat.id === (await read($, selfId))) {
    $.ui.toast(T.youAreHere)
    return
  }
  await markSeen($, chat.id).catch(() => undefined)
  void refresh($)
  const inTerminal = surface === 'terminal'
  const isVsCodeChat = chat.entrypoint === 'claude-vscode'

  if ((chat.isLive && isVsCodeChat) || (!chat.isLive && !inTerminal)) {
    if (await openInVsCode($, chat)) return
  }
  if (!chat.isLive && inTerminal) {
    const opened = await $.process
      .run([
        // An interactive shell reads .zshrc, so `claude` is the build you run, not an older one elsewhere on PATH.
        '/usr/bin/open', '-na', 'Ghostty', '--args',
        '-e', '/bin/zsh', '-ic', `cd ${quoted(chat.cwd)} && exec claude --resume ${chat.id}`,
      ])
      .catch(() => undefined)
    if (opened?.exitCode === 0) {
      $.ui.toast(T.opening(cut(chat.title, 40)))
      return
    }
  }
  if (chat.isLive && !isVsCodeChat) {
    await $.process.run(['/usr/bin/open', '-a', 'Ghostty']).catch(() => undefined)
    $.ui.toast(T.elsewhere(cut(chat.title, 40)))
    return
  }
  const command = `cd ${quoted(chat.cwd)} && claude --resume ${chat.id}`
  const copied = await $.ui.copy({ text: command, surface })
  $.ui.toast(copied.isCopied ? T.copied(chat.id.slice(0, 8)) : command)
}

// VS Code: bring the window that holds the chat's folder forward, then ask the
// Claude Code extension to reveal that chat's tab (it resumes a closed one).
async function openInVsCode($: EngineInterface, chat: Chat) {
  const storage = await readJson<{ windowsState?: { openedWindows?: { folder?: string }[] } }>(
    $,
    `${home}/Library/Application Support/Code/User/globalStorage/storage.json`,
  )
  const folders = (storage?.windowsState?.openedWindows ?? [])
    .map(window => decodeURIComponent((window.folder ?? '').replace(/^file:\/\//, '')))
    .filter(folder => folder && (chat.cwd === folder || chat.cwd.startsWith(`${folder}/`)))
    .sort((a, b) => b.length - a.length)
  if (folders[0]) {
    await $.process.run(['/usr/bin/open', '-b', 'com.microsoft.VSCode', folders[0]]).catch(() => undefined)
    await $.clock.sleep(400)
  }
  const opened = await $.process
    .run(['/usr/bin/open', `vscode://anthropic.claude-code/open?session=${chat.id}`])
    .catch(() => undefined)
  return opened?.exitCode === 0
}

// A chat belongs to Today if it runs now or was touched today; everything else is Earlier.
const isToday = (chat: Chat, now: number) => chat.isLive || chat.lastActive >= startOfToday(now).getTime()

const dayLabel = (ms: number, now: number) => {
  const day = startOfToday(ms).getTime()
  const today = startOfToday(now).getTime()
  if (day === today - 86_400_000) return T.yesterday
  const date = new Date(ms)
  return `${T.weekday[date.getDay()]} ${date.getDate()} ${T.month[date.getMonth()]}`
}

async function showTab($: EngineInterface, name: 'today' | 'earlier') {
  await update($, tab, () => name)
  const rows = name === 'earlier' ? 20 : (await read($, isExpanded)) ? 18 : COLLAPSED_ROWS + 5
  await $.ui.open({ id: PANE, title: 'Chats', rows })
}

async function toggle($: EngineInterface) {
  const next = !(await read($, isExpanded))
  await update($, isExpanded, () => next)
  const count = (await read($, chats)).length
  await $.ui.open({ id: PANE, title: 'Chats', rows: next ? Math.min(24, count + 6) : COLLAPSED_ROWS + 5 })
}

export const register: Register = (on, options) => {
  T = options.language === 'ru' ? WORDS.ru : WORDS.en
  let timer: { cancel: () => void } | undefined

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    home = (await $.env.get('HOME')) ?? ''
    const id = await $.session.id()
    await update($, selfId, () => id)

    await $.command.register({
      name: 'today-chats',
      description: "Show today's chats and switch between them",
    })
    void $.ui.open({ id: PANE, title: 'Chats', rows: (await read($, isExpanded)) ? 18 : COLLAPSED_ROWS + 5 })

    timer?.cancel()
    await refresh($)
    timer = $.clock.every(POLL_MS, () => void refresh($))

    return started
  })

  on('command.run', { command: 'today-chats' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Chats', rows: COLLAPSED_ROWS + 5 })
    await refresh($)

    return { text: "Today's chats pane opened." }
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) void refresh($)

    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Markdown } = $.ui.resolve(e)
    const all = await read($, chats)
    const isOpen = await read($, isExpanded)
    const current = (await read($, tab)) === 'earlier' ? 'earlier' : 'today'
    const now = Date.now()
    const todays = all.filter(chat => isToday(chat, now))
    const earlier = all.filter(chat => !isToday(chat, now)).sort((a, b) => b.lastActive - a.lastActive)

    const safe = (text: string) => text.replace(/[|[\]\\`*_]/g, ' ').replace(/\s+/g, ' ').trim()
    const room = Math.max(16, (e.props.bodyColumns ?? 60) - 12)
    const press = (link: { href: string }, at: { surface?: RenderSurface }) => {
      const chat = all.find(one => link.href === `${HREF}${one.id}`)
      return chat ? switchTo($, chat, at.surface) : undefined
    }
    const row = (chat: Chat, icon: string, after: string) => (
      <Box key={`row-${chat.id}`} flexDirection="row">
        <Box width={3} flexShrink={0}>
          <Text>{icon}</Text>
        </Box>
        <Box flexShrink={1}>
          <Markdown
            key={`chat-${chat.id}`}
            text={`[${safe(cut(chat.title, room))}](${HREF}${chat.id}) \`${after}\``}
            pressableLinks={[`${HREF}${chat.id}`]}
            onLinkPress={press}
          />
        </Box>
      </Box>
    )
    const tabs = (
      <Box key="tabs" flexDirection="row" columnGap={2} marginBottom={1}>
        <Button key="tab-today" plain dimColor={current !== 'today'} onPress={() => showTab($, 'today')}>
          {`${current === 'today' ? '▸ ' : ''}${T.today} · ${todays.length}`}
        </Button>
        <Button key="tab-earlier" plain dimColor={current !== 'earlier'} onPress={() => showTab($, 'earlier')}>
          {`${current === 'earlier' ? '▸ ' : ''}${T.earlier} · ${earlier.length}`}
        </Button>
      </Box>
    )

    if (current === 'earlier') {
      // Earlier chats grouped by day, newest first; the project's short name goes beside the time.
      const days = new Map<string, Chat[]>()
      for (const chat of earlier) {
        const label = dayLabel(chat.lastActive, now)
        days.set(label, [...(days.get(label) ?? []), chat])
      }
      return (
        <Box flexDirection="column">
          {tabs}
          {earlier.length === 0 ? <Text dimColor>{T.noEarlier}</Text> : null}
          {[...days].map(([label, members]) => (
            <Box key={`day-${label}`} flexDirection="column" marginBottom={1}>
              <Text bold>{label}</Text>
              {members.map(chat => row(chat, ICON.closed, `${shortProject(chat.project)} ${clock(chat.lastActive)}`))}
            </Box>
          ))}
        </Box>
      )
    }

    if (todays.length === 0) {
      return (
        <Box flexDirection="column">
          {tabs}
          <Text dimColor>{T.noToday}</Text>
        </Box>
      )
    }

    const open = todays.filter(chat => chat.state !== 'closed')
    const shown = isOpen ? todays : open.slice(0, COLLAPSED_ROWS)
    const hidden = todays.length - shown.length
    const when = (chat: Chat) => {
      const base = chat.state === 'here' ? T.now : chat.isStale ? `🔴 ${ago(now - chat.seenAt)}` : clock(chat.seenAt)
      return chat.canClose ? `${base} · 🧹 ${size(chat.memoryMb)}` : base
    }
    // Memory held by open chats, and how much closing the closable ones would free.
    const live = todays.filter(chat => chat.isLive)
    const held = live.reduce((sum, chat) => sum + (chat.memoryMb ?? 0), 0)
    const closable = live.filter(chat => chat.canClose)
    const freed = closable.reduce((sum, chat) => sum + (chat.memoryMb ?? 0), 0)
    const memoryLine =
      T.memory(T.chats(live.length), size(held)) + (closable.length > 0 ? T.canClose(closable.length, size(freed)) : '')
    // Chats grouped by project: the group name once, then one row per chat. Groups keep the order of
    // their most recent visit, so the list still reads by last access. Titles are cut to the pane's width.
    const groups = new Map<string, Chat[]>()
    for (const chat of shown) groups.set(chat.project, [...(groups.get(chat.project) ?? []), chat])
    // The legend: one entry per icon on screen, in the order of ICON.
    const states = (Object.keys(ICON) as ChatState[]).filter(state => shown.some(chat => chat.state === state))
    const legend = [
      ...states.map(state => `${ICON[state]} ${T.meaning[state]}`),
      ...(shown.some(chat => chat.isStale) ? [T.stale] : []),
      ...(shown.some(chat => chat.canClose) ? [T.closable] : []),
    ].join('  ')

    return (
      <Box flexDirection="column">
        {tabs}
        {live.length > 0 ? (
          <Box key="memory" marginBottom={1}>
            <Text>{memoryLine}</Text>
          </Box>
        ) : null}
        {[...groups].map(([project, members]) => (
          <Box key={`group-${project}`} flexDirection="column" marginBottom={1}>
            <Text>
              <Text bold>{shortProject(project)}</Text>
              <Text dimColor>{` · ${project}`}</Text>
            </Text>
            {members.map(chat => row(chat, ICON[chat.state], when(chat)))}
          </Box>
        ))}
        <Text dimColor>{legend}</Text>
        {hidden > 0 || isOpen ? (
          <Box flexDirection="row">
            <Button key="toggle" plain dimColor onPress={() => toggle($)}>
              {isOpen ? T.less : T.more(hidden)}
            </Button>
          </Box>
        ) : null}
      </Box>
    )
  })
}
