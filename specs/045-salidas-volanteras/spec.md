# Especificación: Mi equipo · Salidas de volanteras

**Rama**: `feat/045-salidas-volanteras` · **Creada**: 2026-12-02 · **Estado**: Implementada en local (2026-12-02), sin push. Evidencia: pgTAP `volunteer_outings_test.sql` 48/48;
Vitest 590 (53 archivos); `tsc` y lint OK; QA en navegador 36/36 (escritorio, 360 px, gerente, H2 con `admin-users` local).
Paso 2 (D11, hora con Mañana/Tarde): Vitest 631 (54 archivos), `tsc` y lint OK, QA en navegador 40/40 (incluye H5). Paso 3: minutos 00–59; Vitest 630, QA 41/41.
Las demás pgTAP quedan igual que antes (fallos previos por datos locales, comprobados sin esta migración).

**Origen**: pedido del usuario (2026-12-02): «en Mi equipo, cuando pone una nueva o usa una volantera, que escriba su
hora de inicio y su hora de fin, cuánto pagó, la zona a la que fue y la estrategia que usó, y que salga en el resumen».
Plan aprobado el mismo día con las recomendaciones D1–D6. Extiende Mi equipo (`20261105000100_team.sql`, `TeamPage.tsx`).

## Qué resuelve

La encargada le paga a cada volantera por salida, pero el sistema no guarda cuándo trabajó, cuánto costó ni dónde fue.
Con esta spec registra cada **salida** y ve en Mi equipo un resumen (Hoy / Semana / Mes) con horas, pago, captados y
**costo por captado**, calculado solo con lo que la volantera registró en la app dentro de su horario.

## Cómo encaja en el sistema

- **Se reutiliza**: el permiso de Mi equipo (`is_manager()` + `scoped_branch`, igual que `team_members`), la regla
  «la encargada corrige solo hoy; jefe de ventas, gerente y Sistemas cualquier día pasado» (spec 041), `audit_log`,
  el catálogo Estrategia → Canal → Subcanal (canal **Volantes**), `Dialog`, `Field`, `Button`, `Badge`, `useToast`,
  `useBranchScope`, `laPazDate`, `normalizeText`.
- **Se agrega**: tabla `volunteer_outings` (solo por RPC), marca `org_channels.volunteer_outings`, tres funciones,
  la lógica pura `src/features/team/outings.ts` y los componentes de Mi equipo.
- **No se toca**: `team_members`, la Edge Function `admin-users` (altas y claves), la Planificación, `submit_capture`.

## Decisiones

- **D1 · Estrategia = subcanal del canal Volantes.** Viene del Catálogo (Volanteras semáforos, barrios, colegios,
  fines de semana, fechas festivas…). El canal se marca con `org_channels.volunteer_outings = true` (la migración marca
  el canal llamado «Volantes»); así no depende del nombre en el código. Texto libre no se podría comparar.
- **D2 · Zona en texto libre con sugerencias** de las zonas ya usadas en la sucursal (últimos 180 días). Se guarda con
  espacios normalizados. Un catálogo de zonas queda para después.
- **D3 · Quién**: registra, corrige y ve montos quien hoy entra a Mi equipo (encargada en su sucursal, jefe de ventas en
  las suyas, gerente y Sistemas en la que elijan). Supervisor, auxiliar y volantera no ven montos.
- **D4 · Un pago por salida**, en Bs con hasta 2 decimales, de 0 a 9.999,99 (0 permitido: salida no pagada).
- **D5 · El resumen va en Mi equipo** con pestañas Hoy / Semana / Mes. El Reporte del día queda para otra etapa.
- **D6 · Al crear una volantera se ofrece «Registrar su salida de hoy»**, opcional.
- **D7 · Captados de la salida** = captaciones que la volantera registró con su cuenta, sin duplicados rechazados, ese
  día entre la hora de inicio y el último minuto de la hora de fin (hora de La Paz). Se calculan al leer, nunca se
  guardan: si sube una captación sin señal más tarde, el número se corrige solo.
- **D8 · Una volantera no puede tener dos salidas que se crucen el mismo día** (error `outing_overlap`). Salidas que
  pasan de medianoche: fuera de alcance (fin > inicio).
- **D9 · Cada alta, cambio y baja queda en `audit_log`** (`table_name = 'volunteer_outings'`), porque son pagos.
- **D10 · La pantalla carga 90 días** de salidas una sola vez; Hoy / Semana (lunes a hoy) / Mes (día 1 a hoy) se
  calculan en el navegador con lógica pura.

- **D11 · Hora con «Mañana / Tarde» explícito** (2026-12-02, tras la prueba del usuario: escribió 11:00 → 03:00 pensando en
  las 3 de la tarde, pero su equipo muestra el campo nativo en 24 h). El campo nativo `type="time"` cambia de formato
  según el aparato; se reemplaza en el diálogo de salida por un componente propio `TimeField` (`src/ui/TimeField.tsx`):
  hora 1–12, minutos exactos de 00 a 59 (el usuario descartó los de 15 en 15 el mismo día) y botones «Mañana» (a. m.) / «Tarde» (p. m.) que hay que elegir. Por dentro sigue en 24 h (`HH:MM`): la base
  no cambia. Dos protecciones: si el fin queda antes del inicio y sumándole 12 h calza, se sugiere «¿Terminó a las 3 de
  la tarde?» con el botón «Sí, 15:00» (nunca se corrige solo); si empieza antes de las 06:00 o termina después de las
  22:00, aviso «¿Seguro? Ese horario es de madrugada o de noche.» que no bloquea. Lógica pura en `src/lib/time12.ts`.
  La Planificación, el Catálogo y Actividad siguen con el campo nativo (otra tarea).

## Vocabulario

- **Salida**: un bloque de trabajo de una volantera en un día, con horario, pago, zona y estrategia.
- **Costo por captado**: pagado ÷ captados del período (sin captados: «—»).

## Historias

### H5 · Hora sin ambigüedad (P1, D11)

1. **Dado** el diálogo de salida, **cuando** elige Inicio 11:00 «Mañana» y Fin 3:00 «Tarde», **entonces** se guarda
   11:00–15:00 y la duración dice «4 h».
2. **Dado** Inicio 11:00 «Mañana» y Fin 3:00 «Mañana», **entonces** ve «¿Terminó a las 3 de la tarde?» y el botón
   «Sí, 15:00»; al tocarlo, Fin pasa a 3:00 «Tarde» y el error desaparece.
3. Mientras falte la hora o «Mañana/Tarde», el horario cuenta como vacío («Escribe la hora de inicio y de fin.»).
4. Inicio 5:00 «Mañana» → aviso «¿Seguro? Ese horario es de madrugada o de noche.»; igual deja guardar.
5. A 360 px los dos campos de hora caben sin desbordar.

### H1 · Registrar una salida (P1)

1. **Dado** la encargada en Mi equipo, **cuando** toca «Registrar salida» en la tarjeta de una volantera activa y
   guarda fecha hoy, 08:00–12:30, «50», zona «Plaza principal» y estrategia «Volanteras semáforos», **entonces** ve
   «✓ Salida registrada», la tarjeta muestra «Hoy 08:00–12:30 · Plaza principal · Volanteras semáforos · Bs 50» y el
   resumen se actualiza sin recargar.
2. Mientras escribe el horario, el diálogo muestra «Duración: 4 h 30 min».
3. Al escribir la zona salen como sugerencia las zonas ya usadas en la sucursal; al tocar una, se completa.
4. **Error**: fin antes del inicio → «La hora de fin tiene que ser después del inicio.» y no guarda.
5. **Error**: pago vacío o inválido → «Escribe cuánto se le pagó (de 0 a 9.999,99 Bs).»; zona de menos de 2 letras →
   «Escribe la zona (al menos 2 letras).»; sin estrategia → «Elige la estrategia.».
6. **Error**: se cruza con otra salida de la misma volantera ese día → aviso antes de guardar «Se cruza con su salida de
   08:00 a 12:00.»; si igual llega a la base, «Se cruza con otra salida de esta volantera ese día.».
7. **Permisos**: el supervisor, el auxiliar y la volantera no pueden registrar ni leer salidas (`forbidden`); la
   encargada no puede en otra sucursal.
8. Si el Catálogo no tiene estrategias de volanteo, el diálogo dice «No hay estrategias de volanteo en el Catálogo
   (canal Volantes).» y no deja guardar.

### H2 · Volantera nueva (P1)

1. **Dado** que la encargada acaba de crear una volantera, **cuando** ve sus credenciales, **entonces** tiene el botón
   «Registrar su salida de hoy», que abre H1 con esa volantera.

### H3 · Resumen (P1)

1. **Dado** salidas registradas, **cuando** abre Mi equipo, **entonces** ve «Resumen» con pestañas «Hoy», «Semana» y
   «Mes» (entra en «Hoy») y cinco cifras: **Salidas**, **Horas**, **Pagado**, **Captados**, **Por captado**.
2. Las cifras salen de `summarize` (RF-05): Horas como «4 h 30 min», Pagado «Bs 1.250,50», Por captado «Bs 5,17» o «—»;
   debajo, «N volanteras · X captados por hora» (sin horas: sin la parte por hora).
3. Sin salidas en el período: «Sin salidas registradas en este período.».

### H4 · Historial y correcciones (P2)

1. **Dado** una volantera, **cuando** elige «Ver salidas» en su menú, **entonces** ve sus salidas de los últimos 90
   días, de la más nueva a la más vieja (fecha, horario, duración, zona, estrategia, pago y captados) con sus totales.
2. Puede **Editar** o **Quitar** las salidas que `can_edit` permite; quitar pide «¿Quitar la salida del dd/mm?».
3. **Permisos**: la encargada no corrige ni quita salidas de días pasados (`day_closed`, mensaje del sistema «Este día
   ya cerró…»); el jefe de ventas, el gerente y Sistemas sí. La encargada no puede registrar con fecha pasada (el campo
   Fecha no lo ofrece); nadie con fecha futura.

## Requisitos

- **RF-01 · Tabla** `public.volunteer_outings`: `id uuid pk default gen_random_uuid()`, `branch_id smallint not null`
  (→ `branches`), `volunteer_id uuid not null` (→ `profiles`), `work_date date not null`, `start_time time not null`,
  `end_time time not null` (`check end_time > start_time`), `paid numeric(8,2) not null check (paid between 0 and
  9999.99)`, `zone text not null`, `subchannel_id smallint not null` (→ `org_subchannels`), `created_by`, `updated_by`
  (uuid), `created_at`, `updated_at` (timestamptz default now()). RLS activo sin políticas (solo por RPC); índice por
  `(branch_id, work_date)` y por `(volunteer_id, work_date)`. Columna `org_channels.volunteer_outings boolean not null
  default false`, en true para el canal cuyo nombre sin mayúsculas ni espacios es «volantes».
- **RF-02** · `public.volunteer_outing_save(p jsonb) returns uuid`. Claves: `id` (opcional: editar), `volunteer_id`,
  `work_date` (`YYYY-MM-DD`), `start_time` y `end_time` (`HH:MM`), `paid` (número), `zone`, `subchannel_id`. Valida en
  este orden y lanza (`P0001`):
  1. sin `is_manager()` o cuenta inactiva → `forbidden`;
  2. `id` que no existe → `not_found`;
  3. `volunteer_id` que no es un perfil `field_volunteer`, o distinto al de la salida que se edita → `invalid_input`
     (detalle `volunteer`);
  4. sucursal de la volantera (o de la salida que se edita) fuera del alcance (`scoped_branch`) → `forbidden`;
  5. `work_date` nula o futura (La Paz) → `invalid_input` (`work_date`);
  6. fecha distinta de hoy (la nueva, o la vieja si se edita) sin rol `sales_lead`, `general_manager` o `admin` →
     `day_closed`;
  7. horario nulo o fin ≤ inicio → `invalid_input` (`time`);
  8. pago nulo, negativo, mayor a 9999.99 o con más de 2 decimales → `invalid_input` (`paid`);
  9. zona (sin espacios sobrantes) de menos de 2 o más de 80 caracteres → `invalid_input` (`zone`);
  10. subcanal que no es de un canal con `volunteer_outings`, o inactivo (salvo que sea el que ya tenía) →
      `invalid_input` (`strategy`);
  11. cruce con otra salida de la misma volantera el mismo día (`start < otro.end and end > otro.start`) →
      `outing_overlap`.
  Guarda `branch_id` = sucursal de la volantera, `created_by`/`updated_by` = `auth.uid()`, `updated_at = now()` y una
  fila en `audit_log` (`old` y `new` como jsonb de la fila; `old` null al crear).
- **RF-03** · `public.volunteer_outing_delete(p_id uuid) returns void`: pasos 1, 2, 4 y 6 de RF-02 (con la fecha de la
  salida); borra y deja `audit_log` con `new` null.
- **RF-04** · `public.volunteer_outings(p_branch smallint, p_from date, p_to date) returns jsonb`: permiso como
  `team_members` (sin `is_manager()` → `forbidden`; `v_branch := scoped_branch(p_branch)`, nulo → `invalid_input`
  `branch_id`); rango nulo, al revés o de más de 366 días → `invalid_input` (`range`). Devuelve:
  ```json
  {
    "outings": [{ "id", "volunteer_id", "volunteer_name", "work_date", "start_time": "08:00", "end_time": "12:30",
                  "minutes": 270, "paid": 50, "zone", "subchannel_id", "subchannel_name", "captures": 3,
                  "can_edit": true, "updated_by_name" }],
    "strategies": [{ "id", "name" }],
    "zones": ["Plaza principal"],
    "can_edit_past": false
  }
  ```
  `outings` de la sucursal en el rango, ordenadas por `work_date` desc y `start_time` desc; `captures` según D7;
  `can_edit` según el paso 6 de RF-02. `strategies`: subcanales activos de canales activos con `volunteer_outings`,
  por `sort` y nombre. `zones`: zonas distintas de la sucursal de los últimos 180 días, de la más usada a la menos (a
  igual uso, por nombre), máximo 30. `can_edit_past`: el rol corrige días pasados.
- **RF-05 · Lógica pura** `src/features/team/outings.ts` (Vitest, `tests/unit/outings.test.ts`):
  `periodRange`, `outingMinutes`, `fmtDuration`, `fmtBs`, `parseBs`, `summarize`, `validateOuting`, `overlapping`,
  `overlapText`, `lastOuting`, `outingDayLabel`, `zoneSuggestions` (firmas y textos exactos en la prueba).
- **RF-06 · Errores**: `toAppError` reconoce `outing_overlap` con el mensaje «Se cruza con otra salida de esta volantera
  ese día.».
- **RF-07 · Pantalla** `/equipo`: bloque «Resumen» (H3) debajo del selector de sucursal; en cada tarjeta activa la línea
  de su última salida y el botón «Registrar salida»; en el menú «Ver salidas»; tras crear, «Registrar su salida de hoy».
  Diálogo «Registrar salida» (o «Editar salida») con Fecha, Inicio, Fin, Duración en vivo, «Pago (Bs)», «Zona» con
  sugerencias y «Estrategia» como chips (radiogroup). Todo sin internet queda deshabilitado, como el resto de la
  pantalla.

## Criterios de éxito

- Cada escenario tiene prueba de base (`supabase/tests/volunteer_outings_test.sql`), de lógica
  (`tests/unit/outings.test.ts`) o comprobación de QA en el navegador.
- La encargada registra una salida en menos de 30 segundos sin salir de Mi equipo.
- Ninguna prueba existente deja de pasar; a 360 px la pantalla no desborda.

## Fuera de alcance (después)

Salidas que pasan de medianoche; recibos o comprobantes; exportar a Excel; el resumen en el Reporte del día;
catálogo de zonas; vincular la salida con la tarea de la Planificación; que la volantera vea su propio horario.

## Por validar con ventas

- Que la «estrategia» de la volantera sea el subcanal de Volantes (D1) y que alcancen los subcanales actuales.
- Si el pago es siempre por salida o a veces por día o por semana (D4).

## Nota para Fer (producción)

- Migración `20261202000100_volunteer_outings.sql` (aditiva: tabla, columna y 3 funciones nuevas; no reemplaza nada).
- Después de aplicar, comprobar que el canal de volanteo quedó marcado:
  `select id, name from org_channels where volunteer_outings;` → debe salir «Volantes». Si en producción se llama
  distinto, marcarlo a mano con `update org_channels set volunteer_outings = true where id = …;`.
- Volver atrás: `drop function public.volunteer_outings(smallint, date, date); drop function
  public.volunteer_outing_delete(uuid); drop function public.volunteer_outing_save(jsonb); drop table
  public.volunteer_outings; alter table public.org_channels drop column volunteer_outings;`.
