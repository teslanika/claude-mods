export type RecapMessage = { role: 'user' | 'assistant'; text: string }

export const RECAP_MODEL = 'haiku'
export const RECAP_MAX_CHARS = 40000

export const RECAP_SYSTEM =
  'You are given a conversation between a user and an AI agent in Claude Code. Summarize it in English in two or three short sentences: ' +
  'what was being worked on, where it stopped, and what the next step is expected to be. Write plain sentences, no preamble, ' +
  'no lists and no markdown.'

const NOISE = [
  /<system-reminder>[\s\S]*?<\/system-reminder>/g,
  /<local-command-caveat>[\s\S]*?<\/local-command-caveat>/g,
  /<local-command-stdout>[\s\S]*?<\/local-command-stdout>/g,
  /<command-(?:name|message|args)>[\s\S]*?<\/command-(?:name|message|args)>/g,
]

const clean = (text: string) => NOISE.reduce((t, re) => t.replace(re, ''), text).trim()

// The transcript as plain dialogue, newest kept when it is too long: tool output and reminders dropped.
export const recapTranscript = (messages: readonly RecapMessage[], maxChars = RECAP_MAX_CHARS) => {
  const lines = messages
    .map(m => ({ role: m.role, text: clean(m.text) }))
    .filter(m => m.text !== '')
    .map(m => `${m.role === 'user' ? 'User' : 'Agent'}: ${m.text}`)
  const kept: string[] = []
  let size = 0

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] as string

    if (size + line.length > maxChars) {
      if (kept.length === 0) kept.push(line.slice(line.length - maxChars))
      break
    }
    kept.push(line)
    size += line.length + 2
  }

  return kept.reverse().join('\n\n')
}

export const BTW_PREFIX = 'BTW, '

// The prompt box after BTW: the prefix in front of whatever is already typed, never twice.
export const btwDraft = (draft: string) => (/^\s*btw\b/i.test(draft) ? draft : `${BTW_PREFIX}${draft.trimStart()}`)

// What the model reads beside a BTW prompt: the recap the user was looking at when they wrote it.
export const btwContext = (recap: string) =>
  'This message was sent with the BTW button under the Recap summary. The summary the user was looking at:\n' +
  `"${recap}"\n` +
  'The message clarifies or corrects the course of the work. If it differs from what you are doing or were about to do, ' +
  'first say what you are changing in the plan, then continue.'
