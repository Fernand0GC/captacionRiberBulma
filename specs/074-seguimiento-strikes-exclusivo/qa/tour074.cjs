// Recorrido guiado e INTERACTIVO de la spec 074 (estilo driver.js, sin dependencias ni cambios en la app).
// La persona hace cada acción; los pasos «hazlo tú» avanzan solos al detectar el resultado, los de explicación con
// «Siguiente». El cartel se dibuja dentro del <dialog> abierto (los modales nativos dejan inerte el resto de la página).
// Uso: node tour074.cjs                 → Chrome visible, para la persona
//      TOUR_AUTO=1 node tour074.cjs     → sin pantalla, el script hace cada acción (prueba del recorrido)
const { execFileSync } = require('node:child_process')
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const B = process.env.BASE ?? 'http://localhost:5181'
const AUTO = !!process.env.TOUR_AUTO
const CLAVE = 'Captacion.2026'
const AUX = '00000000-0000-4000-8000-000000000004'
const ENC = '00000000-0000-4000-8000-000000000003'
const VOL = '00000000-0000-4000-8000-000000000006'

// ── Datos: dos clientes nuevos de la auxiliar (A para la encargada, B para la auxiliar), con su asignación ──
function sql(q) {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'],
    { input: q }).toString().trim()
}
function nuevoCliente(nombre) {
  const tel = '7999' + String(Math.floor(Math.random() * 9000) + 1000)
  return sql(`with p as (
    insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift, assigned_to, interest)
    values (gen_random_uuid(), '${nombre}', '${tel}', '${tel}', 5, '${VOL}', now() - interval '1 day', 'morning', '${AUX}', 'medium')
    returning id)
  insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
  select id, null, '${AUX}', '${ENC}', now() - interval '1 day' from p returning prospect_id;`).split('\n')[0]
}

async function entrar(p, usuario) {
  await p.evaluate(() => document.getElementById('tour-guiado')?.remove()).catch(() => {})
  await p.goto(B + '/login')
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await p.context().clearCookies()
  await p.goto(B + '/login')
  await p.getByLabel('Usuario').fill(usuario)
  await p.getByLabel('Contraseña').fill(CLAVE)
  await p.getByRole('button', { name: /ingresar|entrar/i }).click()
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
}

// ── Motor del cartel (se ejecuta dentro de la página) ──
function pintar({ n, total, titulo, texto, tipo }) {
  document.getElementById('tour-guiado')?.remove()
  clearInterval(window.__tourTimer)
  window.__tourNext = false
  const host = document.querySelector('dialog[open]') ?? document.body
  const w = document.createElement('div')
  w.id = 'tour-guiado'
  w.innerHTML = `<div data-foco style="position:fixed;border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.55);
      outline:3px solid #e0b84a;z-index:2147483646;pointer-events:none;transition:all .2s"></div>
    <div data-cartel style="position:fixed;width:340px;background:#fff;color:#1a1a1a;border-radius:14px;padding:16px 18px;
      font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:2147483647;pointer-events:auto">
      <div style="font-size:12px;color:#a07d1c;font-weight:700;margin-bottom:4px">PASO ${n} DE ${total}${tipo === 'accion' ? ' · HAZLO TÚ' : ''}</div>
      <div style="font-weight:700;font-size:17px;margin-bottom:6px">${titulo}</div><div>${texto}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px">
        <button data-salir style="border:0;background:none;color:#888;font-size:13px;cursor:pointer">Salir del recorrido</button>
        ${tipo === 'accion'
          ? '<span style="font-size:13px;color:#a07d1c;font-weight:600">Esperando que lo hagas…</span>'
          : '<button data-sig style="border:0;border-radius:10px;background:#1a1a1a;color:#f2d27a;font-weight:700;padding:8px 16px;cursor:pointer">Siguiente →</button>'}
      </div></div>`
  host.appendChild(w)
  w.querySelector('[data-sig]')?.addEventListener('click', () => { window.__tourNext = true })
  w.querySelector('[data-salir]').addEventListener('click', () => { window.__tourQuit = true; w.remove() })
  const foco = w.querySelector('[data-foco]')
  const cartel = w.querySelector('[data-cartel]')
  const ubicar = () => {
    const el = document.querySelector('[data-tour-target]')
    const pad = 8
    if (!el) {
      foco.style.cssText += ';left:50%;top:40%;width:0;height:0'
      cartel.style.left = `${(innerWidth - 340) / 2}px`; cartel.style.top = '30%'
      return
    }
    const r = el.getBoundingClientRect()
    Object.assign(foco.style, { left: `${r.x - pad}px`, top: `${r.y - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` })
    const h = cartel.offsetHeight || 190
    const abajo = r.bottom + pad + 14 + h < innerHeight
    cartel.style.top = `${abajo ? r.bottom + pad + 14 : Math.max(12, r.top - pad - 14 - h)}px`
    cartel.style.left = `${Math.min(Math.max(12, r.x), innerWidth - 352)}px`
  }
  ubicar()
  window.__tourTimer = setInterval(ubicar, 250)
}

async function marcar(p, loc) {
  await p.evaluate(() => document.querySelectorAll('[data-tour-target]').forEach((e) => e.removeAttribute('data-tour-target')))
  if (!loc) return
  await loc.waitFor({ state: 'visible', timeout: 15000 })
  await loc.scrollIntoViewIfNeeded()
  await loc.evaluate((e) => e.setAttribute('data-tour-target', ''))
}

const salio = (p) => p.waitForFunction(() => window.__tourQuit === true, null, { timeout: 0, polling: 300 }).then(() => 'salir')

// ── Pasos ── tipo: 'info' (Siguiente) o 'accion' (espera `listo`). auto: lo que hace el modo de prueba.
const dlg = (p) => p.locator('dialog[open]')
const radio = (p, name) => dlg(p).getByRole('radio', { name })
const PASOS = (A, Bc) => [
  { antes: async (p) => { await entrar(p, 'enc.verdolago'); await p.goto(`${B}/cliente/${A}`) },
    loc: (p) => p.locator('select').filter({ has: p.locator('option', { hasText: 'Auxiliar Verdolago' }) }).first(),
    titulo: 'Este cliente es de la auxiliar', texto: 'Entraste como <b>encargada</b>. El responsable de este cliente es la <b>Auxiliar Verdolago</b>: el seguimiento le corresponde a ella.' },
  { tipo: 'accion', loc: (p) => p.getByRole('button', { name: 'Registrar contacto' }).first(),
    listo: (p) => dlg(p).getByText('¿Por qué lo atiendes tú?').waitFor({ timeout: 0 }),
    titulo: 'Registra un contacto', texto: 'Toca <b>Registrar contacto</b>, como si atendieras tú a este cliente.' },
  { loc: (p) => dlg(p).getByRole('radiogroup', { name: '¿Por qué lo atiendes tú?' }),
    titulo: 'Nuevo: ¿por qué lo atiendes tú?', texto: 'Como el cliente es de otra persona, el sistema te pide el motivo: <b>Retirado</b>, <b>Libre</b> o <b>Vacaciones</b>. El cliente sigue siendo de la auxiliar. Todavía no elijas: primero veamos los resultados.' },
  { tipo: 'accion', loc: (p) => radio(p, 'Mensaje'), auto: (p) => radio(p, 'Mensaje').click(),
    listo: (p) => p.waitForFunction(() => document.querySelector('dialog[open] [role=radio][aria-checked=true]')?.textContent?.includes('Mensaje'), null, { timeout: 0, polling: 300 }),
    titulo: 'Elige «Mensaje»', texto: 'Toca <b>Mensaje</b>, como si le hubieras escrito por WhatsApp.' },
  { loc: (p) => radio(p, /Esperando respuesta/),
    titulo: 'Nuevo: «Esperando respuesta»', texto: 'Con mensaje ya no existe «No contestó». Si el cliente todavía no respondió, eliges <b>Esperando respuesta</b>: <b>no cuenta como intento</b> y el cliente vuelve a aparecer mañana a las 09:00.' },
  { tipo: 'accion', loc: (p) => radio(p, 'Llamada WhatsApp'), auto: (p) => radio(p, 'Llamada WhatsApp').click(),
    listo: (p) => p.waitForFunction(() => document.querySelector('dialog[open] [role=radio][aria-checked=true]')?.textContent?.includes('Llamada'), null, { timeout: 0, polling: 300 }),
    titulo: 'Ahora elige «Llamada WhatsApp»', texto: 'Toca <b>Llamada WhatsApp</b>.' },
  { loc: (p) => radio(p, /No contestó/),
    titulo: 'Strikes: solo llamadas, uno por día', texto: '«No contestó» aparece solo con llamada. Debajo dice cuántos intentos quedan. Ahora cuenta <b>como máximo un strike por día</b>: ya no se descarta a nadie en cinco minutos.' },
  { tipo: 'accion', loc: (p) => radio(p, 'Busca un producto'), auto: (p) => radio(p, 'Busca un producto').click(),
    listo: (p) => p.waitForFunction(() => [...document.querySelectorAll('dialog[open] [role=radio][aria-checked=true]')].some((e) => e.textContent.includes('Busca un producto')), null, { timeout: 0, polling: 300 }),
    titulo: 'Elige un resultado', texto: 'Toca <b>Busca un producto</b>.' },
  { loc: (p) => dlg(p).getByRole('button', { name: 'Guardar' }),
    titulo: '«Guardar» está bloqueado', texto: 'Ya elegiste el resultado, pero falta el <b>motivo</b>: sin motivo no se puede guardar en un cliente ajeno.' },
  { tipo: 'accion', loc: (p) => dlg(p).getByRole('radiogroup', { name: '¿Por qué lo atiendes tú?' }), auto: (p) => radio(p, 'Vacaciones').click(),
    listo: (p) => p.waitForFunction(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent.trim() === 'Guardar'); return b && !b.disabled }, null, { timeout: 0, polling: 300 }),
    titulo: 'Elige el motivo', texto: 'Toca <b>Vacaciones</b> (o el que quieras). Verás que «Guardar» se habilita.' },
  { tipo: 'accion', loc: (p) => dlg(p).getByRole('button', { name: 'Guardar' }), auto: (p) => dlg(p).getByRole('button', { name: 'Guardar' }).click(),
    listo: (p) => p.locator('dialog[open]').waitFor({ state: 'detached', timeout: 0 }),
    titulo: 'Guarda', texto: 'Toca <b>Guardar</b>.' },
  { loc: (p) => p.getByText(/cubre a Auxiliar Verdolago/).first(),
    titulo: 'Queda en el historial', texto: 'El historial dice quién atendió, <b>a quién cubrió</b> y por qué. El cliente sigue asignado a la auxiliar.' },
  { tipo: 'accion', loc: (p) => p.locator('select').filter({ has: p.locator('option', { hasText: 'Supervisor Verdolago' }) }).first(),
    auto: async (p) => { const s = p.locator('select').filter({ has: p.locator('option', { hasText: 'Supervisor Verdolago' }) }).first(); await s.selectOption({ label: await s.locator('option', { hasText: 'Supervisor Verdolago' }).first().innerText() }) },
    listo: (p) => dlg(p).getByText('¿Por qué cambias el responsable?').first().waitFor({ timeout: 0 }),
    titulo: 'Ahora reasígnalo', texto: 'En <b>Responsable</b>, elige a otra persona (por ejemplo el Supervisor).' },
  { loc: (p) => dlg(p).getByRole('radiogroup', { name: '¿Por qué cambias el responsable?' }),
    titulo: 'Nuevo: motivo al reasignar', texto: 'Cambiar el responsable de un cliente que ya tiene dueño pide motivo. Hay una opción más: <b>Otro</b>, que obliga a escribir una observación. (Asignar por primera vez un cliente sin responsable no pide nada.)' },
  { tipo: 'accion', loc: (p) => radio(p, 'Otro'), auto: (p) => radio(p, 'Otro').click(),
    listo: (p) => dlg(p).getByLabel('Observación').waitFor({ timeout: 0 }),
    titulo: 'Elige «Otro»', texto: 'Toca <b>Otro</b>.' },
  { tipo: 'accion', loc: (p) => dlg(p).getByLabel('Observación'), auto: (p) => dlg(p).getByLabel('Observación').fill('Equilibrar la carga'),
    listo: (p) => p.waitForFunction(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent.trim() === 'Reasignar'); return b && !b.disabled }, null, { timeout: 0, polling: 300 }),
    titulo: 'Escribe la observación', texto: 'Sin observación, «Reasignar» queda bloqueado. Escribe algo, por ejemplo <i>Equilibrar la carga</i>.' },
  { tipo: 'accion', loc: (p) => dlg(p).getByRole('button', { name: 'Reasignar' }), auto: (p) => dlg(p).getByRole('button', { name: 'Reasignar' }).click(),
    listo: (p) => p.locator('dialog[open]').waitFor({ state: 'detached', timeout: 0 }),
    titulo: 'Reasigna', texto: 'Toca <b>Reasignar</b>.' },
  { loc: (p) => p.getByText(/antes: Auxiliar Verdolago · Otro/).first(),
    titulo: 'El motivo queda en el historial', texto: 'La reasignación muestra el motivo y tu observación.' },
  { antes: async (p) => { await entrar(p, 'aux.verdolago'); await p.goto(`${B}/cliente/${Bc}`) },
    loc: (p) => p.getByRole('button', { name: 'Registrar contacto' }).first(),
    titulo: 'Ahora eres la auxiliar', texto: 'Entraste como <b>Auxiliar Verdolago</b>, en un cliente <b>suyo</b>. Veamos los strikes.' },
  { tipo: 'accion', loc: (p) => p.getByRole('button', { name: 'Registrar contacto' }).first(),
    listo: (p) => dlg(p).getByRole('radiogroup', { name: '¿Cómo fue el contacto?' }).waitFor({ timeout: 0 }),
    titulo: 'Registra un contacto', texto: 'Toca <b>Registrar contacto</b>. Como el cliente es suyo, <b>no</b> le pide motivo.' },
  { tipo: 'accion', loc: (p) => dlg(p).getByRole('radiogroup', { name: 'Resultado' }),
    auto: async (p) => { await radio(p, 'Llamada WhatsApp').click(); await radio(p, /No contestó/).click() },
    listo: (p) => p.waitForFunction(() => [...document.querySelectorAll('dialog[open] [role=radio][aria-checked=true]')].some((e) => e.textContent.includes('No contestó')), null, { timeout: 0, polling: 300 }),
    titulo: 'Una llamada sin respuesta', texto: 'Elige <b>Llamada WhatsApp</b> y luego <b>No contestó</b> (dice «quedan 3 de 3»).' },
  { tipo: 'accion', loc: (p) => dlg(p).getByRole('button', { name: 'Guardar' }), auto: (p) => dlg(p).getByRole('button', { name: 'Guardar' }).click(),
    listo: (p) => p.locator('dialog[open]').waitFor({ state: 'detached', timeout: 0 }),
    titulo: 'Guarda', texto: 'Toca <b>Guardar</b>. Ese es su primer strike de hoy.' },
  { tipo: 'accion', loc: (p) => p.getByRole('button', { name: 'Registrar contacto' }).first(),
    listo: (p) => dlg(p).getByRole('radiogroup', { name: '¿Cómo fue el contacto?' }).waitFor({ timeout: 0 }),
    titulo: 'Intenta otra vez', texto: 'Supón que lo vuelves a llamar enseguida. Toca <b>Registrar contacto</b> de nuevo.' },
  { tipo: 'accion', loc: (p) => radio(p, 'Llamada WhatsApp'), auto: (p) => radio(p, 'Llamada WhatsApp').click(),
    listo: (p) => dlg(p).getByText('hoy ya contó · no suma').waitFor({ timeout: 0 }),
    titulo: 'Elige «Llamada WhatsApp»', texto: 'Toca <b>Llamada WhatsApp</b> y mira «No contestó».' },
  { loc: (p) => radio(p, /No contestó/),
    titulo: '«Hoy ya contó · no suma»', texto: 'Puede registrar la llamada, pero <b>no suma otro strike hoy</b>. Con 3 strikes en 3 días distintos el cliente sí se descarta, como antes.' },
  { loc: null,
    titulo: 'Eso es todo', texto: 'Resumen: <b>mensajes</b> → «Esperando respuesta», sin strike · <b>llamadas</b> → máximo un strike por día · <b>atender o reasignar</b> un cliente ajeno pide motivo y queda en el historial · el <b>interés alto</b> entra sin responsable, para repartir. Puedes seguir usando esta ventana.' },
]

;(async () => {
  const A = nuevoCliente('Tour 074 · Cliente de la auxiliar')
  const Bc = nuevoCliente('Tour 074 · Cliente para strikes')
  const browser = AUTO
    ? await chromium.launch()
    : await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false })
  const p = await (await browser.newContext({ viewport: AUTO ? { width: 1440, height: 900 } : null })).newPage()
  const pasos = PASOS(A, Bc)
  try {
    for (const [i, s] of pasos.entries()) {
      if (s.antes) await s.antes(p)
      await marcar(p, s.loc ? s.loc(p) : null)
      await p.evaluate(pintar, { n: i + 1, total: pasos.length, titulo: s.titulo, texto: s.texto, tipo: s.tipo ?? 'info' })
      if (AUTO) {
        if (s.tipo === 'accion') {
          if (s.auto) await s.auto(p)
          else await s.loc(p).click()
        } else await p.locator('#tour-guiado [data-sig]').click()
      }
      const fin = s.tipo === 'accion'
        ? s.listo(p)
        : p.waitForFunction(() => window.__tourNext === true, null, { timeout: 0, polling: 200 })
      const r = await Promise.race([fin, salio(p)])
      if (r === 'salir') { console.log('la persona salió del recorrido'); break }
      console.log(`paso ${i + 1} ok`)
      if (AUTO) await p.screenshot({ path: `/private/tmp/claude-502/s/677899932226/scratchpad/tour-${String(i + 1).padStart(2, '0')}.png` })
    }
    await p.evaluate(() => document.getElementById('tour-guiado')?.remove()).catch(() => {})
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0])
  } finally {
    if (AUTO) await browser.close()
    else { console.log('recorrido terminado; la ventana queda abierta'); await p.waitForEvent('close', { timeout: 0 }).catch(() => {}); await browser.close() }
  }
})()
