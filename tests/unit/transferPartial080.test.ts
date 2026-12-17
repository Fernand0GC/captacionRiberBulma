import { describe, expect, it } from 'vitest'
// Spec 080 · Traspaso parcial de clientes. Con «Vacaciones» o «Libre» se puede repartir una parte (la suma de
// «Recibe» va de 1 al total); lo que no se reparte se queda con la persona. Con «Retirado» se mueve todo.
import { transferButtonLabel, transferCounter, transferReady } from '@/features/prospects/transferRules'

describe('080 · botón activo (transferReady)', () => {
  it('Libre y Vacaciones aceptan una parte (C1, C2)', () => {
    expect(transferReady(229, { lissy: 57 }, 'day_off')).toBe(true)
    expect(transferReady(229, { lissy: 57 }, 'vacation')).toBe(true)
    expect(transferReady(229, { lissy: 57, clayton: 0 }, 'day_off')).toBe(true)
    expect(transferReady(229, { lissy: 200, clayton: 29 }, 'day_off')).toBe(true)
  })
  it('Retirado exige mover todo (C3)', () => {
    expect(transferReady(229, { lissy: 57 }, 'retired')).toBe(false)
    expect(transferReady(229, { lissy: 229 }, 'retired')).toBe(true)
  })
  it('suma 0, mayor al total, negativos, decimales o sin motivo → apagado (C4)', () => {
    expect(transferReady(229, { lissy: 0 }, 'day_off')).toBe(false)
    expect(transferReady(229, {}, 'day_off')).toBe(false)
    expect(transferReady(229, { lissy: 230 }, 'vacation')).toBe(false)
    expect(transferReady(229, { lissy: 60, clayton: -3 }, 'vacation')).toBe(false)
    expect(transferReady(229, { lissy: 5.5 }, 'vacation')).toBe(false)
    expect(transferReady(229, { lissy: 57 }, null)).toBe(false)
    expect(transferReady(0, {}, 'vacation')).toBe(false)
  })
})

describe('080 · contador «N de T» (transferCounter)', () => {
  it('parcial: dice cuántos se quedan y con quién, sin rojo (C1)', () => {
    expect(transferCounter(57, 229, 'Yasser Rodriguez', 'day_off')).toEqual({
      text: '57 de 229 · 172 se quedan con Yasser Rodriguez', warning: null, ok: true,
    })
    expect(transferCounter(57, 229, 'Yasser Rodriguez', null)).toEqual({
      text: '57 de 229 · 172 se quedan con Yasser Rodriguez', warning: null, ok: true,
    })
  })
  it('completo: solo «T de T»', () => {
    expect(transferCounter(229, 229, 'Yasser Rodriguez', 'retired')).toEqual({ text: '229 de 229', warning: null, ok: true })
  })
  it('Retirado parcial: rojo y aviso (C3)', () => {
    expect(transferCounter(57, 229, 'Yasser Rodriguez', 'retired')).toEqual({
      text: '57 de 229', warning: 'Con Retirado se traspasan todos', ok: false,
    })
  })
  it('0 o más del total: rojo, sin aviso (C4)', () => {
    expect(transferCounter(0, 229, 'Yasser Rodriguez', 'day_off')).toEqual({ text: '0 de 229', warning: null, ok: false })
    expect(transferCounter(230, 229, 'Yasser Rodriguez', 'vacation')).toEqual({ text: '230 de 229', warning: null, ok: false })
  })
})

describe('080 · texto del botón (transferButtonLabel)', () => {
  it('dice cuántos se mueven de verdad (C1)', () => {
    expect(transferButtonLabel(57, 229)).toBe('Traspasar 57 clientes')
    expect(transferButtonLabel(229, 229)).toBe('Traspasar 229 clientes')
    expect(transferButtonLabel(1, 229)).toBe('Traspasar 1 cliente')
  })
  it('sin suma válida muestra el total, como antes', () => {
    expect(transferButtonLabel(0, 229)).toBe('Traspasar 229 clientes')
    expect(transferButtonLabel(230, 229)).toBe('Traspasar 229 clientes')
  })
})
