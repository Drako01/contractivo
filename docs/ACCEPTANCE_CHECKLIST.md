# Checklist de aceptación

M1 en implementación; ningún gate se declara aprobado sin evidencia. Último incremento integrado: PR #66 (2026-11-30 UTC). Registrar SHA, comando, entorno, resultado y enlace a evidencia al completar. No marcar por documentación ni por mocks. Un requisito multi-hito se completa al cerrar el último gate.

| RF | Estado | Gate mínimo | Hito |
| --- | --- | --- | --- |
| RF-01 Selector y aislamiento | Parcial: selector local con trust y restauración de inventario aislado por root | Cambiar proyecto invalida plan; dos roots no mezclan sesiones | M1 |
| RF-02 OpenAPI | Parcial: inventario JSON/YAML, parámetros, contenido y seguridad declarados en Control Center | Importar 3.0/3.1 con dialecto y procedencia | M1 |
| RF-03 Referencias | Parcial: fragmentos internos, Path Items, metadata y referencias puras a components.schemas en respuestas | Ciclo/ref externa/traversal excluidos sin red | M1 |
| RF-04 Manual | Parcial: modelo, alta, edición y eliminación manual en sesión del Control Center | Operación manual identificada por origen | M1 |
| RF-05 Entornos | Parcial: perfil local descartable en sesión | Config valida, secretos por alias | M2 |
| RF-06 Request builder | Parcial: preview GET/HEAD literal o con path/query escalares sintéticos, arrays homogéneos y objetos cerrados y headers sintéticos allowlist; POST JSON descartable opt-in (POST CI pendiente), sin credenciales | Serialización style/explode y preview redacted | M2 |
| RF-07 Plan | Parcial: hash, expiración y autorización explícita de un solo uso | Cambio de plan invalida autorización | M2 |
| RF-08 HTTP | Parcial: transporte HTTP loopback acotado, path/query escalares, arrays y objetos cerrados y headers sintéticos allowlist y POST JSON descartable opt-in (POST CI pendiente) | DNS, TLS, redirects, timeout, cancel y budget | M2 |
| RF-09 HTTP assertions | Parcial: cobertura de status, expectativa manual de status, hasta cuatro expectativas de cabeceras seguras, tipo de contenido base y presencia de cabeceras requeridas y cobertura de cuerpo declarado OpenAPI y expectativa manual de presencia/ausencia de bytes | Fixture status/header/media/body | M2 |
| RF-10 Schema | Parcial: validación JSON estructural acotada, propiedades, required, additionalProperties booleano o schema acotado, items, composición allOf/anyOf/oneOf y not, referencias locales, booleanos y condicionales 3.1, enum/const estructurales acotados, uniqueItems, prefixItems/contains/dependentRequired/propertyNames, dependentSchemas y formatos date/date-time/time/uuid/ipv4/ipv6/hostname/int32/int64/json-pointer/relative-json-pointer/byte, dialectos 3.0/3.1 | Dialectos y unsupported no PASS | M2 |
| RF-11 Datos | Parcial: JSON Pointer, existencia/ausencia, tipos estrictos, igualdad estructural, contains, rango decimal y cardinalidad, longitud y uniqueBy, hasta cuatro expectativas, configuración manual ligada al plan | Pointer, ausencia/null y tipos sin coerción | M2 |
| RF-12 Scenarios | Parcial: DSL secuencial GET/HEAD con dependencias y selección, CI pendiente | Variables y dependencias fallidas bloquean | M3 |
| RF-13 Cleanup | Parcial: lifecycle sintético estático con cleanup y observación de ausencia candidato | Solo fixture, cleanup residual reportado | M3 |
| RF-14 Identidades | Parcial: bearer por alias CLI candidato | Tokens no llegan a webview/report | M4 |
| RF-15 RBAC | Parcial: matriz de controles positivos y negativos explícitos candidato | Controles positivo/negativo y 500 no denegación | M4 |
| RF-16 Tenant | Parcial: lectura cruzada de recurso conocido y controles candidato | A/B sintético con propiedad conocida | M4 |
| RF-17 Ownership | Parcial: lectura owner/cross-owner y controles candidato | Lectura/mutación autorizada según policy | M4 |
| RF-18 Idempotencia | Parcial: replay exacto y conteos independientes candidato | Replay acotado y efecto único observable | M4 |
| RF-19 Paginación | Parcial: cadena cursor, orden, unicidad y filtro candidato | Orden, unicidad y límite de páginas | M4 |
| RF-20 Errores | Parcial: generación negativa y aserción de error candidata | Seed y límites, body de error | M4 |
| RF-21 Invariantes | Parcial: precondición y lectura posterior de lifecycle candidato | Transición válida/inválida + lectura posterior | M3 |
| RF-22 Baseline | Parcial: selección de baseline local volátil | Digest y selección explícita | M5 |
| RF-23 Compare | Parcial: comparación local GET/HEAD con configuración exacta | Comparables y cambios de expectativa | M5 |
| RF-24 History | Parcial: historial volátil e importación revisada | Retención, corrupción y proyecto aislado | M5 |
| RF-25 Reports | Parcial: JSON/Markdown/JUnit y validación individual; agregado JSON candidato | Golden JSON, MD, JUnit sin secretos | M5 |
| RF-26 Control Center | Parcial: panel central, launcher, smoke de comandos/lifecycle y escenario nativo candidato | Un clic Activity Bar abre/revela tab central; nunca sidebar; instancia única, UX Vivativo y lifecycle | M1/M7 |
| RF-27 CLI | Parcial: validate/plan/run/report/gate; escenarios candidatos | Paridad, validación y exit codes | M6 |
| RF-28 CI gates | Parcial: strict individual, agregado candidato | Strict y regression-only con unknown bloqueante | M6 |
| RF-29 Integración | Parcial: envelope Vinculivo schema real candidato | Schema real, opt-in y procedencia | M7 |
| RF-30 Formatos | Parcial: importación offline Postman/Bruno candidato | Import parcial sin scripts y pérdidas visibles | M6 |
| RF-31 Generación | Parcial: candidatos positivos literales por seed y máximo | Seed, máximos y revisión | M4 |
| RF-32 Protocolos | Pendiente | Módulos GraphQL/gRPC/eventos independientes | M10 |
| RF-33 UX/i18n | Parcial: catálogo del panel inicial | EN ES PT-BR, teclado/zoom/contraste | M7 |
| RF-34 CRUD | Parcial: catálogo CLI durable con CRUD, duplicación y filtros candidato | Escenarios persistidos y validados | M3 |
| RF-35 Trazabilidad | Parcial: origen, ID y SHA-256 visible | Fuente, scope y versiones | M1/M5 |
| RF-36 Consumidores | Parcial: compatibilidad wire y verificación explícita candidato | Expectativas comparables, fixture provider | M7 |
| RF-37 Mocks | Parcial: fixture HTTP sintético read-only | Servidor local etiquetado synthetic | M6 |
| RF-38 Selectiva | Parcial: tag, cierre de dependencias y omitidos explícitos en CLI | Filtros y omitidos explícitos | M3 |
| RF-39 Privacidad | Parcial: reportes redactados, canarios y revisión de exportación | Canary, redaction y export preview | M2/M5 |
| RF-40 Onboarding | Pendiente | Guía, demo local, install real | M7 |

## Control de continuidad

- Cada PR de desarrollo debe actualizar este checklist y ROADMAP.md antes de abrirse, identificando RF/RNF afectados, alcance implementado, limitaciones y gates restantes.
- Registrar resultados del CI con SHA exacto y enlace al run. Si el CI del propio PR todavía no terminó, registrar NOT RUN/PENDING y reconciliar la evidencia en el siguiente PR, sin inventar aprobaciones ni generar commits que invaliden el SHA validado.
- Estado actual: RF parciales y pendientes; 0 completamente aceptados. Los tests unitarios y de integración no sustituyen los gates reales de Extension Host, accesibilidad, seguridad y release.

## Requisitos no funcionales y release

- [ ] RNF-01: imports del core sin VS Code/IO, typecheck strict y revisión arquitectura.
- [ ] RNF-02: límites exactos y abort de red/body/lifecycle con fixture.
- [ ] RNF-03: cero tráfico en activación/plan, secretos y telemetría ausentes.
- [ ] RNF-04: matriz real Windows/Linux/macOS, remote no afirmado sin prueba.
- [ ] RNF-05: manual teclado, lector, temas, zoom 200%, 320 px y contraste.
- [ ] RNF-06: benchmark 500 operaciones con mediciones y ambiente.
- [ ] RNF-07: seed, clock, versiones y golden reproducible.
- [ ] RNF-08: migraciones de formato y unknown version fail closed.
- [ ] RNF-09: atomicidad, retención, symlink/traversal y recovery.
- [ ] RNF-10: coverage mínimo y todos los casos críticos ejecutados.
- [ ] Manifest y PNG assets revisados; licencia MIT preservada.
- [ ] Release exact-SHA, VSIX smoke, CLI y E2E reales.
- [ ] SBOM, checksum, changelog, capturas reales y manual.
- [ ] Nombre/branding aprobado por owner; nombre comercial/marketplace verificado.
- [ ] Publicación autorizada, registry verificado y rollback documentado.

## Evidencia

Formato por requisito: fecha UTC | SHA | entorno | comando | resultado | enlace/artefacto | limitaciones. Si no se ejecutó: NOT RUN. Si falló: FAIL y issue/PR asociado. No sustituir pruebas locales pendientes por afirmaciones.

## RF-26 — aceptación específica (pendiente)

- [ ] Un clic Activity Bar abre/enfoca WebviewPanel central; nunca Side Bar ni Secondary Side Bar.
- [ ] Instancia única y navegación, cierre/reapertura y Command Palette probados en Extension Host real.
- [ ] Diseño premium comparado con Vivativo: capturas reales, jerarquía, siguiente acción, estados claros, sin overflow, accesibilidad, temas e i18n.

## M1 — primer incremento

- Inventario JSON y modelo de operación: `node --experimental-strip-types --test tests/*.test.mjs`. Estado al crear el commit: NOT RUN; verificar evidencia del SHA en el PR. No se declara validación completa de OpenAPI, YAML, referencias ni ejecución.

## M1 — segundo incremento

- Evidencia del primer incremento: 2026-11-30 UTC, SHA `59a11a827f45694a4182e8218b46ad39c27c65f7`, Ubuntu / Node 22.16.0, frozen install y `pnpm test`: 5 PASS, 0 FAIL ([Quality](https://github.com/Drako01/contractivo/actions/runs/46488120067)). Inventario solamente.
- Segundo incremento: YAML local y `pnpm typecheck`; NOT RUN al preparar el commit. Alias, tags y claves no string rechazados. No se afirma validación completa del esquema ni resolución de referencias.

## M1 — tercer incremento

- Segundo incremento: 2026-11-30 UTC, SHA `51e39c7573f3ea938286f78886a03fb7ef8b6f10`, Ubuntu / Node 22.16.0, frozen install, `pnpm typecheck` PASS, `pnpm test` 8 PASS, 0 FAIL ([Quality](https://github.com/Drako01/contractivo/actions/runs/46488538130)).
- Tercer incremento: JSON Pointer interno y resolución de cadenas puras de Path Items. NOT RUN al preparar el commit. No se expanden grafos de schemas ni se abren archivos referenciados; ciclos directos se diagnostican, ciclos recursivos de schemas quedan pendientes.

## M1 — cuarto incremento

- Tercer incremento: 2026-11-30 UTC, SHA `d58dc98a1436f3bb9249f72b4108b6ab9d03b43f`, Ubuntu / Node 22.16.0, frozen install, `pnpm typecheck` PASS y `pnpm test` 12 PASS, 0 FAIL ([Quality](https://github.com/Drako01/contractivo/actions/runs/46488992507)). Primer CI falló por clasificación de índice no numérico; corregido y validado.
- Cuarto incremento: panel central, selector y trust, tres catálogos, compilación esbuild. NOT RUN al crear commit; el clic Activity Bar, lifecycle, temas y accesibilidad deben probarse en Extension Host real antes de cerrar RF-26.

## M1 — quinto incremento

- Cuarto incremento: 2026-11-30 UTC, SHA `c76305025943455c7ade9a2966bd0d1dacf767a1`, Ubuntu / Node 22.16.0, frozen install, `pnpm typecheck` PASS, `pnpm test` 16 PASS, 0 FAIL y `pnpm build` PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46489602017)). No constituye validación de Extension Host real.
- Quinto incremento: lector local explícito, límites 1 MiB, validación de ruta y symlinks, UTF-8 estricto, controles de identidad del archivo, inventario visible y errores saneados. NOT RUN al preparar commit. Pruebas de carrera exhaustivas, plataformas Windows/macOS, host real y accesibilidad siguen pendientes.
- Resultado del quinto incremento (PR #8): 2026-11-30 UTC, SHA `1a3c35e0abb54323eb0d980f377501231df67f23`, Ubuntu / Node 22.16.0, `pnpm install --frozen-lockfile` PASS, `pnpm typecheck` PASS, `pnpm test` 20 PASS, 0 FAIL, 0 SKIP, `pnpm build` PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46490069012)). Merge en main: `eebd65b5d09d895009124b75f534f2ae314c882d`. No implica aceptación completa de RF-01, RF-02, RF-26 ni RF-35.

## M1 — sexto incremento

- PR #9 documental integrado: SHA probado `96f6bf58baba088e604b4b62647d1ae5256cc1bc`, Ubuntu / Node 22.16.0, frozen install, typecheck, test y build PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46490344223)); merge `9609491e1304f8040b04941b6a7af777a9c12c7c`.
- Fixture HTTP sintético read-only, good/regressed, puerto efímero y loopback explícito. RF-37 pasa a parcial; RNF-03 y RNF-07 siguen abiertos. `pnpm test`: NOT RUN/PENDING en el SHA de este incremento; reconciliar con CI. No se afirma ejecución de contratos, soporte CRUD, identidad ni E2E del Extension Host.

## M1 — séptimo incremento

- PR #10: SHA `8446b392f5c7d2d0750dd65a5226fe28e4a2593b`, Ubuntu / Node 22.16.0, frozen install, typecheck, 24 PASS / 0 FAIL / 0 SKIP, build PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46490935704)). Squash merge `1eb75367604c671982c3568e59bd61a5b2806eac`.
- RF-02/RF-26/RF-33/RF-35: parámetros declarados, herencia y override, límites, exclusión ante ambigüedad y detalle localizado en panel central. Tests de parser y render: NOT RUN/PENDING para el nuevo SHA. No se expanden referencias de parámetros, schemas ni security; no se valida serialización ni Extension Host real. Gates parciales permanecen abiertos.

## M1 — octavo incremento

- PR #11: SHA `0f69ddfb5b51d0e86a40f6c5b47962f50556a88d`, Ubuntu / Node 22.16.0, frozen install, typecheck, 27 PASS / 0 FAIL / 0 SKIP y build PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46491264852)); squash merge `39c39cb873b7f8fac2c8a6656074b4face098cdb`.
- RF-02/RF-26/RF-33/RF-35: inventario acotado de media types y estados declarados, detalle localizado, omisión de ejemplos y schemas y diagnósticos de referencias no expandidas. Tests de parser y render: NOT RUN/PENDING en este nuevo SHA. No implica validación de schemas, negociación de contenido, ejecución ni aceptación visual real. Gates parciales permanecen abiertos.

## M1 — noveno incremento

- PR #12: SHA `9f013580fc177da812448805e118a1e36ec38898`, Ubuntu / Node 22.16.0, frozen install, typecheck, 31 PASS / 0 FAIL / 0 SKIP y build PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46491633695)); squash merge `62ae89007d3e412004937d98e9d6bd28ed2d59eb`.
- RF-02/RF-26/RF-33/RF-35: seguridad declarada, herencia, override, alternativas OR/AND, anonimato explícito, referencias no resueltas y límites. Tests parser/render NOT RUN/PENDING para el SHA nuevo. No se validan flujos de autenticación, cumplimiento de requisitos, políticas de identidad ni Extension Host real; ningún gate completo cerrado.

## M1 — décimo incremento

- PR #13: SHA `6976e104e95d9e709ad32fb08d2d5938547da6f8`, Ubuntu / Node 22.16.0, frozen install, typecheck, 35 PASS / 0 FAIL / 0 SKIP y build PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46492003925)); squash merge `7f3fb76b1b0cd6f42594c9b45f4bfe0ec85b62c3`.
- RF-04/RF-26/RF-33/RF-35: inventario manual explícito en memoria, operación con método/ruta, hash, límite, deduplicación, trust y confirmación para reemplazo de inventario. Tests de modelo/bridge/render NOT RUN/PENDING para el SHA nuevo. No persiste operaciones, no realiza HTTP y no se ha validado el Extension Host real; gates siguen abiertos.

## M1 — décimo primer incremento

- PR #14: SHA `6cebe905deaff2bcf5b0ccd452b4f6aa6673780a`, Ubuntu / Node 22.16.0, frozen install, typecheck, 39 PASS / 0 FAIL / 0 SKIP y build PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46492456691)); squash merge `637d4b71076f011d0535e5c3967a4ff33aea9846`.
- RF-02/RF-03/RF-35: referencias puras internas para parámetros, request bodies, responses y security schemes, seguimiento por identidad de objeto, exclusión de ciclos/externas/siblings y diagnósticos para schemas aún no expandidos. NOT RUN/PENDING para el nuevo SHA; no se abren archivos referenciados ni se valida schema. Gate parcial.

## M1 — décimo segundo incremento

- PR #15: SHA `01ca49f99013e281f880d9b3c4657c1e40c7743c`, Ubuntu / Node 22.16.0, frozen install, typecheck, 42 PASS / 0 FAIL / 0 SKIP y build PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46492970469)); squash merge `0f8c87d1f6a21b2b387a831d7a78d0bfb10c6ff1`.
- RF-26/RNF-04/RNF-10: harness Extension Host real con VS Code 1.99.0 y `@vscode/test-electron` 2.5.2 (dev-only, lockfile con cierre transitivo e integridades de la misma versión utilizada por Vivativo). `pnpm test:extension` o CI `xvfb-run -a node tests/extension-host/run.mjs` tras build. Dos perfiles aislados: trust deshabilitado para smoke confiable y Restricted Mode real; comandos, tab central, instancia única, cierre/reapertura y ausencia de escrituras en fixture. CI PENDING para SHA nuevo; no se afirma click físico Activity Bar, importación interactiva, gate visual o matriz cross-platform. CI conserva todos los checks y agrega host smoke en PRs, no en push redundante a main.

## M1 — décimo tercer incremento

- PR #16: SHA `46ad3c3c187cd3c7421b3fa62387bce906610eb4`, Ubuntu / Node 22.16.0 / VS Code 1.99.0, frozen install, typecheck, 42 PASS / 0 FAIL / 0 SKIP, build y `xvfb-run -a node tests/extension-host/run.mjs` PASS en ambos perfiles ([Quality](https://github.com/Drako01/contractivo/actions/runs/46493668836)); squash merge `1e7d87c1b855e74842c0e3aec0aa2a26eda04234`.
- RF-26/RNF-10: smoke del comando generado del contenedor de Activity Bar, apertura central desde Explorer y retorno al launcher sin duplicados. CI PENDING para SHA nuevo. El comando ejercita la visibilidad real del contenedor, no un clic físico ni aceptación visual/manual; gates siguen abiertos.

## M1 — décimo cuarto incremento

- PR #17: SHA `cd37e1a31893b4c67e5ec4e5f247273497f43561`, Quality PASS: frozen install, typecheck, tests, build y smoke Extension Host real ([Quality](https://github.com/Drako01/contractivo/actions/runs/46494549591)); squash merge `76de551cf11450c68d3a7dc287285e5d44100586`.
- RF-04/RF-26/RF-33/RF-35: edición y eliminación de declaraciones manuales, selección nativa, confirmación de eliminación, actualización de SHA-256, rechazo de IDs obsoletos/duplicados y conservación del snapshot previo ante errores. Tres pruebas de modelo, bridge y render localizado. CI NOT RUN/PENDING para el SHA nuevo. Persistencia, interacción nativa automatizada y aceptación visual siguen pendientes. No tráfico ni cambios en inventarios importados.

## M1 — décimo quinto incremento

- PR #18: SHA `adeec008467317d0f1d0ab72b9292bb980523f39`, Ubuntu / Node 22.16.0 / VS Code 1.99.0, frozen install, typecheck, 45 PASS / 0 FAIL, build y launcher/host smoke trusted y Restricted Mode PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46497714458)); squash merge `e6ab3f0c5dac7645f17706f5a328cf2d8049f5eb`.
- RF-01/RF-04/RF-26/RNF-03: aislamiento y recuperación de snapshots por root explícito, sin persistencia ni red, eliminación de sesiones al remover carpetas o perder confianza. Pruebas de aislamiento, selección, purga y restablecimiento: NOT RUN/PENDING en SHA nuevo. No se afirma persistencia entre recargas ni validación interactiva multi-root en Extension Host; los planes pertenecen a M2. Gate parcial.

## M1 — décimo sexto incremento

- PR #19: SHA `5e34743339784facfd8ba5817d0c03364aab4b16`, Ubuntu / Node 22.16.0 / VS Code 1.99.0, frozen install, typecheck, 48 PASS / 0 FAIL, build y launcher/host smoke trusted y Restricted Mode PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46498079293)); squash merge `60122dd19f5ad4c0effcedbe4d6d780de03fab6b`.
- RF-02/RF-26/RF-33/RNF-02: paginación independiente de operaciones y diagnósticos (100 por página), límites y navegación sin payload arbitrario, reinicio al cambiar snapshot/root y textos EN/ES/PT-BR. Pruebas de límites y render: NOT RUN/PENDING en SHA nuevo. No se afirma aceptación manual de teclado/foco, rendimiento medido ni ejecución de contratos.

## M1 — décimo séptimo incremento

- PR #20: SHA `b253f6b60b32d082a85988d7fc0c6a98ae9204e2`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46498570240)); squash merge `f3d716e33819ef48d360d7182d7bc15832eabb96`.
- RF-02/RNF-02/RNF-10: rechazo de claves JSON duplicadas antes de normalizar, incluidas claves con escapes equivalentes; conserva claves repetidas en objetos independientes y cadenas con puntuación. Sin dependencias nuevas ni cambios de UI. Tests NOT RUN/PENDING para el nuevo SHA; no se cierra validación completa de OpenAPI ni seguridad.

## M1 — décimo octavo incremento

- PR #21: SHA `19351abf5e47330551c2a22939c92075ba91aaf8`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46499145314)); squash merge `bb0586e761f080271287bcc58d2346ba79b609d4`.
- RF-02/RF-06/RF-35: diagnóstico de bindings de path ausentes, sobrantes o plantillas malformadas, respetando herencia/override y evitando inferencias adicionales cuando la metadata no es verificable. Se conserva inventario y procedencia; no se construye ni ejecuta un request. Tests NOT RUN/PENDING en SHA nuevo; RF-06 permanece pendiente hasta implementación de request builder.

## M1 — décimo noveno incremento

- PR #22: SHA `27d984f4b2daa3261d96e0f5be83e0c0849d29be`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46499419014)); squash merge `7ff0c011f1e8c2deb1f1c4cccf37dd8cf156c001`.
- RF-02/RF-26/RF-33/RNF-03: instrucciones localizadas para fallos de origen, formato, límites, duplicados y cambio del archivo, con fallback seguro, preservación del inventario y sin datos crudos en la webview. Pruebas de clasificación, render, Restricted Mode y canary: NOT RUN/PENDING para el SHA nuevo. Gate visual/manual permanece abierto.

## M2 — primer incremento (M1 sigue abierto)

- PR #23: SHA `d1f35809e44156a8e70556e5b4b5026aa1f35c3c`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46499753480)); squash merge `9196d0f5327ed814ba449d0c4803efbf3d882e8d`.
- RF-05/RF-26/RF-33/RNF-02/RNF-03: perfil local en memoria por proyecto, loopback literal con puerto explícito, GET/HEAD y presupuestos fijos, entrada nativa validada y panel en tres idiomas; sin tráfico, credenciales ni persistencia. Tests NOT RUN/PENDING para SHA nuevo. No se afirma ejecución, DNS/TLS, referencias de secretos ni gate M2 cerrado.

## M2 — segundo incremento

- PR #24: SHA `6daab34e689acb8e472f78d02e64fa490fd64102`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46500388835)); squash merge `75cc1d77e76a4e99c50af6249ee0577c1978820f`.
- RF-01/RF-06/RF-26/RF-33/RF-35/RNF-02/RNF-03: preview literal acotado GET/HEAD, sin tráfico, selección nativa, exclusión conservadora de inventarios parciales y metadata no soportada; se invalida al cambiar raíz, contrato o entorno. Tests NOT RUN/PENDING para el nuevo SHA. No se afirma validación completa de schema/body/security, serialización style/explode, autorización, transporte ni aceptación visual.

## M2 — tercer incremento

- PR #25: SHA `c6f2d9e0aa6df422b8e7b68cb007242d79c1c2be`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46502536550)); squash merge `de26d2ec8056e7a3c212567f70a67876ce99758c`.
- RF-01/RF-07/RF-26/RF-35/RNF-03/RNF-07: borrador inmutable local de una solicitud, hash canónico SHA-256, scope de sesión opaco, expiración de cinco minutos, reconstrucción desde inventario y revalidación de contexto, panel EN/ES/PT-BR sin autorización ni red. Pruebas NOT RUN/PENDING en SHA nuevo. La expiración se revalida al consultar el estado; no hay ejecución, consentimiento, persistencia ni gate E2E cerrado.

- Primer CI PR #26: SHA `52e4a8022da443339e412c1fd5fd06fd4236e922`, typecheck PASS, tests FAIL por coincidencia del identificador sintético del proyecto con el nonce CSP de la prueba ([Quality](https://github.com/Drako01/contractivo/actions/runs/46503000937)). Se separan los valores de prueba y se mantiene la comprobación de privacidad. Reejecución aprobada en el SHA registrado en el siguiente incremento.

## M2 — cuarto incremento

- PR #26: SHA `48afc59cc7b2516af9ccd5ad6a3da1da5088da71`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46503191648)); squash merge `03ae73cb2133cdfae7fbc772d106d2212a7839fe`.
- RF-01/RF-07/RF-26/RF-33/RNF-03/RNF-07: aprobación modal nativa del plan exacto, confirmación de API autorizada, relectura del contrato importado, revocación, consumo atómico de un solo uso y descarte al cambiar contexto o cerrar panel. Tests NOT RUN/PENDING para SHA nuevo. Sin tráfico ni ejecución en UI; queda pendiente revalidar fuente inmediatamente antes de ejecutar y probar autorización modal en Extension Host real.

## M2 — quinto incremento

- PR #27: SHA `91514524cdcb38bbd6975adf2e4e4ead5a82d1c4`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46503667156)); squash merge `d9aa5a037084f8f3a3b52676b0ff14173fc5dbdc`.
- RF-07/RF-08/RF-26/RF-33/RF-39/RNF-02/RNF-03: transporte real local GET/HEAD explícito con revalidación de archivo y plan, consumo único, no redirects, límites, cancelación, resultado de metadata sin cuerpos/headers y sin inferir veredicto. Pruebas sintéticas reales y de UI NOT RUN/PENDING en SHA nuevo. Sin destinos externos, TLS/DNS, aserciones, persistencia ni prueba interactiva de modal/Run en Extension Host.

## M2 — sexto incremento

- PR #28: SHA `fe9277141cd8741935dd248cc2940ac1af5cc616`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46504484159)); squash merge `19c368e17c089ff7facc3296d6afb7209f6da04d`.
- RF-09/RF-26/RF-33/RF-35: cobertura del status declarado con precedencia exacto/rango/default; ausencia de expectativa SKIP, contrato incompleto UNSUPPORTED, ausencia de observación INCONCLUSIVE/BLOCKED/CANCELLED. Resultado enlazado al snapshot del plan y separado de la observación de transporte. PASS no significa éxito de negocio. Tests NOT RUN/PENDING para SHA nuevo, incluidos fixtures HTTP. No se afirma validación de headers/media/body/schema ni aceptación E2E.

## M2 — séptimo incremento

- PR #29: SHA `52189cf603b3df99ca9c262bf59be7c9b391a3b9`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46505480693)); squash merge `f05cb7c544b052b3fbc127a5e283ff395201463b`.
- RF-09/RF-26/RF-33/RF-39: aserción separada de media type base para respuesta observada no vacía, basada en la regla de status seleccionada, comparación exacta o comodín, ausencia/ambigüedad explícita y ningún valor crudo retenido. Tests NOT RUN/PENDING en SHA nuevo. Sin validación de parámetros, body/schema, otros headers ni aceptación visual; gates parciales abiertos.

## M2 — octavo incremento

- PR #30: SHA `d189384f2fd64f6609f44a2c6df9b099401df406`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46506685855)); squash merge `98fd87559be1b400e24e5179cd167c0230586eae`.
- RF-09/RF-26/RF-33/RF-39/RNF-02/RNF-03: presencia de cabeceras explícitamente requeridas por la regla de status seleccionada; nombres normalizados, límites y diagnósticos, valores y nombres observados ajenos no retenidos. Pruebas de parser, evaluador, fixture HTTP y render localizado: NOT RUN/PENDING en nuevo SHA. No se comprueban valores, duplicados, schemas, redirecciones incompletas ni body; aceptación visual y E2E pendientes.

## M2 — noveno incremento

- PR #31: SHA `2236f4db7bd73e7d1ca826ee23af5a702e681d0c`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46507703611)); squash merge `d94c52b09541c29c2c802653d8dfc8cb4c706a3c`.
- RF-09/RF-26/RF-33/RF-39: cobertura de bytes de cuerpo entregados, ausencia de representación declarada y 205, sin inferir obligatoriedad de una representación ni validar framing de HEAD/204/304; resultados independientes, fixture real, privacidad y render EN/ES/PT-BR. Tests NOT RUN/PENDING en nuevo SHA. Aserciones manuales, schema/datos, validación de framing y aceptación E2E pendientes.

## M2 — décimo incremento

- PR #32: SHA `f56eac5d04754be46f516f11da611b7aa99bd185`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46508094153)); squash merge `b9ddeba7830c34965487d1b102b740a8b32b11d1`.
- RF-07/RF-09/RF-26/RF-33/RF-39/RNF-03/RNF-07: expectativa manual opcional de cuerpo presente/ausente, seleccionada nativamente, ligada al hash exacto, visible en preview/plan y consentimiento, cambio invalida autorización. Aserción independiente de cobertura declarada de PR #32 y sin retención de bytes; HEAD/204/304 y redirecciones no prueban ausencia en red. Tests unitarios, integración loopback y localización NOT RUN/PENDING para SHA nuevo. Sin validación de contenido/schema, otros operadores HTTP ni aceptación visual/manual completa.

## M2 — undécimo incremento

- PR #33: SHA `45575b62886d111918bb6146828666f6c60e3eaf`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46508476395)); squash merge `46c108e7d12e15b9c5614fdc933edc7b5adfa2fe`.
- RF-10/RF-26/RF-33/RF-39/RNF-02/RNF-03: esquemas JSON limitados a tipo raíz, nullable 3.0, uniones de tipos 3.1, comprobación decimal de integer sin redondeo, selección de status/media y rechazo conservador de keywords/dialectos no soportados. Buffer transitorio dentro del presupuesto ya autorizado, no retención de payload ni ejemplos. Pruebas core, fixture real y localización NOT RUN/PENDING para SHA nuevo. Composición, referencias de schemas, propiedades, formatos, restricciones y E2E siguen pendientes.

## M2 — duodécimo incremento

- PR #34: SHA `40dc73a37fb07d1e3a7d113af22a528ac38a1ee0`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46508952332)); squash merge `2e8a81efbdc88d1b2e56ee3040198b4467a7b490`.
- RF-10/RF-26/RF-33/RF-39/RNF-02: compilación recursiva de subconjunto estructural, properties, required, additionalProperties booleano e items homogéneos. Árbol de observación transitorio acotado, no valores retenidos, claves duplicadas y exceso de límites INCONCLUSIVE; enteros exactos incluso anidados. Pruebas de estructura, límites y regresión HTTP real NOT RUN/PENDING para SHA nuevo. Restricciones adicionales, composición, referencias, formatos y E2E siguen pendientes.

## M2 — decimotercer incremento

- PR #35: SHA `1752cfcffd9533250329388fd067aaa1303238d0`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46509739196)); squash merge `80fc714f6801d5f14de78743131d970173ee1b7b`.
- RF-10/RF-26/RF-33/RF-39/RNF-02: min/maxLength por puntos de código Unicode, min/maxItems y min/maxProperties; validación de límites enteros no negativos, aplicación por tipo y estructura anidada, solo métricas transitorias. Pruebas core y fixture HTTP real NOT RUN/PENDING en nuevo SHA. Composición, referencias, restricciones numéricas, formatos y aceptación E2E pendientes.

## M2 — decimocuarto incremento

- PR #36: SHA `f602f15f4a617da9b2f10856a92970a8a1b4816d`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46512890792)); squash merge `a05a89fc14f938b81ccd2cab5c37e4c6ae4c8a5a`.
- RF-10/RF-26/RF-33/RF-39/RNF-02: límites numéricos enteros seguros del esquema, exclusividad según dialecto y múltiplos enteros; comparación decimal exacta de observaciones acotadas, sin coerción ni persistencia. Límites fraccionarios de esquema no soportados; importación JSON/YAML comprueba literales enteros canónicos y deshabilita conservadoramente restricciones numéricas/cardinalidad si encuentra enteros no canónicos, para evitar PASS por redondeo. Tests core y fixture HTTP NOT RUN/PENDING para nuevo SHA. Composición, referencias, límites decimales de esquema, formatos y E2E pendientes.

## M2 — decimoquinto incremento

- PR #37: SHA `945f6509da62e385dfdf6ac04158cc831c201242`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46513455178)); squash merge `05e1bc700693964877b60aa4334c73a260b5aef2`.
- RF-10/RF-26/RF-33/RF-39/RNF-02: additionalProperties como schema estructural acotado, aplicado exclusivamente a nombres no declarados; reglas booleanas existentes intactas, límites de recursión y evaluación decimal exacta también en descendientes. Pruebas unitarias y fixture HTTP real good/regressed: NOT RUN/PENDING para el nuevo SHA. Sin retención de valores observados ni cambios de interfaz o autorización. Composición, referencias, formatos, validación integral E2E y gate visual pendientes.

## M2 — decimosexto incremento

- PR #38: SHA `cdb68028af606311c9e0fdae28c2d7f46bb54fca`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46514012095)); squash merge `c2dade4d464c7899648fec144457c5ac448edc87`.
- RF-10/RF-26/RF-33/RF-39/RNF-02: composición allOf/anyOf/oneOf, hasta 16 ramas por operador y límites compartidos de compilación; evaluación acotada a un millón de visitas/costos, agotamiento INCONCLUSIVE, ramas no soportadas invalidan el schema, valores y nombres observados no retenidos. Se admite composición sin tipo explícito cuando no existen siblings estructurales ni nullable. Pruebas core e integración HTTP sintética: NOT RUN/PENDING en nuevo SHA. Referencias de schema, formatos, not, conditional schemas, aceptación visual y E2E pendientes.

## M2 — decimoséptimo incremento

- PR #39: SHA `bbcaff74c1c87fd434f32c28e79c1d9f9cf39439`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46514444088)); squash merge `86f071f4e73a3d8c10ac42142e7272f742c8df63`.
- RF-03/RF-10/RF-26/RF-33/RF-35/RF-39/RNF-02/RNF-03: referencias puras a componentes de schema del mismo documento (JSON/YAML), cadenas y composición/descendientes, ciclo estructural y límites de compilación; diagnósticos consumidos únicamente tras compilación completa. Se conservan diagnósticos de referencias externas, destinos ausentes, siblings, recursos con $id y schemas no soportados. Pruebas core e integración loopback good/regressed: NOT RUN/PENDING en nuevo SHA. Sin resolución entre archivos, anchors, otros destinos internos, schemas recursivos ni gate E2E completo.

## M2 — decimoctavo incremento

- PR #40: SHA `28968bac3c906cf57029baa66414b1cae0d082ac`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46515303884)); squash merge `85dd65dd2e6ae0e16fd0d81d1136c8aad52364a5`.
- RF-10/RF-26/RF-33/RF-39/RNF-02: not en ambos dialectos, boolean schemas e if/then/else en OpenAPI 3.1, con ramas compiladas antes de evaluar, selección condicional, límites compartidos y agotamiento INCONCLUSIVE, nunca invertido en PASS. Las ramas no soportadas invalidan el schema aun si no se seleccionan. Pruebas core e integración HTTP: NOT RUN/PENDING para nuevo SHA. No se admiten condicionales/boolean schemas 3.0, then/else sin if, ni siblings estructurales sin tipo explícito; otros keywords, gate visual y E2E integral pendientes.

## M2 — decimonoveno incremento

- PR #41: SHA `b4d13c7cd9a52e9032467abbdcf2aad1666dcd73`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46515779958)); squash merge `d2329dac7ad4aafeb465d2ac7abed4cc67d3d220`.
- RF-10/RF-26/RF-33/RF-39/RNF-02/RNF-03: enum de escalares (3.0/3.1) y const escalar (3.1), hasta 64 entradas y strings de 1024 unidades UTF-16; igualdad tipada sin coerción, números declarados restringidos a enteros seguros canónicos y observaciones decimales exactas. Valores observados transitorios solo para evaluación, resultados sin literales. Pruebas unitarias y HTTP sintéticas: NOT RUN/PENDING para nuevo SHA. Enum/const de arrays/objetos, números declarados fraccionarios, otros formatos, aceptación visual y E2E integral pendientes.

## M2 — vigésimo incremento

- PR #42: SHA `2adc3cbfaf4bd4ccea5175d1d4ecad9d3afaf661`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46516419401)); squash merge `4e7f3ecc3f164c754397fe6da513c198c9cc415f`.
- RF-10/RF-26/RF-33/RF-39/RNF-02/RNF-03: formatos date (calendario gregoriano), uuid (representación textual), ipv4 (decimal canónico), int32 e int64 (rangos exactos con BigInt) en ambos dialectos. Formato requiere tipo explícito compatible y se aplica a instancias de ese tipo; formatos desconocidos invalidan la regla completa. No DNS, resolución externa ni valores observados en resultados. Pruebas unitarias e integración HTTP: NOT RUN/PENDING en nuevo SHA. date-time, email, URI, otros formatos, aceptación visual y E2E integral pendientes.

## M2 — vigésimo primer incremento

- PR #43: SHA `7266b302e5e198b982ed76fc979c502b32b8eb9d`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46516838017)); squash merge `85850ccca49e1962464e5a580800609f6f4d44e7`.
- RF-10/RF-26/RF-33/RF-39/RNF-02/RNF-03: date-time y time con fecha gregoriana, reloj y offset RFC 3339; segundos intercalares potencialmente válidos quedan INCONCLUSIVE (observationLimit, cronología no verificada), incluso bajo negación/composición/condicional. IPv6 sin zone ID y hostname ASCII acotado, sin DNS. Pruebas positivas, negativas y fixture HTTP: NOT RUN/PENDING para nuevo SHA. Email, URI, IDN Unicode, otros formatos, gate visual y E2E pendientes.

## M2 — vigésimo segundo incremento

- PR #44: SHA `a4b4bba66a21298e532ed3003ff2145002267043`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46517242496)); squash merge `294f459ea67e547a3e68b380085d72b98d9710ca`.
- RF-07/RF-11/RF-26/RF-33/RF-39/RNF-02/RNF-03: una expectativa manual JSON Pointer por preview, exists/absent y tipos JSON incluyendo null e integer exacto, límites de pointer y tokens RFC 6901, sin acceso a prototipos. Hash del plan y autorización invalidados al modificar expectativa; Control Center EN/ES/PT-BR y revisión explícita. Solo JSON completo UTF-8, sin retención de valores observados. Pruebas core, integración HTTP, consentimiento y render: NOT RUN/PENDING en nuevo SHA. Igualdad, rango, longitud, contains, uniqueBy, gate visual físico y E2E integral pendientes.

## M2 — vigésimo tercer incremento

- PR #45: SHA `5bd0aad903e863120f936ec94aab0333354a3278`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46518030071)); squash merge `721cff9e9bf79170bd5d29076414ed187f1fbbd1`.
- RF-07/RF-11/RF-26/RF-33/RF-39/RNF-02/RNF-03: equals escalar JSON con decimales exactos y sin coerción, range inclusivo de enteros seguros declarados, length inclusivo por puntos de código Unicode; operandos acotados y validados, incluidos en hash y revisión del plan. Configuración nativa EN/ES/PT-BR, valores esperados sintéticos explícitos, resultados sin valores observados. Pruebas core, HTTP y consentimiento: NOT RUN/PENDING en nuevo SHA. Rango con límites fraccionarios, igualdad estructural, contains, uniqueBy, múltiples expectativas y gate visual/E2E pendientes.

## M2 — vigésimo cuarto incremento

- PR #46: SHA `faa77e6d62e1a4a2694f21612799f9e0033967e9`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46519979422)); squash merge `17a899b3e173c93a332025c888306b996e21d7ac`.
- RF-07/RF-11/RF-26/RF-33/RF-39/RNF-02/RNF-03: igualdad JSON estructural y contains de valor completo en arrays, sin coerción; objetos por claves exactas, arrays ordenados, decimales exactos, parser acotado y resultados sin valores observados. Operando explícito en plan y consentimiento; configuración EN/ES/PT-BR. Tests positivos, negativos y HTTP sintético: NOT RUN/PENDING para el nuevo SHA. uniqueBy, múltiples expectativas y gate visual/E2E pendientes.

## M2 — vigésimo quinto incremento

- PR #47: SHA `4715ca261c939226aa0d55129e213adb1fa59ba4`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46520528020)); squash merge `58791af0f82958da248c16e68e5ec092853dd36c`.
- RF-07/RF-11/RF-26/RF-33/RF-39/RNF-02/RNF-03: uniqueBy de escalares, pointer relativo a cada elemento, claves presentes y tipadas, igualdad decimal exacta normalizada, Set transitorio acotado por parser; array vacío satisface unicidad, claves ausentes o estructurales FAIL, sin retención de claves observadas. Configuración, hash y consentimiento EN/ES/PT-BR. Tests unitarios, HTTP good/regressed, invalidación y render: NOT RUN/PENDING para nuevo SHA. Múltiples expectativas, rangos fraccionarios, gate visual/E2E pendientes.

## M2 — vigésimo sexto incremento

- PR #48: SHA `bed6efe0b0ffc6c556092660688cad27dd35882c`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46522428403)); squash merge `4908c7246da9527b434fc999637f06a6c5d67d10`.
- RF-07/RF-11/RF-26/RF-33/RF-39/RNF-02/RNF-03: hasta cuatro aserciones JSON Pointer ordenadas por una única solicitud; lista acotada e inmutable, duplicados rechazados, cada operando y orden incluidos en hash y consentimiento. Se preserva compatibilidad con una expectativa previa. Alta/edición/baja EN/ES/PT-BR, resultados individuales y resumen sin PASS parcial, sin retención de observaciones. Pruebas de límite, hash, consentimiento, HTTP real y render: NOT RUN/PENDING para nuevo SHA. Rangos fraccionarios, gate visual y E2E integral pendientes.

- CI del primer candidato `dd4c1216f9568579bb6e099c260743a2f6de309a`: [Quality FAIL](https://github.com/Drako01/contractivo/actions/runs/46523459642), `pnpm typecheck` TS18048 en validación de lista; pruebas/build/smoke omitidos por CI. Corrección de narrowing desde `unknown` sin relajar validación; nuevo resultado PENDING.

## M2 — vigésimo séptimo incremento

- PR #49: SHA `ab8fbe9560fdac8ad4d00858757b611dde4b1c15`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46523879660)); squash merge `86998afd6990348dfe564538a22c8c5cc025fdcf`.
- RF-07/RF-09/RF-26/RF-33/RF-39/RNF-02/RNF-03: status HTTP final manual mediante hasta ocho alternativas exactas, clases o intervalos inclusivos, independiente de cobertura declarada; plan/hash/consentimiento, validación previa al transporte, resultado sin cuerpo ni cabeceras, configuración EN/ES/PT-BR. Tests unitarios, HTTP real, consentimiento y render: NOT RUN/PENDING para nuevo SHA. Igualdad de headers, gate visual y E2E integral pendientes.

## M2 — vigésimo octavo incremento

- PR #50: SHA `2d3bb7635f0640eb7c8c720d15f4fcdff4c570c0`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46524408929)); squash merge `c4289a520f1c095fc9efd789621b3f06209617f5`.
- RF-07/RF-09/RF-11/RF-26/RF-33/RF-39/RNF-02/RNF-03: hasta cuatro cabeceras explícitas de allowlist fija de metadatos HTTP; existencia, ausencia, igualdad exacta de valor único y tipo base de Content-Type. Sin inspección de cookies/credenciales/redirecciones; valores observados transitorios, duplicados de igualdad INCONCLUSIVE, configuración y resultado EN/ES/PT-BR. Rango de JSON Pointer admite límites decimales exactos acotados, count mide elementos de array o propiedades de objeto con límites enteros seguros. Se conservan hash y consentimiento exactos. Tests unitarios, HTTP real, privacidad y manipulación del plan: NOT RUN/PENDING para nuevo SHA. Headers personalizados y sensibles no admitidos, parámetros de media type sin validación semántica, gate visual/E2E pendientes.

## M2 — vigésimo noveno incremento

- PR #51: SHA `90d7cf5e164ca9c7705757a7e763a7d8e614ba7c`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46525082724)); squash merge `d1ee2c2f5ce8d8315b47021c23cdfb159b7b3bad`.
- RF-10/RF-11/RF-35/RF-39/RNF-02/RNF-03: enum/const estructurales acotados, igualdad por claves exactas/orden de arrays y decimales observados exactos; literales numéricos declarados solo enteros seguros de fuente exacta. uniqueItems estructural mediante identidad canónica transitoria y presupuesto compartido. En 3.1 prefixItems y cola items, contains/minContains/maxContains, dependentRequired, propertyNames; restricciones estructurales requieren tipo explícito, ramas desconocidas UNSUPPORTED. UI existente de schema EN/ES/PT-BR sin valores observados. Tests unitarios, límites, dialectos, HTTP good/regressed: NOT RUN/PENDING para nuevo SHA. Formatos restantes, límites decimales declarados, gate visual/E2E pendientes.

## M2 — trigésimo incremento

- PR #52: SHA `8f3482681d4be4763024cbd0af630d663606690f`, Quality PASS ([Quality](https://github.com/Drako01/contractivo/actions/runs/46526134079)); squash merge `195ee109e6f1d07812f0ac1c17220c8b3615f7b2`.
- RF-10/RF-35/RF-39/RNF-02/RNF-03: dependentSchemas 3.1 con evaluación de objeto completo ante presencia de clave, compilación exhaustiva y presupuesto existente; formatos json-pointer, relative-json-pointer (sintaxis sin manipulación de índices) y byte (base64 estándar, bits no canónicos inconclusos). No se resuelven punteros ni decodifican bytes, no se retienen valores observados. Tests unitarios/HTTP: NOT RUN/PENDING para el nuevo SHA; gate visual, formatos restantes y E2E pendientes.

## M2 — trigésimo primer incremento

- PR #53: SHA `2762f40951bd44288bbf568a3b49db0a2a8f753d`, Quality PASS (frozen install, typecheck, tests, build y Extension Host real; [Quality](https://github.com/Drako01/contractivo/actions/runs/46527365417)); squash merge `607d6f4e18e588c2d0d927e650cdd86d14065b60`.
- RF-02/RF-06/RF-07/RF-08/RF-26/RF-33/RF-39/RNF-02/RNF-03: captura nativa de hasta 12 parámetros escalares sintéticos declarados, path simple de segmento completo y query form, valores ASCII sin delimitadores, tipos string/integer/boolean sin coerción, opcionales omitibles, exclusión de formatos no soportados y nombres potencialmente sensibles. Hash y revalidación del plan y reconstrucción en transporte y vínculo de targets literales a identidad de operación, valores ocultos en webview, URL exacta en consentimiento nativo. Tests de parser, plan, privacidad, HTTP real y negativos: NOT RUN/PENDING para el nuevo SHA. Encoding general, parámetros complejos, secretos, headers/cookies/body y aceptación visual E2E siguen pendientes.

## M2 — trigésimo segundo incremento

- PR #54: SHA `e131f4e7b9c2508875222994aa2b026a75e1cbb7`, Quality PASS (frozen install, typecheck, tests, build y Extension Host real; [Quality](https://github.com/Drako01/contractivo/actions/runs/46528201453)); squash merge `699a3650110f9753e4121abd690eee73d07d081f`.
- RF-02/RF-06/RF-07/RF-08/RF-26/RF-33/RF-39/RNF-02/RNF-03: arrays homogéneos de 1–16 ítems de tipo string/integer/boolean/number, path simple CSV, query form CSV o repetido (explode default true), spaceDelimited/pipeDelimited sin explode, delimitadores generados únicamente por serializer, número decimal exacto acotado sin exponente, metadata, entrada y edición nativas en EN/ES/PT-BR conservando aserciones, ocultamiento de valores, hash exacto con modo y orden, reconstrucción independiente del target. Tests unitarios, negativos, plan, privacidad y HTTP real: NOT RUN/PENDING para nuevo SHA. No se admiten arrays vacíos, objetos, restricciones de schemas, encoding general, headers/cookies/body ni secretos. Gates parciales abiertos.

## M2 — trigésimo tercer incremento

- PR #55: SHA `16562fa85537d335b7d82cd765581e55ae8285aa`, Quality PASS (frozen install, typecheck, tests, build y Extension Host real; [Quality](https://github.com/Drako01/contractivo/actions/runs/46528998021)); squash merge `cdb5d0cca45494efc6afd1445ba01def0c71cf93`.
- RF-02/RF-06/RF-07/RF-08/RF-26/RF-33/RF-39/RNF-02/RNF-03: objetos cerrados de 1–8 campos escalares con required explícito, path simple CSV/pares, query form CSV/expandido y deepObject con explode true, metadata inmutable, orden canónico de claves, colisiones de query excluidas antes de captura y en reconstrucción, entrada y edición nativas EN/ES/PT-BR, valores ocultos, hash y consentimiento exactos. Tests unitarios, negativos, privacidad y HTTP real: NOT RUN/PENDING para nuevo SHA. Objetos anidados, restricciones adicionales, cuerpos, headers/cookies, credenciales y aceptación visual integral pendientes.

- Quality inicial de #56: 180 PASS / 1 FAIL en test de objeto no ejecutable: el parser rechaza claves peligrosas con `UNSAFE_KEY` antes de construir inventario. Se corrige el test para exigir ese rechazo temprano, sin relajar seguridad; nuevo CI PENDING. [CI inicial](https://github.com/Drako01/contractivo/actions/runs/46529581701).

## M2 — trigésimo cuarto incremento

- PR #56: SHA `a6ed38eb9c4cd1a120463818168db5b6cb0db7a0`, Quality PASS (181 PASS, 0 FAIL, build y Extension Host real; [Quality](https://github.com/Drako01/contractivo/actions/runs/46531454599)); squash merge `f0ad592b9db020ccbc9184762d6ba64adc05fdbd`.
- RF-02/RF-06/RF-07/RF-08/RF-26/RF-33/RF-39/RNF-02/RNF-03: validación de parámetros escalares, arrays homogéneos y objetos planos cerrados mediante compilación del schema acotado existente; límites de longitud/cardinalidad, enum/const, formatos soportados, mínimo/máximo inclusivo/exclusivo y multipleOf de fuente entera exacta, uniqueItems, contains y dependentRequired 3.1. JSON de evaluación transitorio con lexemas decimales exactos, PASS requerido antes de crear/editar/revalidar el plan, sin valores declarados/ingresados en webview. Mensajes EN/ES/PT-BR, tests JSON/YAML, negativos, plan, privacidad y HTTP real: NOT RUN/PENDING para nuevo SHA. Regex, formatos no admitidos, límites decimales declarados y gates E2E siguen pendientes.

- Quality inicial de #57: 192 PASS / 1 FAIL, falso positivo de privacidad por búsqueda de `second` que coincide con `class="secondary"` del HTML. Se sustituyen ambos valores de prueba por canarios inequívocos y se verifica que la clase legítima sigue presente; no se relaja ninguna aserción de privacidad. [CI inicial](https://github.com/Drako01/contractivo/actions/runs/46532063462). Nuevo CI PENDING.

## M2 — trigésimo quinto incremento

- PR #57: SHA `4d24da4bcb2e23776d11afc55b3386d93277bb3f`, Quality PASS (193 PASS, 0 FAIL, build y Extension Host real; [Quality](https://github.com/Drako01/contractivo/actions/runs/46532280266)); squash merge `307d32ba0f5b74fa2bcc7892d6ad3ee1caeb49f8`.
- RF-02/RF-06/RF-07/RF-08/RF-26/RF-33/RF-39/RNF-02/RNF-03: path label/matrix para primitivos, arrays homogéneos y objetos cerrados; 12 combinaciones de tipo/estilo/explode, default false, modo incluido en hash, exclusión de puntos ambiguos en label explode de colecciones, delimitadores producidos únicamente por serializer, validación de constraints, captura/edición nativa y metadata redactada. Tests unitarios, negativos, privacidad, hash y HTTP real: NOT RUN/PENDING para nuevo SHA. Se separa presentación del producto de evidencia de desarrollo y se actualiza mandato permanente; gates E2E y demás capacidades pendientes.

## M2 — trigésimo sexto incremento

- PR #58: SHA `44f35045da1bb8885c5aa830196009afa1c577e8`, Quality PASS (202 PASS, 0 FAIL, build y Extension Host real; [Quality](https://github.com/Drako01/contractivo/actions/runs/46533005938)); squash merge `a576fbd150b7cba724723541f1acbbd649a13361`.
- RF-02/RF-06/RF-07/RF-08/RF-26/RF-33/RF-39/RNF-02/RNF-03: headers declarados sintéticos allowlist, simple escalares/arrays/objetos CSV o pares, nombres case-insensitive, límites 4/256/1024, rechazo de cabeceras sensibles/routing/framing y de colisiones, validación contractual, preview/edición/consentimiento, valores exactos únicamente en aprobación nativa, metadata webview solo nombres EN/ES/PT-BR. Revalidación de planes con bindings contra inventario antes de IO, transporte reconstruye headers desde bindings y mantiene identity/close. Tests JSON/YAML, negativos, hash, privacidad, loopback: NOT RUN/PENDING para nuevo SHA. Headers generales, secretos, cookies, cuerpos, E2E integral pendientes. README intacto.

## M2 — trigésimo séptimo incremento

- PR #59: SHA `b32aecf1be4a254905fdc0e679d8c4215c10bab5`, Quality PASS (212 PASS, 0 FAIL, build y Extension Host real; [Quality](https://github.com/Drako01/contractivo/actions/runs/46534291673)); squash merge `13d8bbebd308e4aba0345c87724075341ce65a8b`.
- RF-02/RF-06/RF-07/RF-08/RF-09/RF-26/RF-33/RF-39/RNF-02/RNF-03: POST local descartable exclusivamente opt-in con schema objeto cerrado JSON requerido; límites 4096 bytes/128 nodos/8 niveles/16 campos o ítems, validación de claves sensibles y duplicadas, precisión exacta, reuso de schema, parámetros y plan; hash del cuerpo, captura/edición nativa, confirmaciones reforzadas de efectos/precondiciones/cleanup manuales, transporte con inventario obligatorio y content-type/length derivados; redacción panel/evidencia EN/ES/PT-BR. Tests unitarios, negativos, JSON/YAML, consentimiento y HTTP real: NOT RUN/PENDING. Precondiciones/cleanup automatizados, mutaciones generales, otros media types y E2E pendientes. README intacto.

## M2 — trigésimo octavo incremento

- PR #60: SHA `563c95c46538783074581f1dcc6757bbd9096360`, [Quality PASS](https://github.com/Drako01/contractivo/actions/runs/46535239763); squash merge `66719df48d79d111d618ca8f867c2d36d587cb96`.
- RF-02/RF-06/RF-07/RF-08/RF-09/RF-13/RF-26/RF-33/RF-39/RNF-02/RNF-03: PUT/PATCH JSON descartable con opt-in explícito y schema cerrado requerido; DELETE sin requestBody con path requerido y bindings revisados. Métodos incluidos en hash, inventario actual obligatorio antes de IO, confirmaciones reforzadas, sin retry, metadata EN/ES/PT-BR y reutilización de aserciones. Tests unitarios, HTTP real, privacidad, rehash, cancelación y edición: NOT RUN/PENDING para el nuevo SHA. No cleanup automático, secretos, destinos externos, mutaciones generales ni gates E2E aprobados. README intacto.

## M5 — primer incremento (evidencia de solicitud individual)

- PR #61: SHA `10736d7978e0ffe952c20461249b140cc57aedaa`, [Quality PASS](https://github.com/Drako01/contractivo/actions/runs/46536114882); squash merge `a6373356d5094df4dc6466d7a660126544a4e284`.
- RF-22/RF-23/RF-24/RF-25/RF-26/RF-33/RF-35/RF-39/RNF-03/RNF-07/RNF-08/RNF-09: proyección versionada de observación y resultados, digest, recuentos, status operacional separado, historial por root acotado y volátil, baseline explícito, comparación de GET/HEAD con configuración exacta y equivalencia de fixture confirmada por el usuario. JSON, Markdown y JUnit revisables; archivo nuevo de nombre generado en raíz local mediante publicación atómica sin overwrite, o copia explícita. HMAC privado de sesión no exportado, sin cuerpo, URL, headers, bindings, operandos ni rutas en evidencia. Tests de unidad, HTTP real, export, aislamiento, retención, negativos y render: NOT RUN/PENDING. Persistencia, importación, escenarios, fixture fingerprint automático, gate visual y E2E integral pendientes; no cerrar RF. README intacto.

## M5/M6 — validación, importación y CLI de solicitud individual

- PR #62: SHA `88cf352d9f88bd013c9b13cc1d5c9d2a9c54ee80`, [Quality PASS](https://github.com/Drako01/contractivo/actions/runs/46538140743); squash merge `6f97df721eacc86801c0ee9e95911fedb1f980f4`.
- RF-02/RF-05/RF-06/RF-07/RF-08/RF-09/RF-10/RF-11/RF-22/RF-23/RF-24/RF-25/RF-26/RF-27/RF-28/RF-33/RF-35/RF-39/RNF-02/RNF-03/RNF-07/RNF-08/RNF-09: parser estricto de evidencia v1 y control JSON, digest/semántica/recuentos y proyección canónica, lectura acotada compartida, import JSON explícito con procedencia no autenticada y no comparable; aislamiento, deduplicación, conflicto y retención. CLI validate/plan/run/report/gate de solicitud individual GET/HEAD con config/contrato exactos, aprobación hash/fecha/opt-in y revalidación antes de IO, cancelación, reportes y gate strict. No dependencias nuevas; bundle Node 22. Tests unitarios, integración HTTP real, negativos, UI/i18n y subprocess CLI: NOT RUN/PENDING para nuevo SHA. No se acredita comparación externa, persistencia entre reinicios, escenarios, mutaciones CLI, instalación multiplataforma, gates visuales/E2E. README intacto.

- Corrección CI #63: SHA inicial `73e1571d86129e5239a3f706c705579f4030c9d7`, [Quality FAIL](https://github.com/Drako01/contractivo/actions/runs/46539097017), typecheck PASS; 246 PASS/1 FAIL. El test de privacidad de importación usaba `a` × 32 tanto como runId como nonce CSP, produciendo un falso positivo en búsqueda de HTML. Se separan ambos identificadores y se refuerzan controles de presencia en workspace confiable y ausencia de ambos IDs/sección/acción en workspace no confiable o sin proyecto. No se altera lógica productiva ni se relajan gates. Nuevo CI PENDING; build y Extension Host del intento inicial SKIP.

## M3 — escenarios secuenciales y selección CLI

- PR #63 Quality PASS, SHA `225dc575bc70ede8af078c588ab4f53ab6f13e96`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46539293778), squash `3695e9035ab0ffe2325e47c961f79d933630da43`.
- RF-07/08/12/25/27/28/35/38/39; RNF-02/03/07/08: DSL JSON v1 de hasta 8 pasos GET/HEAD, dependencias anteriores, selección por tag con cierre transitivo y omitidos explícitos, mismo destino loopback, plan offline y hash ligado a inputs exactos y selección, relectura antes de cada IO, presupuesto global 120 s, cancelación, dependencia fallida bloqueada e independientes ejecutables, evidencia redactada por paso y digest agregado. CLI scenario-plan/scenario-run. PR #64 Quality PASS, SHA `eedbd46f6e1a9c22c363aca2a946f57073b1b3da`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46539890524), squash `8b3747a283600c52b40b29c656a8c6b6d7a92e65`. Sin variables dinámicas, mutaciones, cleanup, persistencia de escenarios, UI o importación de evidencia agregada; gates parciales.

## M3/M5/M6 — evidencia agregada y gates de regresión

- PR #64 Quality PASS, SHA `eedbd46f6e1a9c22c363aca2a946f57073b1b3da`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46539890524), squash `8b3747a283600c52b40b29c656a8c6b6d7a92e65`.
- RF-12/22/23/25/27/28/35/38/39; RNF-02/03/07/08/09: evidencia agregada de escenario v1 con proyección canónica estricta, validación de informes anidados y partición de pasos, export JSON/Markdown/JUnit y gate strict de escenarios. Comparación CLI de solicitud y escenario con reconstrucción offline de planes exactos desde archivos actuales y timestamps originales, confianza y equivalencia de fixture explícitas, clasificación conservadora y gate regression-only; ausencia de evidencia bloquea. Export agregado atómico sin overwrite. CI NOT RUN/PENDING para nuevo SHA. Sin autenticación criptográfica de procedencia ni equivalencia automática, sin variables dinámicas, mutaciones o cleanup.

- RF-12/24/25/26/33/35/38/39: Control Center central con selección nativa de escenario JSON, tag opcional, revisión exacta de requests y aserciones en modal, consentimiento por hash, cancelación nativa y revalidación de contexto antes de IO. Importación de agregado con revisión de procedencia no autenticada, último reporte por root en memoria, purga por trust/root, resumen sin valores en webview, exportación revisada JSON/Markdown/JUnit o clipboard, textos EN/ES/PT-BR. Motor compartido en application, wrappers CLI compatibles. Gate de UI real interactiva y persistencia siguen pendientes.

- RF-02/06/27/31/35/39: generación offline reproducible por seed uint32 y máximo 8 candidatos GET/HEAD literales con un único status 2xx exacto declarado, sin elegir resultados ambiguos, sin parámetros, sin ejemplos, sin tráfico ni autorización, reporte de elegibles/excluidos y configuraciones revisables. Solo positivos, negativos y fixture generation avanzados pendientes. CI NOT RUN/PENDING para el nuevo SHA.

## Cierre REST — lifecycle y cleanup

- PR #65 Quality PASS, SHA `c4c5610ea6f1a638be807b898e03af84f3378a6d`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46540990816), squash `f5032ab6497cc50b37132187576d75c25fc9f682`.
- RF-06/07/08/12/13/21/27/35/39: lifecycle CLI separado para fixture sintética estática: precondición GET 404, POST opt-in contractual, lectura 200, DELETE opt-in y observación final GET 404 del mismo recurso, mismo contrato/destino; hash exacto de las cinco configs, opt-in de red/mutación/cleanup, relectura antes de cada IO, cleanup una vez incluso ante fallo de creación, residuo desconocido ante ausencia no verificada. Config v2 de mutación solo habilitada en lifecycle; CLI/escenarios v1 conservan solo lectura. Sin autorización por defecto ni tráfico externo. Pruebas HTTP real NOT RUN/PENDING; no variables dinámicas ni cleanup tras cancelación/contexto inválido.

- RF-12/22/24/25/27/34/38/39; RNF-08/09: catálogo JSON durable de raíz explícita, CRUD/import de definiciones, duplicación, búsqueda por ID/tag, lectura y retención de informes individuales/agregados redactados y baseline persistido no autenticado. Escritura explícita con lease SHA-256 exacto, lock exclusivo, temp fsync y rename/link atómico, sin sobrescritura inicial ni fallback; rechazo de symlink, conflictos y corrupción. Máximo 32 escenarios/32 reportes/1 MiB y retención 30 días. CLI funcional, no restaura autorización ni claves HMAC; comparación de persistidos exige atestación explícita. UI integrada de catálogo y hardening de filesystem concurrente/plataformas siguen pendientes. Tests NOT RUN/PENDING.

- RF-06/07/12/21/26/27/33/35/38/39: DSL escenario v2 con captura tipada de un valor JSON Pointer entre hasta cuatro candidatos sintéticos preautorizados, dependencia directa obligatoria, binding escalar path/query de tipo contractual idéntico, precompilación de todas las variantes y hash conjunto. Captura transitoria únicamente tras PASS; valor ausente/no permitido genera INCONCLUSIVE y bloquea consumidores. UI nativa revisa variantes exactas; webview/evidencia no contienen valores. Evidencia v2 validada, comparación externa fail-closed por ahora. V1 y catálogo compatibles. Sin interpolación arbitraria, secretos, extracción libre ni mutaciones dinámicas. CI NOT RUN/PENDING.

- RF-05/07/08/14/15/16/17/27/35/39: matriz read-only bearer en loopback, solo operación con x-contractivo-auth-test true y único HTTP bearer declarado; identidades/roles/tenants etiquetados, casos positivos owner, denegación explícita 403/404 o anónimo 401/403/404 con controles positivos previos de owner/recurso y actor. Tokens resueltos únicamente después de aprobación, env aliases en CLI, distintos y sintácticamente seguros; no retención en plan/reporte/webview, no redirects/retries ni 500 como denegación. Hash exacto, relectura antes de cada IO. UI SecretStorage y TLS externo pendientes. CI NOT RUN/PENDING.

- RF-13/14/15/16/17/26/33/34/39: Control Center integra acciones nativas localizadas EN/ES/PT-BR para lifecycle, matriz y CRUD de catálogo; doble confirmación de limpieza, revisión de plan exacto, progreso/cancelación, resultado redactado copiable y guardas de root/trust. Tokens sintéticos por alias en SecretStorage con clave por raíz; se almacenan/eliminan por acción explícita y solo se leen después de aprobación de matriz. Webview recibe únicamente botones sin datos sensibles. CI pendiente; pruebas interactivas reales manuales pendientes.

- PR #66: Quality #133 [FAIL](https://github.com/Drako01/contractivo/actions/runs/46543798083) por TS2322 (Thenable de SecretStorage), corregido en `fad3effedf585d57b8709998e9d0fa56250376ab`. Quality #134 [FAIL](https://github.com/Drako01/contractivo/actions/runs/46543906450): typecheck PASS, 267 PASS/1 FAIL; cleanup DELETE 204 correctamente SKIP protocolExcluded en evidencia individual. Política específica lifecycle: solo se concluye cleanup PASS con 204 esperado y observado, status declarado/manual PASS, ningún otro incumplimiento y GET 404 posterior independiente PASS. Evidencia individual queda INCONCLUSIVE, gate strict intacto; no se acredita cuerpo en wire. Regresiones 204 sin ausencia y con expectativa manual no observable. CI candidato pendiente.

- PR #66 Quality #135 PASS (typecheck, test, build, Extension Host real Linux), SHA `7c487dcb02a07c97ab12d6291f1e1e55af6d6908`, [CI](https://github.com/Drako01/contractivo/actions/runs/46544242248), squash `60d2eb18a30e8684d51dc565baa0efa89a209fe0`.
- RF-18/13/21: fixture lifecycle v2 candidato: replay exacto una vez, clave sintética declarada x-contractivo-test-idempotency-key, consentimiento reforzado y conteos independientes 0/1/1/0 antes, después de create/replay y cleanup. No inferir efecto por respuesta idéntica. Bloqueo de replay si control falla; cleanup y residuo conservadores. CLI y UI localizadas; CI NOT RUN/PENDING.

- RF-19: paginación verificada sobre dataset sintético explícito de hasta 8 páginas y 32 IDs por página, orden exacto, unicidad global de IDs previstos, filtros y cursor/limit declarados, cadena terminal null, un solo origen/operación/bindings no cursor. Cada página compara respuesta transitoria sin exportar valores y bloquea la siguiente ante fallo. CLI y revisión nativa EN/ES/PT-BR. CI NOT RUN/PENDING.

- RF-30/36: importación offline Postman v2.0/2.1 y .bru individual estricto, solo candidatos GET/HEAD literales compatibles con contrato local, sin copiar origen, credenciales, scripts, headers, cuerpos o ejemplos; exclusiones y pérdidas explícitas. Consumer-check verifica expectativas de wire declaradas (operación, status exacto, media, headers requeridos, entradas) y consumer-plan/run comparte runner v1 con status 2xx exacto y aserciones de datos obligatorias. No subtyping schema ni Pact completo; CI NOT RUN/PENDING.

- RF-03/07/35: referencias JSON locales entre archivos mediante opt-in raíz x-contractivo-local-references:true, expansión pura con fragmentos contextuales, hasta 16 documentos/1 MiB/1000 refs, hash compuesto de bytes y grafo, sin red, traversal, symlinks, ciclos ni rebasing de recursos JSON Schema. Conserva comportamiento previo sin opt-in; YAML multiarchivo y números control no canónicos quedan fuera. CI NOT RUN/PENDING.

- RF-20/21/31: lifecycle v3 con transición PUT/PATCH positiva, observación de cambio de estado tipado, rechazo 400/409/422, lectura posterior idéntica y cleanup; flag confirm-transition. Config negativa v3 exclusiva del paso reject, x-contractivo-negative-test:true + disposable y schema cerrado, solo JSON seguro cuya violación esté demostrada, error body con expectativa explícita. Generador offline seed elimina un campo requerido de config válida; salida candidata sin autorización. CI NOT RUN/PENDING.

- RF-05/27/33: perfiles descartables persistentes por raíz explícita (máximo 16), almacenamiento v1, CRUD con lease SHA exacto y escritura atómica, selección nativa invalida plan/sesión previa. CLI profile-init/list/put/delete; EN/ES/PT-BR. Solo loopback sin secretos; política externa DNS/TLS permanece bloqueada. CI NOT RUN/PENDING.

- RF-22/23/24/25/28/29/39: validación canónica acotada de agregados lifecycle/transition/idempotency/paginación/matriz con motivos allowlist, evidencia individual reconciliada, digest, secuencia, residuo y exit; reportes JSON/Markdown/JUnit, gate estricto offline y catálogo. Comparación escenario v2 solo misma variante observada y consumidor que permita atestar captura no unívoca, bloqueo de no comparable. Vinculivo export opt-in basado en schema real `vinculivo-evidence-v1` de Drako01/vinculivo src/intelligence.ts (normalizeEvidenceReport), sin claims de autenticidad ni SHA Git inferido. CI NOT RUN/PENDING.

- RF-26/29/30/33/36/39/40: Control Center incorpora navegación por secciones, onboarding localizado, importación de colección, chequeo y ejecución de consumidor, candidatos negativos y exportación de evidencia validada/Vinculivo con revisión y guardas de raíz. Pruebas de roundtrip de agregados en lifecycle/matriz/paginación/transición. CI NOT RUN/PENDING; interacción visual real pendiente.

- RNF-01/04/10, RF-40: benchmark sintético de 500 operaciones, script de empaquetado VSIX con licencia, checksum y SBOM CycloneDX de dependencia runtime YAML, workflow manual con tres plataformas y Extension Host; sin publicación. Guía docs/RELEASE_CANDIDATE.md. Tooling VSCE fijado, dependencias transitivas de herramienta no congeladas. CI de release y verificación visual NOT RUN/PENDING.

- PR #67 Quality #137 [FAIL](https://github.com/Drako01/contractivo/actions/runs/46547118629), SHA `4097b2f16f06f3d9c470896981eed5bd28204819`: frozen install PASS; typecheck TS2345 por inferencia string de QuickPick; guardia explícita de formatos aplicada, revalidación pendiente.

- PR #67 Quality #138 [FAIL](https://github.com/Drako01/contractivo/actions/runs/46547227784), SHA `631460b0cefe2c5a589acc5a0f1ae60040c43247`, job 142301063945: typecheck PASS; 274 PASS, 1 suite FAIL por SyntaxError en fixture-lifecycle.test.mjs (contrato /effects). Se separó el schema de efectos y se corrigió la estructura del objeto; validación sintáctica del cuerpo JS PASS, suite completa PENDING. Sin desactivar pruebas ni alterar expectativas.


## Continuidad REST — referencias mixtas y validación local

- PR #67 Quality final PASS: SHA `24a35c57ac262d06eb77c138e02d0d86e063cb83`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46547439512), 281 PASS/0 FAIL/0 SKIP, frozen lockfile, typecheck, build y smoke Extension Host VS Code 1.99.0 trusted/restricted; squash `d673720e37d3ec5601393c149b34cacfec893535`. Los fallos intermedios quedan como histórico.
- RF-02/03/07/35/39: resolución explícita de grafos JSON/YAML/YML mixtos con parser YAML compartido, enteros canónicos, rechazo de alias/duplicados/tags/ciclos/traversal y presupuesto agregado antes de IO; digest vinculado a todos los bytes y grafo, sin modificar el digest JSON-only ni importación sin opt-in. Tests de grafos, cambios de digest, exclusiones y límites. CI NOT RUN/PENDING para candidato.
- RNF-04/06/10, RF-40: benchmark con hardware, warmup, 20 muestras, p95, incremento de RSS muestreado y modo strict; empaquetado Windows sin shell usando el entrypoint JS de pnpm. Gates de rendimiento, empaquetado/instalación, UI real y matriz multiplataforma NOT RUN/PENDING. No equivale a cierre REST; DNS/TLS externo, autorización mutante y otros criterios siguen abiertos. README y branding intactos.

- PR #68 primer [Quality FAIL](https://github.com/Drako01/contractivo/actions/runs/46548149182), SHA `774877f849b7264c55f7c87307f40414620fb391`: typecheck PASS, 283 PASS/1 FAIL, build/Extension Host SKIP; prueba de rechazo YAML no cerró. Se exige Number.isSafeInteger y token decimal canónico en el parser YAML de grafos opt-in (misma restricción que JSON de control), preservando importación YAML normal; casos fracción, entero inseguro, hexadecimal, -0 y no finito. Nuevo CI NOT RUN/PENDING.


## Continuidad REST — ejecución selectiva y consumidores

- PR #68 Quality final PASS: SHA `15884b6bdbd5e15f61705fdd11be798f534085f5`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46548300599), 284 PASS/0 FAIL/0 SKIP, typecheck/build/Extension Host real trusted/restricted PASS, squash `da33122eddbe52999d9ac7f10809ada2f1d8d880`.
- RF-07/12/26/27/28/33/36/38/39: selección intersecada por tag, ID de paso y operación GET/HEAD exacta; dependencias transitivas y omitidos explícitos; hash liga filtros y se revalida antes de cada IO. Selector nativo EN/ES/PT-BR en escenarios y consumidores. Corrección de revalidación consumer-mode, comando consumer-compare con reconstrucción offline y atestación explícita. Tests HTTP real de PASS, FAIL, regresión, aprobación cruzada bloqueada, selección y cero tráfico offline. CI NOT RUN/PENDING. No se acredita selección por rol en escenario autenticado, Pact completo, schema subtyping, DNS/TLS externo ni validación visual manual. README/branding intactos.


## Continuidad REST — matriz de autorización selectiva

- PR #69 Quality final PASS: SHA `d245a7a88ff6d99603bb3aad7b6df8306a8d17fe`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46548832113), 286 PASS/0 FAIL/0 SKIP, typecheck/build/Extension Host real trusted/restricted PASS, squash `754d997080baa79d02f5868e8f0dfd526342d192`.
- RF-07/14/15/16/17/25/26/27/33/38/39: matriz selectiva por rol/tenant/identidad con cierre de controles positivos, hash de selección y revalidación, resolución mínima de secretos y limpieza ante bloqueo/cancelación; evidencia v2 con partición explícita de casos omitidos, export Markdown/JUnit/Vinculivo, v1 compatible. Selector nativo EN/ES/PT-BR; pruebas HTTP reales, privacidad, gates y validación de reporte. CI NOT RUN/PENDING. Sigue limitada a lectura loopback; no acredita mutaciones autenticadas, DNS/TLS externo ni aceptación manual. README/branding intactos.


## Continuidad — release y Trusted Publishing

- PR #70 Quality final PASS: SHA `92aa82a237b958e65e6fa844a9380ba61cd1484d`, [Quality](https://github.com/Drako01/contractivo/actions/runs/46549245307), 287 PASS/0 FAIL/0 SKIP, typecheck/build/Extension Host real trusted/restricted PASS; squash `8f808248a168b2f6a98f04030f012fc5777b8f2d`.
- M8/M9, RF-40, RNF-04/06/10: workflow `publish.yml` basado en Vivativo, OIDC independiente por registro, autorización por cambio de versión vía PR o confirmación manual, candidato único con matriz reutilizable, smoke de VSIX instalado, SHA-256/SBOM/commit y attestation, publicación Marketplace/Open VSX y GitHub Release tras registros solicitados. Tests offline de autorización y huella; docs/RELEASE.md y CHANGELOG.md. Versión sin cambios; candidato/release real, configuración OIDC, disponibilidad y aprobación manual NOT RUN/PENDING. No implica cierre de REST ni publicación. README y branding intactos.


## Control Center — refresh visual

- Quality final PR #71: 290 PASS/0 FAIL/0 SKIP, frozen install, typecheck, build y Extension Host trusted/restricted PASS; [Quality](https://github.com/Drako01/contractivo/actions/runs/46549988058), squash `c764a658f2900b23e01b189c9b88fd95de15b2e4`.
- RF-26/33/40, RNF-05: sistema visual compartido inspirado en Vivativo, botones con superficies sólidas y borde, iconografía SVG local y decorativa, estados vacíos, títulos localizados, orden contrato → revisión, adaptación responsive y preferencias de contraste/movimiento. README orientado al producto con dos previews vectoriales identificadas como conceptuales. Pruebas de render y bridge; CI PENDING. Capturas reales, contraste medido, foco interactivo, 320px/200% y revisión visual humana pendientes; no cerrar gate visual ni release por este cambio.

- PR #72 Quality inicial [FAIL](https://github.com/Drako01/contractivo/actions/runs/46552525656), 290 PASS/1 suite FAIL: expresión regular mal escapada en el nuevo test visual. Typecheck PASS; se sustituye por dos comprobaciones literales equivalentes sin desactivar cobertura; nuevo CI PENDING.


## Preparación de primera distribución 0.1.0

- PR #72 final [Quality PASS](https://github.com/Drako01/contractivo/actions/runs/46552667060), SHA `4b86a7db7598e57b7313938e989e0ec420a2aa3f`, 292 PASS/0 FAIL/0 SKIP, typecheck/build y Extension Host 1.99.0 trusted/restricted PASS; squash `b4c2c7a1521c1ae9fc65f3a0fbd8c2b3051cd29a`.
- Owner autoriza primera distribución 0.1.0. Manifest sin cambios; changelog preparado y empaquetado, ruta de dispatch manual. CI candidato PENDING; publicación, OIDC, capturas reales y gates manuales no acreditados. No cerrar checklist ni afirmar disponibilidad hasta evidencia real.


## 0.1.1 — icono comercial y publicación automática

- Owner autoriza incremento 0.1.1 y prueba de publicación por merge. Manifest apunta a PNG canónico 256×256; asset anterior 128×128 tenía cabecera PNG válida, por lo que la ficha Open VSX Deactivated sin latest no demuestra defecto del paquete. Allowlist `files`, verificación de identidad/PNG/dimensiones/bytes canónicos antes de packaging y comprobación en VSIX instalado; tests negativos. CI PENDING.
- Open VSX: captura owner muestra Deactivated y sin Trusted Publisher. Configurar OIDC cuando exista versión activa; no se acreditó disponibilidad de tiendas ni se cierran gates visuales/manuales. Workflow publish mantiene controles y no usa PAT persistente.


## Corrección del empaquetado 0.1.1

- Owner reporta en Windows Node 24.22.3: VSCE 3.2.0 rechaza patrones README.md/CHANGELOG.md por normalización de nombres; el cleanup EBUSY enmascara el error inicial. Se eliminan únicamente esos patrones (VSCE incluye ambos automáticamente), se conservan los documentos en staging, reintentos de limpieza y warning no enmascarante. Quality PR ahora empaqueta VSIX real y verifica presencia de ambos documentos e icono canónico byte por byte; test de regresión de manifest. No se incrementa versión: el fallo reportado no produjo VSIX. CI PENDING; disponibilidad de registros no acreditada.

- PR #75 Quality [FAIL](https://github.com/Drako01/contractivo/actions/runs/46554310529): 295 PASS/0 FAIL, typecheck/build PASS, VSIX generado (161.91 KB), gate de inspección detectó changelog ausente. VSCE incluye readme.md automáticamente pero changelog requiere patrón explícito en minúsculas. Se normaliza staging de ambos documentos y se incluye changelog.md explícitamente; gate real permanece intacto. Nuevo CI PENDING.

- PR #75 job 142326005316: 295 PASS/0 FAIL, VSCE todavía rechazó changelog.md como patrón no usado. Se elimina `files` del manifest y se usa `.vscodeignore` en el staging aislado que ya copia exclusivamente los archivos de distribución; se conserva el changelog, el PNG canónico y el gate de inspección ZIP sin `--allow-unused-files-pattern`. Se ajusta el test de manifest; CI PENDING. No se afirma empaquetado exitoso hasta nuevo CI.


## 0.1.2 — validación de publicación automática

- PR #75 final [Quality PASS](https://github.com/Drako01/contractivo/actions/runs/46554738152), SHA `ab18a0abf499b221a97ae9a902aa31b800b20f05`, 295 PASS/0 FAIL/0 SKIP, typecheck/build, VSIX 0.1.1 (13 archivos, 162.69 KB), README/changelog/PNG 256px canónico verificados y Extension Host trusted/restricted PASS. Squash `364a8ae189f868198f97e6c34078a0cc0e1f6051`.
- Owner confirma 0.1.1 publicada en Open VSX y autoriza publicación automática 0.1.2. Cambio acotado: aclarar configuración sin tráfico y persistencia explícita de perfiles en EN/ES/PT-BR; bump manifest y changelog, sin cambios al bridge, motores ni identidad. CI, publicación OIDC de ambas tiendas y GitHub Release PENDING; no se afirma que estén disponibles hasta verificar evidencia.


## 0.1.2 — corrección de identidad de archivos en Windows

- PR #76 merge `97fa92e86b5658d8746ba9444adaa3ca96be1e8d`. [publish](https://github.com/Drako01/contractivo/actions/runs/46555598932): autorización PASS, Linux/macOS PASS, Windows job 142329827651 253 PASS/42 FAIL, `SOURCE_CHANGED` en comparación lstat/fstat de workspace-text.ts. Publicaciones y GitHub Release SKIP. Causa probable: dev=0 de lstat Windows frente a serial del volumen fstat en Node 22.16.0; no se midieron los valores originales del job.
- RF-01/02/03/24/34/39, RNF-03/04/09/10: snapshots bigint con identidad exacta; excepción direccional de dev desconocido únicamente Windows path→handle, confirmación mediante segundo descriptor y comparación estricta path→path/handle→handle; tests positivos/negativos y Quality Windows real sin omitir tests ni packaging. CI PENDING. Versión 0.1.2 sin cambios porque publicación anterior quedó SKIP; requerirá dispatch manual de nuevo SHA tras merge. No se cierran gates sin evidencia.


- PR #77 merged `7217a316353727308da2086511f437617a00d9fa`; [Quality](https://github.com/Drako01/contractivo/actions/runs/46557392885) Linux and Windows jobs PASS, including Windows package. RF-26/40: fix README images stripped by packaging; render existing SVG concepts as PNG, preserve HTTPS raw links, validate assets and actual VSIX README. Conceptual previews only; visual acceptance remains pending. Version 0.1.2 retained, prior publish skipped registries. CI PENDING.
