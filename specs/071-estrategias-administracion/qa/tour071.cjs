// Recorrido guiado de la spec 071 (Estrategias para Administración). App del worktree en :5181, cuenta gerente.
// Usa los datos de qa/datos-qa071.sql (cargarlos el mismo día del recorrido). No borra nada.
// QUEDAR=1 deja Chrome abierto al terminar.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5181';
const PAUSA = Number(process.env.PAUSA ?? 12000);

const card = (p) => p.getByRole('heading', { name: 'Estrategias', exact: true }).locator('xpath=ancestor::section[1]');
const boton = (p, g, name) => p.getByRole('group', { name: g }).getByRole('button', { name, exact: true });
const fila = (p, re) => card(p).getByRole('row', { name: re }).first();

const PASOS = [
  { loc: (p) => p.getByLabel('Sucursal de las estrategias'),
    titulo: 'Sucursal propia de la tarjeta',
    texto: 'La tarjeta «Estrategias» tiene su propio selector: arranca con la sucursal del Panel, pero se puede cambiar sin mover el resto del Panel. La jefa ve solo sus sucursales; la encargada no ve el selector.' },
  { loc: (p) => p.getByRole('group', { name: 'Período de las estrategias' }),
    titulo: 'Período',
    texto: 'Hoy, Ayer, 7 días, Este mes o un Rango con Desde y Hasta. No acepta días futuros.' },
  { loc: (p) => fila(p, /^Negociación/),
    titulo: 'Tareas, meta y conversión',
    texto: '«1 de 2 · 50 %» son las tareas hechas sobre las planificadas. «20 · 30 %» es la meta y cuánto se cumplió con los captados. Conversión = ventas del medio ÷ captados.' },
  { loc: (p) => fila(p, /^Total CALLE/),
    titulo: 'Subtotal por estrategia',
    texto: 'Cada estrategia (Calle, Tienda…) cierra con su subtotal, y al final está el Total general.' },
  { loc: (p) => fila(p, /^Seguimiento de contactos de la app/),
    titulo: '«Clientes del sistema» ya suma (D1)',
    texto: 'Las ventas cargadas como «Clientes del sistema» ahora suman en Seguimiento de contactos de la app. Antes quedaban como medio sin estrategia.' },
  { loc: (p) => card(p).getByText(/Ventas cargadas: \d+/).first(),
    titulo: 'Pie: ventas cargadas y avisos',
    texto: 'Total de ventas cargadas del período, los medios que no tienen estrategia y el aviso de las cargas de ventas que faltan (por ejemplo, la tarde todavía sin cargar).' },
  { antes: async (p) => { await boton(p, 'Detalle de las estrategias', 'Por turno').click(); await p.waitForTimeout(1200); },
    loc: (p) => card(p).getByRole('row', { name: /^Tarde/ }).first(),
    titulo: 'Por turno',
    texto: 'Cada canal se abre en Mañana y Tarde; la suma da el total. Si la tarde no tiene la venta cargada dice «faltan N», nunca un 0 engañoso.' },
  { antes: async (p) => { await boton(p, 'Detalle de las estrategias', 'Por sucursal').click(); await p.waitForTimeout(1200); },
    loc: (p) => fila(p, /^Negociación/),
    titulo: 'Por sucursal',
    texto: 'Con «Todas las sucursales» cada canal se abre por sucursal, para comparar quién cumple y quién no.' },
  { antes: async (p) => {
      await boton(p, 'Detalle de las estrategias', 'Total').click(); await p.waitForTimeout(1000);
      await card(p).getByRole('button', { name: 'Ver tareas no hechas de Negociación', exact: true }).click();
      await p.waitForTimeout(1500);
    },
    loc: (p) => p.locator('dialog[open]'),
    titulo: 'Quién no cumplió',
    texto: 'Al tocar «X de Y» se ve cada tarea no hecha: sucursal, turno, horario, persona y meta.' },
  { antes: async (p) => {
      const d = p.locator('dialog[open]');
      if (await d.count()) await d.getByRole('button', { name: /cerrar/i }).first().click();
      await p.waitForTimeout(800);
    },
    loc: (p) => card(p).getByRole('button', { name: 'Excel', exact: true }),
    titulo: 'Excel',
    texto: 'Baja el período elegido en 4 hojas: Estrategias (con mañana y tarde), Por sucursal, Tareas no hechas y Medios sin estrategia.' },
];

async function paso(p, loc, n, total, titulo, texto) {
  await loc.scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  const r = await loc.boundingBox();
  await p.evaluate(({ r, n, total, titulo, texto }) => {
    document.getElementById('tour-guiado')?.remove();
    const w = document.createElement('div');
    w.id = 'tour-guiado';
    const pad = 8;
    const foco = `position:fixed;left:${r.x - pad}px;top:${r.y - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;
      border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.62);outline:3px solid #e0b84a;z-index:2147483646;pointer-events:none`;
    const abajo = r.y + r.height + 230 < window.innerHeight;
    const top = abajo ? r.y + r.height + pad + 14 : Math.max(12, r.y - pad - 14 - 190);
    const left = Math.min(Math.max(12, r.x), window.innerWidth - 372);
    const cartel = `position:fixed;left:${left}px;top:${top}px;width:340px;background:#fff;color:#1a1a1a;border-radius:14px;
      padding:16px 18px;font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:2147483647;pointer-events:none`;
    w.innerHTML = `<div style="${foco}"></div><div style="${cartel}">
      <div style="font-size:12px;color:#a07d1c;font-weight:700;margin-bottom:4px">PASO ${n} DE ${total}</div>
      <div style="font-weight:700;font-size:17px;margin-bottom:6px">${titulo}</div><div>${texto}</div></div>`;
    (document.querySelector('dialog[open]') ?? document.body).appendChild(w);
  }, { r, n, total, titulo, texto });
  await p.waitForTimeout(PAUSA);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.HEADLESS === '1',
  });
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  try {
    await p.goto(B + '/');
    await p.getByLabel('Usuario').fill('gerente');
    await p.getByLabel('Contraseña').fill('Captacion.2026');
    await p.getByRole('button', { name: /ingresar|entrar/i }).click();
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(3000);
    for (const [i, s] of PASOS.entries()) {
      await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
      console.log('paso', i + 1);
      if (s.antes) await s.antes(p);
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await p.evaluate(() => document.getElementById('tour-guiado')?.remove()).catch(() => {});
    console.log('recorrido terminado');
    if (process.env.QUEDAR === '1') await new Promise(() => {});
    await browser.close();
  }
})();
