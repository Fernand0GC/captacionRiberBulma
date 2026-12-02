import { useState } from 'react'
import { spokenTime, suggestEnd, unusualHours } from '@/lib/time12'
import { TimeField } from '@/ui/TimeField'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import { useToast } from '@/ui/Toast'
import { useSaveOuting } from './api'
import {
  fmtDuration,
  outingMinutes,
  overlapping,
  overlapText,
  parseBs,
  validateOuting,
  zoneSuggestions,
  type Outing,
  type OutingDraft,
  type OutingsData,
} from './outings'

export function OutingDialog({
  volunteer,
  outing,
  data,
  today,
  online,
  onClose,
}: {
  volunteer: { id: string; full_name: string }
  outing?: Outing
  data: OutingsData
  today: string
  online: boolean
  onClose: () => void
}) {
  const [draft, setDraft] = useState<OutingDraft>(() =>
    outing
      ? {
          id: outing.id,
          volunteer_id: outing.volunteer_id,
          work_date: outing.work_date,
          start_time: outing.start_time,
          end_time: outing.end_time,
          paid: String(outing.paid),
          zone: outing.zone,
          subchannel_id: outing.subchannel_id,
        }
      : {
          volunteer_id: volunteer.id,
          work_date: today,
          start_time: '',
          end_time: '',
          paid: '',
          zone: '',
          subchannel_id: null,
        },
  )
  const [attempted, setAttempted] = useState(false)
  const save = useSaveOuting()
  const toast = useToast()
  const errors = attempted ? validateOuting(draft) : {}
  const conflict = overlapping(draft, data.outings)
  const suggestedEnd = suggestEnd(draft.start_time, draft.end_time)
  const unusual = unusualHours(draft.start_time, draft.end_time)
  const duration = outingMinutes(draft.start_time, draft.end_time)
  const suggestions = zoneSuggestions(data.zones, draft.zone)
  const strategies = [...data.strategies]
  if (outing && !strategies.some((s) => s.id === outing.subchannel_id))
    strategies.push({ id: outing.subchannel_id, name: outing.subchannel_name })
  const change = <K extends keyof OutingDraft>(key: K, value: OutingDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))
  async function submit() {
    setAttempted(true)
    const paid = parseBs(draft.paid)
    if (
      !online ||
      save.isPending ||
      conflict ||
      !strategies.length ||
      paid === null ||
      Object.keys(validateOuting(draft)).length
    )
      return
    try {
      await save.mutateAsync({ ...draft, paid })
      toast(outing ? '✓ Salida actualizada' : '✓ Salida registrada', 'success')
      onClose()
    } catch {
      /* La mutación conserva el error en el diálogo. */
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      title={outing ? 'Editar salida' : 'Registrar salida'}
      description={volunteer.full_name}
    >
      <form
        ref={(form) => {
          // El diálogo nativo usa este atributo al abrirse con showModal().
          form
            ?.querySelector<HTMLInputElement | HTMLSelectElement>(
              data.can_edit_past ? 'input[type="date"]' : 'select',
            )
            ?.setAttribute('autofocus', '')
        }}
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Field label="Fecha" required>
          {(id) => (
            <TextInput
              id={id}
              type="date"
              required
              max={today}
              min={data.can_edit_past ? undefined : today}
              value={draft.work_date}
              onChange={(e) => change('work_date', e.target.value)}
            />
          )}
        </Field>
        <TimeField
          label="Inicio"
          required
          autoFocus={!data.can_edit_past}
          error={suggestedEnd ? undefined : errors.time}
          value={draft.start_time}
          onChange={(value) => change('start_time', value)}
        />
        <TimeField
          label="Fin"
          required
          value={draft.end_time}
          onChange={(value) => change('end_time', value)}
        />
        {suggestedEnd && (
          <div className="rounded-2xl bg-sand p-3 text-sm" aria-live="polite">
            <p>¿Terminó a las {spokenTime(suggestedEnd)}?</p>
            <Button variant="secondary" className="mt-2" onClick={() => change('end_time', suggestedEnd)}>
              Sí, {suggestedEnd}
            </Button>
          </div>
        )}
        {unusual && (
          <p className="rounded-2xl bg-sand p-3 text-sm" aria-live="polite">
            ¿Seguro? Ese horario es de madrugada o de noche.
          </p>
        )}
        {duration > 0 && (
          <p className="text-sm tabular-nums" aria-live="polite">
            Duración: {fmtDuration(duration)}
          </p>
        )}
        <Field label="Pago (Bs)" required error={errors.paid}>
          {(id, describedBy) => (
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute top-3.5 left-4 text-ink/50">
                Bs
              </span>
              <TextInput
                id={id}
                aria-describedby={describedBy}
                className="pl-12"
                inputMode="decimal"
                value={draft.paid}
                onChange={(e) => change('paid', e.target.value)}
              />
            </div>
          )}
        </Field>
        <Field label="Zona" required error={errors.zone}>
          {(id, describedBy) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              value={draft.zone}
              maxLength={80}
              onChange={(e) => change('zone', e.target.value)}
            />
          )}
        </Field>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((zone) => (
              <Button
                key={zone}
                variant="secondary"
                className="min-h-10 max-w-full px-3 text-sm break-words"
                onClick={() => change('zone', zone)}
              >
                {zone}
              </Button>
            ))}
          </div>
        )}
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-semibold">
            Estrategia<span className="text-gold-dark"> *</span>
          </legend>
          <div role="radiogroup" aria-label="Estrategia" className="flex flex-wrap gap-2">
            {strategies.map((strategy) => (
              <Button
                key={strategy.id}
                role="radio"
                aria-checked={draft.subchannel_id === strategy.id}
                variant={draft.subchannel_id === strategy.id ? 'dark' : 'secondary'}
                className="max-w-full rounded-full px-3 text-sm break-words"
                onClick={() => change('subchannel_id', strategy.id)}
              >
                {strategy.name}
              </Button>
            ))}
          </div>
          {!strategies.length && (
            <p className="text-sm text-ink/60">
              No hay estrategias de volanteo en el Catálogo (canal Volantes).
            </p>
          )}
          {errors.strategy && (
            <p role="alert" className="mt-2 text-sm text-rb-red">
              {errors.strategy}
            </p>
          )}
        </fieldset>
        {conflict && (
          <p role="alert" className="rounded-2xl bg-sand p-3 text-sm">
            {overlapText(conflict)}
          </p>
        )}
        {save.isError && (
          <p role="alert" className="text-sm text-rb-red">
            {save.error.message}
          </p>
        )}
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" disabled={save.isPending} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="submit"
            className="flex-1"
            disabled={!online || save.isPending || !!conflict || !strategies.length}
          >
            {save.isPending ? 'Guardando…' : 'Guardar salida'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
