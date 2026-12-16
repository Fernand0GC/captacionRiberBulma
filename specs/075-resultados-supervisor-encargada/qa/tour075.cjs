// Recorrido guiado estilo driver.js para mostrarle al usuario lo que se implementó (pedido del 2026-12-12).
// No toca la app ni agrega dependencias: pinta un foco y un cartel sobre la página con Playwright.
// Copiar al scratchpad como tourNNN.js, completar B, entrar() y PASOS, y guardarlo luego en specs/<spec>/qa/.
// Correr: node tourNNN.js (siempre visible). Ejemplo real: captacionRiberBulma specs/066-llamadas-por-turno/qa/tour066.js
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5175';
const PAUSA = 9000; // ms por paso: que alcance para leer el cartel

// Login del proyecto. Captación: getByLabel('Usuario') / getByLabel('Contraseña'), clave Captacion.2026.
// Seguimiento: input[name=ci] / input[name=clave]. Ver RB-union/USUARIOS-LOCALES.md.
async function entrar(p) {
  await p.goto(B + '/');
  await p.getByLabel('Usuario').fill('sup.verdolago');
  await p.getByLabel('Contraseña').fill('Captacion.2026');
  await p.getByRole('button', { name: /ingresar|entrar/i }).click();
  await p.waitForTimeout(2500);
}

// Un paso por cosa nueva, en lenguaje del usuario: qué es, qué significan los números, qué cambió respecto de antes.
// ruta (opcional): navega antes del paso. click (opcional): (p) => locator a tocar antes del paso (p. ej. un filtro). loc: función que recibe la página y devuelve el elemento a iluminar.
const { execSync } = require('child_process');
const dia = (o) => execSync('docker exec -i supabase_db_riber-captacion psql -U postgres -At', { input: `select ((now() at time zone 'America/La_Paz')::date + ${o})::text;` }).toString().trim();
const fila = (p, t) => p.locator('tr:visible', { hasText: t }).first();
const PASOS = [
  { ruta: '/planificacion?dia=' + dia(0), loc: (p) => fila(p, 'QA075 VOL HOY').getByRole('button', { name: 'Resultado', exact: true }),
    titulo: 'Resultado de la volantera', texto: 'Nuevo: el supervisor (y la encargada) cargan el resultado de cualquier persona de su sucursal, también de las volanteras, que no usan la app.' },
  { loc: (p) => fila(p, 'QA075 AUX HOY').getByRole('button', { name: 'Resultado', exact: true }),
    titulo: 'Corregir lo que cargó la auxiliar', texto: 'Si la auxiliar ya registró, el supervisor o la encargada pueden corregirlo. Queda «Registrado por» a su nombre y la auxiliar ya no lo cambia.' },
  { loc: (p) => fila(p, 'QA075 JEFE CORRIGIO'),
    titulo: 'Lo que corrigió jefatura no se toca', texto: 'Si el resultado lo corrigió el jefe de ventas, la gerencia o Sistemas, aquí no aparece el botón «Resultado».' },
  { ruta: '/planificacion?dia=' + dia(-1), loc: (p) => fila(p, 'QA075 VOL AYER').getByRole('button', { name: 'Resultado', exact: true }),
    titulo: 'También ayer', texto: 'Las actividades de la tarde que se informan al día siguiente se pueden cargar el día de ayer.' },
  { ruta: '/planificacion?dia=' + dia(-2), loc: (p) => fila(p, 'QA075 VOL ANTEAYER'),
    titulo: 'Anteayer, no', texto: 'Desde anteayer hacia atrás ya no aparece «Resultado»: los días viejos siguen siendo de jefatura. Tampoco aparecen Editar, ✕ ni + Subcanal: el supervisor sigue sin planificar.' },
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
    document.body.appendChild(w);
  }, { r, n, total, titulo, texto });
  await p.waitForTimeout(PAUSA);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false,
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
      await paso(p, s.loc(p), i + 1, PASOS.length, s.titulo, s.texto);
    }
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
