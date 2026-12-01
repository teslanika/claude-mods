import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'today-chats',
  component: 'Pane',
  requestId: 'today-chats',
  props: { title: 'Today', isFocused: false, bodyColumns: 80, placement: 'inline', scroll: { offset: 0, bodyRows: 4 }, view: {} },
} as const

const chat = (id: string, title: string, project: string, state: string, isStale = false) => ({
  id, title, project, cwd: `/x/${project}`, entrypoint: 'claude-vscode', state, waitingFor: '',
  lastActive: Date.now() - 60_000, seenAt: Date.now() - 4 * 3_600_000, isLive: state !== 'closed', isStale, memoryMb: state === 'closed' ? 0 : 400, canClose: false,
})

const CHATS = [
  chat('a', 'Описания задач для релиза', 'knowledge-twin-pm', 'action'),
  chat('b', 'Ответ по конкурентному анализу', 'knowledge-twin-pm', 'result', true),
  { ...chat('c', 'Daily wrap ritual', 'work-office', 'seen'), canClose: true },
  chat('d', 'Claude doctor', 'knowledge-twin-pm', 'closed'),
  { ...chat('e', 'Old roadmap review', 'work-office', 'closed'), lastActive: Date.now() - 3 * 86_400_000 },
]

for (const isOpen of [false, true]) {
  test(`the pane groups chats by project (expanded=${isOpen})`, { options: { language: 'ru' } }, async ($, on) => {
    on('state.get', (_, e) => {
      const key = (e as { key: string }).key
      if (key === 'chats') return { value: { value: { shape: 'chats-4', value: CHATS }, version: 1 } }
      if (key === 'isExpanded') return { value: { value: isOpen, version: 1 } }
      return { value: { value: undefined, version: 0 } }
    })
    for (const surface of ['terminal', 'vscode'] as const) {
      const ui = await $.ui.mount({ ...PANE, surface })
      const texts = async (type: string) =>
        (await ui.findAll({ type } as never)).map(found => String((found as { text?: string }).text ?? ''))
      const rows = (await texts('Markdown')).join('\n')
      const labels = (await texts('Text')).join('\n')
      expect(rows.match(/\]\(https:/g)?.length).toBe(isOpen ? 4 : 3)
      expect(rows).toContain('Описания задач')
      expect(rows).toContain('🔴')
      expect(rows.includes('Claude doctor')).toBe(isOpen)
      expect(labels).toContain('✋')
      expect(labels).toContain('✋ ждёт тебя')
      expect(labels).toContain('Открыто 3 чата · 1.2 ГБ памяти · 🧹 можно закрыть 1: освободится ~400 МБ')
      expect(rows).toContain('· 🧹 400 МБ')
      expect(labels).toContain('🔴 ждёт давно')
      expect(labels).toContain('🧹 можно закрыть')
      expect(JSON.stringify(await ui.findAll({ type: 'Button' } as never))).toContain('Сегодня · 4')
      expect(rows.includes('Old roadmap')).toBe(false)
      expect(labels.match(/^KT$/gm)?.length).toBe(1)
      expect(labels).toContain('WO')
      await ui.unmount()
    }
  })
}

test('the Earlier tab lists older chats by day', { options: { language: 'ru' } }, async ($, on) => {
  on('state.get', (_, e) => {
    const key = (e as { key: string }).key
    if (key === 'chats') return { value: { value: { shape: 'chats-4', value: CHATS }, version: 1 } }
    if (key === 'tab') return { value: { value: 'earlier', version: 1 } }
    return { value: { value: undefined, version: 0 } }
  })
  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = async (type: string) =>
      (await ui.findAll({ type } as never)).map(found => String((found as { text?: string }).text ?? ''))
    const rows = (await texts('Markdown')).join('\n')
    expect(rows.match(/\]\(https:/g)?.length).toBe(1)
    expect(rows).toContain('Old roadmap review')
    expect(rows).toContain('WO ')
    await ui.unmount()
  }
})

test('English is the default language', async ($, on) => {
  on('state.get', (_, e) => {
    const key = (e as { key: string }).key
    if (key === 'chats') return { value: { value: { shape: 'chats-4', value: CHATS }, version: 1 } }
    return { value: { value: undefined, version: 0 } }
  })
  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = async (type: string) =>
      (await ui.findAll({ type } as never)).map(found => String((found as { text?: string }).text ?? ''))
    const rows = (await texts('Markdown')).join('\n')
    const labels = (await texts('Text')).join('\n')
    expect(labels).toContain('✋ waiting for you')
    expect(labels).toContain('Open: 3 chats · 1.2 GB of memory · 🧹 can close 1: frees ~400 MB')
    expect(rows).toContain('· 🧹 400 MB')
    expect(labels).toContain('🔴 waiting a long time')
    expect(JSON.stringify(await ui.findAll({ type: 'Button' } as never))).toContain('Today · 4')
    expect(/[А-Яа-яЁё]/.test(labels.replace(/Описания[^\n]*|Ответ по конкурентному[^\n]*/g, ''))).toBe(false)
    await ui.unmount()
  }
})
