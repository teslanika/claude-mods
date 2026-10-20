import { test, expect } from 'claude-code/testing'
import { btwContext, btwDraft, recapTranscript } from './recap'

test('recap transcript drops reminders and empty tool rows, keeps the newest', () => {
  const text = recapTranscript([
    { role: 'user', text: 'Add a button <system-reminder>internal</system-reminder>' },
    { role: 'assistant', text: '' },
    { role: 'assistant', text: 'Done, the button is in the band.' },
  ])

  expect(text).toBe('User: Add a button\n\nAgent: Done, the button is in the band.')

  const long = recapTranscript(
    [
      { role: 'user', text: 'old message' },
      { role: 'assistant', text: 'new' },
    ],
    20,
  )

  expect(long).toBe('Agent: new')
})

test('BTW puts the prefix in front of the draft once', () => {
  expect(btwDraft('')).toBe('BTW, ')
  expect(btwDraft('  what about tests?')).toBe('BTW, what about tests?')
  expect(btwDraft('btw, already started')).toBe('btw, already started')
  expect(btwContext('Fixing the button.')).toContain('"Fixing the button."')
})
