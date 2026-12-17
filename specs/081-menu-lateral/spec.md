# Spec 081 · Menú lateral con desplazamiento y grupos

Pedido del usuario (2026-12-17): «el panel izquierdo no escrolea y hay unas funciones que están quedando escondidas».
Opción elegida: solo la lista se desplaza + grupos por sección.

## Problema

En escritorio la barra lateral (`aside` en `src/app/AppShell.tsx`) mide `h-dvh` y no se desplaza. Gerencia y
Sistemas tienen 14–16 opciones (≥44 px cada una, unos 940 px en total); en laptops de 650–800 px quedan
escondidas Mis contactos, Registrar, Permisos y Reglas.

## Decisiones (aprobadas)

- D1. Solo la lista de opciones se desplaza; logo y campanita fijos arriba, tarjeta de usuario («Salir») fija abajo.
- D2. El menú de gestión (roles `BRANCH_LEAD_ROLES`) se agrupa con títulos:
  | Grupo | Opciones (en este orden) |
  |---|---|
  | Día a día | Panel, Captaciones, Mis contactos, Registrar |
  | Planificación | Planificación, Calendario, Metas, Rendimiento |
  | Clientes y equipo | Repartir, Mi equipo, Referidos, Verificar compartidas |
  | Administración | Permisos, Reglas, Usuarios, Catálogo |
- D3. El menú de campo (auxiliar, volantera, Cobros) queda igual, sin títulos.
- D4. El panel ☰ del celular usa los mismos grupos.
- D5. Sin cambios de acceso: cada persona ve exactamente las mismas opciones que hoy. Sin cambios en la base.

## Criterios de aceptación

- C1. Gerente a 1366×768: con la rueda llega hasta la última opción; logo y campanita arriba y la tarjeta con «Salir»
  siempre visibles.
- C2. Menú de gestión con los 4 títulos; un grupo sin opciones para esa persona no muestra título.
- C3. Mismas opciones que hoy por rol y permiso (Jessica con «Reglas», encargada con «Referidos», etc.); auxiliar,
  volantera y Cobros sin títulos.
- C4. Al abrir directo una página de abajo (p. ej. `/reglas`), el menú se desplaza solo para mostrarla marcada.
- C5. Sin perfil cargado no aparecen títulos sueltos; «Actuar como» muestra el menú de la persona actuada.
- C6. Celular: ☰ con los mismos grupos, se desplaza como hoy, sin desborde a 360 px.

## Pruebas

- `tests/unit/nav_groups_081.test.ts`: caracterización por rol (C3) + grupos (C2, C5).
- `specs/081-menu-lateral/qa/qa-navegador.mjs`: C1, C4, C6 en el navegador.
