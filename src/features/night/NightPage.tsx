import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { laPazDate } from '@/lib/dates'
import { supabase } from '@/lib/supabase'
import { Button } from '@/ui/Button'
import { PageTitle } from '@/ui/PageTitle'
import { formatWhen } from '@/features/transit/logic'
import { canChangeNightCutover } from '@/features/auth/access'
import { useAuth } from '@/features/auth/AuthProvider'
import { CutoverSetting } from './CutoverSetting'
import { cutoverNotice, hasKardex, selectScope, type NightData, type Comparison, type Kardex } from './logic'
import { ReportView } from './ReportView'
import { ComparisonView } from './ComparisonView'
import { KardexView } from './KardexView'
import { input, useNightSearch } from './Table'

const tabs = { reporte: 'Reporte', comparativas: 'Comparativas', kardex: 'Kárdex' }
type Responses = { night_report: NightData; night_comparison: Comparison; night_kardex: Kardex }
function useReading<K extends keyof Responses>(name: K, day: string, branch?: number, enabled = true) {
  return useQuery({
    queryKey: [name, day, branch ?? null],
    enabled,
    staleTime: 0,
    refetchInterval: day === laPazDate(new Date()) ? 300000 : false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(name, { p_day: day, p_branch: branch ?? null })
      if (error || !data) throw new Error('No se pudo leer el reporte.')
      return data as Responses[K]
    },
  })
}
export function NightPage() {
  const { profile } = useAuth()
  const { search, change } = useNightSearch()
  const today = laPazDate(new Date())
  const date = search.dia
  const day =
    date &&
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    date <= today &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date)
      ? date
      : today
  const tab = search.vista === 'comparativas' || search.vista === 'kardex' ? search.vista : 'reporte'
  const query = useReading('night_report', day)
  const data = query.data
  const notice = data && cutoverNotice(data.today, data.last_day)
  const branch = data?.branches.find((b) => String(b.id) === search.sucursal)?.id
  const report = useMemo(() => data && selectScope(data, branch), [data, branch])
  const comparison = useReading('night_comparison', day, branch, !!data && tab === 'comparativas')
  const kardex = useReading('night_kardex', day, undefined, !!data && tab === 'kardex')
  const requested = report?.rows.find((r) => String(r.id) === search.detalle)?.id
  const detail = kardex.data?.rows.find((k) => k.branch_id === requested && hasKardex(k))?.branch_id
  const equipment = useReading('night_kardex', day, detail, tab === 'kardex' && detail !== undefined)
  const active = [
    query,
    ...(tab === 'comparativas'
      ? [comparison]
      : tab === 'kardex'
        ? [kardex, ...(detail !== undefined ? [equipment] : [])]
        : []),
  ]
  const failedRefresh = active.find((q) => q.isRefetchError)
  const retry = () => {
    for (const q of active) if (q === query || data) void q.refetch()
  }
  const [downloadError, setDownloadError] = useState(false)
  async function download() {
    if (!report) return
    setDownloadError(false)
    try {
      const { exportNight } = await import('./exportNight')
      await exportNight(report)
    } catch {
      setDownloadError(true)
    }
  }
  const afterCutover = data && day > data.last_day
  const hasReading = report?.rows.some((r) => !r.noData)
  return (
    <main className="mx-auto grid min-w-0 max-w-screen-2xl grid-cols-1 gap-4 p-3 [overflow-wrap:anywhere] sm:p-6">
      <PageTitle
        title="Reporte de la noche"
        actions={
          hasReading &&
          tab === 'reporte' && (
            <Button variant="secondary" onClick={() => void download()}>
              Descargar Excel
            </Button>
          )
        }
      />
      {downloadError && <p role="alert">No se pudo descargar el Excel.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Día
          <input
            className={input}
            type="date"
            max={today}
            value={day}
            onChange={(e) => change({ dia: e.target.value || undefined, detalle: undefined })}
          />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Sucursal
          <select
            className={input}
            value={branch ?? ''}
            onChange={(e) => change({ sucursal: e.target.value || undefined, detalle: undefined })}
          >
            <option value="">Todas</option>
            {data?.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <Button variant="secondary" onClick={retry} disabled={active.some((q) => q.isFetching)}>
          Actualizar
        </Button>
      </div>
      <nav aria-label="Vistas del reporte" className="flex flex-wrap gap-1">
        {Object.entries(tabs).map(([key, label]) => (
          <button
            key={key}
            className="min-h-11 rounded-xl px-3 text-sm font-semibold aria-pressed:bg-ink aria-pressed:text-gold-light"
            aria-pressed={tab === key}
            onClick={() => change({ vista: key })}
          >
            {label}
          </button>
        ))}
      </nav>
      {data && profile && canChangeNightCutover(profile) && <CutoverSetting lastDay={data.last_day} />}
      {notice && <p role="alert">{notice}</p>}
      {report?.oldest && <p>Leído a las {formatWhen(report.oldest).slice(-5)} · La Paz</p>}
      {report?.failed && !failedRefresh && (
        <p role="alert">
          No se pudo actualizar a las {formatWhen(report.failed).slice(-5)}.{' '}
          {hasReading ? 'Se muestra lo anterior.' : 'Sin dato'}
        </p>
      )}
      {active.some((q) => q.isError) && (
        <p role="alert">
          {failedRefresh
            ? `No se pudo actualizar a las ${formatWhen(new Date(failedRefresh.errorUpdatedAt).toISOString()).slice(-5)}. Se muestra lo anterior.`
            : 'No se pudo completar la lectura.'}{' '}
          <Button variant="secondary" onClick={retry}>
            Reintentar
          </Button>
        </p>
      )}
      {active.some((q) => q.isLoading) && <p role="status">Cargando…</p>}
      {report && !hasReading && !afterCutover && (
        <p>{day === today ? 'Todavía no hay lectura de hoy.' : 'No se guardó el reporte de ese día.'}</p>
      )}
      {report && tab === 'reporte' && (hasReading || afterCutover) && <ReportView report={report} />}
      {report && tab === 'comparativas' && comparison.data && (
        <ComparisonView report={report} data={comparison.data} />
      )}
      {report && tab === 'kardex' && kardex.data && (
        <KardexView
          report={report}
          data={kardex.data}
          detail={detail === undefined ? undefined : equipment.data}
        />
      )}
    </main>
  )
}
