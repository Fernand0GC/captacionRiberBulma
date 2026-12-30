import { useMemo, useState } from 'react'
import { Button } from '@/ui/Button'
import {
  available,
  buildComparison,
  comparisonValues,
  cumulative,
  lines,
  names,
  stockValues,
  topSellers,
  type Comparison,
  type Line,
  type Report,
} from './logic'
import { input, Table, useNightSearch } from './Table'

const periods = ['july', 'november', 'current'] as const
const colors = { july: '#7285a2', november: '#b27d25', current: '#123e73' }
function Chart({ data, line, month }: { data: Comparison; line: Line; month: string }) {
  const { search, change } = useNightSearch()
  const [hover, setHover] = useState<number>()
  const daily = search.modo === 'dia'
  const series = useMemo(() => cumulative(data, line, daily ? 'daily' : 'cumulative'), [data, line, daily])
  const titles = { july: 'Julio 2026', november: 'Noviembre 2026', current: month }
  const days = Array.from({ length: 31 }, (_, i) => i)
  const max = Math.max(
    1,
    ...Object.values(series)
      .flat()
      .filter((v) => v !== null),
  )
  const x = (i: number) => 60 + i * 21
  const y = (v: number) => 245 - (215 * v) / max
  const ticks = [...new Set([0, Math.round(max / 2), max])]
  const values = (i: number) => periods.map((k) => series[k][i] ?? 'Sin dato')
  return (
    <section className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-bold">Ventas por día · {names[line]}</h2>
        {['Acumulado', 'Solo ese día'].map((label, i) => (
          <Button
            key={label}
            variant={daily === (i === 1) ? 'dark' : 'ghost'}
            aria-pressed={daily === (i === 1)}
            onClick={() => change({ modo: i ? 'dia' : 'acumulado' })}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        {periods.map((k) => (
          <span key={k} className={k === 'current' ? 'font-bold' : ''}>
            <span style={{ color: colors[k] }}>━━ </span>
            {titles[k]}
            {series[k][0] === null ? ' · Sin dato' : ''}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto">
        <svg
          role="group"
          aria-label="Unidades vendidas por día del mes"
          viewBox="0 0 720 280"
          className="mx-auto w-full min-w-[540px] max-w-4xl"
          onMouseLeave={() => setHover(undefined)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1="60" x2="690" y1={y(t)} y2={y(t)} stroke="#dedede" />
              <text x="53" y={y(t) + 5} textAnchor="end" fontSize="13">
                {t}
              </text>
            </g>
          ))}
          <path d="M60 25V245H690" stroke="#555" fill="none" />
          {periods.map((k) => (
            <g key={k} fill={colors[k]}>
              <polyline
                points={series[k].flatMap((v, i) => (v === null ? [] : [x(i) + ',' + y(v)])).join(' ')}
                fill="none"
                stroke={colors[k]}
                strokeWidth={k === 'current' ? 4 : 2}
              />
              {series[k].map(
                (v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 2.5} />,
              )}
            </g>
          ))}
          {days.map((i) => (
            <g key={i}>
              {i % 3 === 0 && (
                <text x={x(i)} y="267" textAnchor="middle" fontSize="14">
                  {i + 1}
                </text>
              )}
              <rect
                tabIndex={0}
                aria-label={
                  `Día ${i + 1}. ` + periods.map((k, j) => titles[k] + ' ' + values(i)[j]).join(', ')
                }
                x={x(i) - 10}
                width="21"
                y="20"
                height="230"
                fill={hover === i ? '#123e7318' : 'transparent'}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(undefined)}
                onClick={() => setHover(i)}
              />
            </g>
          ))}
        </svg>
      </div>
      <p className="text-sm tabular-nums">
        {hover === undefined
          ? 'Pasa el cursor o enfoca un día para ver las unidades.'
          : `Día ${hover + 1} · ` + periods.map((k, j) => titles[k] + ' ' + values(hover)[j]).join(' · ')}
      </p>
      <details>
        <summary className="cursor-pointer font-semibold">Ver tabla del gráfico</summary>
        <Table
          id="grafico"
          first="Día"
          title={daily ? 'Solo ese día' : 'Acumulado'}
          groups={[{ title: 'Unidades', labels: periods.map((k) => titles[k]) }]}
          rows={days.map((i) => ({ name: String(i + 1), values: values(i) }))}
        />
      </details>
    </section>
  )
}

export function ComparisonView({ data, report }: { data: Comparison; report: Report }) {
  const { search, change } = useNightSearch()
  const line = lines.find((l) => l === search.linea) ?? 'phones'
  const mode = search.agrupar === 'brand' || search.agrupar === 'type' ? search.agrupar : 'model'
  const month = data.day.slice(0, 7)
  const name = new Intl.DateTimeFormat('es', { month: 'long', timeZone: 'UTC' }).format(new Date(data.day))
  const monthName = name.charAt(0).toUpperCase() + name.slice(1) + ' ' + month.slice(0, 4)
  const comparison = buildComparison(data)
  const top = available(data.branches, month) ? topSellers(data.top, month, line, mode) : []
  const all = search.todos === '1'
  const labels = ['Crédito', 'Contado', 'Total']
  return (
    <>
      <label className="flex flex-wrap items-center gap-2 font-semibold">
        Línea
        <select
          className={input}
          value={line}
          onChange={(e) => change({ linea: e.target.value, todos: undefined })}
        >
          {lines.map((l) => (
            <option key={l} value={l}>
              {names[l]}
            </option>
          ))}
        </select>
      </label>
      <Table
        id="comparacion"
        title={'Ventas del 1 al ' + data.day.slice(-2) + ' · ' + names[line]}
        groups={[
          { title: monthName, labels },
          ...['Julio 2026', 'Noviembre 2026'].map((title) => ({ title, labels: [...labels, 'Variación'] })),
        ]}
        rows={comparison.rows.map((r) => ({ name: r.name, values: comparisonValues(r, line) }))}
        total={comparison.total ? comparisonValues(comparison.total, line) : undefined}
      />
      <Table
        id="dias"
        title="Días de stock"
        groups={[{ title: 'Según ventas de los últimos 14 días', labels: lines.map((l) => names[l]) }]}
        rows={report.rows.map((r) => ({ name: r.name, values: stockValues(r.noData ? null : r) }))}
        total={report.total ? stockValues(report.total) : undefined}
      />
      <Chart data={data} line={line} month={monthName} />
      <label className="flex flex-wrap items-center gap-2 font-semibold">
        Más vendidos por
        <select
          className={input}
          value={mode}
          onChange={(e) => change({ agrupar: e.target.value, todos: undefined })}
        >
          <option value="model">Modelo</option>
          <option value="brand">Marca</option>
          <option value="type">Tipo</option>
        </select>
      </label>
      <Table
        id="ranking"
        title={'Más vendidos · ' + monthName}
        first={{ model: 'Modelo', brand: 'Marca', type: 'Tipo' }[mode]}
        groups={[{ title: names[line], labels: ['Unidades'] }]}
        rows={(all ? top : top.slice(0, 10)).map((r) => ({ name: r.name, values: [r.units] }))}
      />
      {top.length > 10 && (
        <Button variant="secondary" onClick={() => change({ todos: all ? undefined : '1' })}>
          {all ? 'Ver los 10 primeros' : 'Ver todos'}
        </Button>
      )}
    </>
  )
}
