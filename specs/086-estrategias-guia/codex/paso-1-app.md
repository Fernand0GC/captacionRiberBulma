# Encargo para Codex · Spec 086, paso 1: lógica y pantallas

## Dónde trabajas
- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-086`, rama `feat/086-estrategias-guia`.
- Lee `specs/086-estrategias-guia/spec.md` completa (manda) y `tests/unit/strategyGuide086.test.ts`.
- Solo tocas `src/`. Otro proceso escribe a la vez `supabase/`: no lo toques. Los contratos de base están en RF-8601 a 8614.
- Modelos: `src/features/organization/*`; tabla con filtros por columna: busca la de freelancers en `src/features/referrals` (spec 073);
  permisos y rutas: `src/app/router.tsx`, `src/app/nav.tsx`; errores: `src/lib/errors.ts`; Excel: `exportOrganization.ts`.

## Prueba que hoy falla
- `tests/unit/strategyGuide086.test.ts`: firmas y resultados exactos de `strategyGuide.ts` y `copyDayMessage`. Los casos de cálculo se leen
  de la prueba SQL. Multiplica antes de dividir (`tasa * minutos / 60`) y usa epsilon 1e-9 al redondear.
Deben seguir pasando las 1071 actuales.

## Qué construir
1. **`strategyGuide.ts`**: lógica pura. **`copyDay.ts`**: `paused` y `paused_names` opcionales.
2. **`api.ts`**: campos nuevos **opcionales** al leer (la app puede salir antes que la base), `auto_fields`, `items[].notes`, guardar e historial.
3. **Pantalla `/estrategias`** (`StrategiesPage.tsx` y las piezas que hagan falta, carga diferida). Menú «Estrategias» en el grupo Planificación, justo
   después de «Planificación». La ven admin, gerente, jefe de ventas, encargada y supervisor; editan los tres primeros (D1, D15).
   - Tabla: Nombre, Dónde, Canal, Cuándo toca, Meta («15 en lista y 6 efectivas por hora», «10 por tarea», «Sin número»), Estado, Último cambio.
     Filtro por columna, orden y buscador por nombre o texto, en la URL. En 360 px, tarjetas. Contador de resultados y vacío con mensaje.
   - Estados: «Activa», «Pausada», y «Sin guía» si no tiene indicaciones. Dónde usa el nombre de `org_strategies`.
   - Editor en `Dialog`: Nombre, Canal (solo canales activos existentes; bloqueado al editar, con la nota «Para usarla en otro canal, duplícala.»),
     Cuándo toca, Qué se mide (Contactos / Lista de llamadas / Sin número) más casilla «Pide compartidas», por hora o fija, Cómo se realiza con
     contador 300 y la ayuda «Escribe [lista] donde deba ir el número de clientes.» solo con lista, Ejemplo de resultado, «Lugar obligatorio» solo si
     el nivel superior usa lugar, Activa. Números con coma o punto decimal. Vista previa: «De 10:00 a 12:00: lista 30, efectivas 12».
   - Botones: Guardar, Duplicar (nombre + « (copia)»), Historial. No hay eliminar. Los errores de RF-8604 se muestran con los textos de H1.7 y H1.8 y no
     cierran el diálogo ni pierden lo escrito. Con cambios sin guardar, cerrar pide confirmación.
   - Historial: quién, cuándo (hora de Bolivia), campos con antes → después en español, y «Usar esta versión» (H2.2).
   - Excel de lo filtrado. Encargada y supervisor ven el detalle completo en solo lectura, sin botones de edición ni historial.
4. **`AssignmentDialog`** (H3, D2, D3, D6, D7): cada subcanal marcado muestra sus metas y su propio cuadro de indicaciones. Lo sugerido lleva borde y
   fondo dorados y el texto «Sugerido»; «Volver a lo sugerido» aparece si hay algo manual. El tiempo se recalcula al cambiar horas, turno o subcanales
   marcados. Quien desmarca y vuelve a marcar empieza de lo sugerido. «No corresponde» no cuenta como automático y sobrevive a los cambios de hora.
   Un campo borrado a mano queda vacío. Sin subcanales (canal sin ellos) queda el cuadro único de hoy, obligatorio al crear.
   **Editar**: no recalcula al abrir ni al cambiar la hora; al cambiar de subcanal toma lo sugerido del nuevo; un campo que se edita sale de
   `auto_fields`; «Volver a lo sugerido» disponible; si faltan indicaciones o lugar solo avisa, no bloquea.
   Manda `auto_fields` siempre. Quita «(opcional)» donde ahora es obligatorio. Todo lo demás del diálogo sigue igual.
5. **`ResultDialog`**: «Ejemplo: …» bajo las indicaciones, si la guía lo tiene.
6. **Copiar día**: aviso con pausadas y, si se copió algo, ventana «Revisa la lista y el lugar» con las tareas del día destino que llevan lista o
   lugar (persona, horario, subcanal, lista, lugar) y «Editar» en cada una. Se cierra con «Listo».

## Límites
- Sin dependencias nuevas, sin `any`, async/await, componentes de `src/ui`. Accesible: etiquetas, foco, `role=alert`, botones de 44 px.
- No cambies pruebas existentes; si una falla por un contrato que la spec cambia, dilo en el resumen. Puedes agregar pruebas nuevas en `tests/unit`.
- Sin commit ni push. Sin `.env*`.

## Cómo comprobar
`npx vitest run` · `npx tsc -b` · `npx eslint src tests/unit`

## Qué entregar
Resumen corto: archivos, salida de los comandos, dónde se resuelve cada criterio, decisiones propias.
