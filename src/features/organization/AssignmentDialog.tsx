import { FreelancerCiField } from '@/features/referrals/FreelancerCiField'
import { ciError } from '@/features/referrals/freelancerPeople'
import { naOptions, readGoals } from './goalNa'
import { usesCallList } from './callList'
import { useRef, useState } from 'react'
import { fitsShift, shiftTimeIssue, timesForShift } from '@/lib/time24'
import { Time24Field } from '@/ui/Time24Field'
import { useQueryClient } from '@tanstack/react-query'
import { isFreelanceChannel } from '@/features/capture/freelance'
import { digits, NUMERIC_INPUT } from '@/lib/numeric'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import { Select } from '@/ui/Select'
import { useToast } from '@/ui/Toast'
import { freelancerView } from './freelancerView'
import {
  addSubchannel,
  addFreelancer,
  useOrgFreelancers,
  saveAssignment,
  saveAssignments,
  SHIFT_LABEL,
  useFreelancerCount,
  useOrgCatalog,
  useOrgMutation,
  useOrgStaff,
  type Assignment,
  type AssignmentInput,
  type AssignmentBatchInput,
  type Shift,
  type Subchannel,
} from './api'
import {
  clashLabel,
  formFields,
  goalFlags,
  hasSubchannels,
  onlySubchannel,
  placement,
  taskKey,
  sameSlot,
  suggestedTimes,
  usesFlyers,
  usesFreelancers,
  type GoalFlags,
} from './logic'
import {
  applyGuide,
  editField,
  editMinutes,
  emptyDraft,
  guideIssue,
  guideMinutes,
  resetDraft,
  splitMinutes,
  type Draft,
  type GuideField,
} from './strategyGuide'

type Form = {
  shift: Shift
  profile_id: string
  strategy_id: string
  channel_id: string
  /** Solo al editar: una asignación tiene un subcanal. */
  subchannel_id: string
  start_time: string
  end_time: string
  place: string
}

const NOTES_MAX = 300

/** Metas escritas para cada subcanal marcado. */
type Goals = { call_list: string; goal: string; share_goal: string }

/** Error del formulario y el campo al que hay que llevar la vista (spec 007, FR-007): su `data-field`. */
type FormError = { message: string; field?: string }

const asText = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n))

/**
 * Crear o editar una asignación (spec 003, US1). Desde la 004: al crear se marcan uno o varios subcanales, cada uno con
 * sus metas de captación y compartidas, y se puede agregar el subcanal que falta. Al editar sigue siendo uno solo.
 */
export function AssignmentDialog({
  branch,
  day,
  shift,
  assignment,
  task,
  sameDay,
  onClose,
}: {
  branch: number
  day: string
  shift: Shift
  assignment?: Assignment
  task?: Assignment
  /** Asignaciones ya cargadas de esa sucursal y día, para avisar de cruces de horario. */
  sameDay: Assignment[]
  onClose: () => void
}) {
  const catalog = useOrgCatalog()
  const staff = useOrgStaff(branch)
  const toast = useToast()
  const qc = useQueryClient()
  const saveOne = useOrgMutation(saveAssignment)
  const saveMany = useOrgMutation(saveAssignments)
  const editing = !!assignment
  const [v, setV] = useState<Form>({
    shift: assignment?.shift ?? shift,
    profile_id: assignment?.profile_id ?? task?.profile_id ?? '',
    strategy_id: assignment ? String(assignment.strategy_id) : '',
    channel_id: assignment ? String(assignment.channel_id) : '',
    subchannel_id: assignment?.subchannel_id ? String(assignment.subchannel_id) : '',
    ...timesForShift(
      assignment?.shift ?? shift,
      assignment?.start_time ?? task?.start_time ?? '',
      assignment?.end_time ?? task?.end_time ?? '',
    ),
    place: assignment?.place ?? '',
  })
  // Al editar se conserva la instantánea guardada, incluso si cambió la guía o el horario.
  const [savedDraft, setSingle] = useState<Draft>(() => {
    if (!assignment) return emptyDraft()
    const values = {
      call_list: asText(assignment.call_list),
      goal: asText(assignment.goal),
      share_goal: asText(assignment.share_goal),
      notes: assignment.notes ?? '',
    }
    const auto = assignment.auto_fields ?? []
    const manual = (Object.keys(values) as GuideField[]).filter(
      (k) =>
        !auto.includes(k) &&
        (values[k] ||
          (k === 'goal' && assignment.goal_na) ||
          (k === 'share_goal' && assignment.share_goal_na)),
    )
    return { values, auto, manual }
  })
  // Aplicar el tope al mostrar y guardar, sin perder la meta al teclear la primera cifra de la lista.
  const single = { ...savedDraft, values: { ...savedDraft.values } }
  if (
    single.manual.includes('call_list') &&
    single.auto.includes('goal') &&
    single.values.call_list &&
    Number(single.values.goal) > Number(single.values.call_list)
  )
    single.values.goal = single.values.call_list
  // Volanteras que van (spec 006, US3): ids marcados.
  const [flyers, setFlyers] = useState<string[]>(assignment?.flyer_ids ?? [])
  // spec 035: selección y alta de freelancers desde la asignación.
  const [freelancers, setFreelancers] = useState<number[]>(assignment?.freelancer_ids ?? [])
  const [freelancerQuery, setFreelancerQuery] = useState('')
  const [addingFreelancer, setAddingFreelancer] = useState<string | null>(null)
  const [freelancerCi, setFreelancerCiValue] = useState('')
  const [freelancerCiError, setFreelancerCiError] = useState<string | null>(null)
  function setFreelancerCi(value: string) { setFreelancerCiValue(value); setFreelancerCiError(null) }
  const [freelancerBlocked, setFreelancerBlocked] = useState(false)
  const [freelancerBusy, setFreelancerBusy] = useState(false)
  // Subcanales marcados al crear, en el orden en que se marcaron (el primero propone el horario).
  const [picked, setPicked] = useState<number[]>([])
  const [na, setNa] = useState({
    goal: assignment?.goal_na ?? false,
    share: assignment?.share_goal_na ?? false,
  })
  const [subNa, setSubNa] = useState<Record<number, { goal: boolean; share: boolean }>>({})
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  // Si la persona escribe las horas a mano, el horario sugerido ya no las pisa.
  const [timesTouched, setTimesTouched] = useState(!!(assignment?.start_time || task?.start_time))
  const [adding, setAdding] = useState<string | null>(null) // null = cerrado; texto = nombre que se escribe
  const [addBusy, setAddBusy] = useState(false)
  const [err, setErr] = useState<FormError>()
  const bodyRef = useRef<HTMLDivElement>(null)
  // Guardado único (spec 007, FR-005): `busy` recién cambia en el próximo render; esta marca cambia al instante.
  const saving = useRef(false)

  /** Muestra el error junto a los botones y lleva la vista al campo que falta (FR-006, FR-007). */
  function fail(message: string, field?: string) {
    setErr({ message, field })
    if (!field) return
    requestAnimationFrame(() => {
      const box = bodyRef.current?.querySelector<HTMLElement>(`[data-field="${field}"]`)
      if (!box) return
      box.scrollIntoView({ block: 'center', behavior: 'smooth' })
      const input = box.matches('input, select, textarea, button')
        ? box
        : box.querySelector<HTMLElement>('input, select, textarea, button')
      input?.focus({ preventScroll: true })
    })
  }

  const cat = catalog.data
  const freelanceMode = isFreelanceChannel(cat?.channels.find((c) => String(c.id) === v.channel_id)?.name)
  const withFreelancers = usesFreelancers(cat, v.channel_id)
  const freelancerCount = useFreelancerCount(branch, freelanceMode || withFreelancers)
  const freelancerList = useOrgFreelancers(branch, withFreelancers)
  const freelancerOptions = [...(freelancerList.data ?? [])]
  for (const f of assignment?.freelancers ?? [])
    if (!freelancerOptions.some((o) => o.id === f.id))
      freelancerOptions.push({ id: f.id, name: `${f.name} (inactivo)` })

  const freelancerDisplay = freelancerView(freelancerOptions, freelancers, freelancerQuery)

  async function createFreelancer(newName = addingFreelancer ?? '') {
    if (freelancerBusy) return
    const name = newName.trim().replace(/\s+/g, ' ')
    if (name.length < 2 || name.length > 60)
      return fail('El nombre tiene que tener entre 2 y 60 caracteres.', 'freelancers')
    const issue = ciError(freelancerCi)
    setFreelancerCiError(issue)
    if (issue) return
    if (freelancerBlocked) return
    setFreelancerBusy(true)
    setErr(undefined)
    try {
      const result = await addFreelancer({ branch, name, ci: freelancerCi })
      const refreshed = await freelancerList.refetch()
      if (refreshed.error) throw refreshed.error
      if (
        !refreshed.data?.some((f) => f.id === result.id) &&
        !assignment?.freelancer_ids?.includes(result.id)
      )
        return fail(
          'Ese referidor ya existe, pero no es un freelancer activo de esta sucursal.',
          'freelancers',
        )
      setFreelancers((ids) => [...new Set([...ids, result.id])])
      setAddingFreelancer(null)
      setFreelancerCi('')
      setFreelancerBlocked(false)
      setFreelancerQuery('')
    } catch (e) {
      fail((e as Error).message, 'freelancers')
    } finally {
      setFreelancerBusy(false)
    }
  }
  const isActiveOrCurrent = (active: boolean, id: number, current: string) => active || String(id) === current
  const strategies = (cat?.strategies ?? []).filter((s) => isActiveOrCurrent(s.active, s.id, v.strategy_id))
  const channels = (cat?.channels ?? []).filter(
    (c) => String(c.strategy_id) === v.strategy_id && isActiveOrCurrent(c.active, c.id, v.channel_id),
  )
  const subchannels = (cat?.subchannels ?? []).filter(
    (s) => String(s.channel_id) === v.channel_id && isActiveOrCurrent(s.active, s.id, v.subchannel_id),
  )
  const subById = (id: number) => cat?.subchannels.find((s) => s.id === id)
  // El canal tiene subcanales activos: elegir uno es obligatorio (spec 008, FR-001).
  const needsSub = hasSubchannels(cat, v.channel_id)
  // Ubicación según la estrategia; metas según el subcanal (o el canal si no hay subcanal).
  const show = formFields(cat, v.strategy_id, v.channel_id, editing ? v.subchannel_id : undefined)
  const current = subById(Number(v.subchannel_id))
  const duration = guideMinutes(v.start_time, v.end_time)
  const selected = picked.map(subById).filter((s): s is Subchannel => !!s)
  const shares = splitMinutes(duration, selected)
  // Al crear solo guardamos las correcciones. Lo sugerido se deriva del horario y la selección actuales.
  const guided = new Map(
    selected.map((s, i) => [s.id, applyGuide(drafts[s.id] ?? emptyDraft(), s, shares[i] ?? null)]),
  )
  const checks = selected.map((s) => ({
    name: s.name,
    notes: guided.get(s.id)?.values.notes ?? '',
    placeRequired: show.place && !!s.place_required,
  }))
  if (!checks.length)
    checks.push({
      name: current?.name ?? channels.find((c) => String(c.id) === v.channel_id)?.name ?? 'la tarea',
      notes: single.values.notes,
      placeRequired: show.place && !!current?.place_required,
    })
  const issue = guideIssue(checks, v.place)
  const needsPlace = checks.some((c) => c.placeRequired)
  const editSingle = (key: GuideField, value: string) => setSingle((d) => editField(d, key, value, current))
  // La persona asignada sigue en la lista aunque ya no esté activa.
  const people = [...(staff.data ?? [])]
  if (assignment && !people.some((p) => p.id === assignment.profile_id))
    people.push({ id: assignment.profile_id, full_name: `${assignment.person} (inactiva)`, role: '' })
  // Volanteras activas de la sucursal; las que ya iban y se dieron de baja siguen en la lista (FR-009).
  const withFlyers = usesFlyers(cat, v.channel_id)
  const flyerOptions = (staff.data ?? [])
    .filter((p) => p.role === 'field_volunteer')
    .map((p) => ({ id: p.id, name: p.full_name }))
  for (const f of assignment?.flyers ?? [])
    if (!flyerOptions.some((o) => o.id === f.id))
      flyerOptions.push({ id: f.id, name: `${f.name} (inactiva)` })

  /** Propone el horario del subcanal para el turno, salvo que la persona ya escribió las horas. */
  const withTimes = (next: Form, subId: string | number | undefined): Form => {
    if (timesTouched) return { ...next, ...timesForShift(next.shift, next.start_time, next.end_time) }
    const t = suggestedTimes(
      cat?.subchannels.find((x) => String(x.id) === String(subId ?? '')),
      next.shift,
    )
    return { ...next, start_time: t?.start ?? '', end_time: t?.end ?? '' }
  }

  /** Cambia un campo y vacía lo que depende de él; propone el horario del subcanal. */
  function change(k: keyof Form, value: string) {
    // Canal con un solo subcanal activo: queda marcado y propone su horario (spec 008, FR-002).
    const only = k === 'channel_id' ? onlySubchannel(cat, value) : null
    if (k === 'strategy_id' || k === 'channel_id' || k === 'subchannel_id') {
      if (!editing) setNa({ goal: false, share: false })
      setSubNa({})
      setDrafts({})
      if (editing) {
        const sub = subById(Number(k === 'subchannel_id' ? value : only))
        const times = withTimes(v, sub?.id)
        const minutes = sub
          ? editMinutes(guideMinutes(times.start_time, times.end_time), sub, assignment, sameDay, cat)
          : null
        setSingle((draft) => applyGuide(draft, sub, minutes))
      } else setSingle(emptyDraft())
    }
    if (k === 'strategy_id' || k === 'channel_id') {
      setPicked(only !== null && !editing ? [only] : [])
      setAdding(null)
    }
    setV((s) => {
      const next = { ...s, [k]: value }
      if (k === 'strategy_id') Object.assign(next, { channel_id: '', subchannel_id: '' })
      if (k === 'channel_id') {
        next.subchannel_id = only !== null && editing ? String(only) : ''
        if (only !== null) return withTimes(next, only)
      }
      if (k === 'subchannel_id') return withTimes(next, value)
      if (k === 'shift') return withTimes(next, editing ? next.subchannel_id : picked[0])
      return next
    })
  }

  /** Marca o desmarca un subcanal; el primero marcado propone el horario (US2, escenario 3). */
  function toggle(id: number, on: boolean) {
    const next = on ? (picked.includes(id) ? picked : [...picked, id]) : picked.filter((x) => x !== id)
    if (!on) {
      setDrafts((prev) => {
        const rest = { ...prev }
        delete rest[id]
        return rest
      })
      setSubNa((prev) => {
        const rest = { ...prev }
        delete rest[id]
        return rest
      })
    }
    setPicked(next)
    if (next[0] !== picked[0]) setV((s) => withTimes(s, next[0]))
  }

  function setGoal(id: number, key: GuideField, value: string) {
    const draft = guided.get(id) ?? emptyDraft()
    setDrafts((prev) => ({ ...prev, [id]: editField(draft, key, value, subById(id)) }))
  }

  async function confirmAdd() {
    if (adding === null || !v.channel_id) return
    const name = adding.trim().replace(/\s+/g, ' ')
    if (name.length < 2 || name.length > 80)
      return fail('El nombre tiene que tener entre 2 y 80 caracteres.', 'new-subchannel')
    setAddBusy(true)
    setErr(undefined)
    try {
      const r = await addSubchannel({ branch, channel: Number(v.channel_id), name })
      // Espera el catálogo nuevo para que el subcanal aparezca ya marcado con sus metas.
      await qc.invalidateQueries({ queryKey: ['org', 'catalog'] })
      toggle(r.id, true)
      setAdding(null)
      toast(
        r.existed ? 'Ya existía un subcanal con ese nombre: se marcó ese.' : `✓ Subcanal «${name}» agregado`,
        r.existed ? 'info' : 'success',
      )
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setAddBusy(false)
    }
  }

  const siblings = assignment
    ? sameDay.filter(
        (r) =>
          r.id === assignment.id ||
          (!!assignment.start_time && !!assignment.end_time && taskKey(r) === taskKey(assignment)),
      )
    : []
  const candidate = {
    branch_id: branch,
    profile_id: v.profile_id,
    work_date: day,
    shift: v.shift,
    start_time: v.start_time || null,
    end_time: v.end_time || null,
  }
  const unchanged = assignment && taskKey(candidate) === taskKey(assignment)
  const position = placement(
    candidate,
    sameDay,
    siblings.map((r) => r.id),
  )
  const clash = !unchanged && position.kind === 'clash' ? position.with : []
  const peers = sameDay.filter((r) => r.id !== assignment?.id && taskKey(r) === taskKey(candidate))
  // ¿Alguna de las que se cruzan es igual a lo que se está cargando? (FR-009). Con varios subcanales, basta uno.
  const placing = (subchannel_id: number | null) => ({
    shift: v.shift,
    start_time: v.start_time || null,
    end_time: v.end_time || null,
    channel_id: Number(v.channel_id),
    subchannel_id,
  })
  const candidates =
    editing || picked.length === 0
      ? [placing(editing && v.subchannel_id ? Number(v.subchannel_id) : null)]
      : picked.map(placing)
  const duplicate = peers.some((c) => candidates.some((x) => sameSlot(c, x)))
  // 011: lo igual ya no se guarda. Con varios subcanales, se nombran los que ya existen.
  const dupNames = peers.filter((c) => candidates.some((x) => sameSlot(c, x))).map(clashLabel)

  async function submit() {
    if (saving.current || clash.length) return
    if (!v.profile_id) return fail('Elige la persona.', 'profile')
    if (!v.strategy_id || !v.channel_id)
      return fail('Elige la estrategia y el canal.', v.strategy_id ? 'channel' : 'strategy')
    // 008: subcanal obligatorio si el canal tiene subcanales; horario obligatorio (FR-001, FR-003).
    if (needsSub && editing && !v.subchannel_id) return fail('Elige el subcanal.', 'subchannel')
    if (needsSub && !editing && picked.length === 0) return fail('Elige al menos un subcanal.', 'subchannels')
    if (!v.start_time || !v.end_time) return fail('Escribe la hora de inicio y la de fin.', 'times')
    if (v.end_time <= v.start_time)
      return fail('La hora de fin tiene que ser después de la de inicio.', 'times')
    const long = checks.findIndex((c) => c.notes.trim().length > NOTES_MAX)
    const notesField = (index: number) => (picked.length ? `notes-${picked[index]}` : 'notes')
    if (long >= 0) return fail(`Las indicaciones admiten hasta ${NOTES_MAX} caracteres.`, notesField(long))
    if (!editing && issue)
      return fail(issue.message, issue.field === 'place' ? 'place' : notesField(issue.index))
    if (duplicate)
      return fail(
        `Ya existe una asignación igual para esta persona: ${dupNames.join(', ')}. Cambia el horario o el subcanal.`,
        'times',
      )
    const common = {
      branch_id: branch,
      work_date: day,
      shift: v.shift,
      start_time: v.start_time,
      end_time: v.end_time,
      profile_id: v.profile_id,
      strategy_id: Number(v.strategy_id),
      channel_id: Number(v.channel_id),
      place: show.place ? v.place : '',
      notes: single.values.notes.trim(),
      auto_fields: single.auto,
      flyer_ids: withFlyers ? flyers : [],
      freelancer_ids: withFreelancers ? freelancers : [],
    }
    // Valida todas las metas antes de marcar el guardado, para que un error no deje la marca puesta.
    let one: AssignmentInput | undefined
    const items: AssignmentBatchInput['items'] = []
    if (editing || picked.length === 0) {
      const g = readGoals(
        { ...show, calls: usesCallList(cat, v.channel_id, editing ? v.subchannel_id : undefined) },
        single.values,
        na,
      )
      if ('message' in g) return fail(g.message, g.field)
      one = {
        ...common,
        id: assignment?.id,
        subchannel_id: editing && v.subchannel_id ? Number(v.subchannel_id) : null,
        ...g,
      }
    } else {
      for (const id of picked) {
        const draft = guided.get(id)
        if (!draft) return fail('Vuelve a elegir el subcanal.', 'subchannels')
        const g = readGoals(
          { ...goalFlags(cat, v.channel_id, id), calls: usesCallList(cat, v.channel_id, id) },
          draft.values,
          subNa[id] ?? { goal: false, share: false },
          ` de «${subById(id)?.name ?? ''}»`,
          `-${id}`,
        )
        if ('message' in g) return fail(g.message, g.field)
        items.push({ subchannel_id: id, ...g, notes: draft.values.notes.trim(), auto_fields: draft.auto })
      }
    }
    saving.current = true
    setErr(undefined)
    try {
      if (one) await saveOne.mutateAsync(one)
      else await saveMany.mutateAsync({ ...common, items, goal: null, share_goal: null })
      toast(
        editing
          ? '✓ Asignación actualizada'
          : picked.length > 1
            ? `✓ ${picked.length} asignaciones agregadas`
            : '✓ Asignación agregada',
        'success',
      )
      onClose()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      saving.current = false
    }
  }

  const busy = saveOne.isPending || saveMany.isPending || freelancerBusy
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={editing ? 'Editar asignación' : 'Nueva asignación'}
    >
      <div ref={bodyRef} className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
        <div className="grid grid-cols-2 gap-2" data-field="profile">
          <Field label="Turno" required>
            {(id) => (
              <Select
                id={id}
                value={v.shift}
                onChange={(x) => x && change('shift', x)}
                options={(['morning', 'afternoon'] as Shift[]).map((s) => ({
                  value: s,
                  label: SHIFT_LABEL[s],
                }))}
              />
            )}
          </Field>
          <Field label="Persona" required>
            {(id) => (
              <Select
                id={id}
                value={v.profile_id}
                onChange={(x) => change('profile_id', x)}
                placeholder={staff.isLoading ? 'Cargando…' : 'Elegir…'}
                options={people.map((p) => ({ value: p.id, label: p.full_name }))}
              />
            )}
          </Field>
        </div>
        <div data-field="strategy">
          <Field label="Estrategia" required>
            {(id) => (
              <Select
                id={id}
                value={v.strategy_id}
                onChange={(x) => change('strategy_id', x)}
                options={strategies.map((s) => ({ value: String(s.id), label: s.name }))}
              />
            )}
          </Field>
        </div>
        <div data-field="channel">
          <Field label="Canal" required>
            {(id) => (
              <Select
                id={id}
                value={v.channel_id}
                onChange={(x) => change('channel_id', x)}
                placeholder={v.strategy_id ? 'Elegir…' : 'Primero la estrategia'}
                options={channels.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            )}
          </Field>
        </div>
        {(freelanceMode || withFreelancers) && (
          <p data-testid="freelancer-count" className="-mt-2 text-sm text-ink/60">
            {freelancerCount.isError
              ? 'No se pudo cargar la cantidad de freelancers.'
              : freelancerCount.data === undefined
                ? 'Cargando freelancers…'
                : freelancerCount.data === 0
                  ? 'No hay freelancers cargados en la sucursal. Se cargan en Referidos.'
                  : `${freelancerCount.data} ${freelancerCount.data === 1 ? 'freelancer' : 'freelancers'} en la sucursal`}
          </p>
        )}
        {withFreelancers && (
          <fieldset
            aria-label="Freelancers que van"
            data-field="freelancers"
            className="flex flex-col gap-2"
            disabled={freelancerBusy}
          >
            <legend className="mb-1.5 text-sm font-semibold text-ink/80">Freelancers que van</legend>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Field label="Buscar freelancer">
                  {(id) => (
                    <TextInput
                      id={id}
                      type="search"
                      value={freelancerQuery}
                      onChange={(e) => setFreelancerQuery(e.target.value)}
                    />
                  )}
                </Field>
              </div>
              {addingFreelancer === null && (
                <Button type="button" onClick={() => setAddingFreelancer('')}>
                  + Agregar freelancer
                </Button>
              )}
            </div>
            {freelancerDisplay.pickedText !== null && (
              <p className="text-sm text-ink/70">{freelancerDisplay.pickedText}</p>
            )}
            <div className="grid max-h-72 grid-cols-1 overflow-y-auto sm:grid-cols-2">
              {freelancerDisplay.items.map((f) => (
                <label key={f.id} className="flex min-h-9 items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-ink"
                    checked={f.checked}
                    onChange={(e) =>
                      setFreelancers((ids) =>
                        e.target.checked ? [...ids, f.id] : ids.filter((id) => id !== f.id),
                      )
                    }
                  />
                  {f.name}
                </label>
              ))}
            </div>
            {freelancerDisplay.emptyText !== null && (
              <p className="text-sm text-ink/55">{freelancerDisplay.emptyText}</p>
            )}
            {freelancerDisplay.addName !== null && (
              <Button
                type="button"
                onClick={() => setAddingFreelancer(freelancerDisplay.addName ?? '')}
                disabled={freelancerBusy}
              >
                Agregar «{freelancerDisplay.addName}»
              </Button>
            )}
            {addingFreelancer !== null && (
              <>
                <Field label="Nombre del freelancer">
                  {(id) => (
                    <TextInput
                      id={id}
                      value={addingFreelancer}
                      maxLength={60}
                      onChange={(e) => setAddingFreelancer(e.target.value)}
                    />
                  )}
                </Field>
                <FreelancerCiField value={freelancerCi} submitError={freelancerCiError} onChange={setFreelancerCi} branch={branch} onBlocked={setFreelancerBlocked} />
                <Button type="button" onClick={() => void createFreelancer()} disabled={freelancerBusy || freelancerBlocked}>
                  Agregar
                </Button>
              </>
            )}
          </fieldset>
        )}
        {editing ? (
          <div data-field="subchannel">
            <Field label="Subcanal" required={needsSub} optional={!needsSub}>
              {(id) => (
                <Select
                  id={id}
                  value={v.subchannel_id}
                  onChange={(x) => change('subchannel_id', x)}
                  placeholder={v.channel_id ? 'Elegir…' : 'Primero el canal'}
                  options={subchannels.map((s) => ({ value: String(s.id), label: s.name }))}
                />
              )}
            </Field>
          </div>
        ) : (
          v.channel_id && (
            <fieldset className="flex flex-col gap-2" aria-label="Subcanales" data-field="subchannels">
              <legend className="mb-1.5 text-sm font-semibold text-ink/80">
                Subcanales
                {needsSub ? (
                  <>
                    <span className="text-gold-dark"> *</span>{' '}
                    <span className="font-normal text-ink/40">(uno o varios)</span>
                  </>
                ) : (
                  <span className="font-normal text-ink/40"> (uno o varios, opcional)</span>
                )}
              </legend>
              {subchannels.map((s) => (
                <SubchannelOption
                  key={s.id}
                  sub={s}
                  error={err}
                  on={picked.includes(s.id)}
                  na={subNa[s.id] ?? { goal: false, share: false }}
                  onNa={(k, on) => {
                    setSubNa((v) => ({
                      ...v,
                      [s.id]: { ...(v[s.id] ?? { goal: false, share: false }), [k]: on },
                    }))
                    setGoal(s.id, k === 'goal' ? 'goal' : 'share_goal', '')
                  }}
                  draft={guided.get(s.id) ?? emptyDraft()}
                  onReset={() => {
                    setDrafts((prev) => ({ ...prev, [s.id]: emptyDraft() }))
                    setSubNa((prev) => ({ ...prev, [s.id]: { goal: false, share: false } }))
                  }}
                  fieldSuffix={`-${s.id}`}
                  onToggle={(on) => toggle(s.id, on)}
                  onGoal={(k, x) => setGoal(s.id, k, x)}
                />
              ))}
              {adding === null ? (
                <button
                  type="button"
                  onClick={() => setAdding('')}
                  className="min-h-10 self-start rounded-full px-3 text-sm font-semibold text-gold-dark ring-1 ring-gold/40"
                >
                  + Agregar otro…
                </button>
              ) : (
                <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-sand/50 p-2">
                  <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold text-ink/70">
                    Nombre del subcanal nuevo
                    <input
                      autoFocus
                      data-field="new-subchannel"
                      value={adding}
                      maxLength={80}
                      placeholder="Ej.: Kardex de ventas"
                      onChange={(e) => setAdding(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void confirmAdd()}
                      className="min-h-11 rounded-xl border border-ink/15 bg-white px-3 text-base font-normal"
                    />
                  </label>
                  <Button className="min-h-11 text-sm" disabled={addBusy} onClick={() => void confirmAdd()}>
                    {addBusy ? 'Agregando…' : 'Agregar'}
                  </Button>
                  <Button variant="ghost" className="min-h-11 text-sm" onClick={() => setAdding(null)}>
                    Cancelar
                  </Button>
                </div>
              )}
            </fieldset>
          )
        )}
        <div className="grid grid-cols-2 gap-2" data-field="times">
          <Time24Field
            label="Hora inicio"
            value={v.start_time}
            shift={v.shift}
            required
            onChange={(value) => {
              setTimesTouched(true)
              setV((s) => ({ ...s, start_time: value }))
            }}
          />
          <Time24Field
            label="Hora fin"
            value={v.end_time}
            shift={v.shift}
            part="end"
            required
            onChange={(value) => {
              setTimesTouched(true)
              setV((s) => ({ ...s, end_time: value }))
            }}
          />
        </div>
        {assignment &&
          (!v.start_time || !fitsShift(v.shift, v.start_time)) &&
          shiftTimeIssue(assignment.shift, assignment.start_time, assignment.end_time) && (
            <p
              role="alert"
              data-testid="shift-time-issue"
              className="rounded-xl bg-amber-50 p-2 text-sm text-amber-900"
            >
              {shiftTimeIssue(assignment.shift, assignment.start_time, assignment.end_time)}
            </p>
          )}
        {!editing && picked.length > 1 && (
          <p className="-mt-2 text-sm text-ink/55">
            El horario es el mismo para todos los subcanales marcados.
          </p>
        )}
        {siblings.length > 1 && (
          <p data-testid="task-siblings" className="text-sm text-ink/70">
            Esta tarea tiene {siblings.length} subcanales: el horario, el turno y la persona cambian para
            todos.
          </p>
        )}
        {position.kind === 'join' && (
          <p data-testid="task-join" className="rounded-xl bg-sky-50 p-2 text-sm text-sky-900">
            Se suma a su tarea de {v.start_time.slice(0, 5)}–{v.end_time.slice(0, 5)}:{' '}
            {position.task.map((r) => r.subchannel ?? r.channel).join(', ')}.
          </p>
        )}
        {clash.length > 0 && (
          <p
            role="alert"
            data-testid="clash-warning"
            className="rounded-xl bg-rb-red/10 p-2 text-sm text-rb-red"
          >
            Esta persona ya tiene una tarea que se cruza: {clash.map(clashLabel).join(', ')}. Usa el mismo
            horario para sumarla a esa tarea o elige otro horario.
          </p>
        )}
        {duplicate && (
          <p role="alert" className="rounded-xl bg-rb-red/10 p-2 text-sm text-rb-red">
            Ya existe una asignación igual para esta persona: {dupNames.join(', ')}. Cambia el horario o el
            subcanal.
          </p>
        )}
        {show.place && (
          <Field label="Ubicación / lugar" required={needsPlace && !editing} optional={!needsPlace}>
            {(id) => (
              <TextInput
                id={id}
                data-field="place"
                value={v.place}
                maxLength={200}
                placeholder="Ej.: Barrio Litoral"
                onChange={(e) => change('place', e.target.value)}
              />
            )}
          </Field>
        )}
        {/* Con subcanales marcados, las metas van dentro de cada uno; si no, las del canal (o del subcanal al editar). */}
        {(editing || picked.length === 0) && (
          <GoalFields
            error={err}
            flags={{ ...show, calls: usesCallList(cat, v.channel_id, editing ? v.subchannel_id : undefined) }}
            na={na}
            onNa={(k, on) => {
              setNa((s) => ({ ...s, [k]: on }))
              editSingle(k === 'goal' ? 'goal' : 'share_goal', '')
            }}
            goals={single.values}
            auto={single.auto}
            fieldSuffix=""
            onGoal={editSingle}
            noGoalText={
              editing && v.subchannel_id ? 'Este subcanal no lleva meta.' : 'Este canal no lleva meta.'
            }
          />
        )}
        {withFlyers && (
          <fieldset className="flex flex-col gap-1" aria-label="Volanteras que van">
            <legend className="mb-1.5 text-sm font-semibold text-ink/80">
              Volanteras que van <span className="font-normal text-ink/40">(opcional)</span>
            </legend>
            {flyerOptions.length === 0 ? (
              <p className="text-sm text-ink/55">
                {staff.isLoading ? 'Cargando…' : 'No hay volanteras activas en esta sucursal.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {flyerOptions.map((f) => (
                  <label key={f.id} className="flex min-h-9 items-center gap-2 text-base">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-ink"
                      checked={flyers.includes(f.id)}
                      onChange={(e) =>
                        setFlyers((x) => (e.target.checked ? [...x, f.id] : x.filter((id) => id !== f.id)))
                      }
                    />
                    {f.name}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}
        {(editing || (v.channel_id && !needsSub)) && !picked.length && (
          <NotesField
            draft={single}
            editing={editing}
            onChange={(x) => editSingle('notes', x)}
            onReset={
              current && hasGuide(current)
                ? () => {
                    setSingle(resetDraft(current, editMinutes(duration, current, assignment, sameDay, cat)))
                    setNa({ goal: false, share: false })
                  }
                : undefined
            }
          />
        )}
        {editing && issue && (
          <p role="alert" className="text-sm text-amber-900">
            {issue.message}
          </p>
        )}
        {/* Pie fijo: el error queda siempre a la vista junto a los botones (spec 007, FR-006). */}
        <div className="sticky bottom-0 flex flex-col gap-2 bg-cream pt-1">
          {err && (
            <p
              role="alert"
              data-testid="form-error"
              className="rounded-xl bg-rb-red/10 px-3 py-2 text-sm font-medium text-rb-red"
            >
              {err.message}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              className="flex-1"
              disabled={busy || duplicate || clash.length > 0}
              onClick={() => void submit()}
            >
              {busy ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

/** Campos de meta según la marca efectiva: captación y compartidas obligatorias si aplican (spec 030). */
function GoalFields({
  auto,
  flags,
  goals,
  na,
  onNa,
  fieldSuffix,
  error,
  onGoal,
  noGoalText,
}: {
  auto: GuideField[]
  flags: GoalFlags & { calls?: boolean }
  goals: Goals
  na: { goal: boolean; share: boolean }
  onNa: (k: 'goal' | 'share', on: boolean) => void
  /** Sufijo del `data-field` para llevar la vista al campo con error (`-<subcanal>` en una carga múltiple). */
  fieldSuffix: string
  error?: FormError
  onGoal: (k: keyof Goals, v: string) => void
  noGoalText: string
}) {
  if (!flags.calls && !flags.goal && !flags.share)
    return (
      <p className="text-sm text-ink/55" data-testid="no-goal-note">
        {noGoalText}
      </p>
    )
  const options = naOptions(flags)
  const input = (k: keyof Goals, label: string, placeholder: string, required: boolean) => {
    const key = k === 'share_goal' ? 'share' : 'goal'
    const allowed = k !== 'call_list' && options[key]
    const marked = allowed && na[key]
    return (
      <div className="min-w-0">
        <Field
          label={auto.includes(k) ? label + ' · Sugerido' : label}
          required={required && !marked}
          optional={!required || marked}
          error={error?.field === `${k}${fieldSuffix}` ? error.message : undefined}
        >
          {(id, describedBy) => (
            <TextInput
              id={id}
              className={auto.includes(k) ? suggestedClass : undefined}
              data-field={`${k}${fieldSuffix}`}
              aria-describedby={describedBy}
              invalid={error?.field === `${k}${fieldSuffix}`}
              {...NUMERIC_INPUT}
              disabled={marked}
              value={marked ? '' : goals[k]}
              placeholder={marked ? 'No corresponde' : placeholder}
              onChange={(e) => onGoal(k, digits(e.target.value))}
            />
          )}
        </Field>
        {allowed && (
          <button
            type="button"
            aria-pressed={marked}
            data-testid={`goal-na-${k}${fieldSuffix}`}
            className="min-h-11 text-left text-sm text-ink/70 underline"
            onClick={() => onNa(key, !marked)}
          >
            {marked ? 'No corresponde · Deshacer' : 'No corresponde'}
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {flags.calls && input('call_list', 'Clientes en la lista', 'Ej.: 80', true)}
      {flags.calls
        ? input('goal', 'Llamadas efectivas requeridas', 'Ej.: 20', true)
        : flags.goal && input('goal', 'Meta de captación (contactos)', 'Ej.: 30', true)}
      {flags.share && input('share_goal', 'Meta de compartidas', 'Ej.: 15', true)}
    </div>
  )
}

/** Casilla de un subcanal; marcado, muestra sus metas (US2). */
function SubchannelOption({
  sub,
  on,
  draft,
  onReset,
  na,
  onNa,
  fieldSuffix,
  error,
  onToggle,
  onGoal,
}: {
  sub: Subchannel
  on: boolean
  draft: Draft
  onReset: () => void
  na: { goal: boolean; share: boolean }
  onNa: (k: 'goal' | 'share', on: boolean) => void
  fieldSuffix: string
  error?: FormError
  onToggle: (on: boolean) => void
  onGoal: (k: GuideField, v: string) => void
}) {
  return (
    <div className={`rounded-2xl p-2 ring-1 ${on ? 'bg-white ring-gold/50' : 'ring-ink/10'}`}>
      <label className="flex min-h-11 items-center gap-2 text-base">
        <input
          type="checkbox"
          className="h-5 w-5 accent-ink"
          checked={on}
          onChange={(e) => onToggle(e.target.checked)}
        />
        <span className="flex-1">{sub.name}</span>
      </label>
      {on && (
        <div role="group" aria-label={`Metas de ${sub.name}`} className="mt-2">
          <GoalFields
            error={error}
            flags={{ goal: sub.uses_goal, share: sub.uses_share_goal, calls: sub.uses_call_list }}
            na={na}
            onNa={onNa}
            goals={draft.values}
            auto={draft.auto}
            fieldSuffix={fieldSuffix}
            onGoal={onGoal}
            noGoalText="Este subcanal no lleva meta."
          />
          <NotesField
            draft={draft}
            suffix={fieldSuffix}
            onChange={(x) => onGoal('notes', x)}
            onReset={hasGuide(sub) ? onReset : undefined}
          />
        </div>
      )}
    </div>
  )
}

const suggestedClass = 'border-gold! bg-gold/10!'
const hasGuide = (s: Subchannel) =>
  !!(
    s.instructions ||
    s.list_per_hour ||
    s.goal_per_hour ||
    s.goal_fixed ||
    s.share_per_hour ||
    s.share_fixed
  )

function NotesField({
  draft,
  suffix = '',
  editing,
  onChange,
  onReset,
}: {
  draft: Draft
  suffix?: string
  editing?: boolean
  onChange: (value: string) => void
  onReset?: () => void
}) {
  const suggested = draft.auto.includes('notes')
  const length = draft.values.notes.trim().length
  const over = length > NOTES_MAX
  return (
    <>
      <label
        className="mt-2 flex flex-col gap-1 text-sm font-semibold text-ink/80"
        data-field={`notes${suffix}`}
      >
        <span>
          Indicaciones{editing ? '' : ' *'}
          {suggested && ' · Sugerido'}
        </span>
        <textarea
          value={draft.values.notes}
          rows={2}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Ej.: Llevar banner y volantes"
          aria-invalid={over || undefined}
          className={`rounded-2xl border px-4 py-3 text-base font-normal focus:ring-4 focus:ring-gold/20 ${suggested ? suggestedClass : 'bg-white border-ink/15'}`}
        />
        <span className={`text-right text-xs font-normal ${over ? 'text-rb-red' : 'text-ink/55'}`}>
          {length}/{NOTES_MAX}
        </span>
      </label>
      {onReset && (editing || draft.manual.length > 0) && (
        <Button variant="ghost" onClick={onReset}>
          Volver a lo sugerido
        </Button>
      )}
    </>
  )
}
