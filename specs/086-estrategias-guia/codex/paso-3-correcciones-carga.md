# Spec 086 · Correcciones de la carga (D19)

Solo crea `supabase/migrations/20270102000300_strategy_guide_fixes.sql` y ajusta `specs/086-estrategias-guia/reversion-086.sql`. No toques nada más. Sin commit ni push.
Las migraciones 000100 y 000200 quedan como están.

La migración, con comentario en español, repetible y sin pisar cambios hechos en la pantalla:
1. `Tienda / Acomodo de tienda / Preparacion de formularios`: solo si `instructions` sigue siendo el texto de la carga («Dejar los productos limpios, …»), pone
   - `instructions`: «Imprimir y alistar los formularios para las ventas, las verificaciones en calle y las negociaciones del día. Preparar también los equipos que se llevan a negociación.»
   - `result_example`: «Formularios: listos. Equipos para negociación: listos.»
2. `Tienda / Seguimiento de contactos de la app / SEGUIMIENTO A LA WEB`: `uses_share_goal = false`, solo si `share_per_hour` y `share_fixed` son nulos.
Busca por nombres de estrategia, canal y subcanal, como la carga. Si alguna no existe, `raise notice`, no error. Si `revision` indica que alguien la editó, no hace falta más control que los de arriba.

La reversión devuelve `uses_share_goal = true` a «SEGUIMIENTO A LA WEB» si existe (los textos se van con las columnas), antes de borrar columnas y disparadores.
Entrega: resumen corto.
