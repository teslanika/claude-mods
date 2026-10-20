import { expect, test } from 'claude-code/testing'

import { dialogueText } from './transcript'

test('labels the turns and drops reminders', () => {
  const text = dialogueText([
    { role: 'user', text: 'Add a button <system-reminder>internal</system-reminder>' },
    { role: 'assistant', text: '' },
    { role: 'assistant', text: 'Done, the button is in the band.' },
  ])

  expect(text).toBe('User: Add a button\n\nAgent: Done, the button is in the band.')
})

test('keeps the newest messages when the dialogue is too long', () => {
  const text = dialogueText(
    [
      { role: 'user', text: 'old message' },
      { role: 'assistant', text: 'newest reply' },
    ],
    20,
  )

  expect(text).toBe('Agent: newest reply')
})
