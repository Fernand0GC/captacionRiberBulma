# Encargo · Spec 085, paso 1
Lee `specs/085-nombres-santa-cruz/spec.md`. Crea UN solo archivo: `supabase/migrations/20261231000200_rename_santa_cruz_branches.sql`.
- Bloque `do` breve, con comentario del porqué y cómo deshacer (estilo de `20261231000100_branches_cabana_cinema.sql`).
- Por cada par: la fila con ese id Y code debe existir con el nombre «antes» o «ahora»; si no, `raise exception`. Valida ambas antes de actualizar.
- Actualiza solo `name`, solo si aún es el de «antes».
- No toques otros archivos, no hagas commit, no uses Docker ni la red.
