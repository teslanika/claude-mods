import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'
import type { DogData, DogItem } from '../types/index.d.ts'

/** Animation step. */
const STEP_MS = 1000

/** How long a line stays on screen. */
const SAY_MS = 8000

/** How long the crater stays before the dog respawns. */
const BOOM_MS = 4000

/**
 * The 🐕 glyph faces left, and the terminal does not mirror characters. So the
 * route runs right to left: pos 0 is the right edge, pos 1 the left. Otherwise
 * the dog reads as walking backwards.
 */
const DOG = '🐕'
const DOG_COLUMNS = 2
const BOOM = '💥'
const CRATER = '🕳'

const INITIAL: DogData = {
  pos: 0, phrase: 0, saying: '', saidAt: 0,
  items: [], boomAt: 0, boomPhrase: 0,
}

const data = atom({ plugin: 'dog', key: 'data' } as const, INITIAL)

const FRUITS = ['🍎', '🍐', '🍌', '🍒', '🍓', '🍇', '🍑', '🥝'] as const

/** One item in ten is a bomb. */
const BOMB_CHANCE = 0.1

/** How many items lie on the band at once. */
const ITEM_COUNT = 3

const PHRASES = [
  'Walk? Walk!',
  'I sniffed out a bug on line three.',
  'This code smells like a refactor.',
  'A cat was here. I checked.',
  'Commit first, then the ball.',
  'Can I lie down on the space bar?',
  'If I were you, I would save the context.',
  'Digging... digging... found a TODO from last year.',
  'Who is a good agent? I am a good agent.',
  'This function is too long even for a dachshund.',
  'Sniffed prod. Did not like it.',
  'Tests are green, so it is nap time.',
  'Fetched a stick. It turned out to be legacy.',
  'Stare into the stack trace long enough and it stares back.',
  'I do not bark, I validate.',
  'Friday. Deploy. Pick one.',
  'Pet me and I will close the ticket.',
  'Is it just me, or are we in an infinite loop?',
]

const BOOM_PHRASES = [
  'That was not a pear.',
  'I checked. It explodes.',
  'This is why we write tests.',
  'I ate prod. Prod ate me.',
  'My nose let me down. It happens.',
  'Who put a bomb in the fruit bowl?',
  'Rolling back to the previous version.',
  'Deployed on a Friday.',
  'Will not do that again. Probably.',
  'Well, at least it was fast.',
]

function pickIndex(count: number, current: number): number {
  if (count < 2) return 0
  let next = current
  while (next === current) next = Math.floor(Math.random() * count)
  return next
}

/** Lays items out ahead of the dog, in its direction of travel. */
function spawnItems(from: number): DogItem[] {
  const items: DogItem[] = []
  for (let i = 0; i < ITEM_COUNT; i++) {
    // Evenly over the rest of the route, with random jitter inside each share.
    const span = (1 - from) / ITEM_COUNT
    const at = from + span * (i + 0.15 + Math.random() * 0.7)
    if (at >= 1) continue
    const bomb = Math.random() < BOMB_CHANCE
    items.push({
      at,
      kind: bomb ? 'bomb' : 'fruit',
      glyph: bomb ? '💣' : (FRUITS[Math.floor(Math.random() * FRUITS.length)] ?? '🍎'),
    })
  }
  return items
}

/**
 * State outlives a mod update, and its shape has changed: a record saved by an older
 * version arrives without items, and items.find throws inside the timer, where the error
 * is swallowed and the dog just freezes. So every read is normalized to the current shape.
 */
function normalize(d: DogData): DogData {
  const pos = typeof d?.pos === 'number' && d.pos >= 0 && d.pos <= 1 ? d.pos : 0
  return {
    pos,
    phrase: typeof d?.phrase === 'number' ? d.phrase : 0,
    saying: d?.saying === 'phrase' || d?.saying === 'boom' ? d.saying : '',
    saidAt: typeof d?.saidAt === 'number' ? d.saidAt : 0,
    items: Array.isArray(d?.items) ? d.items : spawnItems(pos),
    boomAt: typeof d?.boomAt === 'number' ? d.boomAt : 0,
    boomPhrase: typeof d?.boomPhrase === 'number' ? d.boomPhrase : 0,
  }
}

let timer: Timer | undefined

function ensureTimer($: EngineInterface, phraseMs: number, quiet: boolean): void {
  timer ??= $.clock.every(STEP_MS, () => {
    void (async () => {
      const now = await $.clock.now()
      await update($, data, (raw): DogData => {
        const d = normalize(raw)
        // Exploded: lies as a crater, then respawns on the right.
        if (d.boomAt > 0) {
          if (now - d.boomAt < BOOM_MS) return d
          return {
            ...d,
            pos: 0,
            items: spawnItems(0),
            boomAt: 0,
            saying: quiet ? '' : 'boom',
            saidAt: now,
          }
        }

        // Stands still while talking, otherwise the line cannot be read.
        const speaking = d.saying !== '' && now - d.saidAt < SAY_MS
        if (speaking) return d

        const speed = 0.017
        let pos = d.pos + speed
        let items = d.items

        // Reached the left edge: back to the start, new layout.
        if (pos >= 1) {
          pos = 0
          items = spawnItems(0)
        }

        // Eats whatever it stepped over this step: a radius in fractions would drift
        // differently on narrow and wide screens; the step interval is always the same.
        const hit = items.find((it) => it.at > d.pos && it.at <= pos)
        if (hit?.kind === 'bomb') {
          return {
            ...d,
            pos,
            items: items.filter((it) => it !== hit),
            boomAt: now,
            boomPhrase: pickIndex(BOOM_PHRASES.length, d.boomPhrase),
            saying: '',
            saidAt: 0,
          }
        }
        if (hit) items = items.filter((it) => it !== hit)
        // Picked everything up: lay out a new set ahead.
        if (items.length === 0) items = spawnItems(pos)

        const due = !quiet && (d.saidAt === 0 || now - d.saidAt >= phraseMs)
        return {
          ...d,
          pos,
          items,
          phrase: due ? pickIndex(PHRASES.length, d.phrase) : d.phrase,
          saying: due ? 'phrase' : '',
          saidAt: due ? now : d.saidAt,
        }
      })
      $.ui.invalidate('ui.render')
    })().catch(() => undefined)
  })
}

export const register: Register = (on, options) => {
  const phraseSeconds =
    typeof options.phraseSeconds === 'number' && options.phraseSeconds >= 5
      ? options.phraseSeconds
      : 30
  const phraseMs = phraseSeconds * 1000
  const quiet = options.quiet === true

  on('session.start', async ($, e, next) => {
    ensureTimer($, phraseMs, quiet)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // A survey matters more than the dog: give up the band.
    if (e.props.hasSurvey) return next(e)

    ensureTimer($, phraseMs, quiet)

    const d = normalize(await read($, data))
    const now = await $.clock.now()
    const { Box, Text } = $.ui.resolve(e)

    const band = Math.max(DOG_COLUMNS + 2, (e.props.bodyColumns ?? 40) - 2)
    const travel = Math.max(2, band - DOG_COLUMNS)

    /** pos 0 is the right edge, 1 the left: the route follows the glyph's nose. */
    const columnOf = (p: number): number =>
      Math.max(0, Math.min(travel - 1, Math.round((1 - p) * (travel - 1))))

    // The band is built column by column, so items and the dog never fight over a cell.
    const cells: string[] = Array.from({ length: travel }, () => ' ')
    const put = (col: number, glyph: string): void => {
      if (col >= 0 && col < cells.length) cells[col] = glyph
    }

    for (const it of d.items) put(columnOf(it.at), it.glyph)

    const dogCol = columnOf(d.pos)
    const exploded = d.boomAt > 0
    const justBlown = exploded && now - d.boomAt < STEP_MS
    put(dogCol, justBlown ? BOOM : exploded ? CRATER : DOG)

    const lawn = cells.join('')

    const speaking = d.saying !== '' && now - d.saidAt < SAY_MS
    const phrase =
      d.saying === 'boom'
        ? (BOOM_PHRASES[d.boomPhrase] ?? BOOM_PHRASES[0] ?? '')
        : (PHRASES[d.phrase] ?? PHRASES[0] ?? '')

    // The line hugs the dog but never runs past the band's right edge.
    const bubbleCol = Math.max(0, Math.min(dogCol, band - phrase.length - 2))

    return (
      <Box flexDirection="column">
        {speaking && phrase ? (
          <Text dimColor>{' '.repeat(bubbleCol) + '╭ ' + phrase}</Text>
        ) : null}
        <Text>{lawn}</Text>
      </Box>
    )
  })
}
