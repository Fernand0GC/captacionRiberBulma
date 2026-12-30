import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutosave, type SaveState } from '@/features/kardex/autosave'

// Spec 088, H1.4 y D12: guarda solo a los 1,5 s, de a uno, sin perder ni pisar nada.
type Draft = { n: number }
type Save = (revision: number, d: Draft) => Promise<{ revision: number; updated_at: string }>
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
const setup = (save: Save) => {
  const states: SaveState[] = []
  return { states, auto: createAutosave<Draft>({ revision: 0, save, onState: (s) => void states.push(s) }) }
}
const ok = (revision: number) => ({ revision, updated_at: '2026-12-30T23:05:00Z' })

describe('088 · autoguardado', () => {
  it('junta los cambios y guarda el último a los 1,5 s', async () => {
    const save = vi.fn(async (r: number) => ok(r + 1))
    const { auto, states } = setup(save)
    auto.change({ n: 1 })
    await vi.advanceTimersByTimeAsync(1000)
    auto.change({ n: 2 })
    await vi.advanceTimersByTimeAsync(1499)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save.mock.calls).toEqual([[0, { n: 2 }]])
    expect(states.at(-1)).toEqual({ status: 'saved', at: '2026-12-30T23:05:00Z' })
  })

  it('lo escrito mientras guarda sale después, con la revisión nueva', async () => {
    const waiting: (() => void)[] = []
    const save = vi.fn<Save>((r) => new Promise((done) => waiting.push(() => done(ok(r + 1)))))
    const { auto } = setup(save)
    auto.change({ n: 1 })
    await vi.advanceTimersByTimeAsync(1500)
    auto.change({ n: 2 })
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    waiting[0]!()
    await vi.advanceTimersByTimeAsync(1500)
    expect(save.mock.calls[1]).toEqual([1, { n: 2 }])
  })

  it('si falla conserva lo escrito y reintenta solo', async () => {
    let fail = true
    const save = vi.fn<Save>(async (r) => { if (fail) throw new Error('sin red'); return ok(r + 1) })
    const { auto, states } = setup(save)
    auto.change({ n: 1 })
    await vi.advanceTimersByTimeAsync(1500)
    expect(states.at(-1)).toMatchObject({ status: 'error' })
    fail = false
    await vi.advanceTimersByTimeAsync(10000)
    expect(save.mock.calls.at(-1)).toEqual([0, { n: 1 }])
    expect(states.at(-1)).toMatchObject({ status: 'saved' })
  })

  it('si otra persona lo cambió se detiene: no reintenta ni pisa', async () => {
    const save = vi.fn(async () => { throw new Error('stale_revision') })
    const { auto, states } = setup(save)
    auto.change({ n: 1 })
    await vi.advanceTimersByTimeAsync(60000)
    auto.change({ n: 2 })
    await vi.advanceTimersByTimeAsync(60000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toMatchObject({ status: 'conflict' })
  })

  it('flush guarda ya lo pendiente, espera lo que está en camino y devuelve la revisión para cerrar', async () => {
    const save = vi.fn<Save>(async (r) => ok(r + 1))
    const { auto } = setup(save)
    auto.change({ n: 1 })
    expect(await auto.flush()).toBe(1)
    expect(save.mock.calls).toEqual([[0, { n: 1 }]])
    expect(await auto.flush()).toBe(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(auto.pending()).toBe(false)
  })

  it('flush avisa si no pudo: no se cierra algo sin guardar', async () => {
    const { auto } = setup(async () => { throw new Error('sin red') })
    auto.change({ n: 1 })
    await expect(auto.flush()).rejects.toThrow()
    expect(auto.pending()).toBe(true)
  })

  it('si se perdió la respuesta y siguió escribiendo, primero repite lo mismo y después manda lo nuevo', async () => {
    // Servidor real: guarda, pero la primera respuesta no llega. Solo acepta la revisión vigente o la repetición exacta.
    let server = { revision: 0, d: '' }
    let lost = true
    const save = vi.fn<Save>(async (r, d) => {
      const same = r === server.revision - 1 && JSON.stringify(d) === server.d
      if (!same) {
        if (r !== server.revision) throw new Error('stale_revision')
        server = { revision: r + 1, d: JSON.stringify(d) }
      }
      if (lost) { lost = false; throw new Error('sin red') }
      return ok(server.revision)
    })
    const { auto, states } = setup(save)
    auto.change({ n: 1 })
    await vi.advanceTimersByTimeAsync(1500)
    auto.change({ n: 2 })
    await vi.advanceTimersByTimeAsync(20000)
    expect(states.some((s) => s.status === 'conflict')).toBe(false)
    expect(server).toEqual({ revision: 2, d: '{"n":2}' })
  })

  it('un rechazo definitivo no se reintenta como si fuera la red; un cambio nuevo vuelve a probar', async () => {
    let bad = true
    const save = vi.fn<Save>(async (r) => { if (bad) throw new Error('invalid_input'); return ok(r + 1) })
    const states: SaveState[] = []
    const auto = createAutosave<Draft>({ revision: 0, save, onState: (s) => void states.push(s), isRejection: (e) => e instanceof Error && e.message === 'invalid_input' })
    auto.change({ n: 1 })
    await vi.advanceTimersByTimeAsync(60000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toMatchObject({ status: 'rejected', error: new Error('invalid_input') })
    expect(auto.pending()).toBe(true)
    bad = false
    auto.change({ n: 2 })
    await vi.advanceTimersByTimeAsync(1500)
    expect(save.mock.calls.at(-1)).toEqual([0, { n: 2 }])
  })

  it('stop corta los reintentos', async () => {
    const save = vi.fn(async () => { throw new Error('sin red') })
    const { auto } = setup(save)
    auto.change({ n: 1 })
    await vi.advanceTimersByTimeAsync(1500)
    auto.stop()
    await vi.advanceTimersByTimeAsync(60000)
    expect(save).toHaveBeenCalledTimes(1)
  })
})
