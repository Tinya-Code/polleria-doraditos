# Feature: Horario semanal comprimido en el footer

Objetivo: mostrar en el footer del menú la semana completa agrupada por horario
idéntico, en vez del horario de hoy solo, como componente reutilizable aplicado
tanto a este proyecto como al template base.
Repos: `polleria-doraditos` (branch `main`) y `menu-base` (branch `main`).
Estrategia de entrega: commits hechos tras validación humana — `menu-base`
`994a5dc`, `polleria-doraditos` `3606751`. Commits del modal (L8) pendientes de
validación. Runner de tests: `node:test` en `menu-base`; en este proyecto
solo `npm run build` + `scripts/smoke.mjs`.

## Specs

### S1 — Mostrar la semana, no solo hoy
Cita textual del usuario: "en el foter de la pagina del menu donde se maneja el
tema de mostrar el horario se tendria que mostrar en ves de solo el horario del
dia mostrarse el horario de todos los dias".

Aceptación: el footer ya no renderiza únicamente `Horario de Hoy`; lista los
días de la semana agrupados.

### S2 — Comprimido, no listado
Cita textual: "lo que pido no es un listado de todo el horario sino que un
comprimido".

Aceptación: días con el mismo horario comparten tarjeta; no hay 7 filas.

### S3 — Agrupar por igual horario
Cita textual: "habria que hacer un agrupador y mosrador de visibilidad osea
hacer un componente para poder mostrarlo de esa forma osea agrupar si todos los
dias se trabaja con el mismo horario poner asi".

Aceptación: existe una función pura agrupadora y un componente que la consume.

### S4 — Día no laborado
Cita textual: "si el vienes no se trabaja ponerlo asi".

Aceptación: un día con `isOpen: false` se etiqueta `DESCANSAMOS`.

### S5 — Domingo con horario especial
Cita textual: "y si el domingo creo hay un horaio especial tambien ponerlo y
mostrarlo".

Aceptación: un horario distinto genera su propia tarjeta.

### S6 — Icono
Cita textual: "ademas de eso se tendria que poner o dejar poner icono".

Aceptación: el componente acepta un prop de icono (default activo) reutilizando
`icons/clock.astro`.

### S7 — Aplica también al template base
Cita textual: "tambien se aplicara a la base del templat del proyecto base
packages/create-digital-menu/".

Aceptación: el cambio existe en
`menu-base/packages/create-digital-menu/template/`, con su test y su scaffold
verificados.

### S8 — Regla de agrupación: por valor, sin contigüidad
Respuesta del usuario: "Por valor, sin importar contigüidad".

Aceptación: días con `isOpen`+`open`+`close` idénticos se agrupan aunque no sean
consecutivos. El orden de las tarjetas es el de primera aparición en la semana
`mon…sun`. Ejemplo aprobado: `LUN, MAR, MIE, JUE, SÁB` uniendo días separados
por `VIERNES`.

### S9 — Miércoles 22:30 es error de dato, pero el caso debe soportarse
Respuesta del usuario: "es un error , si hay que ponerlo en 23:30 , pero
considerando un casi que se podria hacer ? por que tambien puede pasar".

Aceptación: `wed.close` pasa de `"22:30"` a `"23:30"` en
`src/data/api/settings.json` de este proyecto; y la función agrupadora sigue
debiendo emitir una tarjeta propia para cualquier día que genuinamente difiera.

### S10 — Días en singular
Respuesta del usuario: "va en singular".

Aceptación: un grupo de un solo día muestra el nombre completo en singular
mayúsculas (`VIERNES`, `DOMINGO`), no plural.

### S11 — El modal de horarios reutiliza el mismo componente
Cita textual: "en el modal que aparece donde se muestran las horas en forma de
listado, tambien tendria o se utilizario el componete creado de hoursgoup que
creo que es mejor para representar la horay demas asi que tambien vamos a
ponerlo ahi en los 2 proyecto".

Respuesta del usuario a la pregunta de contraste: "Prop `tone` (recomendado)".

Aceptación: `ui/restaurant-closed-modal.astro` renderiza `HoursGroups` con
`tone="on-light"` en lugar de su listado de 7 filas, en ambos repos. El
componente gana `tone?: 'on-dark' | 'on-light'` con default `on-dark`, y
`on-light` sustituye `text-white`/`bg-white/5`/`border-white/10`/`text-accent`
por `text-secondary`/`bg-secondary/5`/`border-secondary/10`/`text-secondary/70`
— sin ese prop el horario abierto saldría blanco sobre la hoja blanca.

## Tasks

- **T1** · S8, S3 · menu-base · RED primero · crear `test/hours-groups.test.mjs` con los casos de agrupación, verlo fallar. → **HECHO** (RED observado: export inexistente).
- **T2** · S8, S3, S10 · menu-base · implementar `groupBusinessHours()` + `short` en `WEEK_DAYS` → GREEN. → **HECHO** (7/7).
- **T3** · S1, S4, S5, S6 · menu-base · `HoursGroup` + componente `ui/hours-groups.astro` + swap en `layout/footer.astro`. → **HECHO**.
- **T4** · S7 · menu-base · `test/scaffold.test.mjs` copia el componente nuevo + `template/doc/`. → **HECHO** (11/11).
- **T5** · S1-S6, S8-S10 · polleria · port de servicio, tipo y componente + swap en footer. → **HECHO** (archivos byte-idénticos al template).
- **T6** · S9 · polleria · `settings.json` `wed.close` 22:30 → 23:30. → **HECHO**.
- **T7** · S1-S6 · polleria · checks de la función en `scripts/smoke.mjs` + `doc/pages/`. → **HECHO** (aserciones puras + aserción 4b del DOM + nota en `doc/pages/index.md`).
- **T8** · todo · ambos · `npm run build` en este proyecto, `node --test` en menu-base, verificación del HTML renderizado. → **HECHO con salvedad** (ver Log L6).
- **T9** · S11 · ambos · `tone` en `hours-groups.astro` + `restaurant-closed-modal.astro` delega al componente + docs. → **HECHO, SIN COMMIT** — pendiente de que el usuario vea el resultado (L8).

## Log

- **L1** (2026-11-18) — Solicitud original: "vamos a hacer una mejora que tambien se aplicara a la base del templat del proyecto base packages/create-digital-menu/ ahi se aplicariona los cambiosque quiero iopmetar en este proyecto, en el foter de la pagina del menu donde se maneja el tema de mostrar el horario se tendria que mostrar en ves de solo el horario del dia mostrarse el horario de todos los dias pero con un ligero cambio por que lo que pido no es un listado de todo el horario sino que un comprimido se tiene actualmete esto "business_hours": { "mon": { "isOpen": true, "open": "17:30", "close": "23:30" }, ... } , y se muestra asi en el footer del menu Horario de Hoy 5:30 PM — 11:30 PM deberia de ponerse podria mostrarse de esa forma [...] habria que hacer un agrupador y mosrador de visibilidad osea hacer un componente para poder mostrarlo de esa forma osea agrupar si todos los dias se trabaja con el mismo horario poner asi no, si el vienes no se trabaja ponerlo asi , y si el domingo creo hay un horaio especial tambien ponerlo y mostrarlo ademas de eso se tendria que poner o dejar poner icono . primero vamos con la planeacion que se estaria haciendo y que archivo se tocarian y por que se modificion como se maneja ahora"
- **L2** (2026-11-21) — Decisión de agrupación: "Por valor, sin importar contigüidad".
- **L3** (2026-11-21) — Decisión de dato: "es un error , si hay que ponerlo en 23:30 , pero considerando un casi que se podria hacer ? por que tambien puede pasar".
- **L4** (2026-11-21) — "va en singular, los 2 commits no lo hagas por que primero voy a validar lo que hiciste para ver si esta bien despues de eso vamos a er si haces el commit" → tras validar, el usuario autorizó los commits.
- **L5** (2026-11-21) — Plan aprobado con dos correcciones menores asumidas por el agente: singular y guión simple `-`. La decisión que quedaba abierta (reutilizar el componente en `restaurant-closed-modal.astro`) se resolvió afirmativamente en L8.
- **L6** (2026-11-21) — Evidencia de verificación:
  - `menu-base` `node --test` → **11/11 pass** (7 de agrupación + 4 de scaffold).
  - `polleria` `npm run build` → **exit 0**.
  - HTML renderizado (`dist/index.html` y `dist/menu/index.html`) → exactamente `['Lun, Mar, Mie, Jue, Sáb 5:30 PM - 11:30 PM', 'Viernes DESCANSAMOS', 'Domingo 11:30 AM - 11:30 PM']`; desapareció `Horario de Hoy`.
  - Asérciones puras de agrupación en `smoke.mjs` → **PASS** (corren antes de Chrome).
  - **Salvedad — smoke E2E no ejecutable en este entorno por tres causas preexistentes, ninguna causada por este cambio:** (a) `scripts/smoke.mjs:6` apunta a `chromium_headless_shell-1208` pero instalada está la 1254 (se salta con `CHROME_PATH`); (b) espera fija de 1200 ms en la línea 104 — carrera con el arranque de Chrome; (c) `scripts/smoke-data.json` es `{"smoke":"placeholder"}`, así que `expectations.landingCtaCards` es `undefined` y la sección 3 falla **antes** de llegar a la aserción 4b del footer. (c) es determinista e independiente del horario: el smoke no puede pasar en este repo tal como está. La aserción 4b se validó en su lugar extrayendo el DOM de los dos `dist/*.html`, con idéntico resultado.
  - El template base **no tiene `node_modules`**, así que no se hizo `astro build` ahí; sus archivos compartidos son byte-idénticos a los de este proyecto (verificado con `diff`), que sí compila.
  - **Sin commits en ninguno de los dos repos** — actualizado en L7 tras la validación del usuario.
- **L7** (2026-11-21) — Commits creados tras validación: `menu-base` `994a5dc feat(template): render compressed weekly hours in the footer`, `polleria-doraditos` `3606751 feat(footer): show the whole week compressed instead of today only`. `.atl/` de menu-base excluido (no pertenece a esta feature). Antes de commitear se portó al template los cambios de estilo que el usuario hizo en polleria (`hours-groups`: `px-5 py-3`→`px-4 py-2` y `text-white/60`→`text-red-500`; footer: quitar `pb-6`), y se resolvió con él la clase inválida `pb-8 0` → `pb-8` en ambos repos (`menu-base` pasó de `pb-20` a `pb-8`).
- **L8** (2026-11-21) — "en el modal que aparece donde se muestran las horas en forma de listado, tambien tendria o se utilizario el componete creado de hoursgoup ... vamos a ponerlo ahi en los 2 proyecto, primero realiza el cambio que hice en el otro proyecto y ademas realiza los commits despues vas a realizar el cambio que te dije, despues de yo ver el resultado te pedire que hagas el commit" → commits hechos (L7); luego T9. El modal era `bg-white` y el componente usaba `text-white`, así que el horario abierto habría salido invisible; se preguntó y el usuario eligió el prop `tone`. Implementado en ambos repos con `tone="on-light"`. Evidencia: `dist/menu/index.html` tiene `data-tone="on-dark"` (footer) y `data-tone="on-light"` (modal), sin `text-white` dentro del bloque claro; aserción 4b del footer intacta; `node --test` 11/11; `npm run build` exit 0. **Cambio de copy visible:** el modal ya no dice "Cerrado" sino "DESCANSAMOS" (lo hereda del componente). **Sin commit** — el usuario pedirá el commit después de verlo.
