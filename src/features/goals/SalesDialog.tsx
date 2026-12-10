import { useEffect, useRef, useState } from 'react'
import { digits, NUMERIC_INPUT } from '@/lib/numeric'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { useToast } from '@/ui/Toast'
import { useSaveDailySales, useSaveFullDaySales, type DailySalesShift } from './api'
import { emptyUnits, SALES_KEYS, shiftReport, type SalesKey, type Shift } from './sales'
import { MissingChannelsScreen } from './MissingChannelsScreen'
import { ChannelSplitPanel } from './ChannelSplitPanel'
import {
  changeMessage,
  channelCoverage,
  missingCells,
  shouldAsk,
  splitAssigned,
  splitState,
  splitSummary,
  type ChannelOption,
  type ChannelSplit,
} from './channelSplit'
import { inputCls } from './styles'

export function SalesDialog({
  branch,
  branchName,
  day,
  shift,
  saved,
  removable,
  options,
  onClose,
}: {
  branch: number
  branchName: string
  day: string
  shift: Shift
  saved: DailySalesShift | null
  options: ChannelOption[]
  removable: boolean
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Partial<Record<SalesKey, string>>>({})
  const [split, setSplit] = useState<ChannelSplit>(saved?.channels ?? {})
  const [panel, setPanel] = useState<{ key: SalesKey; message: string | null } | null>(null)
  const [showMissing, setShowMissing] = useState(false)
  const inputs = useRef<Partial<Record<SalesKey, HTMLInputElement | null>>>({})
  const previous = useRef<Partial<Record<SalesKey, number>>>({})
  const nextFocus = useRef<SalesKey | null>(null)
  const content = useRef<HTMLDivElement>(null)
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

  const panelRow = report.rows.find((row) => row.key === panel?.key)

  function closePanel() {
    if (!panel) return
    const index = SALES_KEYS.indexOf(panel.key)
    nextFocus.current = showMissing ? null : (SALES_KEYS[Math.min(index + 1, SALES_KEYS.length - 1)] ?? null)
    setPanel(null)
  }

  useEffect(() => {
    if (!panel && nextFocus.current) {
      inputs.current[nextFocus.current]?.focus()
      nextFocus.current = null
    }
  }, [panel, showMissing])

  useEffect(() => {
    const dialog = content.current?.closest('dialog')
    if (!dialog || (!panel && !showMissing)) return
    const key = panel?.key
    function cancel(event: Event) {
      event.preventDefault()
      if (key) {
        const index = SALES_KEYS.indexOf(key)
        nextFocus.current = showMissing
          ? null
          : (SALES_KEYS[Math.min(index + 1, SALES_KEYS.length - 1)] ?? null)
        setPanel(null)
      } else {
        setShowMissing(false)
        nextFocus.current = SALES_KEYS[0]
      }
    }
    dialog.addEventListener('cancel', cancel)
    return () => dialog.removeEventListener('cancel', cancel)
  }, [panel, showMissing])

  function ask(key: SalesKey) {
    const prev = previous.current[key] ?? units[key]
    if (shouldAsk(prev, units[key])) {
      previous.current[key] = units[key]
      setPanel({ key, message: changeMessage(prev, units[key], splitAssigned(split, key)) })
    }
  }

  async function submit(remove: boolean) {
    if (pending || (!remove && panel)) return
    if (!remove && missingCells(units, split).length) {
      setShowMissing(true)
      return
    }
    if (remove && !window.confirm(`¿Quitar las ventas de la ${label}?`)) return
    setError(undefined)
    try {
      if (!remove && newMorning && fullDay) await saveFullDay.mutateAsync({ units, channels: split })
      else await save.mutateAsync({ shift, units: remove ? null : units, channels: split })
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
      <div ref={content} className="flex min-w-0 flex-col gap-4">
        {panel && panelRow ? (
          <ChannelSplitPanel
            key={panel.key}
            label={panelRow.label}
            units={panelRow.value}
            cell={split[panel.key] ?? {}}
            options={options}
            message={panel.message}
            onChange={(cell) => setSplit((s) => ({ ...s, [panel.key]: cell }))}
            onClose={closePanel}
          />
        ) : showMissing ? (
          <MissingChannelsScreen
            units={units}
            split={split}
            shift={shift}
            pending={pending}
            onBack={() => {
              nextFocus.current = SALES_KEYS[0]
              setShowMissing(false)
            }}
            onChoose={(key) => setPanel({ key, message: null })}
            onSave={() => void submit(false)}
          />
        ) : (
          <>
            {report.rows.map((row) => (
              <div
                key={row.key}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem] items-center gap-3 text-sm font-semibold text-ink/80"
              >
                <span className="break-words">{row.label}</span>
                <input
                  {...NUMERIC_INPUT}
                  ref={(element) => {
                    inputs.current[row.key] = element
                  }}
                  onFocus={() => {
                    previous.current[row.key] = units[row.key]
                  }}
                  onBlur={() => ask(row.key)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      ask(row.key)
                    }
                  }}
                  aria-label={row.label}
                  className={`${inputCls} min-w-0`}
                  disabled={pending}
                  placeholder="0"
                  value={draft[row.key] ?? saved?.units[row.key] ?? ''}
                  onChange={(e) => {
                    const value = digits(e.target.value)
                    setDraft((d) => ({ ...d, [row.key]: value }))
                    if (Number(value) === 0)
                      setSplit((s) => {
                        const next = { ...s }
                        delete next[row.key]
                        return next
                      })
                  }}
                />
                {row.value > 0 && (
                  <button
                    type="button"
                    className={`col-span-2 text-left text-xs ${
                      splitState(row.value, split, row.key) === 'over'
                        ? 'text-rb-red'
                        : splitState(row.value, split, row.key) === 'complete'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                    }`}
                    onClick={() => setPanel({ key: row.key, message: null })}
                  >
                    {splitSummary(row.value, split, row.key, options)}
                  </button>
                )}
              </div>
            ))}
            <p className="text-xl font-bold tabular-nums text-ink" aria-live="polite">
              {report.title}: {report.total}
            </p>
            <p className="text-sm text-ink/70">{channelCoverage(units, split)}</p>
            {newMorning && (
              <label className="flex items-start gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={fullDay}
                  disabled={pending}
                  onChange={(e) => setFullDay(e.target.checked)}
                />
                Es el día completo (no habrá reporte de la tarde)
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" className="flex-1" onClick={onClose}>
                Cancelar
              </Button>
              <Button className="flex-1" disabled={pending} onClick={() => void submit(false)}>
                {pending ? 'Guardando…' : 'Guardar'}
              </Button>
            </div>
            {saved && removable && (
              <Button variant="secondary" disabled={pending} onClick={() => void submit(true)}>
                Quitar este reporte
              </Button>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-rb-red">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}
