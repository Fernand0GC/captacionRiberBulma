# Especificación: Registro · Canal «Freelance o personal»

**Rama**: `feat/058-freelance-o-personal` (worktree `RB-union/worktrees/captacion-058`, sale de `origin/main` 211e3dc) ·
**Creada**: 2026-12-09 · **Estado**: Implementada en local (2026-12-09), sin push. Evidencia: Vitest 812/812
(`broughtBy058.test.ts` nueva); pgTAP `freelance_or_staff_058_test.sql` 9/9 y las relacionadas (`channel_groups`,
`freelance_sale`, `referrer_on_capture`, `freelancers_assignment`, `submit_capture`) 103/103; los 8 archivos que fallan en
la batería completa fallan igual sin esta spec (datos locales); `tsc`, lint y build OK; QA en navegador 46/46 (360 px,
supervisor de Verdolago y gerente). Pendiente: correr `tests/e2e/capture-freelance.spec.ts` (el Playwright del proyecto pide
otra versión de Chromium) y validar con ventas.

**Origen**: reclamo de María Fernanda López (supervisora, Guayaramerín, 09/12): «no me deja ver todos mis freelancers».
Diagnóstico en producción (solo lectura, `RB-union/diagnostico-freelancers-captacion.sql`): Guayaramerín tiene 1 referidor
`freelance` y 6 `staff`, cargados por Isabel Vega el 08/12 con el tipo que la pantalla propone por defecto (`staff`). La
lista del registro solo muestra `freelance`. Ventas pidió ver también al personal «porque trae clientes»: en producción,
10 clientes llegaron por freelancers y 9 por personal (solo 21 de 3.665 registros tienen referidor). Boceto aprobado por
gerencia: https://claude.ai/artifact/89Pwx4U9wRVPYprBBtP3sa. Cambia la 033 (registro Freelance) y la 038 (lista de
selección única); no toca la 035/036 (freelancers de la Planificación).

## Qué resuelve

Quien registra una venta traída por alguien (un freelancer o un empleado) la encuentra en una sola lista, elige con un
toque a las personas que más usa y, si es nueva, la agrega diciendo siempre de qué tipo es. Gerencia ve por separado lo
que trajo cada tipo.

## Cómo encaja en el sistema

- **Se reutiliza**: `submit_capture` con `sold`, `referrer_id` y `referrer_new` (ya acepta `kind` `freelance` y `staff`;
  la base no se toca salvo el nombre del canal); catálogo `referrers` en caché (`useCatalogs`); `mergeOptions`,
  `readRemembered`/`nextRemembered`/`saveRemembered`, `referrerKey`, `cleanName`, `validName`, `NAME_MAX` de
  `referrerPick.ts`; `Dialog` de `src/ui/Dialog.tsx`; `ProductPicker` tal cual; `KIND_LABEL` y `groupByKind` de
  `src/features/referrals/logic.ts` (el reporte de Referidos ya separa por tipo).
- **Se agrega**: lógica pura `src/features/capture/broughtBy.ts`; componente `BroughtByPicker.tsx` (reemplaza a
  `FreelancerPicker.tsx` en el registro); ayuda del celular `phoneHint` en `src/lib/phone.ts`; migración
  `20261209000100_freelance_or_staff_channel.sql` (solo renombra el canal).
- **No se toca**: la Planificación (`AssignmentDialog`, `org_channels` «Freelancers», `useOrgFreelancers`,
  `freelancerView`): ahí siguen solo los freelancers. «Es referido» de los demás canales sigue con `ReferrerPicker`.
  Las funciones de reportes (`list_prospects`, `daily_report`, Panel, Metas) no cambian.

## Decisiones

- **D1 · Un solo canal, renombrado.** `channels.name` 'Freelance' → 'Freelance o personal' (mismo id, mismo grupo,
  mismo orden, mismo mapeo a «Freelancers» en `channel_org_map`). `isFreelanceChannel` reconoce también el nombre nuevo.
  Motivo: una sola puerta para registrar ventas por referido; el historial queda en el mismo canal.
- **D2 · La separación se ve por tipo, no por canal** (decisión de gerencia, 09/12). Reporte de Referidos (ya separa) +
  etiqueta del tipo junto a «Referido por» en Captaciones. Panel, Metas y chips de canal siguen contando el canal entero.
- **D3 · «Compañero de trabajo» pasa a «Personal»** en toda la app (decisión de gerencia, 09/12).
- **D4 · Lista = referidores activos de la sucursal de registro con `kind` `freelance` o `staff`**, más los recién
  escritos en este celular de esos dos tipos. Cliente, Canal y Otro no entran (siguen por «Es referido»).
- **D5 · Atajos: las 3 últimas personas elegidas** por este usuario en esta sucursal, guardadas en el navegador
  (`captacion.<userId>.recentBroughtBy`, hasta 10 por sucursal, la más reciente primero). Solo se muestran las que siguen
  en la lista.
- **D6 · Un solo panel con dos pasos; nunca un diálogo encima de otro.** «Ver todas» abre un `Dialog` con la lista; «Agregar
  nueva persona» cambia el contenido del mismo `Dialog` (paso 2) con «←» para volver.
- **D7 · Tipo obligatorio y sin valor por defecto** al agregar una persona, tanto en el registro como en Referidos →
  Referidores → Nuevo. Es la causa raíz del reclamo.
- **D8 · Parecidos antes de crear.** Mientras se escribe el nombre nuevo se muestran hasta 3 personas de la lista cuyo
  nombre comparte una palabra de 3 o más letras (sin tildes ni mayúsculas); tocar una la elige y cierra el panel. Si el
  nombre ya existe exacto, no se crea: se ofrece elegir la existente.
- **D9 · Rediseño del formulario** (todos los canales): canal en un bloque con «Cambiar» (se quita el subtítulo repetido),
  celular con «+591» delante y ayuda en vivo, botón Guardar fijo abajo. Con «Freelance o personal», «¿Quién trajo al
  cliente?» va primero y el botón dice «Guardar venta».
- **D10 · El producto elegido sigue como hoy** (tarjeta con «Cambiar», spec 038): ya resuelve lo del boceto.

## Vocabulario

- **Persona que trajo al cliente**: un referidor `freelance` (Freelance) o `staff` (Personal) de la sucursal.

## Historias

### H1 · Ver freelancers y personal en el registro (P1)

1. **Dado** Guayaramerín con 1 freelancer y 6 de personal activos, **cuando** María Fernanda abre «Nueva captación» con el
   canal «Freelance o personal» y toca «Ver todas (7 en Guayaramerín)», **entonces** el panel «¿Quién trajo al cliente?»
   lista las 7, en orden alfabético, cada una con su etiqueta «Freelance» o «Personal».
2. **Dado** el panel abierto, **cuando** toca el filtro «Personal · 6», **entonces** solo ve las 6 de personal; «Todos · 7»
   las vuelve a mostrar. Los números de los filtros no cambian al buscar.
3. **Dado** el panel abierto, **cuando** escribe «sori», **entonces** ve solo las que contienen esas letras (sin tildes ni
   mayúsculas) y, si no hay ninguna, «Nadie coincide con «sori».».
4. **Dado** un referidor `client` u `other` o uno de otra sucursal, **entonces** no aparece en esta lista.
5. **Dado** el panel abierto, **cuando** toca una persona, **entonces** el panel se cierra y el formulario muestra la
   persona elegida con su tipo («Personal · ANA SORIA»).

### H2 · Atajos de las últimas usadas (P1)

1. **Dado** que guardó ventas con DALIA, ANA y DON DIKY (en ese orden), **cuando** abre otra «Nueva captación», **entonces**
   ve tres botones arriba: DON DIKY, ANA SORIA, DALIA NOE SORIA, y tocar uno lo elige sin abrir el panel.
2. **Dado** que nunca guardó una venta en esta sucursal, **entonces** no hay atajos y solo se ve «Ver todas (N en …)».
3. **Dado** una persona elegida desde el panel que no está entre los atajos, **entonces** se ve marcada en el formulario
   igual (como primer botón marcado).

### H3 · Agregar una persona nueva con su tipo (P1)

1. **Dado** el panel, **cuando** toca «Agregar nueva persona», **entonces** el mismo panel muestra «Nueva persona» con
   Nombre, «¿Es alguna de estas personas?» (si hay parecidos) y Tipo (Freelance / Personal) **sin ninguno marcado**; no se
   abre otro diálogo.
2. **Dado** el nombre «Juan Soria» y ANA SORIA en la lista, **entonces** aparece ANA SORIA como parecida; tocarla la elige y
   cierra el panel.
3. **Dado** un nombre válido sin tipo, **entonces** «Agregar y elegir» está deshabilitado; con el tipo elegido queda elegido
   en el formulario como «Personal · Juan Pérez · nuevo».
4. **Dado** el nombre exacto de alguien de la lista (sin importar tildes ni mayúsculas), **entonces** no se puede crear y
   se ofrece «Ya está en la lista: elegir a X».
5. **Dado** «←», **entonces** vuelve a la lista sin perder lo buscado.
6. Al guardar la venta sin señal, la persona nueva viaja como `referrer_new` con su tipo y se recuerda en el celular como hoy.

### H4 · Guardar la venta (P1)

1. **Dado** el canal «Freelance o personal», **cuando** guarda sin persona elegida, **entonces** ve «Elige quién trajo al
   cliente.» y no se guarda; sin producto ve «Elige el producto que compró.» (como hoy).
2. **Dado** una persona de Personal y un producto, **cuando** guarda, **entonces** la captación entra como venta (igual que
   con un freelancer) y la persona pasa a ser la primera de los atajos.
3. **Dado** cualquier otro canal, **entonces** el formulario sigue completo, con «Es referido» y el botón «Guardar».

### H5 · Formulario más claro (P2)

1. El canal se ve una sola vez, en un bloque «Canal · <nombre>» con el botón «Cambiar» (que abre el selector de canal
   de hoy); el subtítulo de la página ya no repite el canal.
2. El celular muestra «+591» delante. Después de salir del campo una vez, la ayuda se actualiza en vivo: «Falta 1 dígito:
   son 8», «Faltan 3 dígitos: son 8», «Sobran 2 dígitos: son 8», «Un celular empieza con 6 o 7.»; desaparece cuando el
   número es válido. Guardar sigue validando como hoy.
3. El botón Guardar queda fijo abajo de la pantalla (visible sin bajar) a 360 px de ancho.

### H6 · Tipo obligatorio en Referidos (P1)

1. **Dado** Referidos → Referidores → Nuevo, **entonces** el campo Tipo empieza vacío («Elige el tipo») y no se puede
   guardar sin elegirlo («Elige el tipo.»).
2. El tipo `staff` se lee «Personal» en todos los lugares (registro, Referidos, filtros).

### H7 · Etiqueta del tipo en Captaciones (P2)

1. **Dado** una captación con referidor, **entonces** en Captaciones (tabla y tarjeta) se ve «ANA SORIA · Personal» o
   «DALIA NOE SORIA · Freelance» (el tipo de cualquier referidor, también inactivo o unido).

## Requisitos

- **RF-01**: Migración `20261209000100_freelance_or_staff_channel.sql`: `update public.channels set name = 'Freelance o
  personal' where name = 'Freelance'`. Idempotente (no falla si ya está renombrado). Sin cambios de funciones.
- **RF-02**: `isFreelanceChannel(name)` acepta también «Freelance o personal» (con las mismas reglas de mayúsculas, tildes y
  espacios); sigue aceptando «Freelance» y «Freelancers».
- **RF-03**: `NEW_KIND_LABEL.staff = 'Personal'`.
- **RF-04** (`src/features/capture/broughtBy.ts`, lógica pura, sin React):
  - `export type BroughtByKind = 'freelance' | 'staff'`, `export type BroughtByFilter = 'all' | BroughtByKind`.
  - `isBroughtByKind(kind: string): kind is BroughtByKind`.
  - `broughtByList(options: ReferrerOption[], filter: BroughtByFilter, query: string): { items: ReferrerOption[];
    counts: { all: number; freelance: number; staff: number }; emptyText: string | null }` — solo `freelance` y `staff`;
    `counts` sobre la lista sin filtro ni búsqueda; `items` filtrados por tipo y por búsqueda (todas las palabras, por
    `referrerKey`), ordenados A–Z en español; `emptyText` = `Nadie coincide con «<query recortada>».` solo si hay búsqueda
    y ningún resultado.
  - `export type RecentBroughtBy = { name: string; kind: BroughtByKind; branch_id: number }`.
  - `pushRecent(list: RecentBroughtBy[], added: RecentBroughtBy): RecentBroughtBy[]` — lo pone primero, quita repetidos
    por sucursal + `referrerKey(name)`, guarda hasta 10 por sucursal (no toca las de otras sucursales).
  - `recentOptions(list: RecentBroughtBy[], options: ReferrerOption[], branchId: number | null, max = 3):
    ReferrerOption[]` — de la sucursal, en orden, solo las que están en `options` con tipo `freelance` o `staff` (por `referrerKey`), sin repetir, hasta
    `max`; devuelve la opción de `options` (con su id).
  - `similarPeople(options: ReferrerOption[], name: string, max = 3): ReferrerOption[]` — solo `freelance` y `staff`; sin la coincidencia exacta;
    comparten al menos una palabra de 3+ letras con el nombre (por `referrerKey`); A–Z; hasta `max`.
  - `readRecent(userId: string): RecentBroughtBy[]`, `saveRecent(userId: string, list: RecentBroughtBy[]): void` — clave
    `captacion.<userId>.recentBroughtBy`; si falla el almacenamiento, lista vacía / no hace nada.
- **RF-05**: `phoneHint(raw: string): string | null` en `src/lib/phone.ts` — sobre `normalizePhone(raw)`: vacío o válido
  (`isValidPhone`) → `null`; empieza con 5, 6 o 7: menos de 8 → `Falta 1 dígito: son 8` / `Faltan N dígitos: son 8`,
  más de 8 → `Sobra 1 dígito: son 8` / `Sobran N dígitos: son 8`; empieza con 2, 3 o 4 (fijo): menos de 7 →
  `Faltan N dígitos: son 7 u 8` (`Falta 1 dígito…` en singular), más de 8 → como arriba; otro inicio →
  `Un celular empieza con 6 o 7.`
- **RF-06**: `BroughtByPicker` en el registro con canal «Freelance o personal» (reemplaza a `FreelancerPicker`):
  - grupo con nombre accesible «¿Quién trajo al cliente?» (`role="radiogroup"`, `aria-required`, error con
    `role="alert"`); atajos como `role="radio"` con su nombre; botón «Ver todas (N en <sucursal>)»; debajo de lo elegido,
    «<Tipo> · <Nombre>» (y «· nuevo» si aún no está en el servidor);
  - panel = `Dialog` con título «¿Quién trajo al cliente?»: buscador «Buscar por nombre», filtros `role="radio"`
    «Todos · N», «Freelancers · N», «Personal · N», lista de radios con etiqueta de tipo, botón «Agregar nueva persona»;
  - paso 2 en el mismo `Dialog` con título «Nueva persona», botón «←» (`aria-label="Volver a la lista"`), campo «Nombre
    completo», parecidos, grupo «Tipo» con dos radios sin marcar, botón «Agregar y elegir»;
  - al elegir o agregar, el `Dialog` se cierra. Al guardar la captación se actualizan los atajos (`pushRecent`).
- **RF-07**: `CaptureForm`: con «Freelance o personal» el orden es Quién trajo al cliente → Nombre completo → Celular →
  Producto que compró; error «Elige quién trajo al cliente.»; botón «Guardar venta». Bloque de canal (H5.1), «+591» y
  `phoneHint` (H5.2), botón fijo abajo (H5.3) para todos los canales. `FreelancerPicker.tsx` se borra si queda sin uso.
- **RF-08**: `ReferrersSection` (alta): tipo inicial vacío, opción «Elige el tipo», guardar sin tipo → «Elige el tipo.».
- **RF-09**: Captaciones (`ProspectsPage`, tabla y tarjeta): «<referidor> · <KIND_LABEL>» usando el tipo del referidor
  (consulta de `referrers` `id, kind` sin filtrar por activo, en caché de TanStack Query). Sin tipo conocido, solo el nombre.

## Criterios de éxito

- Cada escenario tiene una prueba de base, una de lógica o una comprobación de QA en el navegador.
- María Fernanda ve a las 7 personas de Guayaramerín y elige la habitual con un toque.
- Ninguna prueba existente deja de pasar (salvo las que cambian por contrato, listadas abajo).

## Cambios de contrato en pruebas existentes

- `supabase/tests/channel_groups_test.sql` y `freelance_sale_test.sql`: el canal se llama «Freelance o personal».
- `tests/unit/freelance.test.ts`: suma el nombre nuevo. `tests/unit/referrerPick.test.ts`: la etiqueta de `staff` es «Personal».
- `tests/e2e/capture-freelance.spec.ts`: se reescribe para el selector nuevo (spec 058).

## Fuera de alcance (después)

- Separar Freelance y Personal en el Panel, Metas o chips de canal (D2).
- Incluir Cliente u Otro en la lista del registro.
- Corregir el tipo de los 6 referidores de Guayaramerín: lo hace la sucursal en Referidos (ya no bloquea: aparecen igual).

## Por validar con ventas

- Que «Freelance o personal» se entiende en el selector de canal.
- Que 3 atajos alcanzan.

## Nota para Fer

- **Migración**: `20261209000100_freelance_or_staff_channel.sql` (solo `update public.channels set name = …`). Va después de
  las de la 057. Verificar: `select name from public.channels where id = (select id from public.channels where name =
  'Freelance o personal')` devuelve una fila. Volver atrás: `update public.channels set name = 'Freelance' where name =
  'Freelance o personal'`.
- **Sin funciones SQL nuevas ni cambios de permisos.** Sin variables de entorno.
- **Archivos compartidos tocados**: `src/lib/phone.ts` (función nueva `phoneHint`, las demás iguales),
  `src/features/capture/referrerPick.ts` (etiqueta «Personal»), `src/features/prospects/api.ts` (hook `useReferrerKinds`).
  Se borró `src/features/capture/FreelancerPicker.tsx` (ya no se usa; la Planificación usa `freelancerView`).
- **Riesgo**: ninguno nuevo en la base. Los celulares con la versión anterior en caché siguen viendo el canal con su nombre
  nuevo y la lista de solo freelancers hasta que se actualice la app.
- **Datos de producción relacionados**: Guayaramerín tiene 6 referidores cargados como `staff`; con esta spec aparecen en la
  lista igual. Si alguno es freelancer, la sucursal lo corrige en Referidos → Referidores.
