import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { MdFileDownload } from 'react-icons/md'
import { useAuth } from '@/features/auth/AuthProvider'
import { useBranchScope } from '@/features/auth/useBranchScope'
import { Card } from '@/features/dashboard/charts'
import { useBranches } from '@/features/prospects/api'
import { fmtDate } from '@/features/prospects/format'
import { laPazDate } from '@/lib/dates'
import { digits, NUMERIC_INPUT } from '@/lib/numeric'
import { Button } from '@/ui/Button'
import { PageTitle } from '@/ui/PageTitle'
import { useToast } from '@/ui/Toast'
import {
  GOAL_KEYS,
  GOAL_LABEL,
  useDailyConfig,
  useGoalMutation,
  useGoalsForDay,
  useMonthly,
  type GoalKey,
  type GoalSet,
} from './api'
import { GoalProgress } from './GoalProgress'
import { AllBranchesSalesTab } from './AllBranchesSalesTab'
import { DailySalesTab } from './DailySalesTab'
import { canSetSalesGoals, SALES_LINE_LABEL, SALES_LINE_NAME, SALES_LINES } from './sales'
import { inputCls } from './styles'
import {
  channelBreakdown,
  channelGoalText,
  filterByLine,
  monthlyTotals,
  shownGoalKeys,
  todaySubtitle,
  type LineFilter,
} from './logic'

const EMPTY: GoalSet = { captures: null, contacts: null, potential: null, sales: null }

function GoalInputs({
  value,
  onChange,
  idPrefix,
  lockedKeys,
}: {
  value: GoalSet
  onChange: (v: GoalSet) => void
  idPrefix: string
  lockedKeys: GoalKey[]
}) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {GOAL_KEYS.map((k: GoalKey) => (
        <label
          key={k}
          className="flex flex-col gap-1 text-sm font-semibold text-ink/70"
          htmlFor={`${idPrefix}-${k}`}
        >
          {GOAL_LABEL[k]}
          <input
            id={`${idPrefix}-${k}`}
            disabled={lockedKeys.includes(k)}
            {...NUMERIC_INPUT}
            placeholder="Sin meta"
            value={value[k] ?? ''}
            onChange={(e) => {
              const n = digits(e.target.value)
              onChange({ ...value, [k]: n === '' ? null : Number(n) })
            }}
            className={inputCls}
          />
          {lockedKeys.includes(k) && (
            <span className="text-xs font-normal text-ink/45">La pone gerencia</span>
          )}
        </label>
      ))}
    </div>
  )
}

function DailyTab({ branch }: { branch: number }) {
  const { profile } = useAuth()
  const canSetSales = profile ? canSetSalesGoals(profile.role) : false
  const toast = useToast()
  const today = laPazDate(new Date())
  const cfg = useDailyConfig(branch)
  const todayGoals = useGoalsForDay(branch)
  const breakdown = channelBreakdown(todayGoals.data?.by_channel ?? [])
  const setBase = useGoalMutation<GoalSet>('set_daily_base', (g) => ({ p_branch: branch, g }))
  const setOverride = useGoalMutation<{ day: string; g: (GoalSet & { note?: string }) | null }>(
    'set_daily_override',
    (v) => ({
      p_branch: branch,
      p_day: v.day,
      g: v.g,
    }),
  )

  const [base, setBaseVal] = useState<GoalSet | null>(null)
  const [day, setDay] = useState(today)
  const [adj, setAdj] = useState<GoalSet | null>(null)
  const [note, setNote] = useState('')
  const [adjFor, setAdjFor] = useState('')

  const savedBase: GoalSet = cfg.data?.base ? { ...EMPTY, ...cfg.data.base } : EMPTY
  const baseValue = base ?? savedBase
  const existing = cfg.data?.overrides.find((o) => o.day === day)
  // Al cambiar de día, el formulario del ajuste arranca con el ajuste guardado o con la base.
  if (cfg.data && adjFor !== `${day}|${existing?.day ?? ''}`) {
    setAdjFor(`${day}|${existing?.day ?? ''}`)
    setAdj(existing ? { ...EMPTY, ...existing } : savedBase)
    setNote(existing?.note ?? '')
  }

  const run = async (p: Promise<unknown>, ok: string) => {
    try {
      await p
      toast(ok, 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Card title="Hoy" subtitle={todayGoals.data ? todaySubtitle(todayGoals.data) : 'Meta base'}>
        {!todayGoals.data ? (
          <p className="text-ink/45">Cargando…</p>
        ) : shownGoalKeys(todayGoals.data).length > 0 ? (
          <GoalProgress data={todayGoals.data} />
        ) : (
          <p className="text-ink/45">Todavía no hay metas. Carga la meta base abajo.</p>
        )}
        {breakdown && (
          <div className="min-w-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-left text-sm tabular-nums">
                <caption className="pb-2 text-left font-semibold">Por canal</caption>
                <thead>
                  <tr className="border-b border-ink/10 text-ink/50">
                    {[
                      'Canal',
                      'Meta',
                      'Captados',
                      '%',
                      ...(breakdown.showShares ? ['Meta compart.', 'Compartidas'] : []),
                    ].map((heading) => (
                      <th key={heading} scope="col" className="py-2 pr-3 font-semibold">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {breakdown.rows.map((row) => (
                    <tr key={row.channel} className="border-b border-ink/5">
                      <th scope="row" className="py-2 pr-3 font-normal">
                        {row.channel}
                      </th>
                      <td className="py-2 pr-3">{channelGoalText(row)}</td>
                      <td className="py-2 pr-3">{row.result}</td>
                      <td className="py-2 pr-3">{row.pct}</td>
                      {breakdown.showShares && (
                        <td className="py-2 pr-3">
                          {row.share_goal === 0 && (row.share_goal_na ?? 0) > 0
                            ? 'No corresponde'
                            : row.share_goal}
                        </td>
                      )}
                      {breakdown.showShares && <td className="py-2 pr-3">{row.share_result}</td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-bold">
                    <th scope="row" className="py-2 pr-3">
                      {breakdown.total.channel}
                    </th>
                    <td className="py-2 pr-3">{breakdown.total.goal}</td>
                    <td className="py-2 pr-3">{breakdown.total.result}</td>
                    <td className="py-2 pr-3">{breakdown.total.pct}</td>
                    {breakdown.showShares && <td className="py-2 pr-3">{breakdown.total.share_goal}</td>}
                    {breakdown.showShares && <td className="py-2 pr-3">{breakdown.total.share_result}</td>}
                  </tr>
                </tfoot>
              </table>
            </div>
            <Link
              to="/planificacion"
              className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2"
            >
              Ver detalle en Planificación
            </Link>
          </div>
        )}
      </Card>

      <Card
        title="Meta base"
        subtitle="Se aplica todos los días. Deja vacío lo que no tenga meta. Si el día tiene Planificación, la meta de Captaciones sale de ahí."
      >
        <GoalInputs
          lockedKeys={canSetSales ? [] : ['sales']}
          idPrefix="base"
          value={baseValue}
          onChange={setBaseVal}
        />
        <div>
          <Button
            disabled={setBase.isPending}
            onClick={() =>
              void run(
                (async () => {
                  await setBase.mutateAsync(baseValue)
                  setBaseVal(null)
                })(),
                '✓ Meta base guardada',
              )
            }
          >
            Guardar meta base
          </Button>
        </div>
      </Card>

      <Card
        title="Ajustar un día"
        subtitle="Para un día puntual (feria, feriado, campaña). Reemplaza la base solo ese día."
      >
        <label className="flex max-w-xs flex-col gap-1 text-sm font-semibold text-ink/70">
          Día
          <input
            type="date"
            value={day}
            min={today}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className={inputCls}
          />
        </label>
        <GoalInputs
          lockedKeys={canSetSales ? [] : ['sales']}
          idPrefix="adj"
          value={adj ?? EMPTY}
          onChange={setAdj}
        />
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink/70">
          Motivo <span className="font-normal text-ink/40">(opcional)</span>
          <input
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ej.: Feria del barrio"
            className={inputCls}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={setOverride.isPending}
            onClick={() =>
              void run(setOverride.mutateAsync({ day, g: { ...(adj ?? EMPTY), note } }), '✓ Ajuste guardado')
            }
          >
            Guardar ajuste
          </Button>
          {existing && (
            <Button
              variant="secondary"
              disabled={setOverride.isPending}
              onClick={() =>
                void run(setOverride.mutateAsync({ day, g: null }), 'Ajuste quitado: vuelve la base')
              }
            >
              Quitar ajuste
            </Button>
          )}
        </div>
        {cfg.data && cfg.data.overrides.filter((o) => o.day >= today).length > 0 && (
          <ul className="flex flex-col gap-1 border-t border-ink/5 pt-3 text-sm">
            {cfg.data.overrides
              .filter((o) => o.day >= today)
              .map((o) => (
                <li key={o.day}>
                  <button
                    type="button"
                    onClick={() => setDay(o.day)}
                    className="text-left underline-offset-2 hover:underline"
                  >
                    <strong>{fmtDate(`${o.day}T12:00:00-04:00`)}</strong>
                    {o.note && ` · ${o.note}`} ·{' '}
                    {GOAL_KEYS.filter((k) => o[k] !== null)
                      .map((k) => `${GOAL_LABEL[k].split(' ')[0]} ${o[k]}`)
                      .join(', ')}
                  </button>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function MonthlyTab({ branch, isGlobal }: { branch: number | undefined; isGlobal: boolean }) {
  const { profile } = useAuth()
  const canSetSales = profile ? canSetSalesGoals(profile.role) : false
  const toast = useToast()
  const [month, setMonth] = useState(laPazDate(new Date()).slice(0, 7))
  const rows = useMonthly(`${month}-01`, branch)
  const setGoal = useGoalMutation<{ branch: number; line: string; units: number | null }>(
    'set_monthly_goal',
    (v) => ({
      p_branch: v.branch,
      p_line: v.line,
      p_month: `${month}-01`,
      p_units: v.units,
    }),
  )
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [line, setLine] = useState<LineFilter>('all')
  const [exporting, setExporting] = useState(false)
  // La tabla, el Total y el Excel usan las mismas filas: lo que se ve es lo que se exporta.
  const visible = filterByLine(rows.data ?? [], line)
  const totals = visible.length > 0 ? monthlyTotals(visible) : null
  const lineOptions: { v: LineFilter; label: string }[] = [
    { v: 'all', label: 'Todas' },
    ...SALES_LINES.map((l) => ({ v: l, label: SALES_LINE_NAME[l] })),
  ]

  async function doExport() {
    setExporting(true)
    try {
      const { exportMonthly } = await import('./exportMonthly')
      const branchName =
        branch === undefined ? 'Todas las sucursales' : (visible[0]?.branch_name ?? 'Sucursal')
      const lineName = line === 'all' ? 'Todas las líneas' : SALES_LINE_NAME[line]
      const n = await exportMonthly(visible, month, branchName, lineName)
      toast(n ? '✓ Excel descargado' : 'No hay filas para exportar', n ? 'success' : 'info')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setExporting(false)
    }
  }

  async function save(branchId: number, line: string, key: string) {
    const raw = draft[key]
    if (raw === undefined) return
    try {
      await setGoal.mutateAsync({
        branch: branchId,
        line,
        units: raw === '' ? null : Math.max(0, Number(raw)),
      })
      setDraft((d) => {
        const n = { ...d }
        delete n[key]
        return n
      })
      toast('✓ Meta mensual guardada', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <Card
      title="Ventas por línea (mensual)"
      subtitle="Ventas cargadas a mano en el mes; Del sistema muestra el conteo automático como referencia"
      actions={
        <Button
          variant="secondary"
          className="min-h-11 text-sm"
          disabled={exporting || visible.length === 0}
          onClick={() => void doExport()}
        >
          <MdFileDownload aria-hidden className="mr-1 inline h-5 w-5" />{' '}
          {exporting ? 'Descargando…' : 'Excel'}
        </Button>
      }
    >
      <label className="flex max-w-xs flex-col gap-1 text-sm font-semibold text-ink/70">
        Mes
        <input
          type="month"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
          className={inputCls}
        />
      </label>
      <div className="flex flex-col gap-1">
        <span id="monthly-line-label" className="text-sm font-semibold text-ink/70">
          Línea
        </span>
        <div role="group" aria-labelledby="monthly-line-label" className="flex gap-2 overflow-x-auto pb-1">
          {lineOptions.map((o) => {
            const active = line === o.v
            return (
              <button
                key={o.v}
                type="button"
                aria-pressed={active}
                onClick={() => setLine(o.v)}
                className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition ${
                  active
                    ? 'border-gold bg-gold-gradient text-ink shadow-gold'
                    : 'border-ink/15 bg-white text-ink/70 hover:bg-sand'
                }`}
              >
                {o.label}
              </button>
            )
          })}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead>
            <tr className="border-b border-ink/10 text-ink/50">
              {[
                ...(isGlobal ? ['Sucursal'] : []),
                'Línea',
                'Meta',
                'Vendidas',
                'Crédito',
                'Contado',
                'Saldo',
                'Avance',
                'Obj. por día',
                'Del sistema',
              ].map((h) => (
                <th key={h} scope="col" className="py-2 pr-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const key = `${r.branch_id}|${r.line}`
              const pct = r.goal ? Math.round((r.sales / r.goal) * 100) : null
              return (
                <tr key={key} className="border-b border-ink/5 last:border-0">
                  {isGlobal && <td className="py-2 pr-3">{r.branch_name}</td>}
                  <td className="py-2 pr-3 font-semibold">{SALES_LINE_LABEL[r.line]}</td>
                  <td className="py-2 pr-3">
                    {canSetSales ? (
                      <input
                        {...NUMERIC_INPUT}
                        aria-label={`Meta ${SALES_LINE_LABEL[r.line]} ${r.branch_name}`}
                        placeholder="—"
                        value={draft[key] ?? r.goal ?? ''}
                        onChange={(e) => setDraft((d) => ({ ...d, [key]: digits(e.target.value) }))}
                        onBlur={() => void save(r.branch_id, r.line, key)}
                        className="min-h-10 w-24 rounded-lg border border-ink/15 px-2 tabular-nums"
                      />
                    ) : (
                      (r.goal ?? '—')
                    )}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{r.sales}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.sales_credit}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.sales_cash}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.goal !== null ? r.remaining : '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{pct !== null ? `${pct}%` : '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.daily_target ?? '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.system_sales}</td>
                </tr>
              )
            })}
          </tbody>
          {totals && (
            <tfoot>
              <tr className="border-t-2 border-ink/15 font-bold">
                <th scope="row" colSpan={isGlobal ? 2 : 1} className="py-2 pr-3">
                  Total
                </th>
                <td className="py-2 pr-3 tabular-nums">{totals.goal ?? '—'}</td>
                <td className="py-2 pr-3 tabular-nums">{totals.sales}</td>
                <td className="py-2 pr-3 tabular-nums">{totals.salesCredit}</td>
                <td className="py-2 pr-3 tabular-nums">{totals.salesCash}</td>
                <td className="py-2 pr-3 tabular-nums">{totals.remaining ?? '—'}</td>
                <td className="py-2 pr-3 tabular-nums">{totals.pct !== null ? `${totals.pct}%` : '—'}</td>
                <td className="py-2 pr-3 tabular-nums">{totals.dailyTarget ?? '—'}</td>
                <td className="py-2 pr-3 tabular-nums">{totals.systemSales}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  )
}

/** Metas: diarias por sucursal y etapa (base + ajustes) y mensuales de ventas por línea. */
export function GoalsPage() {
  const { profile } = useAuth()
  const scope = useBranchScope()
  const isGlobal = scope.canPick
  const branches = useBranches()
  const [branchSel, setBranchSel] = useState<number | 'all'>('all')
  const [day, setDay] = useState(() => laPazDate(new Date()))
  const [tab, setTab] = useState<'sales' | 'daily' | 'monthly'>('sales')
  const isSupervisor = profile?.role === 'field_supervisor'
  const activeTab = isSupervisor ? 'sales' : tab
  const branch = isGlobal
    ? branchSel === 'all'
      ? activeTab === 'monthly'
        ? scope.fallback
        : undefined
      : branchSel
    : (profile?.branch_id ?? undefined)
  const tabs = [
    { v: 'sales' as const, label: 'Ventas del día' },
    ...(!isSupervisor
      ? [
          { v: 'daily' as const, label: 'Diarias' },
          { v: 'monthly' as const, label: 'Mensuales' },
        ]
      : []),
  ]
  const branchName = branches.data?.find((b) => b.id === branch)?.name

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6">
      <PageTitle
        title="Metas"
        subtitle={branchName ?? (isGlobal ? scope.allLabel : undefined)}
        actions={
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {isGlobal && (
              <select
                aria-label="Sucursal"
                value={branch ?? ''}
                onChange={(e) => setBranchSel(e.target.value ? Number(e.target.value) : 'all')}
                className="min-h-10 max-w-full rounded-full border border-ink/15 bg-white px-3 text-sm"
              >
                {(activeTab !== 'monthly' || scope.allowAll) && (
                  <option value="">
                    {activeTab === 'sales'
                      ? scope.allLabel
                      : activeTab === 'monthly'
                        ? 'Todas las sucursales'
                        : 'Elegir sucursal…'}
                  </option>
                )}
                {scope.options?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
      />
      <div
        className="flex w-full min-w-0 overflow-x-auto border-b border-ink/10"
        role="tablist"
        aria-label="Tipo de meta"
      >
        {tabs.map((t) => (
          <button
            key={t.v}
            id={`goals-tab-${t.v}`}
            type="button"
            role="tab"
            aria-selected={activeTab === t.v}
            aria-controls="goals-panel"
            tabIndex={activeTab === t.v ? 0 : -1}
            onClick={() => setTab(t.v)}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
              e.preventDefault()
              const buttons = Array.from(
                e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
              )
              const current = buttons.indexOf(e.currentTarget)
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? buttons.length - 1
                    : (current + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
              buttons[next]?.focus()
              buttons[next]?.click()
            }}
            className={`min-h-11 shrink-0 border-b-2 px-3 py-3 text-sm focus-visible:outline-gold ${
              activeTab === t.v ? 'border-gold font-bold text-ink' : 'border-transparent text-ink/60'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id="goals-panel" role="tabpanel" aria-labelledby={`goals-tab-${activeTab}`} className="min-w-0">
        {activeTab === 'sales' ? (
          branch ? (
            <DailySalesTab
              key={branch}
              branch={branch}
              branchName={branchName ?? 'Sucursal'}
              day={day}
              setDay={setDay}
            />
          ) : scope.salesAll ? (
            <AllBranchesSalesTab day={day} setDay={setDay} onBranch={setBranchSel} />
          ) : (
            <p className="rounded-3xl bg-white p-8 text-center text-ink/50 ring-1 ring-ink/5">
              Elige una sucursal para ver y cargar sus ventas del día.
            </p>
          )
        ) : activeTab === 'daily' ? (
          branch ? (
            <DailyTab key={branch} branch={branch} />
          ) : (
            <p className="rounded-3xl bg-white p-8 text-center text-ink/50 ring-1 ring-ink/5">
              Elige una sucursal para ver y poner sus metas diarias.
            </p>
          )
        ) : (
          <MonthlyTab branch={branch} isGlobal={isGlobal && branch === undefined} />
        )}
      </div>
    </main>
  )
}
