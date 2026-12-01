# Encargo para Codex · Spec 044 paso 1: base, campanita, barra del portal y activar avisos

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/044-avisos` (incluye 041–043).
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` (presupuesto de JS inicial ≤ 170 KB gzip: lo nuevo que no sea la
  campanita, con `import()`) y `specs/044-avisos/spec.md` **completa** (H1–H4, RF-01 a RF-10, D1–D5).
- **Este paso:** RF-01 a RF-04 (base) y RF-07 a RF-10 (app). La Edge Function del envío (RF-05) y la programación
  (RF-06) son el paso 2: **no** los hagas ahora.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/push_test.sql` (RF-01 a RF-04). La corre QA.
- `tests/unit/alertsSummary.test.ts` (RF-07).
- `qualityAlerts.test.ts` y `performance.test.ts` ya comparan con `toMatchObject`: las alertas pueden sumar `branch` y
  `subject` sin romperlas.

Deben seguir pasando: todo `npx vitest run` y las pgTAP `capture_task_test.sql` y `channel_performance_test.sql`
(son la red de seguridad de que las públicas no cambian al pasar a las internas).

## Qué construir

### A. Migración `supabase/migrations/20261201000600_push.sql` (ya creada con un comentario)

1. RF-01 y RF-02 tal cual la spec (`security definer`, `search_path = ''`, grants solo a `authenticated` en las dos
   públicas). Validación de `p`: `endpoint` empieza con `https://`, `keys.p256dh` y `keys.auth` no vacíos (trim).
2. RF-03: `_alert_branches`. Las internas `_data_quality_rows` y `_channel_performance_rows` se arman **moviendo** el
   cuerpo vigente de `data_quality_alerts` (en `20261201000400_capture_task.sql`) y de `channel_performance` (en
   `20261201000500_channel_performance.sql`), cambiando solo el filtro de alcance por `branch_id = any(p_branches)`;
   las públicas quedan como «calcular alcance como hoy (mismos errores y mismo orden de controles) → llamar a la
   interna con ese arreglo». `channel_performance` del supervisor: arreglo con su sucursal. Revoke de las internas y de
   `_alert_branches` a `public, anon, authenticated`; `grant execute … to service_role`.
3. RF-04 `push_targets()` (solo `service_role`).
4. Encabezado «Deshacer» (recrear las dos públicas con los cuerpos de las migraciones 0400 y 0500, `drop` de lo nuevo).
   Relee la migración.

### B. App

1. `qualityAlerts` y `performanceAlerts`: cada alerta suma `branch` (nombre de la sucursal) y `subject` (canal, nombre
   de la persona o `''`). Nada más cambia en ellas.
2. `src/features/alerts/summary.ts` (RF-07) con firmas y textos exactos de las pruebas.
3. `src/features/alerts/api.ts` + `useAppAlerts()`: con React Query, `data_quality_alerts` (hoy − 7 a ayer; si da
   `forbidden`, como el supervisor, se toma como `[]`) y `channel_performance` (hoy − 30 a hoy); `collectAlerts`;
   `refetchInterval` 10 min solo con la pestaña visible. Vistas en `localStorage` (RF-08).
4. Campanita (RF-08, H1): componente `AlertsBell` en `AppShell` (menú lateral de computadora y barra superior del
   celular), para `MANAGER_ROLES` y `field_supervisor`, **solo fuera del modo portal** (`PortalModeContext`). Botón con
   `aria-label` «Alertas (N sin ver)» o «Alertas»; panel/diálogo con la lista (rojas, naranjas, azules) y enlaces;
   al abrir, marca vistas. Título de la pestaña «(N) Captación» con N > 0 (y vuelve a «Captación» o al título vigente).
5. Portal (RF-09, H2): en `PortalProvider`, para esos roles también, los avisos = Mis contactos (si corresponde) +
   alertas rojas y naranjas (`id` `captacion-alerta-<key>`, `texto` = texto de la alerta, `url`, `fecha` = inicio del
   día en La Paz como en `notices.ts`, `sistema` `captacion`). Respeta el contrato `Aviso` y el límite de envíos.
6. Push en el navegador (RF-10, H3):
   - `src/features/alerts/push.ts`: `pushSupport(): 'unsupported' | 'no-key' | 'embedded' | 'denied' | 'enabled' |
     'available'` (embedded = dentro de un marco), `enablePush()` (pide permiso, `registration.pushManager.subscribe({
     userVisibleOnly: true, applicationServerKey })`, llama `push_subscribe`), `disablePush()` (desuscribe y llama
     `push_unsubscribe`). Clave: `import.meta.env.VITE_VAPID_PUBLIC_KEY` (base64url → `Uint8Array`).
   - Tarjeta «Avisos en esta computadora» en el Panel (H3.1) cargada con `import()`; textos exactos de la spec. Si
     `no-key`, no se muestra.
   - Ruta `/avisos` (lazy, roles de H1) con H3.2: botón grande «Activar avisos» y el resultado. En modo `embedded` la
     tarjeta abre `window.open(<origen de la app> + '/avisos', '_blank', 'noopener')`.
   - `public/push-sw.js` (JS plano, sin dependencias): `push` → `event.waitUntil(self.registration.showNotification(
     title, { body, icon: '/logo-rb-192.webp', badge: '/logo-rb-96.webp', data: { url } }))` (si el payload no es JSON,
     título «Captación» y el texto); `notificationclick` → cerrar, buscar una ventana de la app y enfocarla
     (`navigate` a la url si se puede) o `clients.openWindow(url)`. La `url` absoluta la arma el envío (paso 2).
   - `vite.config.ts`: **permitido solo** agregar `importScripts: ['push-sw.js']` dentro de `workbox`. Nada más.
   - `.env.example`: agrega `VITE_VAPID_PUBLIC_KEY=` con un comentario (sin valor).

Criterios que QA prueba en el navegador (build de preview, `enc.verdolago`, `jefe.ventas`, `vol.verdolago`; con el demo
de la 043 cargado hay alertas):
1. Encargada: campanita con número; al abrirla, lista con enlaces; el número desaparece; título «(N) Captación».
2. Volantera: sin campanita. Jefe de ventas: alertas de sus dos sucursales.
3. Tarjeta «Avisos en esta computadora»: con permiso concedido, «Activar avisos» guarda la suscripción en la base y
   pasa a «Avisos activados…»; «Desactivar» la borra.
4. `/avisos` funciona sola.
5. A 360 px la campanita y su panel no desbordan.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores (las públicas de 042/043 se reemplazan desde la 0600).
- Sin dependencias nuevas en la app; sin `config.toml` ni `.env*` reales (solo `.env.example`).
- Sin comandos de base de datos, docker, git ni red. Sin commit.
- TypeScript estricto sin `any`; async/await; arrow en callbacks; comentarios en español; código y BD en inglés; UI en
  español. Mismo formato que los archivos vecinos.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
npx vite build   # para ver que el service worker incluye push-sw.js y el tamaño del JS inicial
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos (incluido el tamaño del JS inicial del build), dónde se
resuelve cada criterio y decisiones propias.
