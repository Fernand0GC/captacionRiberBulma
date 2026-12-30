import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { request, isRejection, type Draft, type Entry } from './api'
import { createAutosave, saveOnHide, type SaveState } from './autosave'
import { recover, type Pending } from './recovery'

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function store(key: string, pending: Pending | null) {
  try {
    if (pending) localStorage.setItem(key, JSON.stringify(pending))
    else localStorage.removeItem(key)
  } catch {
    // El guardado remoto sigue funcionando si el navegador bloquea el almacenamiento.
  }
}

export function useDraft(entry: Entry, key: string) {
  const [initial] = useState(() => recover(read(key), key, entry))
  const [choice, setChoice] = useState(
    initial?.action === 'ask' || initial?.action === 'locked' ? initial : null,
  )
  const [draft, setDraft] = useState<Draft>(
    initial?.action === 'apply' ? initial.pending.draft : { items: entry.items, note: entry.note },
  )
  const [state, setState] = useState<SaveState | null>(
    entry.updated_at ? { status: 'saved', at: entry.updated_at } : null,
  )
  const auto = useRef<ReturnType<typeof createAutosave<Draft>> | null>(null)
  const revision = useRef(entry.revision)
  const pending = useRef<Pending | null>(initial?.pending ?? null)
  const client = useQueryClient()
  useEffect(() => {
    const current = createAutosave<Draft>({
      revision: entry.revision,
      onState: setState,
      isRejection,
      save: async (rev, d) => {
        const result = await request('kardex_save', {
          p_branch: entry.branch_id,
          p_day: entry.day,
          p_revision: rev,
          p_items: d.items,
          p_note: d.note,
        })
        if (auto.current === current && pending.current) {
          revision.current = result.revision
          // Otra pestaña puede haber escrito su propia copia durante la petición.
          const own = read(key) === JSON.stringify(pending.current)
          pending.current =
            pending.current.draft === d ? null : { ...pending.current, revision: result.revision }
          if (own) store(key, pending.current)
        }
        void client.invalidateQueries({ queryKey: ['night_kardex', entry.day] })
        return result
      },
    })
    auto.current = current
    if (initial?.action === 'apply') current.change(initial.pending.draft)
    if (initial?.action === 'clear') {
      store(key, null)
      pending.current = null
    }
    const unsubscribe = saveOnHide(current)
    return () => {
      auto.current = null
      unsubscribe()
      current.stop()
    }
  }, [entry, client, key, initial])
  function update(next: Draft) {
    pending.current = { key, revision: revision.current, at: Date.now(), draft: next }
    store(key, pending.current)
    setChoice(null)
    setDraft(next)
    auto.current?.change(next)
  }
  function discard() {
    if (read(key) === JSON.stringify(pending.current)) store(key, null)
    pending.current = null
    setChoice(null)
  }
  return { draft, state, auto, update, choice, discard, recovered: initial?.action === 'apply' }
}
