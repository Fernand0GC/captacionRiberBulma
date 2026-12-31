# Continuidad · 089

**PARCIAL** (2026-12-31). Paso 1 en producción con el sí del usuario: `main` `049af78`, migración 20270107000100 registrada, precheck 5/5, poscheck 5/5, Vercel success; pasos 2 a 5 (v3) en pausa hasta que el usuario lo autorice.

- Hecho: último día del sistema actual ajustable por Gerencia y administradores; después de ese día, aviso y «sin dato» en reporte, comparativas y kárdex.
- Evidencia: `night_cutover_089_test.sql` 38/38, Vitest 1.246/1.246, tipos y lint 0, `qa/qa-corte.cjs` 13/13, `qa-noche` 51/51, `qa-kardex` 51/51, 114,41 KB de 170. Pase y reversión ensayados en copia: la reversión deja las funciones y permisos idénticos.
- Siguiente: cuando se sepa la fecha del corte, Gerencia la pone en «Reporte de la noche».
- La base local ya tiene aplicadas 20270106000100 y 20270107000100, y datos demo inventados.
