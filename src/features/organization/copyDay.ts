export function copyDayMessage(
  r: { copied: number; skipped: number; overlap: number; notes_filled?: number },
  msg: string,
): { text: string; tone: 'success' | 'info' } {
  const { copied, skipped, overlap, notes_filled = 0 } = r
  if (copied + skipped + overlap === 0) {
    return { text: 'No había asignaciones para copiar', tone: 'info' }
  }

  let text =
    copied === 0 && overlap === 0
      ? notes_filled > 0
        ? `Ya estaban todas (${skipped})`
        : `Ya estaban todas: no se copió nada (${skipped})`
      : `✓ ${copied} ${msg}${skipped ? ` · ${skipped} ya estaban` : ''}`
  if (notes_filled > 0) text += ` · ${notes_filled} con indicaciones completadas`
  if (overlap > 0) {
    text += ` · ${overlap} ${overlap === 1 ? 'no se copió' : 'no se copiaron'} porque se cruzan de horario`
  }
  return { text, tone: copied > 0 || notes_filled > 0 ? 'success' : 'info' }
}
