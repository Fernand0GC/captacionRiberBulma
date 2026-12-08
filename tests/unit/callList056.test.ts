import { describe, expect, it } from 'vitest'
import {
  callGoalError,
  callResultError,
  callScore,
  callText,
  isCallTask,
  usesCallList,
} from '@/features/organization/callList'

// Spec 056: tareas de llamadas con «Clientes en la lista», «Llamadas efectivas requeridas» (goal),
// «Llamadas hechas» (calls_made) y «Llamadas efectivas» (result).

const cat = {
  channels: [
    { id: 10, strategy_id: 1, name: 'Llamadas', sort: 1, active: true, uses_goal: true, uses_share_goal: false,
      uses_flyers: false, uses_call_list: true },
    { id: 11, strategy_id: 1, name: 'Activación', sort: 2, active: true, uses_goal: true, uses_share_goal: false,
      uses_flyers: false },
  ],
  subchannels: [
    { id: 27, channel_id: 10, name: 'Recompra', sort: 1, active: true, uses_goal: true, uses_share_goal: false,
      added_by: null, added_at: null, morning_start: null, morning_end: null, afternoon_start: null,
      afternoon_end: null, uses_call_list: true },
    { id: 28, channel_id: 10, name: 'Apoyo a cobros', sort: 2, active: true, uses_goal: true, uses_share_goal: false,
      added_by: null, added_at: null, morning_start: null, morning_end: null, afternoon_start: null,
      afternoon_end: null, uses_call_list: false },
    { id: 30, channel_id: 11, name: 'Barrios', sort: 1, active: true, uses_goal: true, uses_share_goal: false,
      added_by: null, added_at: null, morning_start: null, morning_end: null, afternoon_start: null,
      afternoon_end: null },
  ],
}

describe('usesCallList (D2: manda el subcanal; sin subcanal, el canal)', () => {
  it('subcanal con marca', () => {
    expect(usesCallList(cat, 10, 27)).toBe(true)
    expect(usesCallList(cat, '10', '27')).toBe(true)
  })
  it('subcanal sin marca aunque el canal la tenga', () => {
    expect(usesCallList(cat, 10, 28)).toBe(false)
  })
  it('sin subcanal vale el canal', () => {
    expect(usesCallList(cat, 10, null)).toBe(true)
    expect(usesCallList(cat, 10, '')).toBe(true)
    expect(usesCallList(cat, 11)).toBe(false)
  })
  it('datos sin la columna o sin catálogo: no', () => {
    expect(usesCallList(cat, 11, 30)).toBe(false)
    expect(usesCallList(undefined, 10, 27)).toBe(false)
    expect(usesCallList(cat, '')).toBe(false)
  })
})

describe('callGoalError (H1)', () => {
  it('lista y efectivas válidas', () => {
    expect(callGoalError(80, 20)).toBeNull()
    expect(callGoalError(80, 80)).toBeNull()
    expect(callGoalError(80, 0)).toBeNull()
  })
  it('falta la lista o es 0', () => {
    expect(callGoalError(null, 20)).toBe('Escribe cuántos clientes tiene la lista.')
    expect(callGoalError(0, 0)).toBe('Escribe cuántos clientes tiene la lista.')
  })
  it('faltan las efectivas', () => {
    expect(callGoalError(80, null)).toBe('Escribe las llamadas efectivas requeridas.')
  })
  it('efectivas mayores que la lista', () => {
    expect(callGoalError(80, 90)).toBe(
      'Las llamadas efectivas requeridas no pueden superar los clientes de la lista.',
    )
  })
})

describe('callResultError (H2, D4)', () => {
  it('las dos vacías = sin resultado, válido', () => {
    expect(callResultError(80, null, null)).toBeNull()
  })
  it('números válidos', () => {
    expect(callResultError(80, 60, 18)).toBeNull()
    expect(callResultError(80, 80, 80)).toBeNull()
    expect(callResultError(80, 0, 0)).toBeNull()
  })
  it('solo una de las dos', () => {
    expect(callResultError(80, 60, null)).toBe('Escribe las llamadas hechas y las efectivas.')
    expect(callResultError(80, null, 18)).toBe('Escribe las llamadas hechas y las efectivas.')
  })
  it('hechas mayores que la lista', () => {
    expect(callResultError(80, 90, 10)).toBe('Las llamadas hechas no pueden superar los clientes de la lista.')
  })
  it('efectivas mayores que las hechas', () => {
    expect(callResultError(80, 60, 70)).toBe('Las llamadas efectivas no pueden superar las llamadas hechas.')
  })
})

describe('isCallTask (D5: la tarea vieja sin lista sigue como antes)', () => {
  it('con lista es de llamadas', () => {
    expect(isCallTask({ call_list: 80, calls_made: null })).toBe(true)
  })
  it('con hechas guardadas también', () => {
    expect(isCallTask({ call_list: null, calls_made: 5 })).toBe(true)
  })
  it('sin ninguna, o datos sin las columnas, no', () => {
    expect(isCallTask({ call_list: null, calls_made: null })).toBe(false)
    expect(isCallTask({})).toBe(false)
  })
})

describe('callText y callScore (H3.1)', () => {
  it('texto de metas', () => {
    expect(callText({ call_list: 80, goal: 20 })).toBe('Lista 80 · Efect. 20')
    expect(callText({ call_list: 80, goal: null })).toBe('Lista 80')
    expect(callText({ call_list: null, goal: 20 })).toBeNull()
  })
  it('resultado con porcentaje sobre la meta y hechas sobre la lista', () => {
    expect(callScore({ call_list: 80, goal: 20, calls_made: 60, result: 18 })).toEqual({
      effective: 'Efectivas 18 de 20 · 90%',
      made: 'Hechas 60 de 80',
    })
  })
  it('meta 0 no divide por cero', () => {
    expect(callScore({ call_list: 80, goal: 0, calls_made: 10, result: 0 })).toEqual({
      effective: 'Efectivas 0 de 0',
      made: 'Hechas 10 de 80',
    })
  })
  it('sin resultado: null', () => {
    expect(callScore({ call_list: 80, goal: 20, calls_made: null, result: null })).toBeNull()
  })
})
