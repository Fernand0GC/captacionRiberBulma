import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { digits, NUMERIC_INPUT } from '@/lib/numeric'
import { matchesAll, normalizeText } from '@/lib/search'
import { clean, finalOf, findSame, findSimilar, type KardexItem, type Kind, type Previous } from './logic'
import { request, type Branch } from './api'

export const input =
  'block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-ink/20 bg-white px-3 text-base disabled:bg-sand disabled:text-ink'
type Props = {
  item: KardexItem
  branches: Branch[]
  previous: Previous | null | undefined
  locked: boolean
  change: (i: KardexItem) => void
  remove: () => void
  duplicate: boolean
}
export function Equipment({ item, branches, previous, locked, change, remove, duplicate }: Props) {
  const used = item.class === 'phone_used' || item.class === 'appliance_used'
  function amount(
    key:
      | 'initial'
      | 'supplier'
      | 'collections'
      | 'other_branch'
      | 'sold'
      | 'sent'
      | 'adjusted'
      | 'warranty'
      | 'loaned',
    label: string,
  ) {
    return (
      <label>
        {label}
        <input
          {...NUMERIC_INPUT}
          className={input}
          placeholder="0"
          value={item[key] || ''}
          onChange={(e) => change({ ...item, [key]: Number(digits(e.target.value)) })}
        />
      </label>
    )
  }
  function reason(key: 'initial_reason' | 'adjusted_reason', label: string) {
    return (
      <label className="col-span-2">
        {label}
        <input
          className={input}
          maxLength={200}
          placeholder="Al menos 5 letras"
          value={item[key]}
          onChange={(e) => change({ ...item, [key]: e.target.value })}
        />
      </label>
    )
  }
  function branch(key: 'from_branch' | 'to_branch', label: string) {
    return (
      <label>
        {label}
        <select
          className={input}
          value={item[key] ?? ''}
          onChange={(e) => change({ ...item, [key]: Number(e.target.value) || null })}
        >
          <option value="">Elegir…</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const final = finalOf(item)
  return (
    <fieldset
      disabled={locked}
      className="sticky left-0 grid w-[100cqw] min-w-0 grid-cols-2 gap-3 bg-sand p-3 text-left text-sm md:grid-cols-4"
    >
      {amount('sold', 'Vendidos')}
      <strong className={'self-center text-lg ' + (final < 0 ? 'text-rb-red' : '')}>Final {final}</strong>
      {amount(used ? 'collections' : 'supplier', used ? 'De cobros' : 'De proveedor')}
      {amount('other_branch', 'De otra sucursal')}
      {branch('from_branch', 'Desde')}
      {amount('sent', 'Enviados')}
      {branch('to_branch', 'Hacia')}
      {amount('adjusted', 'Ajuste')}
      {item.adjusted > 0 && reason('adjusted_reason', 'Motivo del ajuste')}
      {amount('initial', 'Inicial')}
      {previous !== null &&
        (previous?.units ?? 0) !== item.initial &&
        reason('initial_reason', 'Motivo del cambio · Antes ' + (previous?.units ?? 0))}
      <fieldset className="col-span-full grid min-w-0 grid-cols-2 gap-x-3 rounded-xl border border-ink/15 p-3">
        <legend className="px-1 font-semibold">Siguen en la sucursal</legend>
        <p className="col-span-2 mb-2">Mañana quedan igual hasta que los cambies.</p>
        <div>
          {amount('warranty', 'Garantía')}
          {previous && <small>Ayer: {previous.warranty ?? 0}</small>}
        </div>
        <div>
          {amount('loaned', 'Prestados')}
          {previous && <small>Ayer: {previous.loaned ?? 0}</small>}
        </div>
      </fieldset>
      {!locked && (!previous?.units || duplicate) && (
        <Button variant="danger" onClick={remove}>
          Quitar
        </Button>
      )}
    </fieldset>
  )
}
export function AddEquipment({
  kind,
  items,
  branch,
  choose,
  cancel,
}: {
  kind: Kind
  items: KardexItem[]
  branch: number
  choose: (name: string) => void
  cancel: () => void
}) {
  const [name, setName] = useState('')
  const catalog = useQuery({
    queryKey: ['kardex_catalog', branch],
    queryFn: () => request('kardex_catalog', { p_branch: branch }),
  })
  const same = findSame(items, kind, name)
  const similar = findSimilar(items, kind, name)
  const options = catalog.data
    ?.filter((i) => i.class === kind && matchesAll(normalizeText(i.name), name))
    .slice(0, 30)
  return (
    <Dialog
      open
      title="Agregar equipo"
      onOpenChange={(open) => {
        if (!open) cancel()
      }}
    >
      <label>
        Buscar o escribir un equipo
        <input className={input} value={name} maxLength={160} onChange={(e) => setName(e.target.value)} />
      </label>
      {similar.length > 0 && !same && (
        <div>
          ¿Es alguno de estos equipos?
          {similar.map((i, n) => (
            <Button key={n} className="w-full break-words" variant="secondary" onClick={() => choose(i.name)}>
              {i.name}
            </Button>
          ))}
        </div>
      )}
      <Button
        className="my-3"
        disabled={clean(name).length < 2 || (!same && items.length >= 500)}
        onClick={() => choose(name)}
      >
        {same ? 'Abrir equipo' : similar.length ? 'Es otro equipo' : 'Agregar equipo'}
      </Button>
      {catalog.isError && <p>No se pudo leer el catálogo. Puedes escribir el nombre.</p>}
      <div className="max-h-64 overflow-y-auto">
        {options?.map((i) => (
          <button
            className="block min-h-11 w-full border-b border-ink/10 text-left [overflow-wrap:anywhere]"
            key={i.name}
            onClick={() => setName(i.name)}
          >
            {i.name}
          </button>
        ))}
      </div>
    </Dialog>
  )
}
