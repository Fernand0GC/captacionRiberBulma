import { useSalesByChannel } from './api'
import { Card, HBars } from './charts'
import { coverageText, salesByChannelBars } from './officialSales'

export function SalesByChannelCard({ from, to, branch }: { from: string; to: string; branch?: number }) {
  const sales = useSalesByChannel(from, to, branch)
  return (
    <Card title="Ventas por medio" subtitle="Ventas cargadas por el medio que eligió cada sucursal · desde el 10/12" className="min-w-0">
      {sales.isError ? (
        <p role="alert" className="text-rb-red">No se pudo cargar las ventas por medio.</p>
      ) : !sales.data ? (
        <p className="text-ink/45">Cargando…</p>
      ) : (
        <>
          {sales.data.total > 0 ? (
            <HBars data={salesByChannelBars(sales.data)} muted={['Sin identificar']} />
          ) : (
            <p className="text-ink/45">Todavía no hay ventas cargadas en este período.</p>
          )}
          <p className="text-sm text-ink/50">{coverageText(sales.data)}</p>
        </>
      )}
    </Card>
  )
}
