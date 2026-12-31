import { createClient } from '@supabase/supabase-js'
import { bearerToken, capText, digestToken, isRecord } from '@/features/jarvis/mcp'
import { SUPERUSER_TOOLS, newConfirmCode, parseToolArgs, superuserMessage } from '@/features/mcp/superuser'
import { toAppError } from '@/lib/errors'

const versions = ['2025-06-18', '2025-03-26', '2024-11-05']
const unauthorized = () => Response.json({
  jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Llave inválida o revocada.' },
}, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } })

function client(url: string, key: string) {
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    const { data, error } = await admin.rpc(name, args)
    if (error) throw error
    return data
  }
}

function message(cause: unknown) {
  const code = isRecord(cause) && typeof cause.message === 'string' ? cause.message : ''
  return superuserMessage(code) ?? toAppError(cause).message
}

async function execute(rpc: ReturnType<typeof client>, p_token: string, p_actor: string,
  tool: typeof SUPERUSER_TOOLS[number], input: unknown) {
  let p_fn: string | null = null
  let p_ok = false
  try {
    const args = parseToolArgs(tool, input)
    if (args.code !== undefined) {
      const data = await rpc('mcp_confirm', { p_token, p_actor, p_digest: await digestToken(args.code) })
      if (!isRecord(data)) throw new Error()
      if (data.ok !== true) throw new Error(String(data.error))
      return data.result
    }

    let result: unknown
    if (args.fn === undefined) {
      result = await rpc('mcp_catalog_list', { p_area: args.area, p_search: args.search })
    } else {
      p_fn = args.fn
      const call = { p_actor, p_fn, p_args: args.args }
      if (tool.name === 'read') {
        result = await rpc('mcp_read', call)
      } else {
        const code = newConfirmCode()
        const data = await rpc('mcp_prepare', { ...call, p_token, p_digest: await digestToken(code) })
        if (!isRecord(data)) throw new Error()
        result = { code, expires_at: data.expires_at, preview: data.preview }
      }
    }
    p_ok = true
    return result
  } finally {
    if (tool.name !== 'confirm') await rpc('mcp_log_superuser_call', { p_token, p_tool: tool.name, p_fn, p_ok })
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const token = bearerToken(req.headers.get('authorization'))
  if (!token) return unauthorized()
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const unavailable = () => Response.json({
    jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Servicio no disponible.' },
  }, { status: 500 })
  if (!url || !key) return unavailable()

  try {
    const rpc = client(url, key)
    const p_digest = await digestToken(token)
    const actor = await rpc('mcp_superuser_owner', { p_digest })
    if (typeof actor !== 'string') return unauthorized()

    const body: unknown = await req.json().catch(() => null)
    if (!isRecord(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string' ||
        (body.id !== undefined && typeof body.id !== 'string' && typeof body.id !== 'number') ||
        (body.params !== undefined && !isRecord(body.params))) {
      return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Petición inválida.' } }, { status: 400 })
    }
    if (body.id === undefined) return new Response(null, { status: 202 })
    const params = body.params ?? {}
    const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id: body.id, result })
    const error = (code: number, message: string) => Response.json({ jsonrpc: '2.0', id: body.id, error: { code, message } })
    switch (body.method) {
      case 'initialize':
        return reply({
          protocolVersion: versions.find(v => v === params.protocolVersion) ?? versions[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'captacion-superuser', version: '1.0.0' },
          instructions: 'Consulta catalog para ver funciones y parámetros. Para leer usa read. Para escribir usa prepare, ' +
            'muestra el preview y pide un «sí» explícito al usuario antes de usar confirm con el código recibido. ' +
            'Usa fechas AAAA-MM-DD en hora de Bolivia.',
        })
      case 'ping': return reply({})
      case 'tools/list': return reply({ tools: SUPERUSER_TOOLS })
      case 'tools/call': {
        const tool = SUPERUSER_TOOLS.find(t => t.name === params.name)
        if (!tool) return error(-32602, 'No existe esa herramienta.')
        try {
          const tokenId = await rpc('mcp_token_id', { p_digest })
          if (typeof tokenId !== 'string') return unauthorized()
          const text = capText(await execute(rpc, tokenId, actor, tool, params.arguments))
          return reply({ content: [{ type: 'text', text }] })
        } catch (cause) {
          return reply({ isError: true, content: [{ type: 'text', text: message(cause) }] })
        }
      }
      default: return error(-32601, 'Método no disponible.')
    }
  } catch {
    return unavailable()
  }
})
