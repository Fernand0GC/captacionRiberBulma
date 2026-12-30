// Recorrido guiado estilo driver.js para mostrarle al usuario lo que se implementó (pedido del 2026-12-12).
// No toca la app ni agrega dependencias: pinta un foco y un cartel sobre la página con Playwright.
// Copiar al scratchpad como tourNNN.js, completar B, entrar() y PASOS, y guardarlo luego en specs/<spec>/qa/.
// Correr: node tourNNN.js (siempre visible). Ejemplo real: captacionRiberBulma specs/066-llamadas-por-turno/qa/tour066.js
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5187';
const PAUSA = Number(process.env.PAUSA ?? 9000); // ms por paso: que alcance para leer el cartel

// Login del proyecto. Captación: getByLabel('Usuario') / getByLabel('Contraseña'), clave Captacion.2026.
// Seguimiento: input[name=ci] / input[name=clave]. Ver RB-union/USUARIOS-LOCALES.md.
async function entrar(p, user = 'compras') {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill(user);
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

// Un paso por cosa nueva, en lenguaje del usuario: qué es, qué significan los números, qué cambió respecto de antes.
// ruta (opcional): navega antes del paso. click (opcional): (p) => locator a tocar antes del paso (p. ej. un filtro). loc: función que recibe la página y devuelve el elemento a iluminar.
// Necesita qa/cuenta-compras-local.sql y qa/datos-demo.sql. Corrige una cantidad de la demo.
const dlg = (p) => p.locator('dialog[open]').last()
const fila = (p, t) => p.locator('tbody tr').filter({ hasText: t })
const cerrar = async (p, b) => { await dlg(p).getByRole('button', { name: b }).click(); await p.locator('dialog[open]').waitFor({ state: 'detached' }); await p.waitForTimeout(600) }
const cambiar = async (p, user) => { await p.context().clearCookies(); await p.evaluate(() => localStorage.clear()); await entrar(p, user) }
const PASOS = [
  { ruta: '/transito', loc: (p) => p.locator('aside').getByRole('link', { name: 'Tránsito' }), titulo: 'Entraste como Compras',
    texto: 'Este rol es nuevo. Solo ve «Tránsito»: no llega a clientes ni a otras pantallas.' },
  { loc: (p) => p.getByText('Celulares en camino').locator('..'), titulo: 'Lo que está en camino',
    texto: 'Unidades que salieron y todavía no llegaron. «Atrasados» son los envíos cuya fecha ya pasó y nadie marcó.' },
  { loc: (p) => p.locator('thead tr'), titulo: 'Filtro y orden por columna', texto: 'Toca un título para ordenar o filtrar. El buscador de arriba busca en todo el envío.' },
  { loc: (p) => fila(p, 'Tecno Import'), titulo: 'Un envío atrasado',
    texto: 'Debía llegar hace dos días. Sigue contando como «en camino» hasta que alguien marque que llegó.' },
  { antes: async (p) => { await p.getByRole('button', { name: 'Nuevo envío' }).click() }, loc: (p) => dlg(p), titulo: 'Nuevo envío',
    texto: 'Solo son obligatorias la sucursal, la línea y la cantidad. Lo demás se completa después con «Corregir».' },
  { antes: async (p) => {
      await cerrar(p, 'Cancelar'); await fila(p, 'Santa Cruz').or(fila(p, 'COBIJA')).filter({ hasText: 'COBIJA' }).getByRole('button', { name: 'Corregir' }).click()
      await dlg(p).locator('[name=units]').fill('15'); await cerrar(p, 'Guardar')
      await fila(p, 'COBIJA').getByRole('button', { name: 'Historial' }).click(); await dlg(p).getByText('Alta').waitFor()
    }, loc: (p) => dlg(p), titulo: 'Historial', texto: 'Quién cambió qué y cuándo. Acabo de corregir la cantidad y muestra el valor anterior y el nuevo.' },
  { antes: async (p) => { await cerrar(p, 'Cerrar') }, loc: (p) => p.getByRole('button', { name: 'Editar parte' }).locator('..'), titulo: 'Parte del día',
    texto: 'Aquí Compras marca «Listo» y descarga la planilla en Excel o imagen. Si después cambia un envío, «Listo» se quita solo.' },
  { antes: async (p) => { await cambiar(p, 'enc.trinidad') }, ruta2: '/transito', loc: (p) => p.locator('tbody'), titulo: 'Ahora como encargada de Trinidad',
    texto: 'Ve solo los envíos de su sucursal. No puede cargar, corregir ni anular.' },
  { loc: (p) => fila(p, 'Ever Cell').getByRole('button', { name: 'Llegó' }), titulo: 'Su única tarea: «Llegó»',
    texto: 'La toca cuando recibe el camión. Desde ese día deja de contar en camino. Si se equivoca, puede deshacerlo.' },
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
        if (s.ruta2) { await p.goto(B + s.ruta2); await p.locator('tbody tr').first().waitFor(); }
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
