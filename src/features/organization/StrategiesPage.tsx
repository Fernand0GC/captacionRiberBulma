import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useAuth } from '@/features/auth/AuthProvider'
import { Button } from '@/ui/Button'
import { TextInput } from '@/ui/Field'
import { PageTitle } from '@/ui/PageTitle'
import { useToast } from '@/ui/Toast'
import { useOrgCatalog, type Catalog, type Subchannel } from './api'
import { formatResultDateTime } from './logic'
import { StrategyEditor } from './StrategyEditor'

const columns = {
  nombre: 'Nombre',
  donde: 'Dónde',
  canal: 'Canal',
  cuando: 'Cuándo toca',
  meta: 'Meta',
  estado: 'Estado',
  cambio: 'Último cambio',
}
type Key = keyof typeof columns
const keys = Object.keys(columns) as Key[]
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
function target(s: Subchannel) {
  const parts = []
  if (s.uses_call_list)
    parts.push(`${s.list_per_hour ?? '—'} en lista y ${s.goal_per_hour ?? '—'} efectivas por hora`)
  else if (s.uses_goal)
    parts.push(s.goal_fixed ? s.goal_fixed + ' por tarea' : (s.goal_per_hour ?? '—') + ' por hora')
  if (s.uses_share_goal)
    parts.push(
      s.share_fixed
        ? s.share_fixed + ' compartidas por tarea'
        : (s.share_per_hour ?? '—') + ' compartidas por hora',
    )
  return parts.join(' · ') || 'Sin número'
}
function rowsFor(c: Catalog) {
  return c.subchannels.map((sub) => {
    const channel = c.channels.find((x) => x.id === sub.channel_id)
    const parent = c.strategies.find((x) => x.id === channel?.strategy_id)
    const active = sub.active && channel?.active && parent?.active
    return {
      sub,
      nombre: sub.name,
      donde: parent?.name ?? '—',
      canal: channel?.name ?? '—',
      cuando: sub.when_due || '—',
      meta: target(sub),
      estado: !active ? 'Pausada' : sub.instructions?.trim() ? 'Activa' : 'Sin guía',
      cambio: formatResultDateTime(sub.updated_at ?? null) ?? '—',
    }
  })
}
async function exportRows(rows: ReturnType<typeof rowsFor>) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Estrategias', { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.addRow([...Object.values(columns), 'Cómo se realiza', 'Ejemplo de resultado', 'Lugar obligatorio'])
  ws.getRow(1).font = { bold: true }
  for (const row of rows)
    ws.addRow([
      ...keys.map((k) => row[k]),
      row.sub.instructions,
      row.sub.result_example,
      row.sub.place_required ? 'Sí' : 'No',
    ])
  ws.columns.forEach((column, i) => {
    column.width = [38, 18, 25, 28, 35, 16, 21, 55, 40, 20][i]
    column.alignment = { wrapText: true, vertical: 'top' }
  })
  ws.autoFilter = 'A1:J1'
  const url = URL.createObjectURL(
    new Blob([await wb.xlsx.writeBuffer()], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'estrategias.xlsx'
  link.click()
  URL.revokeObjectURL(url)
}

export function StrategiesPage() {
  const q = useOrgCatalog()
  const toast = useToast()
  const { profile } = useAuth()
  const editable = ['admin', 'general_manager', 'sales_lead'].includes(profile?.role ?? '')
  const [editor, open] = useState<Subchannel | 'new' | null>(null)
  const search = useSearch({ from: '/app/manage/estrategias' })
  const navigate = useNavigate()
  function update(patch: Record<string, string>) {
    const next = Object.fromEntries(Object.entries({ ...search, ...patch }).filter(([, value]) => value))
    void navigate({ to: '/estrategias', search: next, replace: true })
  }
  const sort = keys.find((k) => k === search.orden) ?? 'nombre'
  const desc = search.dir === 'desc'
  const all = q.data ? rowsFor(q.data) : []
  const rows = all
    .filter(
      (r) =>
        keys.every((k) => !search[k] || normalize(r[k]).includes(normalize(search[k]))) &&
        normalize([r.nombre, r.cuando, r.sub.instructions, r.sub.result_example].join(' ')).includes(
          normalize(search.q ?? ''),
        ),
    )
    .sort((a, b) => {
      const order =
        sort === 'cambio'
          ? Date.parse(a.sub.updated_at ?? '1970-01-01') - Date.parse(b.sub.updated_at ?? '1970-01-01')
          : a[sort].localeCompare(b[sort], 'es', { numeric: true, sensitivity: 'base' })
      return desc ? -order : order
    })
  function header(k: Key) {
    return (
      <div className="flex min-w-28 flex-col">
        <button
          className="min-h-11 text-left font-semibold"
          onClick={() => update({ orden: k, dir: sort === k && !desc ? 'desc' : 'asc' })}
        >
          {columns[k]} {sort === k ? (desc ? '↓' : '↑') : '↕'}
        </button>
        <input
          type="search"
          className="min-h-11 w-full rounded-xl border border-ink/15 bg-white px-2 font-normal"
          aria-label={'Filtrar por ' + columns[k]}
          placeholder="Filtrar…"
          value={search[k] ?? ''}
          onChange={(e) => update({ [k]: e.target.value })}
        />
      </div>
    )
  }
  const detail = (s: Subchannel) => (
    <button
      className="min-h-11 text-left font-semibold break-words underline decoration-gold underline-offset-4"
      onClick={() => open(s)}
    >
      {s.name}
    </button>
  )
  return (
    <main className="mx-auto flex min-w-0 max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6">
      <PageTitle
        title="Estrategias"
        subtitle="Guías para todas las sucursales"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={!rows.length}
              onClick={async () => {
                try {
                  await exportRows(rows)
                } catch (e) {
                  toast((e as Error).message, 'error')
                }
              }}
            >
              Excel
            </Button>
            {editable && <Button onClick={() => open('new')}>Nueva estrategia</Button>}
          </div>
        }
      />
      <section className="min-w-0 space-y-3 rounded-3xl bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <TextInput
            className="min-w-0 flex-auto sm:max-w-sm"
            type="search"
            aria-label="Buscar por nombre o texto"
            placeholder="Buscar por nombre o texto"
            value={search.q ?? ''}
            onChange={(e) => update({ q: e.target.value })}
          />
          <Button
            variant="ghost"
            onClick={() => void navigate({ to: '/estrategias', search: {}, replace: true })}
          >
            Limpiar filtros
          </Button>
          <span role="status" className="text-sm">
            {rows.length} de {all.length} estrategias
          </span>
        </div>
        <details className="lg:hidden">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Filtros y orden</summary>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {keys.map((k) => (
              <div key={k}>{header(k)}</div>
            ))}
          </div>
        </details>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {keys.map((k) => (
                  <th
                    scope="col"
                    className="px-2 pb-3"
                    key={k}
                    aria-sort={sort === k ? (desc ? 'descending' : 'ascending') : 'none'}
                  >
                    {header(k)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.sub.id} className="border-t border-ink/10 hover:bg-gold/5">
                  {keys.map((k) => (
                    <td className="max-w-64 px-2 py-2 break-words" key={k}>
                      {k === 'nombre' ? detail(r.sub) : r[k]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 lg:hidden">
          {rows.map((r) => (
            <article key={r.sub.id} className="rounded-2xl border border-ink/10 p-3">
              {detail(r.sub)}
              <dl className="space-y-1 text-sm">
                {keys.slice(1).map((k) => (
                  <div className="grid grid-cols-[38%_1fr] gap-2" key={k}>
                    <dt className="text-ink/60">{columns[k]}</dt>
                    <dd className="min-w-0 break-words">{r[k]}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
        {q.error ? (
          <p role="alert">{q.error.message}</p>
        ) : q.isPending ? (
          <p>Cargando estrategias…</p>
        ) : (
          !rows.length && <p>No hay estrategias que coincidan con los filtros.</p>
        )}
      </section>
      {editor && q.data && (
        <StrategyEditor
          catalog={q.data}
          original={editor === 'new' ? undefined : editor}
          editable={editable}
          close={() => open(null)}
        />
      )}
    </main>
  )
}
