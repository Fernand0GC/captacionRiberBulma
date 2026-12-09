// Mismas reglas que public.normalize_phone / public.is_valid_phone (research R10).

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '')
  return /^591\d{7,8}$/.test(digits) ? digits.slice(3) : digits
}

export function isValidPhone(raw: string): boolean {
  return /^([567]\d{7}|[234]\d{6,7})$/.test(normalizePhone(raw))
}

/** Ayuda al escribir; conserva las reglas de validación de celulares y fijos. */
export function phoneHint(raw: string): string | null {
  const phone = normalizePhone(raw)
  if (!phone || isValidPhone(raw)) return null
  if (!/^[234567]/.test(phone)) return 'Un celular empieza con 6 o 7.'
  if (phone.length > 8) {
    const extra = phone.length - 8
    return extra === 1 ? 'Sobra 1 dígito: son 8' : `Sobran ${extra} dígitos: son 8`
  }
  const landline = /^[234]/.test(phone)
  const missing = (landline ? 7 : 8) - phone.length
  const total = landline ? '7 u 8' : '8'
  return missing === 1 ? `Falta 1 dígito: son ${total}` : `Faltan ${missing} dígitos: son ${total}`
}

/** 71234567 → 7123••67. Para avisos: nunca mostrar el número completo de otra ficha. */
export function maskPhone(norm: string): string {
  if (norm.length < 6) return '••••'
  return `${norm.slice(0, 4)}••${norm.slice(-2)}`
}
