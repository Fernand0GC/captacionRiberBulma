import { Badge } from '@/ui/Badge'
import type { SyncStatus } from './useSyncStatus'

export function SyncBadge({ status }: { status: SyncStatus }) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-live="polite">
      {!status.online && status.blocked === 0 && <Badge tone="neutral">● Sin conexión</Badge>}
      {status.pending > 0 ? (
        <Badge tone="warning">↑ {status.pending === 1 ? '1 por subir' : `${status.pending} por subir`}</Badge>
      ) : (
        status.online && status.blocked === 0 && <Badge tone="success">✓ Todo subido</Badge>
      )}
      {status.blocked > 0 && <Badge tone="danger">{status.blocked} con problema — avisa a tu encargado</Badge>}
      {status.problems?.map((p) => <p key={p.id} role="alert" className="w-full rounded-xl bg-rb-red/10 p-3 text-sm text-rb-red">
        <strong>{p.name}</strong>: {p.message}
      </p>)}
    </div>
  )
}
