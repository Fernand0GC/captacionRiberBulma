# Corrección 3 · Spec 088 (solo texto)
En `src/features/kardex/KardexPage.tsx`, el aviso de D15 sale también cuando la persona corrige a mano un inicial, y ahí «Cambió el saldo anterior» no es cierto. Texto nuevo, que sirve en los dos casos:
«En 1 equipo el inicial no coincide con el saldo anterior.» / «En N equipos el inicial no coincide con el saldo anterior.» El botón queda igual. Nada más. Corre `npx tsc -b` y `npx eslint src`.
