import { Badge } from '@/ui/Badge'
import { activityState, dayList, isDone, STATE_LABEL, type ActivityState, type CalendarRow } from './logic'

const TONES = {
  done: 'success',
  scheduled: 'neutral',
  soon: 'orange',
  in_progress: 'info',
  overdue: 'danger',
  missed: 'danger',
} as const satisfies Record<ActivityState, Parameters<typeof Badge>[0]['tone']>

export function DayList({ rows, date, now }: { rows: CalendarRow[]; date: string; now: Date }) {
  const title = new Intl.DateTimeFormat('es', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(',', '')
  const activities = dayList(rows, date)
  return (
    <section className="min-w-0 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-ink/5">
      <h2 className="mb-4 font-display text-xl font-semibold">
        {title.charAt(0).toUpperCase() + title.slice(1)}
      </h2>
      {!activities.length && <p className="text-sm text-ink/60">Sin actividades de calle este día.</p>}
      <ul className="flex flex-col gap-3">
        {activities.map((row) => {
          const state = activityState(row, now)
          const result =
            [
              row.result !== null && `Captados ${row.result}`,
              row.share_result !== null && `Compartidas ${row.share_result}`,
            ]
              .filter(Boolean)
              .join(' · ') || 'Hecho'
          return (
            <li
              key={row.id}
              data-testid="activity"
              className="min-w-0 break-words rounded-2xl bg-sand/50 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold tabular-nums">
                  {row.start_time ? `${row.start_time}–${row.end_time ?? '…'}` : 'Sin horario'}
                </p>
                <Badge tone={TONES[state]}>{STATE_LABEL[state]}</Badge>
              </div>
              <p className="mt-2 font-semibold">{row.person}</p>
              <p>
                {row.channel}
                {row.subchannel && ` · ${row.subchannel}`}
              </p>
              {row.place && <p className="text-sm text-ink/60">{row.place}</p>}
              <p className="text-sm tabular-nums">
                {isDone(row)
                  ? result
                  : [
                      !row.goal_na && row.goal !== null && `Meta ${row.goal}`,
                      !row.share_goal_na && row.share_goal !== null && `Meta compartidas ${row.share_goal}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                {row.goal_na && <span className="block">Meta: no corresponde</span>}
                {row.share_goal_na && <span className="block">Meta compartidas: no corresponde</span>}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
