import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Shipment, Transit } from './logic'

const errors: Record<string, string> = {
  dates:
    'Revisa las fechas. Deben estar a un año de hoy como máximo y la llegada no puede ser anterior a la salida.',
  arrived_on: 'Elige un día entre la salida (o la carga) y hoy.',
  closed: 'Este envío ya está cerrado.',
  day: 'Revisa el día seleccionado. Solo puedes guardar el parte de hoy.',
  stock: 'Revisa las sucursales que enviaron stock.',
  expected_time: 'Revisa la hora de llegada.',
  reason: 'Escribe un motivo de hasta 120 caracteres.',
}
export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) {
    if (error.message === 'stale_revision')
      throw new Error(
        name === 'shipment_day_save'
          ? 'Otra persona cambió el parte. Vuelve a abrirlo.'
          : 'Otra persona cambió este envío. Vuelve a abrirlo.',
      )
    if (error.message === 'invalid_input')
      throw new Error(errors[error.details] ?? 'Revisa los datos ingresados.')
    if (error.message === 'forbidden') throw new Error('No tienes acceso a esta operación.')
    if (error.message === 'not_found') throw new Error('No se encontró el envío.')
    throw new Error('No se pudo completar la operación. Revisa tu conexión e inténtalo de nuevo.')
  }
  if (data == null) throw new Error('No se recibió respuesta.')
  return data as T
}
export function useTransit(day: string) {
  return useQuery({
    queryKey: ['transit', day],
    queryFn: async () => await rpc<Transit>('shipments_list', { p_day: day }),
    staleTime: 0,
  })
}
export type EventRow = {
  action: 'create' | 'edit' | 'arrive' | 'undo' | 'void'
  at: string
  actor: string
  acting_by: string | null
  data: Shipment
}
