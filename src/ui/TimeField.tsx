import { useId, useState } from 'react'
import { minuteOptions, to12, to24, type Half } from '@/lib/time12'
import { Button } from './Button'

type Parts = { hour: number | null; minute: number; half: Half | null }
const partsOf = (value: string): Parts => to12(value) ?? { hour: null, minute: 0, half: null }

export function TimeField({
  label,
  value,
  onChange,
  required,
  error,
  autoFocus,
  id,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  error?: string
  autoFocus?: boolean
  id?: string
}) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const [state, setState] = useState(() => ({ value, parts: partsOf(value) }))
  // An external value replaces the draft; our own empty emissions preserve partial choices.
  if (state.value !== value) setState({ value, parts: partsOf(value) })
  const parts = state.value === value ? state.parts : partsOf(value)
  function change(update: Partial<Parts>) {
    const next = { ...parts, ...update }
    const nextValue = to24(next.hour, next.minute, next.half)
    setState({ value: nextValue, parts: next })
    onChange(nextValue)
  }
  const describedBy = error ? `${fieldId}-error` : undefined
  const selectClass = `min-h-11 w-16 min-w-0 rounded-2xl border bg-white px-2 text-base outline-none focus:border-gold focus:ring-4 focus:ring-gold/20 ${error ? 'border-rb-red' : 'border-ink/15'}`
  return (
    <fieldset className="min-w-0" aria-describedby={describedBy}>
      <legend className="mb-1.5 text-sm font-semibold text-ink/80">
        {label}
        {required && <span className="text-gold-dark"> *</span>}
      </legend>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <select
          id={fieldId}
          ref={(select) => {
            if (autoFocus) select?.setAttribute('autofocus', '')
          }}
          autoFocus={autoFocus}
          title="Hora"
          aria-label={`Hora de ${label.toLowerCase()}`}
          aria-describedby={describedBy}
          aria-invalid={!!error || undefined}
          className={selectClass}
          value={parts.hour ?? ''}
          onChange={(e) => change({ hour: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">--</option>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((hour) => (
            <option key={hour} value={hour}>
              {hour}
            </option>
          ))}
        </select>
        <select
          title="Minutos"
          aria-label={`Minutos de ${label.toLowerCase()}`}
          aria-describedby={describedBy}
          className={selectClass}
          value={parts.minute}
          onChange={(e) => change({ minute: Number(e.target.value) })}
        >
          {minuteOptions(parts.minute).map((minute) => (
            <option key={minute} value={minute}>
              {String(minute).padStart(2, '0')}
            </option>
          ))}
        </select>
        <div role="group" aria-label={`Mañana o tarde de ${label.toLowerCase()}`} className="flex gap-1">
          {(['am', 'pm'] as const).map((half) => (
            <Button
              key={half}
              aria-pressed={parts.half === half}
              variant={parts.half === half ? 'dark' : 'secondary'}
              className="min-h-11 rounded-full px-3 text-sm"
              onClick={() => change({ half })}
            >
              {half === 'am' ? 'Mañana' : 'Tarde'}
            </Button>
          ))}
        </div>
      </div>
      {error && (
        <p id={describedBy} className="mt-1.5 text-sm font-medium text-rb-red" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}
