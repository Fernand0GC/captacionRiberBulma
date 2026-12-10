import { useEffect, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { fillRemaining, remainingText, visibleOptions, type ChannelOption } from './channelSplit'

export function ChannelSplitPanel({
  label,
  units,
  cell,
  options,
  message,
  onChange,
  onClose,
}: {
  label: string
  units: number
  cell: Record<string, number>
  options: ChannelOption[]
  message: string | null
  onChange: (cell: Record<string, number>) => void
  onClose: () => void
}) {
  const [showAll, setShowAll] = useState(false)
  const back = useRef<HTMLButtonElement>(null)
  const assigned = Object.values(cell).reduce((sum, n) => sum + n, 0)
  const missing = Math.max(0, units - assigned)
  useEffect(() => {
    back.current?.focus()
  }, [])

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <button ref={back} type="button" className="min-h-11 self-start text-sm underline" onClick={onClose}>
        ← Volver
      </button>
      <p className="break-words font-bold text-ink">
        {label}: {units} ventas
      </p>
      <p className="font-semibold text-ink">¿De dónde salieron?</p>
      <p
        aria-live="polite"
        className={`text-lg font-semibold ${assigned > units ? 'text-rb-red' : 'text-ink'}`}
      >
        {remainingText(units, assigned)}
      </p>
      {missing > 0 && (
        <p className="text-sm text-ink/70">
          Toca el nombre de un medio para poner ahí todas las que faltan.
        </p>
      )}
      {message && <p className="text-sm text-ink/70">{message}</p>}
      {visibleOptions(options, cell, showAll).map((option) => (
        <div key={option.id} className="flex min-w-0 items-center gap-2 text-sm">
          <button
            type="button"
            className={`min-h-11 min-w-0 flex-1 break-words text-left disabled:opacity-40 ${missing > 0 ? 'underline decoration-dotted underline-offset-4' : ''}`}
            aria-label={`Poner las que faltan en ${option.name}`}
            disabled={!missing}
            onClick={() => onChange(fillRemaining(units, cell, option.id))}
          >
            {option.name}
          </button>
          <button
            type="button"
            className="h-11 w-11 shrink-0 rounded-xl border border-ink/20 disabled:opacity-40"
            aria-label={`Quitar uno de ${option.name}`}
            disabled={!cell[option.id]}
            onClick={() => onChange({ ...cell, [option.id]: (cell[option.id] ?? 0) - 1 })}
          >
            −
          </button>
          <span className="w-9 shrink-0 text-center tabular-nums">{cell[option.id] ?? 0}</span>
          <button
            type="button"
            className="h-11 w-11 shrink-0 rounded-xl border border-ink/20 disabled:opacity-40"
            aria-label={`Sumar uno a ${option.name}`}
            disabled={assigned >= units}
            onClick={() => onChange({ ...cell, [option.id]: (cell[option.id] ?? 0) + 1 })}
          >
            +
          </button>
        </div>
      ))}
      {!showAll && options.filter((o) => o.active).length > 5 && (
        <Button variant="secondary" onClick={() => setShowAll(true)}>
          Ver los {options.filter((o) => o.active).length} medios
        </Button>
      )}
      <Button disabled={assigned !== units} onClick={onClose}>
        {missing ? (missing === 1 ? 'Falta 1' : `Faltan ${missing}`) : 'Listo ✓'}
      </Button>
    </div>
  )
}
