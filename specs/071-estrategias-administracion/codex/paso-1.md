# Encargo para Codex · Spec 071: Estrategias para Administración

## Dónde trabajas
- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-071`, rama `feat/071-estrategias-administracion`.
- Antes de empezar, lee completos `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/071-estrategias-administracion/spec.md`.
  La spec manda.
- Modelos a seguir:
  - para la función de base: `supabase/migrations/20261210000300_strategy_day.sql`;
  - para los guardias actuales: `supabase/migrations/20261214000100_supervisor_branch_lead.sql`. Hoy `strategy_day` usa
    `is_branch_lead()`; replícalo así en las funciones nuevas.
  - para la pantalla: `src/features/dashboard/StrategyDayCard.tsx`, `SalesByChannelCard.tsx` y `DashboardPage.tsx`;
  - para el Excel: `src/features/monitoring/exportDaily.ts` y `xlsx.ts`.
- Lo que se reutiliza **sin modificarlo**:
  - `Period` y `periodRange` (`src/features/prospects/search.ts`);
  - `useBranchScope` (`src/features/auth/useBranchScope.ts`);
  - `Dialog` (`src/ui/Dialog.tsx`);
  - `newWorkbook` y `addSheet` (`src/features/monitoring/xlsx.ts`);
  - `laPazDate` (`src/lib/dates`);
  - `Card` (`src/features/dashboard/charts`);
  - `mediaText` y `unmappedText` (`officialSales.ts`).

## Pruebas que ya existen y hoy fallan
- `supabase/tests/strategy_report_test.sql` (27 pruebas): contrato exacto de `strategy_report`, `strategy_pending_tasks` y D1.
- `supabase/tests/strategy_day_test.sql`: se ajustó por D1 (3 pruebas hoy en rojo).
- `tests/unit/strategyReport071.test.ts`: la lógica pura y los textos de `src/features/dashboard/strategyReport.ts`.

Deben seguir pasando todas las demás pruebas de `tests/unit`, en especial `officialSales060.test.ts`.

## Qué construir
1. **Migración `supabase/migrations/20261220000100_strategy_report.sql`**. Ya está creada, solo con un comentario. Debe tener:
   - RF-7101: el `update` de D1, por nombre de estrategia, canal y medio. Si un nombre no existe, no falla.
   - RF-7102: `public.strategy_report(p_from date default null, p_to date default null, p_branch smallint default null) returns jsonb`.
   - RF-7103: `public.strategy_pending_tasks(p_from date, p_to date, p_branch smallint default null, p_channel smallint default null,
     p_shift public.shift default null) returns jsonb`.
   - Las dos funciones: `stable security definer set search_path = ''`, con `revoke` de `public` y `anon`, y `grant` a `authenticated`.
   - Errores con `raise exception 'forbidden'` o `'invalid_input'` (P0001).
   - Ojo con el orden del turno: en `daily_sales` el turno es `text`, así que ordenar alfabéticamente pone «afternoon» antes que
     «morning». Ordena con `case shift when 'morning' then 0 else 1 end`.
   - **No toques `strategy_day`.**
2. **Lógica pura** `src/features/dashboard/strategyReport.ts`: tipos `StrategyReport` y demás, `buildReport`, `tasksCell`, `goalCell`,
   `salesCell`, `pctText`, `rangeLabel`, `salesFooter`, `loadNotice` y `strategySheetRows`, exactamente como los usa la prueba.
   Las reglas están en RF-7104. Algunas aclaraciones:
   - La fila de canal en Total tiene `children: []` y `salesState: {status:'ok', pending:0}`. El estado de carga solo va en las subfilas.
   - En «Por turno», el estado de una subfila se calcula con los `loads` de ese turno en todas las sucursales del reporte. En
     «Por sucursal», con los `loads` de esa sucursal en los dos turnos. Cuentan solo los `loads` con `expected_days > 0`.
     `not_loaded` si todos tienen `loaded_days = 0`; `pending = Σ(expected_days − loaded_days)`.
   - «Por turno» abre siempre Mañana y Tarde. «Por sucursal» abre solo las sucursales con filas de ese canal, en el orden de `branches`.
   - Subtotal y total general: se suman solo los canales visibles. «Con estrategia» = `withChannel − Σ unmapped`;
     «sin medio» = `salesTotal − withChannel`.
   - `strategySheetRows(data)` usa el detalle por turno internamente. Las ventas de un turno son el número, o `'sin cargar'` si
     está `not_loaded`. Lleva una fila «Total CALLE» por estrategia, con `media: ''`.
3. **Datos** en `src/features/dashboard/api.ts`, con el mismo estilo que `useStrategyDay` (no lo borres):
   - `useStrategyReport(from, to, branch?)`;
   - `useStrategyPending({from, to, branch, channel, shift}, enabled)`.
4. **Excel** `src/features/dashboard/exportStrategies.ts` (RF-7106, H8): cuatro hojas, con exceljs cargado bajo demanda como en
   `exportDaily.ts`. La hoja «Tareas no hechas» llama a `strategy_pending_tasks` sin canal. Si `total > 500`, agrega al final la fila
   «Se muestran 500 de N».
5. **Pantalla** `src/features/dashboard/StrategyDayCard.tsx`, con el mismo nombre de componente y en el mismo lugar del Panel.
   `DashboardPage` le pasa además `canPick`. La tarjeta recibe `branch` y usa `useBranchScope` por dentro. Criterios que QA prueba en
   el navegador:
   1. El título es «Estrategias». El subtítulo es «Qué se hizo según la Planificación y cuántas ventas cargadas trajo el medio de
      cada estrategia · » más `rangeLabel`.
   2. Si `scope.canPick`: un `select` con `aria-label="Sucursal de las estrategias"`. Si `scope.salesAll`, tiene la opción
      `scope.allLabel`; además, las opciones de `scope.options`. Arranca con la sucursal del Panel. La sigue mientras la persona no
      la cambie en la tarjeta; después manda la de la tarjeta (D6). Cambiarla **no** cambia el selector del Panel ni las demás
      tarjetas.
   3. Grupo `aria-label="Período de las estrategias"` con los botones «Hoy», «Ayer», «7 días», «Este mes» y «Rango», cada uno con
      `aria-pressed`. Con Rango aparecen dos `input type=date` con `aria-label` «Desde de las estrategias» y «Hasta de las
      estrategias»; Hasta lleva `max` = hoy. Se usan `periodRange` y los valores `Period`.
   4. Grupo `aria-label="Detalle de las estrategias"` con «Total», «Por turno» y «Por sucursal». «Por sucursal» solo aparece cuando
      la tarjeta está en «Todas…» (sin sucursal) y el reporte tiene más de una sucursal. Si deja de aplicar, se vuelve a «Total».
   5. El botón «Excel» descarga `estrategias-<from>_<to>.xlsx`.
   6. Una tabla por estrategia, con el encabezado en mayúsculas. Columnas: Canal · Tareas · Captados · Meta · Ventas · Conversión ·
      Medio que suma (esta última oculta debajo de `lg`).
      - Celdas con `tasksCell`, `goalCell`, `salesCell` y `pctText`.
      - Las subfilas van con sangría y en texto más suave.
      - Al final de cada estrategia, la fila «Total CALLE» en negrita.
      - Después de las tablas, la fila «Total general».
   7. Si la celda de Tareas tiene `done < tasks`, es un `button` con `aria-label` «Ver tareas no hechas de <Canal>», más
      « · Mañana», « · Tarde» o « · <Sucursal>» si es una subfila. Abre un `Dialog` con el título «Tareas no hechas · <Canal>», más el
      sufijo si lo hay. Muestra una tabla con las columnas de H7: Fecha solo si `from !== to`; Turno como «Mañana» o «Tarde»; Horario
      «HH:MM–HH:MM» o «—». Mientras carga dice «Cargando…». Si hay más de 500, dice «Se muestran 500 de N». Las subfilas filtran por
      turno o por sucursal: `branch` de la subfila, o el de la tarjeta.
   8. Pie, en este orden:
      - la fila gris de apoyo de la 061 (`supportText` y «N tareas»);
      - `salesFooter`;
      - `unmappedText` con los `unmapped` agregados;
      - `loadNotice`, en color de aviso;
      - la nota de atribución de la 061.
   9. Vacío: «No hay tareas planificadas ni ventas cargadas en este período.» Error: «No se pudo cargar las estrategias.»
   10. A 360 px no desborda la página: la tabla se desplaza dentro de la tarjeta y los controles bajan de línea. El modo noche debe
       ser legible; usa las mismas clases que la tarjeta actual.

## Límites
- No modifiques pruebas ni migraciones anteriores.
- No toques `strategy_day`, `config.toml`, `vite.config.ts` ni `.env*`.
- Sin dependencias nuevas.
- Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar
No tienes Docker: QA corre la base y el navegador.
```sh
npx vitest run
npx tsc -b --noEmit || npx tsc --noEmit -p tsconfig.app.json
npx eslint src tests
```
Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar
Un resumen corto con:
- los archivos cambiados;
- la salida de los comandos;
- dónde se resuelve cada criterio;
- las decisiones propias.
