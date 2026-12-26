# Encargo · Spec 084, paso 1
Lee `specs/084-sucursales-cabana-cinema/spec.md`. Crea UN solo archivo:
`supabase/migrations/20261231000100_branches_cabana_cinema.sql`.
- Sigue el patrón de `supabase/migrations/20261124000500_branch_santa_cruz_contado.sql` (bloque `do`, comentario con el porqué y cómo deshacer).
- Inserta (13,'CABANARB','CABAÑA RB') y (14,'RIBERCINEMA','RIBER CINEMA').
- Antes de insertar, lanza excepción si el id 13/14 lo usa otro code, o si uno de esos codes existe con otro id. Todo o nada.
- Idempotente: con las dos ya creadas no hace nada (no pisa name ni active).
- No toques ningún otro archivo, no hagas commit, no uses Docker ni la red.
