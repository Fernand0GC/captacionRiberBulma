// Recorrido guiado estilo driver.js para mostrarle al usuario lo que se implementó (pedido del 2026-12-12).
// No toca la app ni agrega dependencias: pinta un foco y un cartel sobre la página con Playwright.
// Copiar al scratchpad como tourNNN.js, completar B, entrar() y PASOS, y guardarlo luego en specs/<spec>/qa/.
// Correr: node tourNNN.js (siempre visible). Ejemplo real: captacionRiberBulma specs/066-llamadas-por-turno/qa/tour066.js
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5186';
const PAUSA = Number(process.env.PAUSA ?? 9000); // ms por paso: que alcance para leer el cartel

// Login del proyecto. Captación: getByLabel('Usuario') / getByLabel('Contraseña'), clave Captacion.2026.
// Seguimiento: input[name=ci] / input[name=clave]. Ver RB-union/USUARIOS-LOCALES.md.
async function entrar(p) {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill('gerente');
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

// Un paso por cosa nueva, en lenguaje del usuario: qué es, qué significan los números, qué cambió respecto de antes.
// ruta (opcional): navega antes del paso. click (opcional): (p) => locator a tocar antes del paso (p. ej. un filtro). loc: función que recibe la página y devuelve el elemento a iluminar.
// No guarda nada: el formulario se cierra sin guardar.
const R = 'Llamadas a clientes de recompra - planillas sistemas'
const dlg = (p) => p.locator('dialog[open]').last()
const sub = (p) => dlg(p).locator('div.rounded-2xl', { has: p.getByRole('checkbox', { name: R, exact: true }) }).last()
const PASOS = [
  { ruta: '/estrategias', loc: (p) => p.locator('aside').getByRole('link', { name: 'Estrategias', exact: true }),
    titulo: 'Nueva opción «Estrategias»', texto: 'La lista que antes vivía en el prototipo. Es una sola para todas las sucursales.' },
  { loc: (p) => p.locator('thead tr'), titulo: 'Filtro en cada columna',
    texto: 'Escribe debajo de cualquier columna para filtrar, o toca el título para ordenar.' },
  { antes: async (p) => { await p.getByLabel('Buscar por nombre o texto').fill('recompra - planillas'); await p.waitForTimeout(700) },
    loc: (p) => p.locator('tbody tr').first(), titulo: 'Metas por hora',
    texto: '«15 en lista y 6 efectivas por hora»: por cada hora asignada, 15 clientes para llamar y 6 que contesten.' },
  { antes: async (p) => { await p.locator('tbody button').first().click(); await p.waitForTimeout(700) },
    loc: (p) => dlg(p).getByText(/^De 10:00 a 12:00/), titulo: 'Ejemplo al instante',
    texto: 'Al cambiar una meta, aquí ves cuánto daría en 2 horas, antes de guardar.' },
  { loc: (p) => dlg(p).getByLabel(/Cómo se realiza/), titulo: 'Cómo se realiza',
    texto: 'Este texto llega solo a la tarea. Donde dice [lista] se pone el número de clientes.' },
  { loc: (p) => dlg(p).getByRole('button', { name: 'Historial' }), titulo: 'Historial',
    texto: 'Quién cambió qué y cuándo. Se puede volver a una versión anterior.' },
  { ruta: '/planificacion?dia=2027-03-10', antes: async (p) => {
      await p.getByLabel('Cargar en').selectOption('5'); await p.getByRole('button', { name: '＋ Mañana' }).click()
      const d = dlg(p)
      await d.getByLabel(/^Persona/).selectOption('00000000-0000-4000-8000-000000000004')
      await d.getByLabel(/^Estrategia/).selectOption({ label: 'Tienda' }); await d.getByLabel(/^Canal/).selectOption({ label: 'Llamadas' })
      await d.getByRole('checkbox', { name: R, exact: true }).check()
      for (const [c, h] of [['inicio', '10'], ['fin', '12']]) { await d.getByLabel(`Hora de hora ${c}`).selectOption(h); await d.getByLabel(`Minutos de hora ${c}`).selectOption('00') }
    }, loc: (p) => sub(p).getByLabel(/Clientes en la lista/), titulo: 'La tarea se llena sola',
    texto: 'De 10:00 a 12:00: 30 clientes en lista y 12 efectivas. En dorado y con «Sugerido», lo que puso el sistema.' },
  { loc: (p) => sub(p).getByLabel(/^Indicaciones/), titulo: 'Con sus indicaciones',
    texto: 'Ya dice «los 30 clientes». Cada subcanal lleva las suyas, y sin indicaciones no se puede guardar.' },
  { antes: async (p) => { await sub(p).getByLabel(/Llamadas efectivas/).fill('9'); await dlg(p).getByLabel('Hora de hora fin').selectOption('11') },
    loc: (p) => sub(p).getByLabel(/Llamadas efectivas/), titulo: 'Lo que escribes a mano se respeta',
    texto: 'Puse 9 y acorté a 1 hora: la lista bajó a 15, pero tu 9 no cambió.' },
  { loc: (p) => sub(p).getByRole('button', { name: 'Volver a lo sugerido' }), titulo: 'Volver a lo sugerido',
    texto: 'Borra tus cambios y recalcula. Al copiar el día, lo sugerido se actualiza y lo escrito a mano se conserva.' },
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
      border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.62);outline:3px solid #e0b84a;z-index:99998;pointer-events:none`;
    const abajo = r.y + r.height + 230 < window.innerHeight;
    const top = abajo ? r.y + r.height + pad + 14 : Math.max(12, r.y - pad - 14 - 190);
    const left = Math.min(Math.max(12, r.x), window.innerWidth - 372);
    const cartel = `position:fixed;left:${left}px;top:${top}px;width:340px;background:#fff;color:#1a1a1a;border-radius:14px;
      padding:16px 18px;font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:99999`;
    w.innerHTML = `<div style="${foco}"></div><div style="${cartel}">
      <div style="font-size:12px;color:#a07d1c;font-weight:700;margin-bottom:4px">PASO ${n} DE ${total}</div>
      <div style="font-weight:700;font-size:17px;margin-bottom:6px">${titulo}</div><div>${texto}</div></div>`;
    (Array.from(document.querySelectorAll('dialog[open]')).pop() ?? document.body).appendChild(w);
  }, { r, n, total, titulo, texto });
  await p.waitForTimeout(PAUSA);
  if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/tour-${n}.png` });
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: process.env.OCULTO === '1',
  });
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  try {
    await entrar(p);
    for (const [i, s] of PASOS.entries()) {
      if (s.ruta) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await p.goto(B + s.ruta);
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(2000);
      }
      if (s.click) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await s.click(p).click();
        await p.waitForLoadState('networkidle');
        await p.waitForTimeout(1500);
      }
      if (s.antes) {
        await p.evaluate(() => document.getElementById('tour-guiado')?.remove());
        await s.antes(p);
      }
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
