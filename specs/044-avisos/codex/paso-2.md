# Encargo para Codex · Spec 044 paso 2: envío del resumen de las 8:00 (Edge Function) y programación

Reparto: el PM y QA (Claude) definió los criterios; **tú programas**. El paso 1 (base, campanita, portal, activar
avisos y `public/push-sw.js`) ya está hecho y revisado.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/044-avisos`.
- Lee `specs/044-avisos/spec.md` (H4, RF-05, RF-06, D2, D5) y el paso 1 ya hecho (`src/features/alerts/summary.ts`,
  `supabase/migrations/20261201000600_push.sql`: `push_targets`, `_data_quality_rows`, `_channel_performance_rows`).
- Modelo de Edge Function: `supabase/functions/admin-users/` (cliente con service role, respuestas JSON, `deno.json`).

## Qué construir

### A. `supabase/functions/daily-alerts/index.ts` + `deno.json`

1. `deno.json` con `imports`: `"@/": "../../../src/"` (para reutilizar la lógica de la app, D2),
   `"@supabase/supabase-js"` y `"web-push": "npm:web-push@3.6.7"` (o la que ya use el proyecto si hubiera).
2. Solo `POST`; cabecera `x-cron-secret` igual a `Deno.env.get('CRON_SECRET')` (comparación de largo fijo); si no,
   401 `{ code: 'unauthorized' }`. Sin `CRON_SECRET` configurado → 500 `{ code: 'not_configured' }` (nunca abierto).
3. Cliente con `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (ya existen en el entorno de funciones).
4. `targets = rpc('push_targets')`. Agrupa por `branches` (mismo arreglo → mismo cálculo, una sola vez) y calcula:
   calidad = `_data_quality_rows(hoy − 7, ayer, branches)`; rendimiento = `_channel_performance_rows(hoy − 30, hoy,
   branches)`; `collectAlerts(calidad, rendimiento, hoy)` y `pushSummary(...)` de `@/features/alerts/summary`
   (hoy en La Paz con `laPazDate`). Si `pushSummary` da null → `skipped`.
5. Envío con `web-push`: `setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)`; `sendNotification(
   { endpoint, keys: { p256dh, auth } }, JSON.stringify({ title, body, url }), { TTL: 43200, urgency: 'normal' })`.
   `url` absoluta: `${APP_PUBLIC_URL}${summary.url}` (secreto `APP_PUBLIC_URL`, p. ej. la URL del portal o de la app;
   si falta, la ruta relativa). 404/410 → `delete from push_subscriptions where id = …` (con el cliente service role) y
   `removed`; 2xx → `last_sent_at = now()` y `sent`; otro error → `failed` (sigue con el resto; no corta).
6. Respuesta `200 { sent, skipped, removed, failed }`. Registra en consola solo conteos (nunca endpoints ni claves).
7. Si `summary.ts` o lo que importa trae algo del navegador (`import.meta.env`, el cliente de Supabase de la app),
   sepáralo para que la función solo cargue lógica pura; no cambies el comportamiento de la app.

### B. `supabase/config.toml`

**Permitido solo** agregar, junto a `[functions.cuenta-unica]`:
```toml
# Avisos de las 8:00 (specs/044-avisos): la llama pg_cron con x-cron-secret, sin sesión de usuario.
[functions.daily-alerts]
verify_jwt = false
```

### C. `specs/044-avisos/programar-envio.sql` (RF-06)

SQL para producción (no es migración): `create extension if not exists pg_cron; create extension if not exists pg_net;`,
guardar en Vault `daily_alerts_url` y `daily_alerts_secret` (con `vault.create_secret`, comentado con
`<<COMPLETAR>>`), y `cron.schedule('daily-alerts', '0 12 * * *', $$ select net.http_post(url := (select
decrypted_secret from vault.decrypted_secrets where name = 'daily_alerts_url'), headers := jsonb_build_object(
'Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name =
'daily_alerts_secret')), body := '{}'::jsonb) $$);`. Al final, cómo verlo (`cron.job`, `cron.job_run_details`) y cómo
quitarlo (`cron.unschedule('daily-alerts')`). Comentarios en español.

### D. `specs/044-avisos/spec.md` → «Nota para Fer»

Suma: secreto `APP_PUBLIC_URL`; cómo generar el par VAPID (`npx web-push generate-vapid-keys`); comando para
desplegar la función.

## Límites

- No modifiques pruebas ni migraciones. Sin dependencias nuevas en `package.json`.
- Sin comandos de base de datos, docker, git ni red. Sin commit.
- TypeScript estricto sin `any`; async/await; comentarios en español.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
```
(QA prueba la función con `supabase functions serve` y un servidor falso de push.)

## Qué entregar

Resumen corto: archivos, salida de los comandos y decisiones propias.
