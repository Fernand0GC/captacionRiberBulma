import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'

export type PushSupport = 'unsupported' | 'no-key' | 'embedded' | 'denied' | 'enabled' | 'available'
const publicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim()

export function pushSupport(): PushSupport {
  if (!publicKey) return 'no-key'
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (window.top !== window.self) return 'embedded'
  if (Notification.permission === 'denied') return 'denied'
  // El permiso por sí solo no confirma una suscripción; la tarjeta verifica getSubscription().
  return Notification.permission === 'granted' ? 'enabled' : 'available'
}

export async function enablePush(): Promise<void> {
  const state = pushSupport()
  if (state !== 'available' && state !== 'enabled') throw new Error('No se pueden activar los avisos en este navegador.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('No se concedió permiso para los avisos.')
  const base64 = publicKey!.replace(/-/g, '+').replace(/_/g, '/')
  const applicationServerKey = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (c) => c.charCodeAt(0))
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
  const { error } = await supabase.rpc('push_subscribe', { p: { ...subscription.toJSON(), user_agent: navigator.userAgent } })
  if (error) throw toAppError(error)
}

export async function disablePush(): Promise<void> {
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  if (!subscription) return
  const { error } = await supabase.rpc('push_unsubscribe', { p_endpoint: subscription.endpoint })
  if (error) throw toAppError(error)
  await subscription.unsubscribe()
}
