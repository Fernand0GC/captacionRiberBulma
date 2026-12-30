# Spec 086 · Correcciones 2 (revisión independiente)

Lee D2, D6, D10, D13, **D17** y D18 en `specs/086-estrategias-guia/spec.md`. No toques pruebas, spec, `qa/` ni `.env*`. Sin commit ni push.
La migración `20270102000100_strategy_guide.sql` aún no está publicada: edítala. Conserva los permisos y la reversión.

1. **`org_copy_guide`** (3 pruebas «D17» en rojo en `supabase/tests/strategy_guide_086_test.sql`):
   - Meta manual mayor que la lista automática: sube la lista a la meta y el texto usa ese número. Con lista manual, todo sigue igual.
   - Si el catálogo vigente pide lista, meta o compartidas, la tarea la tiene nula, no está en «No corresponde» y la guía da un número: complétala y
     márcala automática. La lista completada se decide antes de calcular tope y texto.
2. **`AssignmentDialog.tsx` al editar**
   - Cambiar estrategia, canal o subcanal conserva lo manual (`draft.manual`) y recalcula solo lo automático con `applyGuide`. Sin subcanal o sin guía, lo
     automático se vacía y lo manual queda. Volver al subcanal original vuelve a sugerir. «Volver a lo sugerido» sigue tomando todo de la guía.
   - Los minutos para sugerir salen de `splitMinutes` con el subcanal actual más los de las otras tareas de `sameDay` con el mismo `batch_id` (no nulo) cuyo
     subcanal, canal y estrategia siguen activos. Úsalo al cambiar de subcanal y en «Volver a lo sugerido». Al crear no cambia nada.
3. **`src/ui/Dialog.tsx`**: React propaga `cancel` y `close` del diálogo hijo al padre. Ignora en ambos los eventos con `event.target !== event.currentTarget`.
4. **`StrategiesPage.tsx`**: el `main` no tiene margen y queda pegado al menú. Usa el contenedor de `OrganizationPage.tsx`
   (`mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6`), con `min-w-0`.
5. **`StrategyEditor.tsx`**: en historial y detalle, los decimales van con coma (7,5).

Agrega pruebas unitarias en `tests/unit` si extraes lógica pura. Comprueba: `npx vitest run` · `npx tsc -b` · `npx eslint src tests/unit`. La base la prueba Claude.
Entrega: resumen corto.
