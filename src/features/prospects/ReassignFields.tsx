import { REASSIGN_REASON_LABEL, type ReassignReason } from './reassignRules'

export function ReassignFields({ reason, note, onReason, onNote }: {
  reason: ReassignReason | null
  note: string
  onReason: (reason: ReassignReason) => void
  onNote: (note: string) => void
}) {
  return (
    <div className="mt-4 min-w-0 space-y-2">
      <p className="font-semibold">¿Por qué cambias el responsable?</p>
      <div role="radiogroup" aria-label="¿Por qué cambias el responsable?" className="grid grid-cols-2 gap-2">
        {(Object.keys(REASSIGN_REASON_LABEL) as ReassignReason[]).map((r) => (
          <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => onReason(r)}
            className={`min-h-11 rounded-xl border px-2 text-sm ${reason === r ? 'bg-ink text-white' : 'bg-white text-ink'}`}>
            {REASSIGN_REASON_LABEL[r]}
          </button>
        ))}
      </div>
      {reason === 'other' && <label className="block text-sm font-semibold">Observación
        <textarea value={note} onChange={(e) => onNote(e.target.value)} maxLength={300} rows={2}
          className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2 text-base font-normal" />
      </label>}
    </div>
  )
}
