import { callResultError, isCallTask } from './callList'
import { useState } from 'react'
import { digits, NUMERIC_INPUT } from '@/lib/numeric'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import { useToast } from '@/ui/Toast'
import { setAssignmentResult, useOrgCatalog, useOrgMutation, type Assignment } from './api'
import { resultFields } from './logic'

const NOTES_MAX = 300

const asText = (n: number | null) => (n === null ? '' : String(n))
/** '' = sin resultado; undefined = número inválido. */
const parseResult = (raw: string): number | null | undefined => {
  if (raw === '') return null
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 && n <= 9999 ? n : undefined
}

/**
 * Resultado y comentario de una asignación (spec 003, US2). Desde la 004 pide «Captados» y «Compartidas» por
 * separado, según las marcas de la fila o si ya hay meta o resultado cargado. Vacío = vuelve a «sin resultado».
 * Spec 040: las tareas por cumplimiento solo piden «¿Se hizo?», salvo números ya guardados.
 */
export function ResultDialog({ assignment: a, onClose }: { assignment: Assignment; onClose: () => void }) {
  const example = useOrgCatalog().data?.subchannels.find((s) => s.id === a.subchannel_id)?.result_example
  const toast = useToast()
  const save = useOrgMutation(setAssignmentResult)
  const calls = isCallTask(a)
  const [made, setMade] = useState(asText(a.calls_made ?? null))
  const [result, setResult] = useState(asText(a.result))
  const [shareResult, setShareResult] = useState(asText(a.share_result))
  const [done, setDone] = useState(a.done)
  const { done: showDone, capture: showCapture, share: showShare } = resultFields(a)
  const [notes, setNotes] = useState(a.result_notes ?? '')
  const [err, setErr] = useState<string>()

  async function submit() {
    const n = calls || showCapture ? parseResult(result) : a.result
    const sn = showShare ? parseResult(shareResult) : a.share_result
    if (n === undefined)
      return setErr(
        calls
          ? 'Las llamadas efectivas tienen que ser un número entero entre 0 y 9999.'
          : 'Los captados tienen que ser un número entero entre 0 y 9999.',
      )
    const mn = calls ? parseResult(made) : null
    if (mn === undefined) return setErr('Las llamadas hechas tienen que ser un número entero entre 0 y 9999.')
    if (calls) {
      const message = callResultError(a.call_list ?? null, mn, n)
      if (message) return setErr(message)
    }
    if (sn === undefined) return setErr('Las compartidas tienen que ser un número entero entre 0 y 9999.')
    // Se avisa y no se recorta: lo escrito queda en el campo para que la persona lo acorte.
    if (notes.trim().length > NOTES_MAX) return setErr(`El comentario admite hasta ${NOTES_MAX} caracteres.`)
    try {
      await save.mutateAsync({
        id: a.id,
        calls_made: mn,
        result: n,
        share_result: sn,
        done: showDone ? done : a.done,
        result_notes: notes,
      })
      toast('✓ Resultado guardado', 'success')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const over = notes.trim().length > NOTES_MAX
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Resultado"
      description={`${a.person} · ${a.channel}${a.subchannel ? ` · ${a.subchannel}` : ''}`}
    >
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
        {a.notes && <p className="text-sm text-ink/70">Indicaciones: {a.notes}</p>}
        {example && <p className="text-sm text-ink/70">Ejemplo: {example}</p>}
        {showDone && !calls && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold text-ink/80">¿Se hizo?</legend>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={done === true ? 'primary' : 'secondary'}
                aria-pressed={done === true}
                onClick={() => setDone(done === true ? null : true)}
              >
                Hecho
              </Button>
              <Button
                variant={done === false ? 'primary' : 'secondary'}
                aria-pressed={done === false}
                onClick={() => setDone(done === false ? null : false)}
              >
                No hecho
              </Button>
            </div>
          </fieldset>
        )}
        {calls && (
          <ResultField
            label="Llamadas hechas"
            goal={a.call_list ?? null}
            hint={`Lista: ${a.call_list ?? '—'}`}
            value={made}
            onChange={setMade}
          />
        )}
        {(calls || showCapture) && (
          <ResultField
            label={calls ? 'Llamadas efectivas' : 'Captados'}
            goal={a.goal}
            hint={a.goal_na ? 'Meta: no corresponde' : undefined}
            value={result}
            onChange={setResult}
          />
        )}
        {showShare && (
          <ResultField
            label="Compartidas"
            goal={a.share_goal}
            hint={a.share_goal_na ? 'Meta: no corresponde' : undefined}
            value={shareResult}
            onChange={setShareResult}
          />
        )}
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink/80">
          <span>
            Comentario <span className="font-normal text-ink/40">(opcional)</span>
          </span>
          <textarea
            value={notes}
            rows={3}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej.: 5 ventas concretadas"
            aria-invalid={over || undefined}
            className={`rounded-2xl border bg-white px-4 py-3 text-base font-normal outline-none focus:border-gold focus:ring-4 focus:ring-gold/20 ${over ? 'border-rb-red' : 'border-ink/15'}`}
          />
          <span
            className={`text-right text-xs font-normal tabular-nums ${over ? 'text-rb-red' : 'text-ink/40'}`}
          >
            {notes.trim().length}/{NOTES_MAX}
          </span>
        </label>
        {err && <p className="text-sm font-medium text-rb-red">{err}</p>}
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function ResultField({
  label,
  hint,
  goal,
  value,
  onChange,
}: {
  label: string
  hint?: string
  goal: number | null
  value: string
  onChange: (v: string) => void
}) {
  return (
    <Field label={label} hint={hint ?? (goal !== null ? `Meta: ${goal}` : 'Sin meta')}>
      {(id, describedBy) => (
        <TextInput
          id={id}
          aria-describedby={describedBy}
          {...NUMERIC_INPUT}
          value={value}
          placeholder="Vacío = sin resultado"
          onChange={(e) => onChange(digits(e.target.value))}
        />
      )}
    </Field>
  )
}
