/** `group` (opcional) agrupa las opciones en <optgroup>, en el orden en que aparecen. */
export type Option = { value: string; label: string; group?: string }

function renderOption(o: Option) {
  return (
    <option key={o.value} value={o.value} className="text-ink">
      {o.label}
    </option>
  )
}

/** Select nativo: cero JS extra y el selector del sistema en Android (dedo, accesible). */
export function Select({
  id,
  value,
  onChange,
  options,
  placeholder = 'Elegir…',
  invalid,
  describedBy,
  'aria-label': ariaLabel,
  compact = false,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  options: Option[]
  placeholder?: string
  invalid?: boolean
  describedBy?: string
  'aria-label'?: string
  compact?: boolean
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      aria-label={ariaLabel}
      className={`${compact ? 'min-h-10 text-sm' : 'min-h-13 text-lg'} w-full appearance-none rounded-2xl border bg-white bg-[length:12px] bg-[right_1rem_center] bg-no-repeat px-4 pr-10 outline-none transition focus:border-gold focus:ring-4 focus:ring-gold/20 ${
        invalid ? 'border-rb-red' : 'border-ink/15'
      } ${value ? 'text-ink' : 'text-ink/35'}`}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%23a8861c' stroke-width='2' fill='none'/%3E%3C/svg%3E\")",
      }}
    >
      <option value="">{placeholder}</option>
      {options.some((o) => o.group)
        ? [...new Set(options.map((o) => o.group ?? ''))].map((g) => (
            <optgroup key={g} label={g || 'Otros'}>
              {options.filter((o) => (o.group ?? '') === g).map(renderOption)}
            </optgroup>
          ))
        : options.map(renderOption)}
    </select>
  )
}
