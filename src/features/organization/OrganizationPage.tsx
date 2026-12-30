import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useRouterState } from '@tanstack/react-router'
import { MdFileDownload, MdHistory, MdNightsStay, MdWbSunny } from 'react-icons/md'
import { useAuth } from '@/features/auth/AuthProvider'
import { GLOBAL_ROLES } from '@/features/auth/types'
import { useBranches } from '@/features/prospects/api'
import { laPazDate } from '@/lib/dates'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { PageTitle } from '@/ui/PageTitle'
import { useToast } from '@/ui/Toast'
import { AssignmentDialog } from './AssignmentDialog'
import {
  copyDay,
  deleteAssignment,
  orgListOptions,
  SHIFT_LABEL,
  useOrgList,
  useOrgMutation,
  type Assignment,
  type Shift,
} from './api'
import { ReviewAll, ReviewPanel, ReviewButtons } from './ReviewPanel'
import { matchesReview, type ReviewFilter } from './review'
import { useReviewSummary } from './reviewApi'
import { copyDayMessage } from './copyDay'
import { callScore, callText, isCallTask } from './callList'
import { ResultDialog } from './ResultDialog'
import { StrategySummary, EXECUTION_LABEL, type SummarySelection } from './StrategySummary'
import {
  addDays,
  applyFilters,
  compliance,
  crossingKeys,
  taskKey,
  daysBetween,
  defaultShiftFilter,
  executionStatus,
  filterOptions,
  goalsText,
  groupByPerson,
  groupRows,
  registeredLine,
  resultState,
  resultComment,
  totals,
  verifiedText,
  type FilterKey,
  type Filters,
} from './logic'

const FILTERS: { k: FilterKey; label: string }[] = [
  { k: 'lead', label: 'Gerente' },
  { k: 'branch', label: 'Sucursal' },
  { k: 'shift', label: 'Turno' },
  { k: 'person', label: 'Personal' },
  { k: 'strategy', label: 'Estrategia' },
  { k: 'channel', label: 'Canal' },
  { k: 'subchannel', label: 'Subcanal' },
]
const MAX_DAYS = 31

const dm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7)
const hours = (r: Assignment) =>
  r.start_time ? `${r.start_time.slice(0, 5)}${r.end_time ? `–${r.end_time.slice(0, 5)}` : ''}` : '—'
/** «jue 19/11» para el encabezado de la tabla compacta (spec 007, FR-012). */
const weekdayDm = (iso: string) =>
  `${new Intl.DateTimeFormat('es-BO', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)).replace('.', '')} ${dm(iso)}`
/**
 * Tabla compacta (spec 007, FR-013/FR-014): 6 títulos más las acciones. «Canal › Subcanal» abarca dos celdas: el canal
 * y su subcanal, ambos por fila.
 */
const COMPACT_HEAD: [string, number][] = [
  ['Horario', 1],
  ['Canal › Subcanal', 2],
  ['Lugar', 1],
  ['Metas', 1],
  ['Resultado', 1],
  ['Indicaciones', 1],
  ['', 1],
]
/** Ancho de cada celda (8): iguales en todas las sucursales para que se lean alineadas; el subcanal toma el resto. */
const COMPACT_WIDTHS = ['w-32', 'w-[13%]', '', 'w-[9%]', 'w-[8%]', 'w-[12%]', 'w-[11%]', 'w-48']
const COMPACT_SPAN = COMPACT_WIDTHS.length

/** Marca de turno junto al horario: sol a la mañana, luna a la tarde (FR-014). */
function ShiftMark({ shift }: { shift: Shift }) {
  const Icon = shift === 'morning' ? MdWbSunny : MdNightsStay
  return (
    <span title={SHIFT_LABEL[shift]} className={shift === 'morning' ? 'text-amber-600' : 'text-indigo-700'}>
      <Icon aria-hidden className="mr-1 inline h-4 w-4 align-[-2px]" />
      <span className="sr-only">{SHIFT_LABEL[shift]} </span>
    </span>
  )
}

/** «15 de 30 · 50 %», «15» sin meta, o «Pendiente» (sin resultado no es 0). */
function Score({
  goal,
  result,
  label,
  na,
}: {
  goal: number | null
  result: number | null
  label?: string
  na?: boolean
}) {
  const pct = na ? null : compliance(goal, result)
  return (
    <span className="block tabular-nums">
      {label && <span className="text-ink/50">{label} </span>}
      {result === null ? (
        <span className="text-ink/45">
          {na ? 'No corresponde' : goal !== null ? `pendiente de ${goal}` : 'pendiente'}
        </span>
      ) : (
        <>
          <strong>{result}</strong>
          {!na && goal !== null && <span className="text-ink/50"> de {goal}</span>}
          {pct !== null && (
            <span className={pct >= 100 ? 'font-semibold text-emerald-700' : 'text-ink/60'}>
              {' '}
              · {pct}&nbsp;%
            </span>
          )}
        </>
      )}
    </span>
  )
}

/** Las compartidas conservan su meta también en una tarea con lista. */
function assignmentGoals(r: Assignment): string | null {
  if (r.goal_na || r.share_goal_na)
    return [
      r.goal_na
        ? 'Meta: no corresponde'
        : isCallTask(r)
          ? callText(r)
          : r.goal !== null
            ? `Meta ${r.goal}`
            : null,
      r.share_goal_na
        ? 'Meta compartidas: no corresponde'
        : r.share_goal !== null
          ? `Comp ${r.share_goal}`
          : null,
    ]
      .filter(Boolean)
      .join(' · ')
  if (!isCallTask(r)) return goalsText(r)
  return (
    [callText(r), r.share_goal === null ? null : `Comp ${r.share_goal}`].filter(Boolean).join(' · ') || null
  )
}

/** Captación y compartidas por separado, cada una con su cumplimiento (FR-007 de la 004). */
function ResultCell({ r, showRegisteredBy = true }: { r: Assignment; showRegisteredBy?: boolean }) {
  const comment = resultComment(r)
  const state = resultState(r)
  const missingRecord = state === 'pending' && executionStatus(r, laPazDate(new Date())) === 'not_done'
  const registration = showRegisteredBy ? registeredLine(r) : null
  const calls = isCallTask(r)
  const score = calls ? callScore(r) : null
  const share = r.uses_share_goal || r.share_goal !== null || r.share_result !== null
  const capture = r.uses_goal || r.goal !== null || r.result !== null || !share
  return (
    <span data-testid="assignment-result" className="min-w-0 break-words">
      {state === 'pending' && (
        <span className={missingRecord ? 'font-semibold text-rb-red' : 'text-ink/45'}>
          {missingRecord ? 'Sin registro' : 'Pendiente'}
        </span>
      )}
      {state === 'done' && <span className="font-semibold text-emerald-700">Hecho</span>}
      {state === 'not_done' && <span className="font-semibold text-rb-red">No hecho</span>}
      {state === 'score' && (
        <>
          {calls
            ? score && (
                <span className="block">
                  <span className="block">{score.effective}</span>
                  <span className="block text-xs text-ink/55">{score.made}</span>
                </span>
              )
            : capture && (
                <Score
                  na={r.goal_na}
                  goal={r.goal}
                  result={r.result}
                  label={share ? 'Captados' : undefined}
                />
              )}
          {share && (
            <Score na={r.share_goal_na} goal={r.share_goal} result={r.share_result} label="Compartidas" />
          )}
        </>
      )}
      {registration && (
        <span
          data-testid="result-time"
          data-late={registration.late}
          className={`block text-xs ${registration.late ? 'text-amber-700 font-semibold' : 'text-ink/50'}`}
        >
          {registration.text}
        </span>
      )}
      <Verified r={r} />
      {comment && (
        <span data-testid="result-comment" className="block text-xs italic text-ink/50">
          {comment}
        </span>
      )}
    </span>
  )
}

/** Compartidas verificadas por Cobros, junto al resultado; ventas no las cambia (spec 006, FR-014). */
function Verified({ r }: { r: Assignment }) {
  const text = verifiedText(r)
  if (text === null) return null
  // Si el resultado cambió después de verificar, la verificación se mantiene y se ve la diferencia (ámbar).
  const differs = r.share_result !== null && r.share_result !== r.share_verified
  const by = [r.share_verified_by_name && `Verificó ${r.share_verified_by_name}`, r.share_verified_note]
    .filter(Boolean)
    .join(' · ')
  return (
    <span
      data-testid="share-verified"
      title={by}
      className={`block text-xs font-semibold tabular-nums ${differs ? 'text-amber-700' : 'text-emerald-700'}`}
    >
      ✓ {text}
      {r.share_verified_note && <span className="font-normal text-ink/60"> · {r.share_verified_note}</span>}
    </span>
  )
}

const freelancerNames = (r: Assignment) => (r.freelancers ?? []).map((f) => f.name).join(', ')
const flyerNames = (r: Assignment) => r.flyers.map((f) => f.name).join(', ')
const countText = (n: number) => (n === 1 ? '1 asignación' : `${n} asignaciones`)

/** Una tarea conserva una fila por subcanal, incluso con su revisión abierta. */
function CompactLine({
  line,
  actions,
  reviewButtons,
  taskHeader,
  reviewPanel,
}: {
  line: Assignment[]
  actions: (r: Assignment, compact?: boolean) => ReactNode
  reviewButtons: (r: Assignment) => ReactNode
  taskHeader: (r: Assignment) => ReactNode
  reviewPanel: (r: Assignment) => ReactNode
}) {
  const panels = line.map(reviewPanel)
  const span = line.length + panels.filter(Boolean).length
  return (
    <tbody data-testid="task" data-count={line.length} className="divide-y divide-ink/5">
      {line.map((r, i) => (
        <Fragment key={r.id}>
          <tr data-testid="assignment" className={i > 0 ? 'border-dashed' : undefined}>
            {i === 0 && (
              <td rowSpan={span} className="px-3 py-2 align-top tabular-nums">
                {taskHeader(r)}
              </td>
            )}
            <td className="break-words px-3 py-2 align-top text-ink/60">
              {r.channel} <span className="text-ink/40">›</span>
              {!!r.freelancers?.length && (
                <span className="block text-xs">Freelancers: {freelancerNames(r)}</span>
              )}
              {r.flyers.length > 0 && <span className="block text-xs">Volanteras: {flyerNames(r)}</span>}
            </td>
            <td className="break-words px-3 py-2 font-semibold">{r.subchannel ?? '—'}</td>
            <td className="break-words px-3 py-2">{r.place ?? '—'}</td>
            <td className="px-3 py-2 tabular-nums">{assignmentGoals(r) ?? '—'}</td>
            <td className="px-3 py-2">
              <ResultCell r={r} />
              <div className="mt-1">{reviewButtons(r)}</div>
            </td>
            <td className="break-words px-3 py-2 text-ink/70">{r.notes}</td>
            <td className="px-3 py-2">{actions(r, true)}</td>
          </tr>
          {panels[i] && (
            <tr>
              <td colSpan={COMPACT_SPAN - 1} className="px-3 pb-3">
                {panels[i]}
              </td>
            </tr>
          )}
        </Fragment>
      ))}
    </tbody>
  )
}

/** Organización comercial por sucursal (spec 003): reemplaza la planilla de ventas. */
export function OrganizationPage() {
  const search = useRouterState({ select: (s) => s.location.searchStr })
  return <OrganizationContent key={search} />
}

function OrganizationContent() {
  const { profile } = useAuth()
  const role = profile!.role
  const ownOnly = role === 'field_assistant'
  const global = GLOBAL_ROLES.includes(role)
  const branchesQ = useBranches()
  const toast = useToast()
  const today = laPazDate(new Date())
  const search = useRouterState({ select: (s) => s.location.searchStr })
  const params = useMemo(() => new URLSearchParams(search), [search])
  const linkedDay = params.get('dia')
  const linkedReview = params.get('revision')
  const initialDay = linkedDay && /^\d{4}-\d{2}-\d{2}$/.test(linkedDay) ? linkedDay : today
  const [openReview, setOpenReview] = useState<string | null>(linkedReview)
  const [onlyCrossings, setOnlyCrossings] = useState(!ownOnly && params.get('cruces') === '1')
  function changeCrossings(on: boolean) {
    setOnlyCrossings(on)
    const url = new URL(window.location.href)
    if (on) url.searchParams.set('cruces', '1')
    else url.searchParams.delete('cruces')
    window.history.replaceState(window.history.state, '', url)
  }
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter | ''>('')

  // Sucursales que puede elegir: gerencia todas, jefe las suyas, el resto la propia (fija).
  const scopeBranches = useMemo(() => {
    const all = branchesQ.data ?? []
    if (global) return all
    if (role === 'sales_lead') return all.filter((b) => profile!.branch_ids?.includes(b.id))
    return all.filter((b) => b.id === profile!.branch_id)
  }, [branchesQ.data, global, role, profile])
  const [picked, setPicked] = useState<number[]>([]) // vacío = todas las de su alcance
  const branchIds = picked.length ? picked : scopeBranches.map((b) => b.id)

  const [from, setFrom] = useState(initialDay)
  const [to, setTo] = useState(initialDay)
  const rangeOk = daysBetween(from, to) >= 0 && daysBetween(from, to) < MAX_DAYS
  const q = useOrgList(from, to, picked, rangeOk && (global || scopeBranches.length > 0))
  const rows = useMemo(() => q.data?.rows ?? [], [q.data])

  const reviews = useReviewSummary(
    rows.map((r) => r.id),
    q.dataUpdatedAt,
  )
  const summaries = useMemo(() => new Map((reviews.data ?? []).map((s) => [s.id, s])), [reviews.data])

  const [chosen, setFilters] = useState<Filters>({})
  // Filtro Turno al abrir (spec 007, FR-010): hoy por la tarde arranca en «Tarde» hasta que la persona lo toca.
  const [shiftTouched, setShiftTouched] = useState(!!linkedReview)
  const autoShift = shiftTouched ? undefined : defaultShiftFilter(from, to, new Date(), rows)
  const filters = useMemo<Filters>(
    () => (shiftTouched ? chosen : { ...chosen, shift: autoShift }),
    [chosen, shiftTouched, autoShift],
  )
  const crossings = useMemo(() => (ownOnly ? new Set<string>() : crossingKeys(rows)), [rows, ownOnly])
  const filtered = useMemo(
    () =>
      applyFilters(rows, filters).filter(
        (r) =>
          (!onlyCrossings || crossings.has(taskKey(r))) &&
          (!reviewFilter || matchesReview(summaries.get(r.id), reviewFilter)),
      ),
    [rows, filters, reviewFilter, summaries, onlyCrossings, crossings],
  )
  const [summarySelection, setSummarySelection] = useState<SummarySelection | null>(null)
  const visible = useMemo(
    () =>
      summarySelection
        ? filtered.filter(
            (r) =>
              (summarySelection.strategy === undefined || r.strategy === summarySelection.strategy) &&
              (summarySelection.channel === undefined || r.channel === summarySelection.channel) &&
              executionStatus(r, today) === summarySelection.status,
          )
        : filtered,
    [filtered, summarySelection, today],
  )
  // Organizada por persona (spec 006, FR-003): la base ya ordena por fecha, sucursal, persona y hora.
  const groups = useMemo(() => groupByPerson(visible), [visible])
  // Spec 051: sucursal → persona → tareas, con una fila por subcanal.
  const blocks = useMemo(() => {
    const grouped = groupRows(visible)
    // «Mi plan» comparte pantalla, pero mantiene una tarjeta/fila por asignación (D6).
    if (ownOnly)
      for (const branch of grouped)
        for (const person of branch.people)
          person.lines = person.lines.flatMap((line) => line.map((row) => [row]))
    return grouped
  }, [visible, ownOnly])
  const t = totals(filtered)
  const anyFilter = Object.values(filters).some(Boolean) || !!reviewFilter || onlyCrossings

  const singleDay = from === to
  const [addBranch, setAddBranch] = useState<number | undefined>(undefined)
  // Con varias sucursales a la vista no se elige ninguna por defecto: así no se carga ni se copia en otra sin querer
  // (spec 007). Si la elegida deja de estar a la vista, vuelve a «Elegir sucursal…».
  const targetBranch =
    branchIds.length === 1
      ? branchIds[0]
      : addBranch !== undefined && branchIds.includes(addBranch)
        ? addBranch
        : undefined
  const canManage = !!q.data?.can_manage && !ownOnly
  const [edit, setEdit] = useState<{
    shift: Shift
    assignment?: Assignment
    task?: Assignment
    branch: number
  } | null>(null)
  const [resultOf, setResultOf] = useState<Assignment | null>(null)
  const del = useOrgMutation(deleteAssignment)
  const copy = useOrgMutation(copyDay)
  const qc = useQueryClient()
  const [reviewCopy, setReviewCopy] = useState<{ day: string; branch: number; message: string } | null>(null)
  const toReview =
    reviewCopy && !q.isPlaceholderData
      ? rows.filter(
          (r) =>
            r.work_date === reviewCopy.day &&
            r.branch_id === reviewCopy.branch &&
            (r.call_list != null || r.place?.trim()),
        )
      : []
  const [exporting, setExporting] = useState(false)

  const scopeName =
    branchIds.length === 1
      ? (scopeBranches.find((b) => b.id === branchIds[0])?.name ?? 'Sucursal')
      : picked.length === 0 && global
        ? 'Todas las sucursales'
        : `${branchIds.length} sucursales`

  function setDay(d: string) {
    setFrom(d)
    setTo(d)
  }

  /** Copia sin duplicar, con confirmación y conteo de copiadas y saltadas (spec 007, US1). */
  async function doCopy(fromDay: string, toDay: string, msg: string) {
    if (targetBranch === undefined) return
    const name = scopeBranches.find((b) => b.id === targetBranch)?.name ?? 'la sucursal'
    if (
      !window.confirm(
        `¿Copiar las asignaciones de ${name} del ${weekdayDm(fromDay)} al ${weekdayDm(toDay)}?\nLas que ya estén cargadas no se repiten.\nSe copian con sus indicaciones.`,
      )
    )
      return
    let result
    try {
      result = await copy.mutateAsync({
        branch: targetBranch,
        from: fromDay,
        to: toDay,
      })
    } catch (e) {
      toast((e as Error).message, 'error')
      return
    }

    const { copied, skipped, overlap } = result
    const { text, tone } = copyDayMessage(result, msg)
    toast(text, tone)
    setReviewCopy(null)
    if (copied + skipped + overlap > 0) setDay(toDay)
    if (!copied) return

    const destination = await qc
      .fetchQuery({ ...orgListOptions(toDay, toDay, picked), staleTime: 0 })
      .catch(() => null)
    if (
      destination?.rows.some((r) => r.branch_id === targetBranch && (r.call_list != null || r.place?.trim()))
    )
      setReviewCopy({ day: toDay, branch: targetBranch, message: text })
  }

  async function doDelete(r: Assignment) {
    if (!window.confirm(`¿Quitar la asignación de ${r.person} (${r.channel})?`)) return
    try {
      await del.mutateAsync(r.id)
      toast('Asignación quitada', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  async function doExport() {
    setExporting(true)
    try {
      const n = await exportOrganization(
        groups.flatMap((g) => g.rows),
        scopeName,
        from,
        to,
      )
      toast(n ? `✓ Excel con ${n} asignaciones` : 'No hay asignaciones para exportar', n ? 'success' : 'info')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setExporting(false)
    }
  }

  const reviewButtons = (r: Assignment) => (
    <ReviewButtons
      id={r.id}
      summary={summaries.get(r.id)}
      open={openReview === r.id}
      onClick={() => setOpenReview((current) => (current === r.id ? null : r.id))}
    />
  )

  // En la tabla compacta los botones son más chicos para que entren en un renglón (spec 007).
  const actions = (r: Assignment, compact = false) => {
    const btn = compact
      ? 'min-h-8 rounded-full px-2.5 text-xs font-semibold'
      : 'min-h-9 rounded-full px-3 text-sm font-semibold'
    return (
      <div className={`flex gap-1.5 ${compact ? 'flex-nowrap' : 'flex-wrap'}`}>
        {!compact && reviewButtons(r)}
        {r.can_set_result && (
          <button
            type="button"
            onClick={() => setResultOf(r)}
            className={`${btn} ring-1 ring-ink/15 active:bg-sand`}
          >
            {ownOnly ? 'Registrar resultado' : 'Resultado'}
          </button>
        )}
        {canManage && r.can_replan && (
          <>
            <button
              type="button"
              onClick={() => setEdit({ shift: r.shift, assignment: r, branch: r.branch_id })}
              className={`${btn} ring-1 ring-ink/15 active:bg-sand`}
            >
              Editar
            </button>
            <button
              type="button"
              aria-label={`Quitar asignación de ${r.person}`}
              onClick={() => void doDelete(r)}
              className={`${btn} text-rb-red ring-1 ring-rb-red/30`}
            >
              ✕
            </button>
          </>
        )}
      </div>
    )
  }

  const taskHeader = (r: Assignment) => (
    <div className="flex flex-col items-start gap-1">
      <span>
        <ShiftMark shift={r.shift} />
        {hours(r)}
      </span>
      {crossings.has(taskKey(r)) && (
        <span data-testid="task-crossing" className="text-xs font-semibold text-rb-red">
          Se cruza
        </span>
      )}
      {canManage && r.can_replan && (
        <button
          type="button"
          data-testid="task-add"
          className="min-h-9 text-sm font-semibold underline"
          onClick={() => setEdit({ shift: r.shift, task: r, branch: r.branch_id })}
        >
          + Subcanal
        </button>
      )}
    </div>
  )
  const reviewPanel = (r: Assignment) =>
    openReview === r.id ? (
      <ReviewPanel id={r.id} summary={summaries.get(r.id)} onClose={() => setOpenReview(null)} />
    ) : null

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6">
      <PageTitle
        title={ownOnly ? 'Mi plan' : 'Planificación'}
        subtitle={ownOnly ? 'Tus asignaciones' : scopeName}
        actions={
          !ownOnly && (
            <Link
              to="/planificacion/historial"
              className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-ink/70 ring-1 ring-ink/15"
            >
              <MdHistory aria-hidden className="h-5 w-5" /> Planificación anterior
            </Link>
          )
        }
      />

      {/* Rango y sucursales */}
      <section
        className="flex flex-wrap items-end gap-2 rounded-3xl bg-white p-3 shadow-sm ring-1 ring-ink/5"
        aria-label="Período"
      >
        {singleDay && (
          <button
            type="button"
            aria-label="Día anterior"
            onClick={() => setDay(addDays(from, -1))}
            className="h-11 w-11 rounded-full text-xl ring-1 ring-ink/15 active:bg-sand"
          >
            ‹
          </button>
        )}
        <label className="flex flex-col text-xs font-semibold text-ink/60">
          Desde
          <input
            type="date"
            value={from}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
            className="min-h-11 rounded-xl border border-ink/15 px-2 text-base"
          />
        </label>
        <label className="flex flex-col text-xs font-semibold text-ink/60">
          Hasta
          <input
            type="date"
            value={to}
            onChange={(e) => e.target.value && setTo(e.target.value)}
            className="min-h-11 rounded-xl border border-ink/15 px-2 text-base"
          />
        </label>
        {singleDay && (
          <button
            type="button"
            aria-label="Día siguiente"
            onClick={() => setDay(addDays(from, 1))}
            className="h-11 w-11 rounded-full text-xl ring-1 ring-ink/15 active:bg-sand"
          >
            ›
          </button>
        )}
        <div className="flex gap-1">
          <Button variant="ghost" className="min-h-11 text-sm" onClick={() => setDay(today)}>
            Hoy
          </Button>
          <Button
            variant="ghost"
            className="min-h-11 text-sm"
            onClick={() => {
              setFrom(addDays(today, -6))
              setTo(today)
            }}
          >
            7 días
          </Button>
        </div>
        {scopeBranches.length > 1 && !ownOnly && (
          <fieldset className="flex flex-wrap items-center gap-1.5" aria-label="Sucursales">
            {scopeBranches.map((b) => {
              const on = picked.includes(b.id)
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== b.id) : [...p, b.id]))}
                  className={`min-h-9 rounded-full px-3 text-sm font-semibold ring-1 ${on ? 'bg-ink text-gold-light ring-ink' : 'ring-ink/15'}`}
                >
                  {b.name}
                </button>
              )
            })}
            {picked.length > 0 && (
              <button
                type="button"
                onClick={() => setPicked([])}
                className="min-h-9 px-2 text-sm text-ink/60 underline"
              >
                Todas
              </button>
            )}
          </fieldset>
        )}
      </section>
      {!rangeOk && (
        <p className="rounded-2xl bg-rb-red/10 p-3 text-rb-red">
          Elige un rango de hasta {MAX_DAYS} días, con «Hasta» después de «Desde».
        </p>
      )}

      {/* Filtros por columna */}
      {rows.length > 0 && (
        <section className="flex flex-wrap items-end gap-2" aria-label="Filtros">
          {!ownOnly &&
            FILTERS.map(({ k, label }) => {
              const opts = filterOptions(rows, k)
              return (
                <label key={k} className="flex flex-col text-xs font-semibold text-ink/60">
                  {label}
                  <select
                    aria-label={label}
                    value={filters[k] ?? ''}
                    onChange={(e) => {
                      if (k === 'shift') setShiftTouched(true)
                      setFilters((f) => ({ ...f, [k]: e.target.value || undefined }))
                    }}
                    className={`min-h-10 max-w-48 rounded-xl border bg-white px-2 text-sm ${filters[k] ? 'border-ink' : 'border-ink/15'}`}
                  >
                    <option value="">Todos</option>
                    {opts.map((o) => (
                      <option key={o} value={o}>
                        {k === 'shift' ? SHIFT_LABEL[o as Shift] : o}
                      </option>
                    ))}
                  </select>
                </label>
              )
            })}
          <label className="flex flex-col text-xs font-semibold text-ink/60">
            Revisión
            <select
              aria-label="Revisión"
              data-testid="review-filter"
              value={reviewFilter}
              onChange={(e) => setReviewFilter(e.target.value as ReviewFilter | '')}
              className="min-h-10 max-w-full rounded-xl border border-ink/15 bg-white px-2 text-sm"
            >
              <option value="">Todas</option>
              <option value="observed">Con observaciones</option>
              {!ownOnly && <option value="unseen">Sin mi visto</option>}
              {!ownOnly && <option value="changed">Con cambios desde mi visto</option>}
            </select>
          </label>
          {crossings.size > 0 && (
            <Button
              variant="secondary"
              data-testid="crossings-filter"
              aria-pressed={onlyCrossings}
              onClick={() => changeCrossings(!onlyCrossings)}
            >
              Solo cruces ({crossings.size})
            </Button>
          )}
          {anyFilter && (
            <Button
              variant="ghost"
              className="min-h-10 text-sm"
              onClick={() => {
                setShiftTouched(true)
                setFilters({})
                setReviewFilter('')
                changeCrossings(false)
              }}
            >
              Quitar filtros
            </Button>
          )}
        </section>
      )}

      {anyFilter && (
        <p className="text-sm text-ink/70">
          Filtros:{' '}
          {[
            ...FILTERS.filter(({ k }) => filters[k]).map(({ k, label }) => `${label}: ${filters[k]}`),
            reviewFilter && 'Revisión',
            onlyCrossings && 'Solo cruces',
          ]
            .filter(Boolean)
            .join(' · ')}{' '}
          <button
            type="button"
            aria-label="Quitar filtros"
            onClick={() => {
              setFilters({})
              setShiftTouched(true)
              setReviewFilter('')
              changeCrossings(false)
            }}
          >
            ✕
          </button>
        </p>
      )}
      {reviews.isError && (
        <p role="alert" className="text-rb-red">
          {reviews.error.message}
        </p>
      )}

      {/* Totales según el filtro */}
      <section
        className="grid grid-cols-2 gap-2 sm:grid-cols-5"
        aria-label="Totales"
        data-testid="org-totals"
      >
        {[
          ['Meta de captación', t.goal],
          ['Captados', t.result],
          ['Meta de compartidas', t.shareGoal],
          ['Compartidas', t.shareResult],
          ['Asignaciones', t.count],
        ].map(([label, n]) => (
          <div key={label} className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-ink/5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">{label}</p>
            <p className="font-display text-2xl font-semibold tabular-nums">{n}</p>
          </div>
        ))}
      </section>

      <StrategySummary rows={filtered} today={today} onSelect={setSummarySelection} />

      {/* Encabezado (sucursal, gerente y fecha una sola vez, spec 007 FR-012) y acciones de carga */}
      {(canManage || (!ownOnly && blocks.length === 1)) && (
        <div className="flex flex-wrap items-center gap-2">
          {!ownOnly && blocks.length === 1 && (
            <p
              className="mr-2 font-display text-lg font-semibold uppercase tracking-wide"
              data-testid="scope-header"
            >
              {blocks[0]!.branch}
              <span className="font-sans text-sm font-semibold normal-case tracking-normal text-ink/60">
                {' '}
                · Gerente: {blocks[0]!.lead ?? 'Sin gerente'}
                {singleDay && ` · ${weekdayDm(from)}`}
              </span>
            </p>
          )}
          {!canManage ? null : singleDay ? (
            <>
              {branchIds.length > 1 && (
                <select
                  aria-label="Cargar en"
                  value={targetBranch ?? ''}
                  onChange={(e) => setAddBranch(e.target.value ? Number(e.target.value) : undefined)}
                  className={`min-h-11 rounded-xl border bg-white px-2 ${targetBranch === undefined ? 'border-gold text-ink/60' : 'border-ink/15'}`}
                >
                  <option value="">Elegir sucursal para cargar…</option>
                  {scopeBranches
                    .filter((b) => branchIds.includes(b.id))
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        Cargar en {b.name}
                      </option>
                    ))}
                </select>
              )}
              {(['morning', 'afternoon'] as Shift[]).map((s) => (
                <Button
                  key={s}
                  className="min-h-11 text-sm"
                  disabled={targetBranch === undefined}
                  onClick={() => targetBranch !== undefined && setEdit({ shift: s, branch: targetBranch })}
                >
                  ＋ {SHIFT_LABEL[s]}
                </Button>
              ))}
              <Button
                variant="secondary"
                className="min-h-11 text-sm"
                disabled={copy.isPending || targetBranch === undefined}
                onClick={() => void doCopy(addDays(from, -1), from, 'copiadas del día anterior')}
              >
                Copiar del día anterior
              </Button>
              {targetBranch !== undefined && rows.some((r) => r.branch_id === targetBranch) && (
                <Button
                  variant="secondary"
                  className="min-h-11 text-sm"
                  disabled={copy.isPending}
                  onClick={() => void doCopy(from, addDays(from, 1), 'copiadas al día siguiente')}
                >
                  Copiar al día siguiente
                </Button>
              )}
            </>
          ) : (
            <p className="text-sm text-ink/55">Para cargar asignaciones, elige un solo día.</p>
          )}
          {canManage && (
            <Button
              variant="secondary"
              className="ml-auto min-h-11 text-sm"
              disabled={exporting || visible.length === 0}
              onClick={() => void doExport()}
            >
              <MdFileDownload aria-hidden className="mr-1 inline h-5 w-5" />{' '}
              {exporting ? 'Exportando…' : 'Exportar Excel'}
            </Button>
          )}
        </div>
      )}

      {summarySelection && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 text-sm" role="status">
          <span>
            Mostrando:{' '}
            {[
              summarySelection.strategy ?? 'Total',
              summarySelection.channel,
              EXECUTION_LABEL[summarySelection.status],
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <Button variant="ghost" onClick={() => setSummarySelection(null)}>
            Quitar
          </Button>
        </div>
      )}

      {/* Asignaciones */}
      {q.isError ? (
        <p className="rounded-2xl bg-rb-red/10 p-4 text-rb-red">{(q.error as Error).message}</p>
      ) : q.isLoading ? (
        <p className="p-6 text-center text-ink/50">Cargando…</p>
      ) : visible.length === 0 ? (
        <p
          className="rounded-3xl bg-white p-8 text-center text-ink/50 ring-1 ring-ink/5"
          data-testid="org-empty"
        >
          {rows.length === 0
            ? ownOnly
              ? 'No tienes asignaciones en estas fechas.'
              : 'Sin asignaciones en estas fechas.'
            : 'Sin resultados para estos filtros.'}
        </p>
      ) : (
        <>
          {/* Pantalla ancha: un bloque por sucursal (nombre y gerente arriba, luego los títulos de columna) (spec 007, FR-012) */}
          <div className="hidden flex-col gap-4 lg:flex">
            {blocks.map((b) => (
              <section
                key={b.key}
                aria-label={`Planificación de ${b.branch}`}
                className="overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-ink/5"
              >
                {/* Con una sola sucursal, el nombre y la gerente ya están en la barra de arriba */}
                {blocks.length > 1 && (
                  <h2
                    className="flex items-baseline gap-2 px-4 pb-2 pt-3 font-display text-lg font-semibold uppercase tracking-wide"
                    data-testid="branch-band"
                  >
                    {b.branch}
                    <span className="font-sans text-sm font-semibold normal-case tracking-normal text-ink/60">
                      · Gerente: {b.lead ?? 'Sin gerente'}
                    </span>
                  </h2>
                )}
                {/* Anchos fijos: las columnas quedan alineadas entre sucursales */}
                <table className="w-full min-w-[960px] table-fixed text-left text-sm">
                  <colgroup>
                    {COMPACT_WIDTHS.map((w, i) => (
                      <col key={i} className={w} />
                    ))}
                  </colgroup>
                  <thead className="bg-ink-gradient text-xs uppercase tracking-wide text-gold-light">
                    <tr>
                      {COMPACT_HEAD.map(([h, span]) => (
                        <th key={h} colSpan={span} className="whitespace-nowrap px-3 py-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  {b.people.map((p) => (
                    <Fragment key={p.key}>
                      {/* Inicio de cada persona (006 FR-003); la fecha solo si se ven varios días */}
                      <tbody>
                        <tr className="bg-sand/70" data-testid="person-group">
                          <td
                            colSpan={COMPACT_SPAN}
                            className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink/70"
                          >
                            {p.person}
                            {!singleDay && ` · ${weekdayDm(p.work_date)}`} · {countText(p.count)}
                            {!ownOnly && <ReviewAll rows={p.lines.flat()} summaries={summaries} />}
                          </td>
                        </tr>
                      </tbody>
                      {p.lines.map((line) => (
                        <CompactLine
                          key={line[0]!.id}
                          line={line}
                          actions={actions}
                          reviewButtons={reviewButtons}
                          taskHeader={taskHeader}
                          reviewPanel={reviewPanel}
                        />
                      ))}
                    </Fragment>
                  ))}
                </table>
              </section>
            ))}
          </div>

          {/* Celular: una tarjeta por tarea */}
          <div className="flex flex-col gap-3 lg:hidden">
            {blocks
              .flatMap((b) => b.people)
              .map((person) => (
                <section key={person.key} data-testid="person-group-card" className="min-w-0">
                  <p className="mb-1 px-2 text-sm font-semibold text-ink/70">
                    {person.person}
                    {!singleDay && ` · ${dm(person.work_date)}`}
                    {!ownOnly && <ReviewAll rows={person.lines.flat()} summaries={summaries} />}
                  </p>
                  <ul className="flex min-w-0 flex-col gap-2">
                    {person.lines.map((line) => (
                      <li
                        key={line[0]!.id}
                        data-testid="task"
                        data-count={line.length}
                        className="min-w-0 break-words rounded-3xl bg-white p-4 shadow-sm ring-1 ring-ink/5"
                      >
                        {taskHeader(line[0]!)}
                        {line.map((r) => (
                          <div
                            key={r.id}
                            data-testid="assignment-card"
                            className="mt-3 min-w-0 border-t border-ink/10 pt-3"
                          >
                            <p className="text-xs font-semibold uppercase text-gold-dark">
                              {r.strategy} · {r.channel}
                            </p>
                            <p className="text-sm font-semibold">{r.subchannel}</p>
                            <p className="text-sm text-ink/60">
                              {[
                                r.place,
                                assignmentGoals(r),
                                branchIds.length > 1 && r.branch,
                                r.lead && `Gerente: ${r.lead}`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                            {r.flyers.length > 0 && <p className="text-sm">Volanteras: {flyerNames(r)}</p>}
                            {!!r.freelancers?.length && (
                              <p className="text-sm">Freelancers: {freelancerNames(r)}</p>
                            )}
                            <ResultCell r={r} />
                            {r.notes && <p className="text-sm italic">Indicaciones: {r.notes}</p>}
                            <div className="mt-2">{actions(r)}</div>
                            {reviewPanel(r)}
                          </div>
                        ))}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
          </div>
        </>
      )}

      {canManage && reviewCopy && toReview.length > 0 && (
        <Dialog
          open
          title="Revisa la lista y el lugar"
          description={reviewCopy.message}
          onOpenChange={() => setReviewCopy(null)}
        >
          <div className="max-h-[60vh] overflow-y-auto">
            {toReview.map((r) => (
              <div key={r.id} className="border-b border-ink/10 py-3 break-words">
                <strong>
                  {r.person} · {r.start_time?.slice(0, 5)}–{r.end_time?.slice(0, 5)}
                </strong>
                <p>{r.subchannel ?? r.channel}</p>
                <p>
                  Lista: {r.call_list ?? '—'} · Lugar: {r.place || '—'}
                </p>
                <Button
                  variant="secondary"
                  disabled={!r.can_replan}
                  onClick={() => setEdit({ shift: r.shift, assignment: r, branch: r.branch_id })}
                >
                  Editar
                </Button>
              </div>
            ))}
          </div>
          <Button className="mt-3 w-full" onClick={() => setReviewCopy(null)}>
            Listo
          </Button>
        </Dialog>
      )}
      {canManage && edit && (
        <AssignmentDialog
          branch={edit.branch}
          day={edit.assignment?.work_date ?? edit.task?.work_date ?? from}
          shift={edit.shift}
          assignment={edit.assignment}
          task={edit.task}
          sameDay={rows.filter(
            (r) =>
              r.branch_id === edit.branch &&
              r.work_date === (edit.assignment?.work_date ?? edit.task?.work_date ?? from),
          )}
          onClose={() => setEdit(null)}
        />
      )}
      {resultOf && <ResultDialog assignment={resultOf} onClose={() => setResultOf(null)} />}
    </main>
  )
}

/** El Excel se carga solo al exportar (exceljs pesa; constitución II). */
async function exportOrganization(
  ...args: Parameters<typeof import('./exportOrganization').exportOrganization>
) {
  const m = await import('./exportOrganization')
  return m.exportOrganization(...args)
}
