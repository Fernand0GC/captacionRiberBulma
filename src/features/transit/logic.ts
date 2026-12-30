import { BUSINESS_TZ, laPazDate } from '@/lib/dates'

export const lines = ['phones', 'appliances'] as const
export type Line = (typeof lines)[number]
export const products = { phones: 'Celulares', appliances: 'Electro' }
export type Branch = { id: number; name: string }
export type Shipment = {
  id: string
  revision: number
  branch_id: number
  branch: string
  line: Line
  units: number
  supplier: string
  origin_city: string
  sent_on: string | null
  expected_on: string | null
  expected_time: string | null
  tracking: string
  carrier: string
  contact: string
  note: string
  loaded_on: string
  arrived_on: string | null
  voided_at: string | null
  void_reason: string | null
  in_transit: boolean
  late: boolean
  updated_by_name: string
  updated_at: string
}
type Stock = { stock_phones: number[]; stock_appliances: number[] }
export type Sheet = Stock & {
  revision: number
  ready_at: string | null
  ready_by_name: string | null
  ready_acting_by: string | null
  note_phones: string
  note_appliances: string
}
export type Transit = {
  day: string
  today: string
  can_edit: boolean
  branches: Branch[]
  shipments: Shipment[]
  sheet: Sheet | null
}

export function formatDay(day: string) {
  return day.split('-').reverse().join('/')
}

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export function formatWhen(iso: string) {
  const date = new Date(iso)
  return `${formatDay(laPazDate(date))} ${clock.format(date)}`
}

export function formatActor(actor: string | null, actingBy: string | null) {
  return actingBy ? `${actingBy} como ${actor}` : actor
}

export const fields = {
  supplier: 'Proveedor',
  origin_city: 'Ciudad de envío',
  sent_on: 'Fecha de salida',
  expected_on: 'Llegada estimada',
  expected_time: 'Hora estimada',
  tracking: 'Guía',
  carrier: 'Transporte',
  contact: 'Contacto',
  note: 'Observaciones',
}

const labels = {
  branch_id: 'Sucursal',
  line: 'Línea',
  units: 'Cantidad',
  ...fields,
  arrived_on: 'Llegó el',
  void_reason: 'Motivo',
}

export function eventChanges(previous: Shipment | undefined, current: Shipment, branches: Branch[]) {
  function display(s: Shipment, key: keyof typeof labels) {
    const value = s[key]
    if (value === null || value === '') return 'Pendiente'
    switch (key) {
      case 'branch_id':
        return branches.find((b) => b.id === value)?.name ?? String(value)
      case 'line':
        return products[s.line]
      case 'sent_on':
      case 'expected_on':
      case 'arrived_on':
        return formatDay(String(value))
      case 'expected_time':
        return String(value).slice(0, 5)
      default:
        return String(value)
    }
  }

  return (Object.keys(labels) as (keyof typeof labels)[]).flatMap((key) => {
    const from = previous && display(previous, key)
    const to = display(current, key)
    return from === to ? [] : [{ label: labels[key], from, to }]
  })
}

export function isInTransit(s: Shipment, day: string) {
  return !s.voided_at && s.loaded_on <= day && (!s.arrived_on || s.arrived_on > day)
}
export function shipmentStatus(s: Shipment, day: string) {
  if (s.voided_at) return 'voided'
  if (s.arrived_on && s.arrived_on <= day) return 'arrived'
  return s.expected_on && s.expected_on < day ? 'late' : 'on_way'
}
export function totals(list: Shipment[], day: string) {
  const sum = { phones: 0, appliances: 0 }
  for (const s of list) if (isInTransit(s, day)) sum[s.line] += s.units
  return sum
}
export function sortShipments(list: Shipment[]) {
  return [...list].sort(
    (a, b) =>
      (a.expected_on ?? '9999').localeCompare(b.expected_on ?? '9999') ||
      (a.expected_time ?? '99').localeCompare(b.expected_time ?? '99'),
  )
}
type RequiredFields = {
  branch_id: number | null
  line: string
  units: string
  sent_on: string
  expected_on: string
}
export function validateShipment(s: RequiredFields) {
  const errors: Partial<Record<keyof RequiredFields, string>> = {}
  if (!s.branch_id) errors.branch_id = 'Elige la sucursal.'
  if (!lines.some((l) => l === s.line)) errors.line = 'Elige la línea.'
  if (!/^\d+$/.test(s.units) || Number(s.units) < 1 || Number(s.units) > 5000)
    errors.units = 'Escribe una cantidad entera de 1 a 5000.'
  if (s.expected_on && s.sent_on && s.expected_on < s.sent_on)
    errors.expected_on = 'La llegada no puede ser antes de la salida.'
  return errors
}

export const SHEET_COLUMNS = [
  'N°',
  'Fecha de salida',
  'Ciudad de envío',
  'Sucursal',
  'Proveedor',
  'Cantidad',
  'Stock',
  'Guía',
  'Producto',
  'Fecha aprox. de llegada',
  'Hora aprox. de llegada',
  'Transporte',
  'Contacto',
  'Observaciones',
]
const dm = (date: string | null) => (date ? date.slice(5).split('-').reverse().join('/') : '')
export function sheetRows(list: Shipment[], branches: Branch[], sheet: Stock, line: Line, day: string) {
  const rows: (string | number)[][] = []
  const moving = sortShipments(list.filter((s) => s.line === line && isInTransit(s, day)))
  for (const b of branches) {
    const items = moving.filter((s) => s.branch_id === b.id)
    const stock = sheet[`stock_${line}`].includes(b.id) ? 'Envió' : ''
    if (!items.length) rows.push([rows.length + 1, '', '', b.name, '', '', stock, '', '', '', '', '', '', ''])
    items.forEach((s, i) =>
      rows.push([
        rows.length + 1,
        dm(s.sent_on),
        s.origin_city,
        b.name,
        s.supplier,
        s.units,
        i ? '' : stock,
        s.tracking || 'Pendiente',
        products[line],
        dm(s.expected_on),
        s.expected_time ?? '',
        s.carrier,
        s.contact,
        s.note,
      ]),
    )
  }
  return rows
}

export function transitImageLines(text: string, width: number, measure: (s: string) => number) {
  const result: string[] = []
  for (const paragraph of text.split('\n')) {
    let row = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      if (row && measure(row + ' ' + word) <= width) {
        row += ' ' + word
        continue
      }
      if (row) result.push(row)
      row = ''
      for (const letter of word) {
        if (row && measure(row + letter) > width) {
          result.push(row)
          row = ''
        }
        row += letter
      }
    }
    result.push(row)
  }
  return result
}
