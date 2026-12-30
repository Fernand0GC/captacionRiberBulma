// Recorrido guiado estilo driver.js para mostrarle al usuario lo que se implementó (pedido del 2026-12-12).
// No toca la app ni agrega dependencias: pinta un foco y un cartel sobre la página con Playwright.
// Correr: node tour-noche.cjs (visible). OCULTO=1 FOTOS=<carpeta> PAUSA=300 para probarlo.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5187';
const PAUSA = Number(process.env.PAUSA ?? 9000); // ms por paso: que alcance para leer el cartel

// Login del proyecto. Captación: getByLabel('Usuario') / getByLabel('Contraseña'), clave Captacion.2026.
// Seguimiento: input[name=ci] / input[name=clave]. Ver RB-union/USUARIOS-LOCALES.md.
async function entrar(p, user = 'gerente') {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill(user);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

// Un paso por cosa nueva, en lenguaje del usuario: qué es, qué significan los números, qué cambió respecto de antes.
// ruta (opcional): navega antes del paso. click (opcional): (p) => locator a tocar antes del paso (p. ej. un filtro). loc: función que recibe la página y devuelve el elemento a iluminar.
// Necesita qa/datos-demo-noche.sql (y qa/datos-demo.sql para «En tránsito»). La encargada guarda «En cobros» de Trinidad en la demo.
const tabla = (p, t) => p.getByRole('table', { name: t })
const fila = (p, t, s) => tabla(p, t).locator('tbody tr').filter({ has: p.locator('th', { hasText: s }) })
const cambiar = async (p, user) => { await p.context().clearCookies(); await p.evaluate(() => localStorage.clear()); await entrar(p, user) }
const PASOS = [
  { ruta: '/reporte-noche', loc: (p) => p.locator('aside').getByRole('link', { name: 'Reporte de la noche' }), titulo: 'Pantalla nueva: Reporte de la noche',
    texto: 'Entraste como gerente. La ven solo gerencia, Sistemas y las jefas (cada jefa, sus sucursales). Los números de hoy son inventados.' },
  { loc: (p) => p.getByText(/Leído a las/), titulo: 'De qué hora son los datos', texto: 'El sistema se leerá solo cada 30 minutos. Si una lectura falla, queda la anterior y lo avisa aquí.' },
  { loc: (p) => p.locator('div.grid').filter({ has: p.locator('strong.block') }).last(), titulo: 'El resumen del día',
    texto: '«Sin dato» no es cero: aquí falta que una sucursal cargue sus equipos en cobros, y por eso no se inventa un total.' },
  { loc: (p) => tabla(p, 'Ventas del día').locator('thead'), titulo: 'Ventas por sucursal', texto: 'Crédito y contado por tipo de equipo. Toca un título para filtrar u ordenar; el total no cambia con los filtros.' },
  { loc: (p) => fila(p, 'Existencias, en tránsito, en cobros y garantía', 'REYES'), titulo: 'Existencias, tránsito, cobros y garantía',
    texto: 'Lo que hay en tienda, lo que viene en camino (lo carga Compras) y lo que tiene Cobros. Reyes no cargó hoy: dice la fecha del último dato.' },
  { loc: (p) => tabla(p, /Meta a crédito · Celulares/).locator('thead'), titulo: 'Metas del mes por semana', texto: 'Cuánto lleva y cuánto falta. Solo suman las ventas a crédito. Las sucursales sin meta se nombran arriba.' },
  { ruta: '/reporte-noche?vista=comparativas', loc: (p) => tabla(p, /Ventas del 1 al/).locator('tfoot'), titulo: 'Comparativas', texto: 'El mes contra julio y noviembre, siempre hasta el mismo día, con lo que subió o bajó.' },
  { loc: (p) => tabla(p, 'Días de stock').locator('tbody'), titulo: 'Días de stock', texto: 'Para cuántos días alcanza lo que hay, según las ventas de los últimos 14 días. Menos de 7 sale en rojo.' },
  { antes: async (p) => { await p.locator('svg[role=group]').scrollIntoViewIfNeeded(); await p.locator('svg[role=group] rect').nth(14).hover() }, loc: (p) => p.locator('section').filter({ has: p.locator('svg[role=group]') }),
    titulo: 'Los tres meses en un gráfico', texto: 'La línea gruesa es este mes. Pasa el cursor por un día para ver las unidades.' },
  { ruta: '/reporte-noche?vista=kardex', loc: (p) => tabla(p, 'Kárdex por sucursal').locator('tbody tr').nth(2), titulo: 'Kárdex por sucursal',
    texto: 'Quién cerró, quién sigue en borrador y cuántos equipos no cuadran. Se sigue llenando en Riber Bulma: aquí solo se lee.' },
  { antes: async (p) => { await tabla(p, 'Kárdex por sucursal').locator('tbody tr').nth(2).getByRole('button', { name: 'Ver detalle' }).click(); await tabla(p, /Detalle · /).waitFor() },
    loc: (p) => tabla(p, /Detalle · /), titulo: 'El detalle, equipo por equipo', texto: 'Los que no cuadran salen primero. Garantías y prestados van aparte, abajo.' },
  { antes: async (p) => { await cambiar(p, 'enc.trinidad'); await p.goto(B + '/metas?tab=ventas'); await p.getByRole('heading', { name: 'En cobros' }).waitFor() },
    loc: (p) => p.locator('form').filter({ has: p.locator('[name=appliances]') }).locator('..'), titulo: 'Ahora como encargada de Trinidad',
    texto: 'En Metas › Ventas del día carga los equipos que tiene Cobros. Es lo único nuevo que se llena a mano.' },
];

async function paso(p, loc, n, total, titulo, texto) {
  await loc.waitFor();
  await loc.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(400);
  const r = await loc.boundingBox();
  await p.evaluate(({ r, n, total, titulo, texto }) => {
    document.getElementById('tour-guiado')?.remove();
    const w = document.createElement('div');
    w.id = 'tour-guiado';
    const pad = 8;
    const foco = `position:fixed;left:${r.x - pad}px;top:${r.y - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;
      border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.62);outline:3px solid #e0b84a;z-index:99998;pointer-events:none`;
    const lado = r.height > 400 && r.x + r.width + 380 < window.innerWidth;
    const abajo = r.y + r.height + 230 < window.innerHeight;
    const top = lado ? r.y : abajo ? r.y + r.height + pad + 14 : Math.max(12, r.y - pad - 14 - 190);
    const left = lado ? r.x + r.width + 24 : Math.min(Math.max(12, r.x), window.innerWidth - 372);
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
        await p.waitForTimeout(700);
      }
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]); process.exitCode = 1;
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
