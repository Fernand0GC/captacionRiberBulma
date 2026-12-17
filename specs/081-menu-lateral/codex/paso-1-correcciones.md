# Correcciones · Spec 081 paso 1

QA en el navegador (`specs/081-menu-lateral/qa/qa-navegador.mjs`, app en :5181, Supabase local en 127.0.0.1:56321 —no
54321—): 37/44; las fallas de C2/C6 eran de la prueba y ya están corregidas. Queda una real:

1. **C1 · la rueda «se escapa» a la página.** Gerente o Sistemas en `/panel` a 1366×768: al girar la rueda sobre el
   menú, cuando la lista llega al final el desplazamiento sigue en la página principal (`window.scrollY > 0`).
   Arreglo esperado: la lista del menú de escritorio (`.sidebar-scroll` / el contenedor con `overflow-y-auto`) con
   `overscroll-behavior: contain` (en Tailwind `overscroll-contain`). Aplícalo también al panel ☰ del celular.
2. **Tipos de `navGroupsFor`:** quita la sobrecarga `acting: true → [NavGroup, ...NavGroup[]]`; deja una sola firma
   que devuelve `NavGroup[]`. La prueba `tests/unit/nav_groups_081.test.ts` ya no depende de eso (usa `g[0]?.`).

Nada más cambia. Al final corre Vitest, typecheck y lint y agrega el resultado al final de `paso-1-log.md`.
