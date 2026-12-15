// Recorrido guiado e INTERACTIVO de la spec 074 v2 (estilo driver.js, sin dependencias ni cambios en la app).
// Un cliente = una persona, «Sin contactar +5 días», reasignar suelto y Traspasar clientes.
// La persona hace cada acción; los pasos «hazlo tú» avanzan solos al detectar el resultado, los de explicación con
// «Siguiente». El cartel se dibuja dentro del <dialog> abierto de más arriba (los modales nativos dejan inerte el resto).
// Uso: node tour074v2.cjs             → Chrome visible, para la persona
//      TOUR_AUTO=1 node tour074v2.cjs → sin pantalla, el script hace cada acción (prueba del recorrido)
// Antes de cada corrida rehace los datos de QA (datos-qa-v2-borrar.sql + datos-qa-v2.sql).
const { execFileSync } = require('node:child_process')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright')

const B = process.env.BASE ?? 'http://localhost:5181'
const AUTO = !!process.env.TOUR_AUTO
const CLAVE = 'Captacion.2026'
const SIETE = '00000000-0000-4000-8074-000000000111'
const TRES = '00000000-0000-4000-8074-000000000113'
const UNO = '00000000-0000-4000-8074-000000000101'
const VAC = '00000000-0000-4000-8074-0000000000b1'

function psqlArchivo(nombre) {
  execFileSync('docker', ['exec', '-i', 'supabase_db_riber-captacion', 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'],
    { input: readFileSync(path.join(__dirname, nombre)) })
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
  const host = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body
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
const dlg = (p) => p.locator('dialog[open]').last()
const tdlg = (p) => p.getByRole('dialog', { name: /Traspasar clientes de/ })
const sel = (p) => p.getByLabel('Responsable')
const PASOS = () => [
  { antes: async (p) => { await entrar(p, 'enc.verdolago'); await p.goto(`${B}/cliente/${TRES}`) },
    loc: (p) => p.getByText('Si no está, traspasa sus clientes desde Actividad.').first(),
    titulo: 'Un cliente, una persona', texto: 'Entraste como <b>encargada</b> en un cliente de la <b>Auxiliar Verdolago</b>. Ya no aparece «Registrar contacto»: el seguimiento es solo de su responsable, de principio a fin. Tú ves la ficha y el historial.' },
  { loc: (p) => sel(p),
    titulo: 'Reasignar suelto: todavía no', texto: 'Este cliente lo recibió hace <b>3 días</b> y aún está dentro de sus 5 días. Por eso el selector de responsable está bloqueado y debajo explica cuándo se podrá.' },
  { antes: async (p) => { await p.goto(`${B}/gestion?ver=seguimiento&periodo=mes`) },
    loc: (p) => p.getByRole('button', { name: /Sin contactar \+5 días/ }),
    titulo: 'Nuevo: «Sin contactar +5 días»', texto: 'El pedido de Jessica, en el lugar que marcó. El número son los clientes que su vendedor <b>nunca contactó</b> en más de 5 días. Se calcula solo, sin que nadie marque nada.' },
  { tipo: 'accion', loc: (p) => p.getByRole('button', { name: /Sin contactar \+5 días/ }),
    listo: (p) => p.waitForURL(/sin_contactar_5d/, { timeout: 0 }),
    titulo: 'Enciéndelo', texto: 'Toca <b>Sin contactar +5 días</b>.' },
  { loc: (p) => p.getByText(/Sin contactar · 9 días/).first(),
    titulo: 'Solo los abandonados', texto: 'Quedan solo esos clientes, de más a menos días, con la marca <b>«Sin contactar · N días»</b>. Apenas el vendedor registra un contacto, el cliente sale de la lista.' },
  { antes: async (p) => { await p.goto(`${B}/cliente/${SIETE}`) },
    loc: (p) => sel(p),
    titulo: 'Estos sí se reasignan', texto: 'Este cliente lleva <b>7 días</b> sin que su vendedor lo contacte: el selector está habilitado. También se puede corregir un cliente <b>asignado hoy</b> por error.' },
  { tipo: 'accion', loc: (p) => sel(p),
    auto: async (p) => { const o = await sel(p).locator('option', { hasText: 'Supervisor Verdolago' }).first().innerText(); await sel(p).selectOption({ label: o }) },
    listo: (p) => p.getByText('✓ Responsable actualizado').first().waitFor({ timeout: 0 }),
    titulo: 'Reasígnalo', texto: 'En <b>Responsable</b>, elige al <b>Supervisor Verdolago</b>. No pide motivo.' },
  { antes: async (p) => { await p.goto(`${B}/gestion?ver=actividad&periodo=mes&persona=${VAC}&metrica=assigned`) },
    loc: (p) => p.getByRole('button', { name: 'Traspasar clientes' }).first(),
    titulo: 'Nuevo: Traspasar clientes', texto: 'Estás en Actividad › <b>Clientes asignados</b> de «Aux Vacaciones QA», una persona de prueba. Si sale de vacaciones, tiene libre o se retira, desde aquí pasas <b>todos sus clientes en proceso</b> de una vez.' },
  { tipo: 'accion', loc: (p) => p.getByRole('button', { name: 'Traspasar clientes' }).first(),
    listo: (p) => tdlg(p).waitFor({ timeout: 0 }),
    titulo: 'Ábrelo', texto: 'Toca <b>Traspasar clientes</b>.' },
  { tipo: 'accion', loc: (p) => tdlg(p).getByRole('radiogroup', { name: 'Motivo' }), auto: (p) => tdlg(p).getByRole('radio', { name: 'Vacaciones' }).click(),
    listo: (p) => p.waitForFunction(() => !!document.querySelector('dialog[open] [role=radio][aria-checked=true]'), null, { timeout: 0, polling: 300 }),
    titulo: 'Elige el motivo', texto: 'Toca <b>Vacaciones</b>. El motivo queda en el historial de cada cliente.' },
  { tipo: 'accion', loc: (p) => tdlg(p).getByText(/Auxiliar Verdolago · Ya tiene/).locator('xpath=ancestor::div[1]/..'),
    auto: async (p) => { await tdlg(p).getByText(/Auxiliar Verdolago · Ya tiene/).click(); await tdlg(p).getByText(/Supervisor Verdolago · Ya tiene/).click() },
    listo: (p) => tdlg(p).getByText('6 de 6', { exact: true }).waitFor({ timeout: 0 }),
    titulo: 'Elige quiénes reciben', texto: 'Marca a <b>Auxiliar Verdolago</b> y a <b>Supervisor Verdolago</b>. «Ya tiene» es su carga actual de clientes en proceso.' },
  { loc: (p) => tdlg(p).getByText('6 de 6', { exact: true }),
    titulo: 'El reparto se propone solo', texto: 'El sistema completó <b>«Recibe»</b>: quien tiene menos clientes recibe más. Puedes cambiar los números; si la suma no da el total, se pone en rojo y no deja traspasar.' },
  { tipo: 'accion', loc: (p) => tdlg(p).getByRole('button', { name: 'Ver los 6 clientes' }),
    listo: (p) => tdlg(p).getByRole('checkbox', { name: 'QA074 Traspaso Seis' }).waitFor({ timeout: 0 }),
    titulo: 'Mira la lista de clientes', texto: 'Toca <b>Ver los 6 clientes</b>.' },
  { tipo: 'accion', loc: (p) => tdlg(p).getByRole('checkbox', { name: 'QA074 Traspaso Seis' }).locator('xpath=..'),
    auto: (p) => tdlg(p).getByRole('checkbox', { name: 'QA074 Traspaso Seis' }).click(),
    listo: (p) => tdlg(p).getByText('5 de 5', { exact: true }).waitFor({ timeout: 0 }),
    titulo: 'Deja uno con ella', texto: '<b>Destilda «QA074 Traspaso Seis»</b>. Ese se queda con ella y el reparto se recalcula a 5.' },
  { tipo: 'accion', loc: (p) => tdlg(p).getByRole('button', { name: /Traspasar \d+ clientes/ }),
    listo: (p) => p.getByText('✓ 5 clientes traspasados').first().waitFor({ timeout: 0 }),
    titulo: 'Traspasa', texto: 'Toca <b>Traspasar 5 clientes</b>. Se asignan por urgencia e intercalados, para que nadie reciba solo los atrasados.' },
  { antes: async (p) => { await p.goto(`${B}/cliente/${UNO}`) },
    loc: (p) => p.getByText(/Traspasado de Aux Vacaciones QA/).first(),
    titulo: 'Queda en el historial', texto: 'Cada cliente dice <b>de quién a quién</b> se traspasó y por qué. El cliente se queda con quien lo recibió, aunque la persona vuelva.' },
  { antes: async (p) => { await p.goto(`${B}/gestion`) },
    loc: (p) => p.getByText(/dadas? de baja todavía tienen? clientes en proceso/).first().locator('xpath=..'),
    titulo: 'Aviso: personas dadas de baja', texto: '«Aux Retirada QA» (de prueba) está <b>dada de baja</b> pero todavía tiene clientes en proceso. Gestión lo avisa para que nadie quede abandonado; con <b>«Traspasar»</b> se abre el mismo diálogo con motivo Retirado. Además, al dar de baja a alguien en <b>Usuarios</b>, el sistema ofrece traspasar en ese momento.' },
  { loc: null,
    titulo: 'Eso es todo', texto: 'Resumen: <b>un cliente = una persona</b> · reasignar suelto solo lo <b>sin contactar +5 días</b> o lo asignado hoy · <b>Traspasar clientes</b> por vacaciones, libre o retiro, repartido y con motivo · <b>aviso</b> de dados de baja. Los strikes («Esperando respuesta», uno por día) siguen como viste antes. Puedes seguir usando esta ventana.' },
]

;(async () => {
  psqlArchivo('datos-qa-v2-borrar.sql')
  psqlArchivo('datos-qa-v2.sql')
  const browser = AUTO
    ? await chromium.launch()
    : await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false })
  const p = await (await browser.newContext({ viewport: AUTO ? { width: 1440, height: 900 } : null })).newPage()
  const pasos = PASOS()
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
      if (AUTO) await p.screenshot({ path: `/private/tmp/claude-502/s/677899932226/scratchpad/tour2-${String(i + 1).padStart(2, '0')}.png` })
    }
    await p.evaluate(() => document.getElementById('tour-guiado')?.remove()).catch(() => {})
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0])
  } finally {
    if (AUTO) await browser.close()
    else { console.log('recorrido terminado; la ventana queda abierta'); await p.waitForEvent('close', { timeout: 0 }).catch(() => {}); await browser.close() }
  }
})()
