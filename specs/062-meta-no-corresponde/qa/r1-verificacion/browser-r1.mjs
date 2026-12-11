import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';

const root = '/Users/daniel/Documents/RB-union/worktrees/captacion-062';
const require = createRequire(`${root}/package.json`);
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const { default: react } = await import(pathToFileURL(require.resolve('@vitejs/plugin-react')).href);
const { default: tailwindcss } = await import(pathToFileURL(require.resolve('@tailwindcss/vite')).href);
const { chromium, expect } = require('@playwright/test');
const entry = '/__qa_r1_entry.js';
const data = {
  day: '2026-12-11', adjusted: false, note: null, captures_from_plan: true,
  goals: { captures: null, contacts: null, potential: null, sales: null, shares: 10 },
  actuals: { captures: 0, contacts: 0, potential: 0, sales: 0, shares: 10 },
  by_channel: [{ channel: 'RRSS-Mensajería', goal: 0, result: 0, share_goal: 10,
    share_result: 10, goal_na: 0, share_goal_na: 1, result_on_goal: 0, share_result_on_goal: 2 }],
};
const html = `<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main style="padding:24px"><div id="root"></div></main><script type="module" src="${entry}"></script></body></html>`;
const server = await createServer({
  root, configFile: false, envFile: false,
  server: { host: '127.0.0.1', port: 0, open: false },
  resolve: { alias: { '@': `${root}/src` } },
  plugins: [{
    name: 'qa-r1-isolated', enforce: 'pre',
    configureServer(s) {
      s.middlewares.use('/qa-r1.html', async (req, res, next) => {
        try {
          res.setHeader('Content-Type', 'text/html');
          res.end(await s.transformIndexHtml('/qa-r1.html', html));
        } catch (e) { next(e); }
      });
    },
    resolveId(id) { if (id === entry) return '\0qa-r1-entry'; },
    load(id) {
      if (id === `${root}/src/lib/supabase.ts`) return 'export const supabase = {};';
      if (id === '\0qa-r1-entry') return `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import { GoalProgress } from '/src/features/goals/GoalProgress.tsx';
        import '/src/index.css';
        createRoot(document.getElementById('root')).render(React.createElement(GoalProgress, { data: ${JSON.stringify(data)} }));
      `;
    },
  }, react(), tailwindcss()],
});
let browser;
const results = [];
try {
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  for (const width of [360, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
    });
    await page.goto(`http://127.0.0.1:${port}/qa-r1.html`);
    const card = page.getByTestId('goal-shares');
    await expect(card.getByText('20%', { exact: true })).toBeVisible();
    await expect(card).not.toContainText('✓ cumplida');
    await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
    await expect(card).toContainText('faltan 8');
    const content = await card.innerText();
    if (!content.includes('10')) throw new Error('No se muestra el total realizado 10');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) throw new Error(`Desborde a ${width}px`);
    if (errors.length) throw new Error(errors.join('\n'));
    await page.screenshot({ path: `/private/tmp/rb-062-fix/r1-${width}.png`, fullPage: true });
    results.push({ width, result: 'ok', content, overflow, pageErrors: errors });
    await page.close();
  }
  await writeFile('/private/tmp/rb-062-fix/browser-results.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
} finally {
  if (browser) await browser.close();
  await server.close();
}
