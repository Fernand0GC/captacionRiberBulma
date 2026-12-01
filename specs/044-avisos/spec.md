# Spec 044 · Avisos de alertas: campanita, barra del portal y aviso del navegador a las 8:00

- Estado: **Implementada en local 2026-12-01** (rama `feat/044-avisos`, sale de `feat/043-rendimiento-canal`; sin
  push). Evidencia: pgTAP `push_test.sql` 20/20 y paridad (`capture_task_test`, `channel_performance_test` sin cambios);
  batería completa igual que antes (más `list_prospects_test`, que falla solo con el demo de la 043 cargado: sin el demo
  pasa); Vitest 525/525; tsc y eslint limpios; build 165 kB gzip de JS inicial; migración reaplicada dos veces;
  campanita 11/11; **de punta a punta con Chrome real y el servicio de Google 7/7** (activar, envío de la función,
  aviso «VERDOLAGO: 1 alerta roja y 7 naranjas», clic al Panel, desactivar); Panel, campanita y tablero con los mismos
  números (C5). Correcciones: C1 migración idempotente, C2 tarjeta y «Ver →», C3 no borrar con 404 recién creada, C4
  texto mientras activa, C5 períodos compartidos (`alertRanges`). Sin probar en navegador: la barra del portal (H2) y
  `/avisos` desde el marco del portal (requieren el portal).
- Codex agregó casos a dos pruebas (`alertsSummary`, `alertRanges`); en `alertRanges` había reemplazado los míos: se
  restauraron y sus casos quedaron como extra.
- Pedido: usuario, 2026-12-01: «las alertas, ¿van a notificar con notificaciones push?»; lo usan **sobre todo en
  computadora**. Decisiones aprobadas: (1) campanita dentro de la app con el número de alertas sin ver y el número en
  el título de la pestaña; (2) aviso del navegador (Web Push) con **un resumen por la mañana a las 8:00** (La Paz) para
  quien lo active; (3) alertas de calidad de datos desde el primer día y de rendimiento solo desde la madurez; (4)
  encargada: su sucursal; jefe de ventas y gerente: un resumen de las suyas.

## Qué ya existe (se reutiliza)

- Alertas: `qualityAlerts` (`src/features/dashboard/qualityAlerts.ts`, RPC `data_quality_alerts`, spec 042) y
  `performanceAlerts`/`maturity` (`src/features/performance/logic.ts`, RPC `channel_performance`, spec 043).
- **Barra de avisos del portal**: en modo portal la app manda `avisos` (`src/features/portal/PortalProvider.tsx`,
  `notices.ts`, contrato `Aviso` en `contract.ts`: `id`, `texto`, `sistema`, `fecha`, `url`); hoy solo Mis contactos y
  solo para `FOLLOWUP_ROLES`. En modo portal la barra del portal reemplaza la de la app.
- PWA: `vite-plugin-pwa` (`generateSW`, `src/app/pwa.ts` registra el service worker).
- Edge Functions (`supabase/functions/admin-users`: patrón de cliente con service role, CORS, `deno.json`).
- `pg_cron` y `pg_net` disponibles (no instalados en local).

## Historias

**H1 · Campanita en la app** (encargada, supervisor, jefe de ventas, gerente, Sistemas; fuera del portal)
1. En la barra de la app (arriba en celular, en el menú lateral en computadora) una campanita con el número de alertas
   **rojas y naranjas sin ver**; sin alertas, sin número.
2. Al abrirla: la lista (texto de cada alerta, rojas primero) con enlace a Panel o Rendimiento; al abrirla quedan
   vistas (el número desaparece hasta que aparezca una alerta nueva).
3. Con alertas sin ver, el título de la pestaña es «(3) Captación».
4. Alertas que cuentan: las de calidad de datos (042, últimos 7 días terminados) y las de rendimiento (043, últimos
   30 días) **solo si los datos ya maduraron**. El ritmo de la meta (azul) no va en la campanita: se ve en el Panel y
   en Rendimiento (corrección de una contradicción con RF-07, en QA). Se actualiza al entrar y cada 10 minutos con la
   pestaña visible.

**H2 · Dentro del portal**
1. En modo portal no hay campanita propia: las mismas alertas (rojas y naranjas) viajan como `avisos` a la barra del
   portal, sumadas a los de Mis contactos, para encargada, supervisor, jefe de ventas, gerente y Sistemas.
2. Texto por alerta = el texto de la alerta; `url` = `/panel` (calidad) o `/rendimiento` (rendimiento); `id` estable
   por alerta (no cambia aunque cambien los números del texto).

**H3 · Activar avisos del navegador**
1. En el Panel, para esos roles: tarjeta chica «Avisos en esta computadora» con el estado: «Activar avisos» (si se
   puede pedir), «Avisos activados en este navegador» (con «Desactivar»), «El navegador bloqueó los avisos: habilítalos
   desde el candado de la barra de direcciones», o «Este navegador no admite avisos».
2. Dentro del portal (marco), el navegador no deja pedir permiso: el botón dice «Activar avisos (se abre una pestaña)»
   y abre la app en una pestaña propia en `/avisos`, que pide el permiso, guarda la suscripción y dice «Listo. Ya puedes
   cerrar esta pestaña.» (si hace falta, primero pide ingresar).
3. Activar pide el permiso del navegador, suscribe y guarda la suscripción en la base; desactivar la borra.

**H4 · Resumen de las 8:00**
1. Cada día a las 8:00 (La Paz) cada suscripción recibe, si hay alertas rojas o naranjas en su alcance, **un solo**
   aviso: título «Captación», texto «VERDOLAGO: 1 alerta roja y 2 naranjas. Clic para ver.» (con varias sucursales:
   «Tus sucursales: 2 alertas rojas y 4 naranjas. Clic para ver.»). Sin alertas, no se envía nada.
2. Clic en el aviso: abre Captación en el Panel (en el portal si está configurado `VITE_PORTAL_ORIGEN`; si no, la app).
3. El aviso vale 12 horas (si la computadora está apagada, llega al abrir el navegador dentro de ese plazo).
4. Si el navegador dio de baja la suscripción (410, o 404 con más de 24 horas de creada), se borra de la base. Un 404
   de una suscripción recién creada no la borra (en la QA, Google respondió 404 justo después de suscribir).

## Requisitos

### Base — migración `20261201000600_push.sql`

- **RF-01** Tabla `public.push_subscriptions (id uuid pk default gen_random_uuid(), profile_id uuid not null references
  public.profiles(id) on delete cascade, endpoint text not null unique, p256dh text not null, auth text not null,
  user_agent text, created_at timestamptz not null default now(), last_sent_at timestamptz)`; RLS sin políticas.
- **RF-02** `public.push_subscribe(p jsonb) returns void` (`endpoint`, `keys.p256dh`, `keys.auth`, `user_agent`):
  perfil activo con rol en `branch_manager, field_supervisor, sales_lead, general_manager, admin` (si no, `forbidden`);
  `endpoint` https y las dos claves no vacías (si no, `invalid_input` detalle `subscription`); upsert por `endpoint`
  (si ya existe, pasa a este perfil). `public.push_unsubscribe(p_endpoint text) returns void`: borra solo si es suya.
- **RF-03** Alcance sin sesión (para el envío): `public._alert_branches(p_profile uuid) returns smallint[]`
  (encargada/supervisor: su sucursal; jefe de ventas: `profile_branches`; gerente/admin: todas las activas; otro o
  inactivo: vacío). Funciones internas `public._data_quality_rows(p_from date, p_to date, p_branches smallint[]) returns
  jsonb` y `public._channel_performance_rows(p_from date, p_to date, p_branches smallint[]) returns jsonb` con el mismo
  resultado que hoy dan `data_quality_alerts` y `channel_performance`; esas dos públicas pasan a calcular su alcance como
  hoy y llamar a las internas (mismo resultado: sus pruebas pgTAP no cambian). Las internas y `_alert_branches`: solo
  `service_role` (revoke de `public, anon, authenticated`).
- **RF-04** `public.push_targets() returns jsonb` (solo `service_role`): suscripciones de perfiles activos con rol
  permitido: `id`, `endpoint`, `p256dh`, `auth`, `profile_id`, `branches` (`_alert_branches`), `branch_names`.

### Envío — Edge Function `supabase/functions/daily-alerts`

- **RF-05** POST con cabecera `x-cron-secret` igual al secreto `CRON_SECRET` (si no, 401). Para cada `push_targets()`:
  arma las filas con las funciones internas con `alertRanges(hoy)` (calidad: hoy − 7 a ayer; rendimiento: hoy − 29 a
  hoy, igual que «Últimos 30 días» del tablero; corrección C5), calcula las alertas
  con **las mismas funciones TS** de la app (`qualityAlerts`, `performanceAlerts`, `maturity`; importadas desde `src/`
  con el mapa `@/` en `deno.json`), cuenta rojas y naranjas (rendimiento solo si `mature`), y si hay alguna envía con
  `npm:web-push` (VAPID: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`), `TTL` 43200, payload JSON
  `{ title, body, url }` (`pushSummary`). 404/410 → borra la suscripción; éxito → `last_sent_at = now()`. Responde
  `{ sent, skipped, removed, failed }`.
- **RF-06** Programación (no va en la migración: depende del entorno): `specs/044-avisos/programar-envio.sql` con el
  `cron.schedule('daily-alerts', '0 12 * * *', …net.http_post(…))` (12:00 UTC = 8:00 La Paz) usando la URL de la función y
  el secreto guardados en Vault, y cómo quitarlo. Lo aplica Fer en producción.

### App

- **RF-07** `src/features/alerts/summary.ts` (pruebas `tests/unit/alertsSummary.test.ts`):
  - `type AppAlert = { key: string; kind: string; severity: 'high' | 'medium' | 'info'; text: string; url: '/panel' |
    '/rendimiento'; branch: string }`;
  - `collectAlerts(quality: QualityRow[], perf: { rows: PerfRow[]; mature_from: string; mature: boolean } | null,
    today: string): AppAlert[]` (calidad siempre; rendimiento solo si `mature`, sin «ritmo»; `key` estable =
    `${kind}:${branch}:${sujeto}` —sujeto: canal, persona o vacío—);
  - `unseenCount(alerts: AppAlert[], seen: string[]): number` (solo `high`/`medium` cuyo `key` no está en `seen`);
  - `pushSummary(alerts: AppAlert[]): { title: string; body: string; url: string } | null` con los textos de H4.1
    («1 alerta roja», «2 alertas rojas», «y 1 naranja», «y 2 naranjas», solo naranjas: «VERDOLAGO: 2 alertas
    naranjas. Clic para ver.»; varias sucursales: «Tus sucursales: …»; `url` `/panel`; null si no hay rojas ni naranjas).
  - Para poder armar `key` y `branch`, `qualityAlerts` y `performanceAlerts` suman `branch` y `subject` a cada alerta
    (cambio de contrato: sus pruebas se actualizan en este paso).
- **RF-08** `useAppAlerts()` y campanita (`src/features/alerts/`), H1; vistas en `localStorage`
  (`captacion.alerts.seen.<profileId>`, máx. 200 claves). Título de la pestaña según H1.3.
- **RF-09** Portal (H2): `PortalProvider` manda los avisos de alertas para esos roles, sumados a los de Mis contactos
  (`id` = `captacion-alerta-<key>`).
- **RF-10** Push en el navegador (H3): `src/features/alerts/push.ts` (`pushSupport()`, `enablePush()`,
  `disablePush()`), clave pública `VITE_VAPID_PUBLIC_KEY`; ruta `/avisos` (H3.2); manejador del service worker en
  `public/push-sw.js` (eventos `push` → `showNotification` con ícono de la app y `data.url`; `notificationclick` →
  enfocar o abrir la URL), incluido con `workbox.importScripts`. Sin clave pública configurada, la tarjeta no aparece.

## Decisiones

- **D1** Un solo resumen diario y no un aviso por alerta: evita que los silencien por cansancio.
- **D2** Las reglas de las alertas viven en un solo lugar (TS) y el envío las reutiliza: el aviso y la pantalla nunca
  dicen cosas distintas.
- **D3** En el portal se usa su barra de avisos (ya existe) en vez de una campanita propia.
- **D4** Activar desde una pestaña propia cuando la app está en el portal: los navegadores no dejan pedir permiso desde
  un marco de otro sitio.
- **D5** La programación de las 8:00 queda fuera de la migración (URL y secreto distintos por entorno).

## Nota para Fer

- Secretos de la función: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (una URL o `mailto:` de la empresa),
  `CRON_SECRET`, `APP_PUBLIC_URL` (URL pública del portal o de la app; sin ella se envía la ruta relativa).
  Vercel: `VITE_VAPID_PUBLIC_KEY` (la pública). Generar el par VAPID una vez con
  `npx web-push generate-vapid-keys` y usar la misma pública en la app y en la función.
- Desplegar con `supabase functions deploy daily-alerts --no-verify-jwt` (el `verify_jwt = false` de `config.toml`
  no viaja en git: en este equipo `config.toml` está con skip-worktree); aplicar `20261201000600_push.sql`; después
  `programar-envio.sql` (completar en Vault la URL de la función y el mismo `CRON_SECRET`).
