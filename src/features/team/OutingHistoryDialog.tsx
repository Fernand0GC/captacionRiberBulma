import { useState } from 'react'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { useToast } from '@/ui/Toast'
import { useDeleteOuting } from './api'
import { fmtBs, fmtDuration, outingDayLabel, plural, summarize, type Outing } from './outings'

export function OutingHistoryDialog({
  volunteer,
  outings,
  today,
  online,
  onClose,
  onEdit,
}: {
  volunteer: { id: string; full_name: string }
  outings: Outing[]
  today: string
  online: boolean
  onClose: () => void
  onEdit: (outing: Outing) => void
}) {
  const rows = outings
    .filter((o) => o.volunteer_id === volunteer.id)
    .sort((a, b) => `${b.work_date}${b.start_time}`.localeCompare(`${a.work_date}${a.start_time}`))
  const totals = summarize(rows, { from: '0000-01-01', to: today })
  const [removing, setRemoving] = useState<Outing | null>(null)
  const remove = useDeleteOuting()
  const toast = useToast()
  async function confirm() {
    if (!removing || !online || remove.isPending) return
    try {
      await remove.mutateAsync(removing.id)
      setRemoving(null)
      toast('Salida quitada', 'success')
    } catch {
      /* Se muestra el error sin perder la confirmación. */
    }
  }
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => !open && onClose()}
        title={`Salidas de ${volunteer.full_name}`}
        description="Últimos 90 días"
      >
        <p className="mb-4 text-sm tabular-nums">
          {plural(totals.outings, 'salida', 'salidas')} · {fmtDuration(totals.minutes)} · {fmtBs(totals.paid)}{' '}
          · {plural(totals.captures, 'captado', 'captados')}
        </p>
        {!rows.length ? (
          <p>Todavía no tiene salidas registradas.</p>
        ) : (
          <ul className="flex min-w-0 flex-col gap-3">
            {rows.map((o) => (
              <li key={o.id} className="min-w-0 rounded-2xl bg-white p-3 ring-1 ring-ink/10">
                <p className="font-semibold">{outingDayLabel(o.work_date, today)}</p>
                <p className="text-sm tabular-nums">
                  {o.start_time}–{o.end_time} · {fmtDuration(o.minutes)}
                </p>
                <p className="text-sm break-words text-ink/60">
                  {o.zone} · {o.subchannel_name}
                </p>
                <p className="mt-1 tabular-nums">
                  {fmtBs(o.paid)} · {plural(o.captures, 'captado', 'captados')}
                </p>
                {o.can_edit && (
                  <div className="mt-2 flex gap-2">
                    <Button
                      variant="secondary"
                      disabled={!online || remove.isPending}
                      onClick={() => onEdit(o)}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="danger"
                      disabled={!online || remove.isPending}
                      onClick={() => {
                        remove.reset()
                        setRemoving(o)
                      }}
                    >
                      Quitar
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <Button variant="secondary" className="mt-4 w-full" onClick={onClose}>
          Cerrar
        </Button>
      </Dialog>
      {removing && (
        <Dialog
          open
          onOpenChange={(open) => !open && !remove.isPending && setRemoving(null)}
          title={`¿Quitar la salida del ${removing.work_date.slice(8, 10)}/${removing.work_date.slice(5, 7)}?`}
        >
          {remove.isError && (
            <p role="alert" className="mb-3 text-sm text-rb-red">
              {remove.error.message}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" disabled={remove.isPending} onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button variant="danger" disabled={!online || remove.isPending} onClick={() => void confirm()}>
              {remove.isPending ? 'Quitando…' : 'Quitar'}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
