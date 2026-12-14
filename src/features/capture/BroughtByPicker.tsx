import { FreelancerCiField } from '@/features/referrals/FreelancerCiField'
import { ciError } from '@/features/referrals/freelancerPeople'
import { useId, useState } from 'react'
import { KIND_LABEL } from '@/features/referrals/logic'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Field, TextInput } from '@/ui/Field'
import {
  broughtByList, isBroughtByKind, recentOptions, similarPeople,
  type BroughtByFilter, type BroughtByKind, type RecentBroughtBy,
} from './broughtBy'
import {
  cleanName, findExact, NAME_MAX, optionToChoice, referrerKey, validName,
  type ReferrerChoice, type ReferrerOption,
} from './referrerPick'

const FILTERS = ['all', 'freelance', 'staff'] as const
const FILTER_LABEL = { all: 'Todos', freelance: 'Freelancers', staff: 'Personal' }
const TYPE_HELP = {
  freelance: 'Externo: trae clientes y no es empleado de la tienda',
  staff: 'Empleado de Riber Bulma que trae un cliente',
}

export function BroughtByPicker({ options, value, onChange, recent, branchId, branchName, error }: {
  options: ReferrerOption[]
  value: ReferrerChoice | null
  onChange: (value: ReferrerChoice) => void
  recent: RecentBroughtBy[]
  branchId: number | null
  branchName: string
  error?: string
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<BroughtByFilter>('all')
  const [ci, setCiValue] = useState('')
  const [ciSubmitError, setCiSubmitError] = useState<string | null>(null)
  function setCi(value: string) { setCiValue(value); setCiSubmitError(null) }
  const [blocked, setBlocked] = useState(false)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<BroughtByKind | ''>('')
  const matches = (o: ReferrerOption) => value !== null && (value.id !== null
    ? value.id === o.id : referrerKey(value.name) === referrerKey(o.name))
  const selected = options.find(matches) ?? (value?.id === null ? value : undefined)
  const choices = selected && !options.some(matches) ? [selected, ...options] : options
  const shortcuts = recentOptions(recent, choices, branchId)
  if (selected && !shortcuts.some(matches)) shortcuts.unshift(selected)
  const view = broughtByList(choices, filter, query)
  const exact = findExact(choices, name)
  const similar = similarPeople(choices, name)

  function choose(option: ReferrerOption) {
    if (option.id === null && option.kind === 'freelance' && ciError(option.ci ?? '')) {
      setName(option.name); setKind('freelance'); setCi(option.ci ?? ''); setBlocked(false)
      setAdding(true); setOpen(true)
      return
    }
    onChange(optionToChoice(option))
    setOpen(false)
  }

  function personRadio(option: ReferrerOption, inPanel: boolean) {
    return (
      <label key={option.id ?? referrerKey(option.name)}
        className="flex min-h-12 items-center gap-3 rounded-2xl bg-white px-4 py-2 ring-1 ring-ink/10 active:bg-sand">
        <input type="radio" name={`${id}-${inPanel ? 'list' : 'shortcuts'}`}
          aria-label={option.name} checked={matches(option)}
          className="h-5 w-5 shrink-0 accent-gold-dark"
          onChange={() => choose(option)} />
        <span className="min-w-0 flex-1 break-words font-medium">{option.name}</span>
        {inPanel && isBroughtByKind(option.kind) && (
          <span className="text-xs text-ink/60">{KIND_LABEL[option.kind]}</span>
        )}
      </label>
    )
  }

  return (
    <>
      <div role="radiogroup" aria-labelledby={`${id}-label`} aria-required="true"
        aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
        className="flex flex-col gap-2">
        <span id={`${id}-label`} className="text-sm font-semibold text-ink/80">
          ¿Quién trajo al cliente? <span aria-hidden="true" className="text-gold-dark">*</span>
        </span>
        {shortcuts.map((option) => personRadio(option, false))}
        <Button variant="secondary" onClick={() => {
          setAdding(false)
          setOpen(true)
        }}>
          Ver todas ({view.counts.all} en {branchName})
        </Button>
        {selected && isBroughtByKind(selected.kind) && (
          <p className="text-sm font-medium text-ink/70">
            {KIND_LABEL[selected.kind]} · {selected.name}{selected.id === null ? ' · nuevo' : ''}
          </p>
        )}
        {error && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-rb-red">{error}</p>}
      </div>
      <Dialog open={open} onOpenChange={setOpen} title={adding ? 'Nueva persona' : '¿Quién trajo al cliente?'}>
        {adding ? (
          <div className="flex flex-col gap-4">
            <Button variant="ghost" aria-label="Volver a la lista" className="self-start" onClick={() => setAdding(false)}>←</Button>
            <Field label="Nombre completo" required>
              {(inputId) => <TextInput id={inputId} autoFocus autoComplete="off" autoCapitalize="words"
                maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />}
            </Field>
            {kind === 'freelance' && <FreelancerCiField value={ci} submitError={ciSubmitError} onChange={setCi} branch={branchId} onBlocked={setBlocked} />}
            {exact && (
              <div className="flex flex-col gap-2 rounded-2xl bg-gold/10 p-3">
                <p>Ya está en la lista</p>
                <Button variant="secondary" onClick={() => choose(exact)}>Elegir a {exact.name}</Button>
              </div>
            )}
            {similar.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold">¿Es alguna de estas personas?</p>
                {similar.map((option) => (
                  <Button key={option.id ?? referrerKey(option.name)} variant="secondary"
                    onClick={() => choose(option)}>{option.name}</Button>
                ))}
              </div>
            )}
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">Tipo</legend>
              {(['freelance', 'staff'] as const).map((type) => (
                <label key={type} className="flex min-h-12 items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink/10">
                  <input type="radio" name={`${id}-kind`} checked={kind === type}
                    className="h-5 w-5 shrink-0 accent-gold-dark" onChange={() => setKind(type)}
                    aria-label={KIND_LABEL[type]} aria-describedby={`${id}-${type}-help`} />
                  <span>
                    <span className="font-semibold">{KIND_LABEL[type]}</span>
                    <span id={`${id}-${type}-help`} className="block text-sm text-ink/60">{TYPE_HELP[type]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <Button disabled={!validName(name) || !kind || (kind === 'freelance' ? blocked : !!exact)} onClick={() => {
              if (kind === 'freelance') {
                const issue = ciError(ci)
                setCiSubmitError(issue)
                if (issue) return
              }
              if (validName(name) && kind && (kind === 'freelance' ? !ciError(ci) && !blocked : !exact)) choose({ id: null, name: cleanName(name), kind, ...(kind === 'freelance' ? { ci } : {}) })
            }}>Agregar y elegir</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <TextInput type="search" aria-label="Buscar por nombre" placeholder="Buscar por nombre"
              autoFocus autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div role="radiogroup" aria-label="Filtrar por tipo" className="flex flex-wrap gap-2">
              {FILTERS.map((type) => (
                <label key={type} className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 text-sm ring-1 ring-ink/10">
                  <input type="radio" name={`${id}-filter`} checked={filter === type}
                    className="accent-gold-dark" onChange={() => setFilter(type)} />
                  {FILTER_LABEL[type]} · {view.counts[type]}
                </label>
              ))}
            </div>
            <div role="radiogroup" aria-label="Personas" className="flex max-h-72 flex-col gap-2 overflow-y-auto p-1">
              {view.items.map((option) => personRadio(option, true))}
            </div>
            {view.emptyText && <p className="text-sm text-ink/60">{view.emptyText}</p>}
            <Button variant="secondary" onClick={() => {
              setName('')
              setCi('')
              setBlocked(false)
              setKind('')
              setAdding(true)
            }}>Agregar nueva persona</Button>
          </div>
        )}
      </Dialog>
    </>
  )
}
