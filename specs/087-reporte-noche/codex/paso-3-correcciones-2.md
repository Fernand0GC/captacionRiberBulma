# Correcciones 2 · Spec 087, pasos 2 a 4 (revisión independiente)

Mismo worktree y límites. **No cambies pruebas**: `night_087_test.sql` y `riber087.test.ts` ya traen lo esperado y están en rojo. Edita `20270104000100_night_report.sql` en su lugar: no está publicada.
No toques `20270103*`.

1. **`night_comparison.ready`**: el mes de `p_day` está listo si su `riber_months.read_at` (fecha de La Paz) es de `p_day` o posterior; julio y noviembre, cuando no son el mes de `p_day`, solo si se leyeron
   después de terminar. Hoy un mes leído hasta el 5 se compara como completo, y enero de 2027 desaparecería en febrero.
2. **`syncAll`, kárdex**: `kardex(day)` y un `saveKardex` por día para hoy y los dos anteriores, para no perder cierres posteriores a las 23:55. Uno que falla no afecta a los otros; `kardex: true` solo si todos salieron bien.
   Ajusta `riber-sync/index.ts`.
3. **`readKardex`**: con cero filas para todas las sucursales, confirma con una consulta mínima (`select=branch_id`, `limit=1`, sin filtro de fecha) que la llave ve algo. Si no ve nada, es una falla, no «Falta».
4. **Plazo**: `syncAll` recibe `budgetMs` (100000 por defecto) para toda la vuelta. Al vencer no lanza más consultas y guarda `ok:false` o `unreadable` en lo pendiente sin esperar la cola; una respuesta tardía no se guarda.
   Los guardados de falla también tienen que terminar aunque las seis plazas estén colgadas.
5. **`kardex_daily.failed_at`**: la falla posterior a una lectura buena conserva lo leído y anota la hora; una lectura buena la borra. `night_kardex` la devuelve. En `KardexView`, columna «Leído» en «Cierre»:
   hora de lectura (con fecha si no es del día del reporte) y, si falló después, «No se pudo actualizar a las HH:MM».
6. **En cobros**: `held_units_get` devuelve `in_report`; si es falso, `HeldUnits` no se muestra. `held_units_save` responde `invalid_input` con detalle `branch`.
7. **Secreto propio**: `riber-sync` usa `RIBER_SYNC_SECRET`, no `CRON_SECRET`, que ya usa `daily-alerts`. La cabecera sigue siendo `x-cron-secret`.

Corre Vitest, `tsc -b`, ESLint y `vite build`. Resumen corto.
