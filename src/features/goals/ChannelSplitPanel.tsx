import { useEffect, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { visibleOptions, type ChannelOption } from './channelSplit'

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
  const over = Math.max(0, assigned - units)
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
      {message && <p className="text-sm text-ink/70">{message}</p>}
      {visibleOptions(options, cell, showAll).map((option) => (
        <div key={option.id} className="flex min-w-0 items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 break-words">{option.name}</span>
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
      <p aria-live="polite" className={over ? 'text-rb-red' : 'text-ink'}>
        {over ? `Te pasaste por ${over}: quita ${over}.` : `Sin identificar: ${units - assigned}`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          className="flex-1"
          onClick={() => {
            onChange({})
            onClose()
          }}
        >
          No sé
        </Button>
        <Button className="flex-1" disabled={over > 0} onClick={onClose}>
          Listo
        </Button>
      </div>
    </div>
  )
}
