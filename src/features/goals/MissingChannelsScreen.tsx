import { useEffect, useRef } from 'react'
import { Button } from '@/ui/Button'
import { cellsWithUnits, missingCells, type ChannelSplit } from './channelSplit'
import { shiftReport, type SalesKey, type SalesUnits, type Shift } from './sales'

export function MissingChannelsScreen({
  units,
  split,
  shift,
  pending,
  onBack,
  onChoose,
  onSave,
}: {
  units: SalesUnits
  split: ChannelSplit
  shift: Shift
  pending: boolean
  onBack: () => void
  onChoose: (key: SalesKey) => void
  onSave: () => void
}) {
  const back = useRef<HTMLButtonElement>(null)
  const cells = cellsWithUnits(units, split)
  const missing = missingCells(units, split).length
  const report = shiftReport(shift, units)
  useEffect(() => {
    back.current?.focus()
  }, [])

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <button ref={back} type="button" className="min-h-11 self-start text-sm underline" onClick={onBack}>
        ← Volver a las ventas
      </button>
      <p className="font-semibold text-ink">Antes de guardar, falta elegir de dónde salieron:</p>
      {cells.map((cell) => (
        <div key={cell.key} className="flex min-w-0 items-center gap-2 text-sm">
          <div className="min-w-0 flex-1 break-words">
            <p className="font-semibold text-ink">
              {report.rows.find((row) => row.key === cell.key)?.label} · {cell.units}{' '}
              {cell.units === 1 ? 'venta' : 'ventas'}
            </p>
            {cell.over > 0 && <p className="text-rb-red">Te pasaste por {cell.over}</p>}
          </div>
          {cell.state === 'complete' ? (
            <span className="text-emerald-700">✓</span>
          ) : (
            <Button variant="secondary" className="shrink-0" onClick={() => onChoose(cell.key)}>
              {cell.over ? 'Revisar' : 'Elegir'}
            </Button>
          )}
        </div>
      ))}
      <p aria-live="polite" className="font-semibold text-ink">
        {missing
          ? `Te ${missing === 1 ? 'falta 1' : `faltan ${missing}`} de ${cells.length} casillas`
          : '✓ Todo listo'}
      </p>
      {!missing && (
        <Button disabled={pending} onClick={onSave}>
          {pending ? 'Guardando…' : 'Guardar'}
        </Button>
      )}
    </div>
  )
}
