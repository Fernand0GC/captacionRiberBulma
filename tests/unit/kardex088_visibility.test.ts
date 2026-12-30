import { afterEach, expect, it, vi } from 'vitest'
import { createAutosave, saveOnHide } from '@/features/kardex/autosave'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('al ocultarse guarda de inmediato una sola vez y deja de escuchar al salir', async () => {
  vi.useFakeTimers()
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', new EventTarget())
  const save = vi.fn(async (revision: number, draft: string) => ({
    revision: revision + 1,
    updated_at: draft,
  }))
  const auto = createAutosave({ revision: 0, save, onState: vi.fn() })
  const unsubscribe = saveOnHide(auto)
  auto.change('primero')
  page.dispatchEvent(new Event('visibilitychange'))
  expect(save).not.toHaveBeenCalled()
  page.visibilityState = 'hidden'
  page.dispatchEvent(new Event('visibilitychange'))
  expect(save).toHaveBeenCalledWith(0, 'primero')
  window.dispatchEvent(new Event('pagehide'))
  await vi.advanceTimersByTimeAsync(1500)
  expect(save).toHaveBeenCalledTimes(1)
  auto.change('segundo')
  window.dispatchEvent(new Event('pagehide'))
  expect(save).toHaveBeenCalledWith(1, 'segundo')
  await auto.flush()
  unsubscribe()
  auto.change('tercero')
  page.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('pagehide'))
  expect(save).toHaveBeenCalledTimes(2)
  auto.stop()
})
