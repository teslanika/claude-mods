import { expect, test } from 'claude-code/testing'

import { parseSteps, stepLimit } from './parse'

test('reads the JSON array out of a chatty reply, trimmed and deduplicated', () => {
  expect(parseSteps('Here you go: ["Run the tests", " Run the tests ", "Open the PR"]')).toEqual([
    'Run the tests',
    'Open the PR',
  ])
})

test('drops empty, non-string and over-long items', () => {
  expect(parseSteps(JSON.stringify(['', 42, 'x'.repeat(61), 'Ship it']))).toEqual(['Ship it'])
})

test('returns nothing for a reply without a usable array', () => {
  expect(parseSteps('no steps')).toEqual([])
  expect(parseSteps('[not json')).toEqual([])
  expect(parseSteps('{"steps": "a"}')).toEqual([])
})

test('keeps at most the configured number of steps', () => {
  expect(parseSteps('["a", "b", "c", "d"]')).toEqual(['a', 'b', 'c'])
  expect(parseSteps('["a", "b", "c"]', 1)).toEqual(['a'])
})

test('clamps the configured step count to 1..3', () => {
  expect(stepLimit(2)).toBe(2)
  expect(stepLimit(0)).toBe(1)
  expect(stepLimit(9)).toBe(3)
  expect(stepLimit(undefined)).toBe(3)
  expect(stepLimit(Number.NaN)).toBe(3)
})
