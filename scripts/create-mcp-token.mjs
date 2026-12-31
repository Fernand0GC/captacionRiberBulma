import { createHash, randomBytes } from 'node:crypto'
import { open, unlink } from 'node:fs/promises'
import process from 'node:process'

async function main(args) {
  const index = args.indexOf('--archivo')
  const path = index === -1 ? undefined : args.splice(index, 2)[1]
  const superuser = args.indexOf('--superuser')
  if (superuser !== -1) args.splice(superuser, 1)
  const [email, label = null] = args
  if (!email || !email.includes('@') || args.length > 2 || args.some(arg => arg.startsWith('--')) ||
      (index !== -1 && (!path || path.startsWith('--')))) {
    throw new Error('Uso: node scripts/create-mcp-token.mjs <correo> [etiqueta] [--superuser] [--archivo <ruta>]')
  }
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env
  if (!url || !key) throw new Error('Faltan las variables de conexión a Supabase.')

  const token = 'cap_' + randomBytes(32).toString('base64url')
  const digest = createHash('sha256').update(token).digest('hex')
  const file = path ? await open(path, 'wx', 0o600).catch(() => {
    throw new Error('No se pudo crear el archivo. Usa una ruta nueva.')
  }) : null

  try {
    if (file) await file.writeFile(token + '\n')
    const rpc = superuser === -1 ? 'mcp_issue_token' : 'mcp_issue_superuser_token'
    const response = await fetch(url.replace(/\/+$/, '') + '/rest/v1/rpc/' + rpc, {
      method: 'POST',
      redirect: 'error',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_email: email.trim(), p_digest: digest, p_label: label }),
    }).catch(() => null)
    if (!response?.ok) throw new Error('No se pudo guardar la llave en Supabase.')
    const id = await response.json().catch(() => undefined)
    if (id === null) throw new Error('Solo Gerencia o Sistemas pueden tener llave')
    if (typeof id !== 'string') throw new Error('No se pudo confirmar la emisión.')
    if (!file) process.stdout.write(token + '\n')
  } catch (error) {
    if (file) await unlink(path)
    throw error
  } finally {
    await file?.close()
  }
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write((error.code ? 'No se pudo escribir el archivo.' : error.message) + '\n')
  process.exitCode = 1
})
