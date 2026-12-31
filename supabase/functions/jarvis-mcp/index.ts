import { createClient } from '@supabase/supabase-js'
import { collectAlerts } from '@/features/alerts/summary'
import { MCP_TOOLS, bearerToken, capText, digestToken, isRecord, resolveArgs } from '@/features/jarvis/mcp'
import { alertRanges, laPazDate } from '@/lib/dates'
import { toAppError } from '@/lib/errors'

const versions = ['2025-06-18', '2025-03-26', '2024-11-05']
const unauthorized = () => Response.json({
  jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Llave inválida o revocada.' },
}, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } })

function client(url: string, key: string) {
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    const { data, error } = await admin.rpc(name, args)
    if (error) throw toAppError(error)
    return data
  }
}

async function execute(rpc: ReturnType<typeof client>, p_actor: string, tool: typeof MCP_TOOLS[number], args: unknown) {
  const now = new Date()
  const { branch: p_branch, day: p_day, month: p_month, from: p_from, to: p_to } = resolveArgs(tool, args, now)
  switch (tool.name) {
    case 'branches': return rpc('mcp_branches', { p_actor })
    case 'sales_overview': return rpc('mcp_sales_overview', { p_actor, p_day })
    case 'sales_by_channel': return rpc('mcp_sales_by_channel', { p_actor, p_from, p_to, p_branch })
    case 'monthly_goals': return rpc('mcp_monthly_goals', { p_actor, p_month, p_branch })
    case 'strategies_day': return rpc('mcp_strategies_day', { p_actor, p_day, p_branch })
    case 'daily_report': return rpc('mcp_daily_report', { p_actor, f: { from: p_day, to: p_day, branch_id: p_branch } })
    case 'recontact_agenda': return rpc('mcp_recontact_agenda', { p_actor, f: { branch_id: p_branch } })
    case 'quality_alerts': return rpc('mcp_quality_rows', { p_actor, p_from, p_to, p_branch })
    case 'alerts': {
      const today = laPazDate(now)
      const { quality, performance } = alertRanges(today)
      const [rows, perf] = await Promise.all([
        rpc('mcp_quality_rows', { p_actor, p_branch, p_from: quality.from, p_to: quality.to }),
        rpc('mcp_performance_rows', { p_actor, p_branch, p_from: performance.from, p_to: performance.to }),
      ])
      if (!Array.isArray(rows) || !isRecord(perf)) throw new Error()
      return collectAlerts(rows, perf as Parameters<typeof collectAlerts>[1], today)
    }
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
    const actor = await rpc('mcp_token_owner', { p_digest })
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
          serverInfo: { name: 'captacion', version: '1.0.0' },
        })
      case 'ping': return reply({})
      case 'tools/list': return reply({ tools: MCP_TOOLS })
      case 'tools/call': {
        const tool = MCP_TOOLS.find(t => t.name === params.name)
        const failure = (cause: unknown) => reply({ isError: true, content: [{ type: 'text', text: toAppError(cause).message }] })
        try {
          const p_token = await rpc('mcp_token_id', { p_digest })
          if (typeof p_token !== 'string') return unauthorized()
          let ok = false
          try {
            if (!tool) return error(-32602, 'No existe esa herramienta.')
            const text = capText(await execute(rpc, actor, tool, params.arguments))
            ok = true
            return reply({ content: [{ type: 'text', text }] })
          } finally {
            // Never log a caller-supplied string outside the catalog.
            await rpc('mcp_log_call', { p_token, p_tool: tool?.name ?? 'unknown', p_ok: ok })
          }
        } catch (cause) {
          return failure(cause)
        }
      }
      default: return error(-32601, 'Método no disponible.')
    }
  } catch {
    return unavailable()
  }
})
