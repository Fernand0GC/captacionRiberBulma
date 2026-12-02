import { dayCounts, monthOf } from './logic'

type Props = {
  days: string[]
  month: string
  today: string
  selected: string
  counts: ReturnType<typeof dayCounts>
  onSelect: (date: string) => void
}

export function MonthGrid({ days, month, today, selected, counts, onSelect }: Props) {
  return <div>
    <div className="mb-2 grid grid-cols-7 text-center text-xs font-semibold text-ink/50">
      {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do'].map((day) => <span key={day}>{day}</span>)}
    </div>
    <div className="grid grid-cols-7 gap-1">
      {days.map((date) => {
        const count = counts[date]
        const tone = count?.overdue ? 'bg-red-100 text-red-800'
          : count && count.done === count.total ? 'bg-emerald-100 text-emerald-800' : 'bg-gold/25 text-gold-dark'
        return <button key={date} type="button" data-testid={`day-${date}`}
          aria-label={`${date}${count ? `, ${count.total} actividades` : ''}`}
          aria-pressed={selected === date} aria-current={today === date ? 'date' : undefined}
          onClick={() => onSelect(date)}
          className={`flex aspect-square min-w-0 flex-col items-center justify-center rounded-xl text-xs tabular-nums sm:text-sm
            ${selected === date ? 'bg-ink text-gold-light' : monthOf(date) !== month ? 'text-ink/30' : 'hover:bg-sand'}
            ${today === date ? 'ring-2 ring-inset ring-gold' : ''}`}>
          <span>{Number(date.slice(8))}</span>
          {count && <span data-testid={`count-${date}`}
            className={`min-w-4 rounded-full px-1 text-[10px] leading-4 sm:text-xs ${tone}`}>
            {count.total}
          </span>}
        </button>
      })}
    </div>
  </div>
}
