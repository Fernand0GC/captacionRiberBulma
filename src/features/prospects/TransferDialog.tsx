import { useState } from 'react'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { useToast } from '@/ui/Toast'
import { useTransferClients, useTransferPreview } from './api'
import { suggestTransferQuotas, transferButtonLabel, transferCounter, transferReady, TRANSFER_REASON_LABEL, type TransferReason } from './transferRules'

export function TransferDialog({ from, initialReason = null, onClose }: {
  from: string; initialReason?: TransferReason | null; onClose: () => void
}) {
  const preview = useTransferPreview(from)
  const transfer = useTransferClients()
  const toast = useToast()
  const [reason, setReason] = useState<TransferReason | null>(initialReason)
  const [selected, setSelected] = useState<string[]>([])
  const [excluded, setExcluded] = useState<string[]>([])
  const [quotas, setQuotas] = useState<Record<string, number>>({})
  const [showClients, setShowClients] = useState(false)
  const data = preview.data
  const count = data?.clients.length ?? 0
  const total = count - excluded.length
  const recipients = data?.recipients.filter((r) => selected.includes(r.id)) ?? []
  const recalculate = (ids: string[], excludedIds: string[]) =>
    setQuotas(suggestTransferQuotas(count - excludedIds.length, data?.recipients.filter((r) => ids.includes(r.id)) ?? []))
  const sum = Object.values(quotas).reduce((a, b) => a + b, 0)
  const counter = transferCounter(sum, total, data?.from.full_name ?? '…', reason)
  async function save() {
    if (!reason || !transferReady(total, quotas, reason)) return
    try {
      const result = await transfer.mutateAsync({ from, reason, quotas: recipients.map((r) => ({ to_user: r.id, n: quotas[r.id] ?? 0 })), exclude: excluded })
      toast(`✓ ${result.moved} clientes traspasados`, 'success')
      onClose()
    } catch { /* shown in dialog */ }
  }
  return <Dialog open onOpenChange={(open) => !open && onClose()}
    title={`Traspasar clientes de ${data?.from.full_name ?? '…'}`} description={`${count} clientes en proceso`}>
    <div className="flex max-h-[70vh] min-w-0 flex-col gap-4 overflow-y-auto text-sm">
      {preview.isError && <p className="text-rb-red">{(preview.error as Error).message}</p>}
      <div role="radiogroup" aria-label="Motivo" className="grid grid-cols-3 gap-2">
        {(Object.keys(TRANSFER_REASON_LABEL) as TransferReason[]).map((item) =>
          <button key={item} role="radio" aria-checked={reason === item} onClick={() => setReason(item)}
            className={`min-h-11 rounded-xl border px-1 ${reason === item ? 'bg-ink text-white' : 'bg-white'}`}>
            {TRANSFER_REASON_LABEL[item]}
          </button>)}
      </div>
      <div className="max-h-48 overflow-y-auto rounded-xl border border-ink/10">
        {data?.recipients.map((r) => <div key={r.id} className="flex flex-wrap items-center gap-2 border-b p-2 last:border-0">
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <input type="checkbox" checked={selected.includes(r.id)} onChange={(e) => { const ids = e.target.checked ? [...selected, r.id] : selected.filter((id) => id !== r.id); setSelected(ids); recalculate(ids, excluded) }} />
            <span className="truncate">{r.full_name} · Ya tiene {r.load}</span>
          </label>
          {selected.includes(r.id) && <label className="flex items-center gap-1">Recibe
            <input type="number" min="0" aria-label={`Recibe ${r.full_name}`} value={quotas[r.id] ?? 0}
              onChange={(e) => setQuotas((old) => ({ ...old, [r.id]: Number(e.target.value) }))}
              className="w-16 rounded-lg border px-2 py-1" /></label>}
        </div>)}
      </div>
      <button type="button" className="self-start text-gold-dark underline" onClick={() => setShowClients((v) => !v)}>
        Ver los {count} clientes
      </button>
      {showClients && <div className="max-h-48 overflow-y-auto rounded-xl border border-ink/10">
        {data?.clients.map((c) => <label key={c.id} className="flex items-center gap-2 border-b p-2 last:border-0">
          <input type="checkbox" checked={!excluded.includes(c.id)} onChange={(e) => { const ids = e.target.checked ? excluded.filter((id) => id !== c.id) : [...excluded, c.id]; setExcluded(ids); recalculate(selected, ids) }} />
          {c.full_name}
        </label>)}
      </div>}
      <div className="min-w-0">
        <p className={`break-words ${counter.ok ? '' : 'font-semibold text-rb-red'}`}>{counter.text}</p>
        {counter.warning && <p className="text-rb-red">{counter.warning}</p>}
      </div>
      {transfer.isError && <p className="text-rb-red">{(transfer.error as Error).message}</p>}
      <Button disabled={!transferReady(total, quotas, reason) || transfer.isPending} onClick={() => void save()}>
        {transferButtonLabel(sum, total)}
      </Button>
    </div>
  </Dialog>
}
