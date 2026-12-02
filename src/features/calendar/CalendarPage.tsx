import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useAuth } from '@/features/auth/AuthProvider'
import { GLOBAL_ROLES } from '@/features/auth/types'
import { useBranches } from '@/features/prospects/api'
import { PageTitle } from '@/ui/PageTitle'
import { Button } from '@/ui/Button'
import { useCalendar } from './api'
import { applyFilters, dayCounts, laPazClock, monthGrid, monthOf, monthTitle, shiftMonth } from './logic'
import { useCalendarClock } from './useCalendarClock'
import { MonthGrid } from './MonthGrid'
import { DayList } from './DayList'

export function CalendarPage() {
  const { profile } = useAuth()
  const now = useCalendarClock()
  const today = laPazClock(now).date
  const { dia } = useSearch({ from: '/app/planning/calendario' })
  const navigate = useNavigate()
  const selected = dia ?? today
  const month = monthOf(selected)
  const days = monthGrid(month)
  const [branch, setBranch] = useState<number | null>(null)
  const [person, setPerson] = useState('')
  const [channel, setChannel] = useState<number | undefined>()
  const branches = useBranches()
  const scope = (branches.data ?? []).filter((b) => profile && (GLOBAL_ROLES.includes(profile.role)
    || (profile.role === 'sales_lead' ? profile.branch_ids?.includes(b.id) : b.id === profile.branch_id)))
  const query = useCalendar(days[0]!, days[41]!, branch)
  const rows = query.data?.rows ?? []
  const visible = applyFilters(rows, { person, channel, branch: branch ?? undefined })
  const people = [...new Map(rows.map((row) => [row.profile_id, row.person])).entries()]
  const channels = [...new Map(rows.map((row) => [row.channel_id, row.channel])).entries()]
  const select = (date: string) => { void navigate({ to: '/calendario', search: { dia: date } }) }
  const title = monthTitle(month)
  const selectClass = 'min-h-11 max-w-full rounded-xl border border-ink/15 bg-white px-2 text-sm'
  return <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5 sm:px-6">
    <PageTitle title="Calendario de calle" />
    <section aria-label="Filtros" className="flex flex-wrap items-end gap-3">
      {scope.length > 1 && <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-ink/60">
        Sucursal
        <select aria-label="Sucursal" className={selectClass} value={branch ?? ''}
          onChange={(e) => { setBranch(e.target.value ? Number(e.target.value) : null); setPerson(''); setChannel(undefined) }}>
          <option value="">Todas</option>
          {scope.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>}
      {profile?.role !== 'field_assistant' && <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-ink/60">
        Persona
        <select aria-label="Persona" className={selectClass} value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Todas</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-ink/60">
        Canal
        <select aria-label="Canal" className={selectClass} value={channel ?? ''}
          onChange={(e) => setChannel(e.target.value ? Number(e.target.value) : undefined)}>
          <option value="">Todos</option>
          {channels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
    </section>
    {query.isError && <p role="alert" className="text-rb-red">{query.error.message}</p>}
    {query.isPending && <p className="text-ink/60">{query.fetchStatus === 'paused' ? 'Sin conexión. No hay datos guardados para este mes.' : 'Cargando…'}</p>}
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <section className="min-w-0 self-start rounded-3xl bg-white p-3 shadow-sm ring-1 ring-ink/5 sm:p-4">
        <div className="mb-4 flex items-center justify-between gap-1">
          <button type="button" aria-label="Mes anterior" onClick={() => select(`${shiftMonth(month, -1)}-01`)}
            className="h-11 w-9 shrink-0 rounded-full text-xl hover:bg-sand">‹</button>
          <h2 className="text-center font-display font-semibold">{title.charAt(0).toUpperCase() + title.slice(1)}</h2>
          <button type="button" aria-label="Mes siguiente" onClick={() => select(`${shiftMonth(month, 1)}-01`)}
            className="h-11 w-9 shrink-0 rounded-full text-xl hover:bg-sand">›</button>
          <Button variant="ghost" className="px-2 text-sm" onClick={() => select(today)}>Hoy</Button>
        </div>
        <MonthGrid days={days} month={month} today={today} selected={selected}
          counts={dayCounts(visible, now)} onSelect={select} />
        {query.data && !visible.some((r) => monthOf(r.work_date) === month) &&
          <p className="mt-4 text-sm text-ink/60">No hay actividades de calle en este mes.</p>}
      </section>
      {query.data && <DayList rows={visible} date={selected} now={now} />}
    </div>
  </main>
}
