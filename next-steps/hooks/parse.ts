export const MAX_STEPS = 3
export const MAX_LABEL = 60

// The configured step count, kept within 1..MAX_STEPS; anything unusable falls back to the maximum.
export const stepLimit = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_STEPS, Math.max(1, Math.round(value))) : MAX_STEPS

export const parseSteps = (text: string, limit = MAX_STEPS): string[] => {
  const match = text.match(/\[[\s\S]*\]/)

  if (match === null) {
    return []
  }

  let raw: unknown

  try {
    raw = JSON.parse(match[0])
  } catch {
    return []
  }

  if (!Array.isArray(raw)) {
    return []
  }

  const steps: string[] = []

  for (const item of raw) {
    const step = typeof item === 'string' ? item.trim() : ''

    if (step !== '' && step.length <= MAX_LABEL && !steps.includes(step)) {
      steps.push(step)
    }
  }

  return steps.slice(0, limit)
}
