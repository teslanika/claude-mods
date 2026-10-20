import type { EngineInterface, Register, RenderInput } from 'claude-code'

import { parseSteps, stepLimit } from './parse'
import { dialogueText } from './transcript'

// A one-off Haiku call over the dialogue text alone: about twenty times cheaper than forking the main thread.
const STEPS_MODEL = 'haiku'
const STEPS_TIMEOUT_MS = 20000

// Asks for steps in the user's own language, so the buttons read the way the user would type them.
const prompt = (count: number) =>
  'You are given a conversation between a user and an AI agent in Claude Code. ' +
  `Suggest up to ${count} next steps the user is most likely to ask for now, given the agent's last reply. ` +
  "Each step is a short imperative command in the user's voice, at most 40 characters, written in the language the user writes in " +
  '(for example: "Run the tests", "Check it on mobile"). ' +
  'Suggest deploy, commit or tests only when they fit this project and conversation. ' +
  'If the task is closed and nothing follows, return []. ' +
  'Answer with a JSON array of strings only, no explanation.'

let generation = 0

async function setSteps($: EngineInterface, steps: string[]) {
  await $.state.set({ plugin: 'next-steps', key: 'steps' }, steps)
}

async function clear($: EngineInterface) {
  generation += 1
  await setSteps($, [])
}

// next(e) answers the engine's own placeholder ({ type: 'engine' }) when no mod below drew a row:
// it shows nothing, so there is no row to put a divider against.
const isModRow = (rest: unknown) => Boolean(rest) && (rest as { type?: unknown }).type !== 'engine'

const divider = ($: EngineInterface, e: RenderInput<'AbovePrompt'>) => {
  const els = $.ui.resolve(e)

  if ('Svg' in els) {
    const { Svg } = els
    // Wide markup stretched to the slot (no width prop, aspect ratio off): the line spans the band, 1 px thick.
    const w = 4000
    const source =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="17" viewBox="0 0 ${w} 17" preserveAspectRatio="none">` +
      `<rect y="8" width="${w}" height="1" fill="rgba(128,128,128,0.25)"/></svg>`

    return <Svg source={source} alt="divider" height={17} />
  }

  const { Text } = els

  return <Text dimColor>{'─'.repeat(e.props.bodyColumns ?? 40)}</Text>
}

export const register: Register = (on, options) => {
  const isEnabled = options.enabled !== false
  const minToolUses = typeof options.minToolUses === 'number' ? options.minToolUses : 1
  const maxSteps = stepLimit(options.maxSteps)

  let toolUses = 0

  on('session.end', async ($, e, next) => {
    await clear($)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    toolUses = 0
    await clear($)

    return next(e)
  })

  on('tool.call', ($, e, next) => {
    if (e.agentId === undefined) {
      toolUses += 1
    }

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await clear($)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    // Desktop runs the session through the SDK, where session.start's isInteractive is always false;
    // what matters is whether any surface can draw the buttons (none in a plain -p run).
    const canDraw = (await $.session.surfaces()).length > 0
    const isEligible =
      isEnabled &&
      canDraw &&
      e.agentId === undefined &&
      e.reason === 'answer' &&
      !e.isAborted &&
      toolUses >= minToolUses

    if (isEligible) {
      generation += 1
      const mine = generation

      $.clock.after(0, async () => {
        try {
          const dialogue = dialogueText(await $.session.messages())

          if (dialogue === '') {
            return
          }

          const reply = await $.model.complete({
            model: STEPS_MODEL,
            system: prompt(maxSteps),
            prompt: dialogue,
            maxTokens: 300,
            timeoutMs: STEPS_TIMEOUT_MS,
          })

          if (!reply.isAnswered || mine !== generation) {
            return
          }

          const steps = parseSteps(reply.text, maxSteps)

          if (steps.length > 0) {
            await setSteps($, steps)
          }
        } catch {
          // Steps are optional: any failure just leaves the band empty.
        }
      })
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.props.isWorking) {
      return next(e)
    }

    const { value: steps = [] } = await $.state.get({ plugin: 'next-steps', key: 'steps' })

    if (steps.length === 0) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)

    const pick = async (step: string) => {
      const box = await $.prompt.read()
      const text = box.text === '' ? step : ` ${step}`
      const filled = await $.prompt.fill({ text, mode: 'append' })

      if (filled.isFilled) {
        await clear($)
      } else if (filled.refusal === 'no_composer') {
        await clear($)
        void $.prompt.submit({ text: step })
      } else {
        $.ui.toast('The prompt box is busy, the step was not inserted')
      }
    }

    const row = (
      <Box flexDirection="row" alignItems="center" columnGap={2}>
        <Box width={4} flexShrink={0}>
          <Text dimColor>next</Text>
        </Box>
        <Box flexDirection="row" alignItems="center" columnGap={1}>
          {steps.map((step, i) => (
            <Button key={`step${i + 1}`} label={step} onPress={() => pick(step)} />
          ))}
          <Button key="dismiss" label="×" role="dismiss" onPress={() => clear($)} />
        </Box>
      </Box>
    )
    // The band is shared: keep what other mods draw below ours.
    const rest = await next(e)
    if (isModRow(rest)) return <Box flexDirection="column">{row}{divider($, e)}{rest}</Box>
    return rest ? <Box flexDirection="column">{row}{rest}</Box> : row
  })
}
