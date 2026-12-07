import { useId, useState } from 'react'
import { hourOptions, joinTime, minuteOptions24, splitTime, type Shift } from '@/lib/time24'

export function Time24Field({
  label,
  value,
  onChange,
  shift,
  part = 'start',
  required,
  error,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  shift?: Shift
  part?: 'start' | 'end'
  required?: boolean
  error?: string
}) {
  const id = useId()
  const [draft, setDraft] = useState({ value, shift, ...splitTime(value) })
  if (draft.value !== value || draft.shift !== shift) setDraft({ value, shift, ...splitTime(value) })
  const parts = draft.value === value && draft.shift === shift ? draft : splitTime(value)
  function change(hour: string, minute: string) {
    const next = joinTime(hour, minute)
    setDraft({ value: next, shift, hour, minute })
    onChange(next)
  }
  const describedBy = error ? `${id}-error` : undefined
  const cls = `min-h-12 min-w-0 flex-1 rounded-2xl border bg-white px-2 text-lg outline-none focus:border-gold focus:ring-4 focus:ring-gold/20 ${error ? 'border-rb-red' : 'border-ink/15'}`
  return (
    <fieldset aria-label={label} aria-describedby={describedBy} className="min-w-0">
      <legend className="mb-1.5 text-sm font-semibold text-ink/80">
        {label}
        {required && <span className="text-gold-dark"> *</span>}
      </legend>
      <div className="flex items-center gap-1">
        <select
          aria-label={`Hora de ${label.toLowerCase()}`}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          required={required}
          className={cls}
          value={parts.hour}
          onChange={(e) => change(e.target.value, parts.minute || '00')}
        >
          <option value="">--</option>
          {hourOptions(shift, part).map((hour) => (
            <option key={hour}>{hour}</option>
          ))}
        </select>
        <span aria-hidden="true">:</span>
        <select
          aria-label={`Minutos de ${label.toLowerCase()}`}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          required={required}
          className={cls}
          value={parts.minute}
          onChange={(e) => change(parts.hour, e.target.value)}
        >
          <option value="">--</option>
          {minuteOptions24(joinTime(parts.hour || '00', parts.minute)).map((minute) => (
            <option key={minute}>{minute}</option>
          ))}
        </select>
      </div>
      {error && (
        <p id={describedBy} role="alert" className="mt-1.5 text-sm text-rb-red">
          {error}
        </p>
      )}
    </fieldset>
  )
}
