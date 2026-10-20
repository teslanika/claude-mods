export type DialogueMessage = { role: 'user' | 'assistant'; text: string }

export const DIALOGUE_MAX_CHARS = 30000

const NOISE = [
  /<system-reminder>[\s\S]*?<\/system-reminder>/g,
  /<local-command-caveat>[\s\S]*?<\/local-command-caveat>/g,
  /<local-command-stdout>[\s\S]*?<\/local-command-stdout>/g,
  /<command-(?:name|message|args)>[\s\S]*?<\/command-(?:name|message|args)>/g,
]

const clean = (text: string) => NOISE.reduce((t, re) => t.replace(re, ''), text).trim()

// The transcript as plain dialogue, newest kept when it is too long: tool output and reminders dropped.
export const dialogueText = (messages: readonly DialogueMessage[], maxChars = DIALOGUE_MAX_CHARS) => {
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
