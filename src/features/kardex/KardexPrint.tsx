import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { formatDay } from '../transit/logic'
import type { Branch, Draft } from './api'
import { printSections } from './print'
import { titles } from './Section'

const headings = [
  'Equipo',
  'Inicial',
  'Ingresos',
  'Vendidos',
  'Enviados',
  'Ajuste',
  'Final',
  'Garantía',
  'Prestados',
]

type Props = Draft & { branch: string; branches: Branch[]; day: string; status: string }

export function KardexPrint({ branch, branches, day, status, items, note }: Props) {
  const sections = useMemo(() => printSections(items, branches), [items, branches])
  return createPortal(
    <article className="kardex-print">
      <header>
        <h1>Kárdex · {branch}</h1>
        <p>
          {formatDay(day)} · <strong>{status}</strong>
        </p>
      </header>
      {sections.map((section) => (
        <table key={section.class}>
          <thead>
            <tr>
              <th colSpan={headings.length}>{titles[section.class]}</th>
            </tr>
            <tr>
              {headings.map((heading) => (
                <th key={heading}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.rows.map((row, index) => (
              <tr key={index}>
                <td>
                  {row.name}
                  {row.details.map((detail) => (
                    <div key={detail}>{detail}</div>
                  ))}
                </td>
                {row.values.map((value, column) => (
                  <td key={column}>{value}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Total</th>
              {section.total.map((value, column) => (
                <th key={column}>{value}</th>
              ))}
            </tr>
          </tbody>
        </table>
      ))}
      {note.trim() && (
        <p>
          <strong>Observación del día</strong>
          <br />
          {note}
        </p>
      )}
    </article>,
    document.body,
  )
}
