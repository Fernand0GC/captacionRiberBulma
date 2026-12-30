import { Card } from '@/features/dashboard/charts'
import { formatWhen } from '@/features/transit/logic'
import { Button } from '@/ui/Button'
import { useHeldUnits } from './api'
import { inputCls } from './styles'

export function HeldUnits({ branch, day }: { branch: number; day: string }) {
  const { query, save } = useHeldUnits(branch, day)
  const data = query.data
  if (data?.in_report === false) return null
  return (
    <Card title="En cobros" className="min-w-0">
      <p className="text-sm">Equipos que Cobros tiene en custodia al cierre del día.</p>
      {query.isError ? (
        <p role="alert">
          {query.error.message}{' '}
          <Button variant="ghost" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        </p>
      ) : !data ? (
        <p>Cargando…</p>
      ) : (
        <>
          <p className="text-sm text-ink/70">
            {data.updated_at
              ? `${data.updated_by_name ?? 'Sin dato'} · ${formatWhen(data.updated_at)}`
              : 'Sin cargar'}
          </p>
          <form
            key={data.updated_at}
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (!data.can_edit || save.isPending) return
              const values = new FormData(e.currentTarget)
              save.mutate({
                p_phones: Number(values.get('phones')),
                p_appliances: Number(values.get('appliances')),
              })
            }}
          >
            {(['phones', 'appliances'] as const).map((k) => (
              <label key={k} className="grid w-28 gap-1 text-sm font-semibold">
                {k === 'phones' ? 'Celulares' : 'Electro'}
                <input
                  className={inputCls}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={9999}
                  name={k}
                  defaultValue={data[k] ?? ''}
                  required
                  readOnly={!data.can_edit || save.isPending}
                />
              </label>
            ))}
            {data.can_edit && (
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? 'Guardando…' : 'Guardar'}
              </Button>
            )}
          </form>
          {save.isError && <p role="alert">{save.error.message}</p>}
        </>
      )}
    </Card>
  )
}
