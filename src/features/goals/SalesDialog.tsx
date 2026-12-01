import { useState } from 'react'
import { digits, NUMERIC_INPUT } from '@/lib/numeric'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { useToast } from '@/ui/Toast'
import { useSaveDailySales, useSaveFullDaySales, type DailySalesShift } from './api'
import { emptyUnits, SALES_KEYS, shiftReport, type SalesKey, type Shift } from './sales'
import { inputCls } from './styles'

export function SalesDialog({ branch, branchName, day, shift, saved, removable, onClose }: {
  branch: number
  branchName: string
  day: string
  shift: Shift
  saved: DailySalesShift | null
  removable: boolean
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Partial<Record<SalesKey, string>>>({})
  const [fullDay, setFullDay] = useState(false)
  const [error, setError] = useState<string>()
  const save = useSaveDailySales(branch, day)
  const saveFullDay = useSaveFullDaySales(branch, day)
  const toast = useToast()
  const pending = save.isPending || saveFullDay.isPending
  const label = shift === 'morning' ? 'mañana' : 'tarde'
  const units = { ...(saved?.units ?? emptyUnits()) }
  for (const key of SALES_KEYS) {
    if (draft[key] !== undefined) units[key] = Number(draft[key])
  }
  const report = shiftReport(shift, units)
  const newMorning = shift === 'morning' && !saved

  async function submit(remove: boolean) {
    if (pending) return
    if (remove && !window.confirm(`¿Quitar las ventas de la ${label}?`)) return
    setError(undefined)
    try {
      if (!remove && newMorning && fullDay) await saveFullDay.mutateAsync(units)
      else await save.mutateAsync({ shift, units: remove ? null : units })
      toast(`✓ Ventas de la ${label} ${remove ? 'quitadas' : 'guardadas'}`, 'success')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Ventas de la ${label.toUpperCase()} · ${day.split('-').reverse().join('/')} · ${branchName}`}
    >
      <div className="flex min-w-0 flex-col gap-4">
        {report.rows.map((row) => (
          <label key={row.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem] items-center gap-3 text-sm font-semibold text-ink/80">
            <span className="break-words">{row.label}</span>
            <input
              {...NUMERIC_INPUT}
              aria-label={row.label}
              className={`${inputCls} min-w-0`}
              disabled={pending}
              placeholder="0"
              value={draft[row.key] ?? saved?.units[row.key] ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, [row.key]: digits(e.target.value) }))}
            />
          </label>
        ))}
        <p className="text-xl font-bold tabular-nums text-ink" aria-live="polite">
          {report.title}: {report.total}
        </p>
        {newMorning && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-1" checked={fullDay} disabled={pending} onChange={(e) => setFullDay(e.target.checked)} />
            Es el día completo (no habrá reporte de la tarde)
          </label>
        )}
        {error && <p role="alert" className="text-sm font-medium text-rb-red">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancelar</Button>
          <Button className="flex-1" disabled={pending} onClick={() => void submit(false)}>
            {pending ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
        {saved && removable && (
          <Button variant="secondary" disabled={pending} onClick={() => void submit(true)}>Quitar este reporte</Button>
        )}
      </div>
    </Dialog>
  )
}
