import type { Call } from '../_shared/riber.ts'

type Reply = {
  id: number
  error?: unknown
  result?: { isError?: boolean; content?: { type: string; text?: string }[] }
}

// El servidor puede mantener abierto el canal después de la respuesta.
async function readReply(response: Response, id: number): Promise<Reply | undefined> {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) return await response.json()
  if (!response.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      pending += decoder.decode(value, { stream: !done })
      const events = pending.split(/\r?\n\r?\n/)
      if (!done) pending = events.pop() ?? ''
      for (const event of events) {
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).trimStart()).join('\n')
        if (!data) continue
        const reply: Reply = JSON.parse(data)
        if (reply.id === id) return reply
      }
      if (done) return
    }
  } finally { await reader.cancel() }
}

export function gate(url: string, key: string): Call {
  let sequence = 0
  return async (name, args, signal) => {
    const failed = { text: '', failed: true }
    if (name !== 'bd_riber__consultar' && name !== 'bd_riber__contar') return failed
    const id = ++sequence
    try {
      const timeout = AbortSignal.timeout(25000)
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { Authorization: 'Bearer ' + key, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
      })
      if (!response.ok) return failed
      const reply = await readReply(response, id)
      const text = reply?.result?.content?.find(c => c.type === 'text')?.text
      if (reply?.id !== id || reply.error || reply.result?.isError || typeof text !== 'string') return failed
      return { text, failed: false }
    } catch { return failed }
  }
}
