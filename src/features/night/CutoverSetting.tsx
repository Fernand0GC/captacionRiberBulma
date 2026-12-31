import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toAppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { useToast } from '@/ui/Toast'
import { formatDay } from '@/features/transit/logic'
import { input } from './Table'

export function CutoverSetting({ lastDay }: { lastDay: string }) {
  const [open, setOpen] = useState(false)
  const client = useQueryClient()
  const toast = useToast()
  const save = useMutation({
    mutationFn: async (day: string) => {
      const { error } = await supabase.rpc('night_cutover_set', { p_cutover_day: day })
      if (error) throw error
    },
    onSuccess: async () => {
      await Promise.all(
        ['night_report', 'night_comparison', 'night_kardex', 'kardex_get'].map((name) =>
          client.invalidateQueries({ queryKey: [name] }),
        ),
      )
      setOpen(false)
      toast('Último día guardado', 'success')
    },
  })
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-sm text-ink/70">
      Último día del sistema actual: {formatDay(lastDay)}
      <Button
        variant="ghost"
        disabled={save.isPending}
        onClick={() => {
          save.reset()
          setOpen(true)
        }}
      >
        Cambiar
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Cambiar último día"
        description="Desde el día siguiente el reporte avisa y no muestra ventas ni existencias."
      >
        <form
          className="grid grid-cols-1 gap-4 text-ink"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate(String(new FormData(event.currentTarget).get('day')))
          }}
        >
          <label className="grid min-w-0 gap-1 font-semibold">
            Último día con datos del sistema actual
            <input
              className={input}
              name="day"
              type="date"
              required
              min="2026-12-01"
              defaultValue={lastDay}
              disabled={save.isPending}
            />
          </label>
          {save.isError && <p role="alert">{toAppError(save.error).message}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={save.isPending} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Guardar
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
