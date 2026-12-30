import { expect, it } from 'vitest'
import { recover, storageKey } from '@/features/kardex/recovery'
import { addItem } from '@/features/kardex/logic'

const entry = {
  branch_id: 7,
  day: '2026-12-30',
  status: 'draft' as const,
  revision: 3,
  can_edit: true,
  items: addItem([], 'phone', 'Honor X7'),
  note: '',
}
const key = storageKey('a', 'a', entry)
const draft = { items: entry.items, note: 'Sin confirmar' }
const pending = { key, at: 123456, revision: 3, draft }
const raw = JSON.stringify(pending)
it('recupera la copia de la misma revisión y pregunta si cambió', () => {
  expect(recover(raw, key, entry)).toEqual({ action: 'apply', pending })
  expect(recover(raw, key, { ...entry, revision: 4 })?.action).toBe('ask')
  expect(recover(raw, key, { ...entry, status: 'closed' })?.action).toBe('locked')
  expect(recover(raw, key, { ...entry, can_edit: false })?.action).toBe('locked')
})
it('reconoce la confirmación aunque se normalicen espacios y cambie el orden de claves', () => {
  const items = [
    {
      initial_reason: '  conteo   manual ',
      ...Object.fromEntries(Object.entries(entry.items[0]!).filter(([k]) => k !== 'initial_reason')),
    },
  ]
  const local = JSON.stringify({ ...pending, draft: { ...draft, items } })
  expect(
    recover(local, key, {
      ...entry,
      revision: 4,
      note: draft.note,
      items: [{ ...entry.items[0]!, initial_reason: 'conteo manual' }],
    })?.action,
  ).toBe('clear')
})
it('aísla cuenta, perfil, sucursal y día', () => {
  for (const other of [
    storageKey('b', 'a', entry),
    storageKey('a', 'b', entry),
    storageKey('a', 'a', { ...entry, branch_id: 8 }),
    storageKey('a', 'a', { ...entry, day: '2026-12-29' }),
  ])
    expect(recover(raw, other, entry)).toBeNull()
})
it('ignora copias incompletas o dañadas', () => {
  for (const bad of [
    null,
    '{',
    'null',
    '{}',
    JSON.stringify({ ...pending, at: 'ayer' }),
    JSON.stringify({ ...pending, revision: -1 }),
    ...[
      null,
      {},
      { sold: 10000 },
      { sent: -1 },
      { class: 'otro' },
      { from_branch: 7 },
      { name: 4 },
      { initial_reason: null },
    ].map((patch) =>
      JSON.stringify({
        ...pending,
        draft: {
          ...draft,
          items: [patch && Object.keys(patch).length ? { ...entry.items[0], ...patch } : patch],
        },
      }),
    ),
  ])
    expect(recover(bad, key, entry)).toBeNull()
})
