// Recorrido guiado (estilo driver.js) de la spec 066: ilumina lo nuevo y explica cada paso. No cambia la app.
const { chromium } = require('/Users/daniel/Documents/RB-union/tutoriales/node_modules/playwright');

const B = 'http://localhost:5181';
const PAUSA = 9000; // ms por paso

// Pinta el foco y el cartel sobre la página (position: fixed, por encima de todo).
async function paso(p, loc, n, total, titulo, texto) {
  await loc.scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  const r = await loc.boundingBox();
  await p.evaluate(({ r, n, total, titulo, texto }) => {
    document.getElementById('tour066')?.remove();
    const w = document.createElement('div');
    w.id = 'tour066';
    const pad = 8;
    const foco = `position:fixed;left:${r.x - pad}px;top:${r.y - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;
      border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.62);outline:3px solid #e0b84a;z-index:99998;pointer-events:none;
      transition:all .3s`;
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
    args: ['--start-maximized'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 } });
  const p = await ctx.newPage();
  try {
    await p.goto(B + '/');
    await p.getByLabel('Usuario').fill('gerente');
    await p.getByLabel('Contraseña').fill('Captacion.2026');
    await p.getByRole('button', { name: /ingresar|entrar/i }).click();
    await p.waitForTimeout(2500);
    await p.goto(B + '/gestion?ver=actividad&sucursal=5');
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(2000);

    const T = 7;
    const linea = p.locator('[aria-label$="de tarde"]');
    await paso(p, p.getByRole('button', { name: 'Actividad', exact: true }), 1, T, 'Reporte Actividad',
      'Es la misma pantalla de siempre (Captaciones → Actividad). Lo nuevo está en la columna <b>Llamadas</b>.');
    await paso(p, p.locator('thead th', { hasText: 'Llamadas' }).first(), 2, T, 'Columna «Llamadas»',
      'Sigue mostrando el total de llamadas (teléfono + WhatsApp). Ahora además las separa por turno.');
    await paso(p, linea.first().locator('xpath=ancestor::td[1]'), 3, T, 'Llamadas por turno',
      '<b>5</b> llamadas en total. Debajo: <b>M 3</b> = de mañana (antes de las 13:00) y <b>T 2</b> = de tarde (desde las 13:00).');
    await paso(p, p.locator('tbody tr').nth(1).locator('td').nth(1), 4, T, 'Sin llamadas, sin línea',
      'Si la persona no llamó, solo se ve el 0: no aparece la línea de turnos para no ensuciar la tabla.');
    await paso(p, linea.last().locator('xpath=ancestor::td[1]'), 5, T, 'Fila Total',
      'El total de la sucursal también se separa: suma la mañana y la tarde de todas las personas.');
    await paso(p, p.getByRole('button', { name: /Exportar Excel/ }), 6, T, 'Excel',
      'Al exportar, el Excel trae dos columnas nuevas junto a «Llamadas»: <b>Llamadas mañana</b> y <b>Llamadas tarde</b>.');

    await p.evaluate(() => document.getElementById('tour066')?.remove());
    await p.goto(B + '/gestion?ver=actividad');
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(2500);
    await paso(p, p.locator('[aria-label$="de tarde"]').first().locator('xpath=ancestor::td[1]'), 7, T, 'Todas las sucursales',
      'Con «Todas las sucursales», cada sucursal muestra lo mismo: su total de llamadas y debajo mañana y tarde.');
  } catch (e) {
    console.log('ERROR ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    console.log('recorrido terminado');
  }
})();
