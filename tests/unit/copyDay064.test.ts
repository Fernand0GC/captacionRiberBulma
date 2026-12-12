import { describe, expect, it } from 'vitest'
import { copyDayMessage } from '@/features/organization/copyDay'

// Spec 064: el aviso de «Copiar del día» dice cuántas tareas se completaron con Indicaciones (H3, D5).

const msg = 'copiadas del día anterior'

describe('copyDayMessage: lo de siempre (RF-6405, sin notes_filled = 0)', () => {
  it('nada para copiar', () => {
    expect(copyDayMessage({ copied: 0, skipped: 0, overlap: 0 }, msg)).toEqual({
      text: 'No había asignaciones para copiar',
      tone: 'info',
    })
  })

  it('ya estaban todas y no se completó nada (H3.3)', () => {
    expect(copyDayMessage({ copied: 0, skipped: 4, overlap: 0, notes_filled: 0 }, msg)).toEqual({
      text: 'Ya estaban todas: no se copió nada (4)',
      tone: 'info',
    })
  })

  it('copiadas, con las que ya estaban y los cruces', () => {
    expect(copyDayMessage({ copied: 3, skipped: 2, overlap: 1 }, msg)).toEqual({
      text: '✓ 3 copiadas del día anterior · 2 ya estaban · 1 no se copió porque se cruzan de horario',
      tone: 'success',
    })
    expect(copyDayMessage({ copied: 3, skipped: 0, overlap: 2 }, msg).text).toBe(
      '✓ 3 copiadas del día anterior · 2 no se copiaron porque se cruzan de horario',
    )
  })
})

describe('copyDayMessage: indicaciones completadas (H3)', () => {
  it('copiadas y completadas (H3.1)', () => {
    expect(copyDayMessage({ copied: 3, skipped: 2, overlap: 0, notes_filled: 1 }, msg)).toEqual({
      text: '✓ 3 copiadas del día anterior · 2 ya estaban · 1 con indicaciones completadas',
      tone: 'success',
    })
  })

  it('ya estaban todas pero se completaron: tono de éxito (H3.2)', () => {
    expect(copyDayMessage({ copied: 0, skipped: 4, overlap: 0, notes_filled: 2 }, msg)).toEqual({
      text: 'Ya estaban todas (4) · 2 con indicaciones completadas',
      tone: 'success',
    })
  })

  it('el cruce va al final', () => {
    expect(copyDayMessage({ copied: 1, skipped: 1, overlap: 1, notes_filled: 1 }, 'copiadas al día siguiente').text).toBe(
      '✓ 1 copiadas al día siguiente · 1 ya estaban · 1 con indicaciones completadas · 1 no se copió porque se cruzan de horario',
    )
  })
})
