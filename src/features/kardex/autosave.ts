export type SaveState =
  | { status: 'rejected'; error: unknown }
  | { status: 'saving' | 'error' | 'conflict' }
  | { status: 'saved'; at: string }
type Options<T> = {
  revision: number
  save: (revision: number, draft: T) => Promise<{ revision: number; updated_at: string }>
  isRejection?: (error: unknown) => boolean
  onState: (state: SaveState) => void
}
export function createAutosave<T>({ revision, save, onState, isRejection }: Options<T>) {
  let queued: { draft: T } | undefined
  let retry: typeof queued
  let rejected: { error: unknown } | undefined
  let running: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout>
  let conflict = false
  let stopped = false
  function schedule(delay: number) {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      try {
        await flush()
      } catch {
        /* El estado y el reintento se gestionan en send. */
      }
    }, delay)
  }
  async function send(batch: { draft: T }) {
    onState({ status: 'saving' })
    try {
      const result = await save(revision, batch.draft)
      revision = result.revision
      if (!stopped && !queued) onState({ status: 'saved', at: result.updated_at })
    } catch (error) {
      conflict = error instanceof Error && ['stale_revision', 'already_closed'].includes(error.message)
      if (stopped) throw error
      if (conflict) {
        queued ??= batch
        onState({ status: 'conflict' })
      } else if (isRejection?.(error)) {
        if (queued) schedule(1500)
        else {
          queued = batch
          rejected = { error }
          onState({ status: 'rejected', error })
        }
      } else {
        retry = batch
        onState({ status: 'error' })
        schedule(5000)
      }
      throw error
    }
  }
  async function flush(): Promise<number> {
    clearTimeout(timer)
    if (conflict) throw new Error('stale_revision')
    if (rejected) throw rejected.error
    while (!stopped && (running || retry || queued)) {
      const batch = retry ?? queued
      if (!running && batch) {
        if (retry) retry = undefined
        else queued = undefined
        running = send(batch).finally(() => {
          running = undefined
        })
      }
      await running
    }
    return revision
  }
  return {
    flush,
    pending: () => !!(retry || queued || running),
    change(draft: T) {
      if (stopped || conflict) return
      rejected = undefined
      queued = { draft }
      onState({ status: 'saving' })
      schedule(1500)
    },
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}

export function saveOnHide(auto: { flush: () => Promise<number> }) {
  async function flush() {
    try {
      await auto.flush()
    } catch {
      // El autoguardado conserva lo pendiente y gestiona los reintentos.
    }
  }
  function visibilityChanged() {
    if (document.visibilityState === 'hidden') void flush()
  }
  document.addEventListener('visibilitychange', visibilityChanged)
  window.addEventListener('pagehide', flush)
  return () => {
    document.removeEventListener('visibilitychange', visibilityChanged)
    window.removeEventListener('pagehide', flush)
  }
}
