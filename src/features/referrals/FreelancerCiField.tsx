import { useRef, useState } from 'react'
import { Field, TextInput } from '@/ui/Field'
import { freelancerLookup } from './api'
import { ciError, lookupNotice } from './freelancerPeople'

/** La consulta es informativa; sin red la escritura sigue en la cola local. */
export function FreelancerCiField({ value, onChange, branch, onBlocked, submitError }: {
  value: string; onChange: (ci: string) => void; branch: number | null | undefined
  onBlocked: (blocked: boolean) => void
  submitError?: string | null
}) {
  const [notice, setNotice] = useState<ReturnType<typeof lookupNotice>>(null)
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0)
  async function lookup() {
    const seq = ++request.current
    const invalid = ciError(value)
    setError(invalid)
    if (invalid || branch == null || !navigator.onLine) return
    try {
      const result = lookupNotice(await freelancerLookup(branch, value))
      if (seq !== request.current) return
      setNotice(result)
      onBlocked(result?.blocking ?? false)
    } catch {
      // Una caída de red no impide guardar; el servidor valida al sincronizar.
      if (seq === request.current) setNotice(null)
    }
  }
  return <div className="flex min-w-0 flex-col gap-2">
    <Field label="CI" required error={submitError ?? error ?? undefined}>
      {(id, describedBy) => <TextInput id={id} aria-describedby={describedBy} invalid={!!(submitError ?? error)} value={value} autoComplete="off" maxLength={30}
        onChange={(e) => { ++request.current; setNotice(null); setError(null); onBlocked(false); onChange(e.target.value) }}
        onBlur={() => void lookup()} />}
    </Field>
    {notice && <p role={notice.blocking ? 'alert' : 'status'} className={`text-sm ${notice.blocking ? 'text-rb-red' : 'text-ink/70'}`}>{notice.text}</p>}
  </div>
}
