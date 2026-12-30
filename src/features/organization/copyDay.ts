export function copyDayMessage(
  r: {
    copied: number
    skipped: number
    overlap: number
    notes_filled?: number
    paused?: number
    paused_names?: string[]
  },
  msg: string,
): { text: string; tone: 'success' | 'info' } {
  const { copied, skipped, overlap, notes_filled = 0, paused = 0, paused_names = [] } = r
  if (copied + skipped + overlap + paused === 0) {
    return { text: 'No había asignaciones para copiar', tone: 'info' }
  }

  let text =
    copied + skipped + overlap === 0
      ? 'No se copió nada'
      : copied === 0 && overlap === 0
        ? notes_filled > 0
          ? `Ya estaban todas (${skipped})`
          : `Ya estaban todas: no se copió nada (${skipped})`
        : `✓ ${copied} ${msg}${skipped ? ` · ${skipped} ya estaban` : ''}`
  if (notes_filled > 0) text += ` · ${notes_filled} con indicaciones completadas`
  if (overlap > 0) {
    text += ` · ${overlap} ${overlap === 1 ? 'no se copió' : 'no se copiaron'} porque se cruzan de horario`
  }
  if (paused) {
    text += ` · ${paused} ${paused === 1 ? 'no se copió por estar pausada' : 'no se copiaron por estar pausadas'}`
    if (paused_names.length) text += ': ' + paused_names.join(', ')
  }
  return { text, tone: copied > 0 || notes_filled > 0 ? 'success' : 'info' }
}
