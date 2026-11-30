# Roadmap — de fundación a producto estable

Fuente de alcance: [PRODUCT_SCOPE](PRODUCT_SCOPE.md). Estado: M1 en implementación; los hitos posteriores siguen pendientes. La versión es objetivo, no publicada. Hitos ordenados por dependencia y con salidas verificables; no fechas ficticias.

| Hito | Objetivo | Dependencia | RF | Gate |
| --- | --- | --- | --- | --- |
| M0 Foundation | Docs, identidad, roadmap, alcance, riesgos | Ninguna | — | Revisión owner, links/asset check |
| M1 0.1.0-dev | Repo pnpm, core tipos, importador OpenAPI, selector, UI shell, fixtures | M0 | 01–04, 26, 35 | Parseo 3.0/3.1, errores y trust, tests |
| M2 0.2.0-dev | Entornos, requests, plan hash, transporte, aserciones HTTP/schema/datos | M1 | 05–11, 39 | Red explícita, limits, TLS, negativos y cancel |
| M3 0.3.0-dev | Escenarios, CRUD, fixtures, extracción, cleanup, ejecución selectiva | M2 | 12–13, 21, 34, 38 | Workflow sintético E2E y fallos de cleanup |
| M4 0.4.0-dev | Identidades, RBAC, ownership, tenant, idempotencia, paginación, validación | M3 | 14–20, 31 | Controles positivos/negativos, presupuesto |
| M5 0.5.0-dev | Historial, baseline, comparación, reportes y evidencia | M4 | 22–25, 35, 39 | Golden reports y regresiones comparables |
| M6 0.6.0-dev | CLI, gate CI, import de formatos acotado y mocks | M5 | 27–28, 30, 37 | UI/CLI parity, install y exit codes |
| M7 0.7.0-beta | Consumer contracts, interoperabilidad y UX completa | M6 | 29, 33, 36, 40 | Adapters reales opt-in, manual UX/i18n |
| M8 0.9.0-rc | Hardening, rendimiento, plataformas, packaging | M7 | Todos REST | Checklist RNF, E2E, SBOM y VSIX |
| M9 1.0.0 | Release REST estable | M8 | RF salvo 32 | Release gates, docs reales y aprobación |
| M10 1.x | GraphQL, gRPC, AsyncAPI/eventos por módulo | M9 | 32 | ADR, contratos, transporte y pruebas propios |

## Backlog ordenado

### M1: cimientos

Primer incremento: workspace pnpm sin dependencias, tipos de dominio e inventario JSON 3.0/3.1 con procedencia, límites y referencias no resueltas explícitas. Segundo incremento: YAML local de documento único, sin alias ni tags personalizados, y TypeScript strict. Tercer incremento: resolución de cadenas JSON Pointer internas para Path Items, con diagnósticos de punteros, ciclos directos y referencias externas. Cuarto incremento: extensión compilable, lanzador Activity Bar, WebviewPanel central, selector local con trust y catálogo EN/ES/PT-BR. Quinto incremento: importación explícita JSON/YAML dentro del workspace seleccionado, límites y control de rutas/symlinks, visualización de operaciones, procedencia y diagnósticos. Referencias entre archivos, expansión de schemas, lint/formateo validado y aceptación visual/manual quedan pendientes; no cerrar gates hasta validar.
- [ ] Bootstrap pnpm workspace, lockfile, tsconfig, build y lint/format/test.
- [ ] Modelo de dominio, ID estable, veredictos, interfaces de puertos. Décimo incremento: operaciones manuales en sesión local, ID estable, hash, límites y selección explícita desde el panel; PR #14 Quality PASS (39 tests). Décimo cuarto incremento: edición y eliminación explícitas en sesión, confirmación nativa de eliminación, actualización de fingerprint y controles de trust/contexto; PR #18 Quality PASS (45 tests y smoke real). Persistencia posterior.
- [ ] Importación local JSON/YAML con bounded parser y fuente. Décimo sexto incremento: navegación localizada de operaciones y diagnósticos completos, en páginas acotadas de 100 entradas, reinicio al cambiar contrato o proyecto; PR #20 Quality PASS (typecheck, tests, build y smoke real). Décimo séptimo incremento: rechazo de claves JSON duplicadas, incluidas equivalencias escapadas, con pruebas negativas; PR #21 Quality PASS. Décimo noveno incremento: recuperación accionable de fallos de importación EN/ES/PT-BR sin exponer errores crudos; PR #23 Quality PASS.
- [ ] OpenAPI normalization y dialectos, $ref local, diagnóstico. Séptimo incremento: inventario de parámetros declarados, herencia y override por operación, diagnósticos conservadores y detalle en Control Center EN/ES/PT-BR; PR #11 Quality PASS (27 tests). Octavo incremento: inventario de media types de solicitud y respuesta, códigos exactos/rango/default y detalle localizado; PR #12 Quality PASS (31 tests). Noveno incremento: inventario de requisitos de seguridad, herencia/override, alternativas OR/AND, anonimato explícito y diagnósticos; PR #13 Quality PASS (35 tests). Décimo primer incremento: cadenas locales puras para parámetros, requestBody, responses y securitySchemes, con seguimiento de referencias consumidas y diagnósticos conservadores; PR #15 Quality PASS (42 tests). Décimo octavo incremento: diagnósticos de plantillas de path malformadas y bindings ausentes/sobrantes sin ejecutar requests; PR #22 Quality PASS. Referencias entre archivos, schemas, negociación HTTP e inyección de credenciales siguen pendientes.
- [ ] Workspace trust y selector multi-root/monorepo. Décimo quinto incremento: sesiones en memoria aisladas por root, restauración al volver a un proyecto, purga de roots removidos y de sesiones al perder confianza; PR #19 Quality PASS (48 tests y smoke real). Persistencia, interacción multi-root real e invalidación de plan (M2) pendientes.
- [ ] Activity Bar con un clic que abre/revela WebviewPanel central; nunca sidebar; spike de API pública y prueba real, instancia única; view models y catálogo EN/ES/PT-BR. Décimo segundo incremento: harness real de VS Code mínimo con perfiles aislados trusted/restricted, apertura por comando, instancia única y cierre/reapertura; PR #16 Quality PASS (42 tests y smoke real trusted/restricted). Décimo tercer incremento: comprobar el launcher mediante el comando generado del contenedor, volver desde Explorer y verificar instancia única; PR #17 Quality PASS (unitarios, build y smoke real). Click físico Activity Bar y gate visual pendientes.
- [ ] Fixture server local y pruebas de parser/host. Sexto incremento: servidor HTTP sintético read-only, loopback y puerto efímero, variantes good/regressed y pruebas HTTP reales; PR #10 Quality PASS (24 tests). CRUD, identidades y E2E de ejecución permanecen pendientes.

### M2: ejecución segura
- [ ] Configuración de entorno y referencias de secretos. Primer incremento M2 (en paralelo con gates M1 aún abiertos): perfil local descartable en sesión, loopback literal con puerto explícito, GET/HEAD, límites fijos, aislamiento por root y configuración EN/ES/PT-BR sin red; PR #24 Quality PASS. Secret refs, destinos externos y persistencia pendientes.
- [ ] Serialización request y plan exacto con fingerprint. Segundo incremento M2: vista previa explícita de GET/HEAD literal sin parámetros ni credenciales declaradas, límites y origen, descarte al cambiar contexto y panel EN/ES/PT-BR. PR #25 Quality PASS; no autoriza ni ejecuta. Tercer incremento M2: borrador inmutable de una solicitud, hash SHA-256 canónico ligado a sesión de proyecto, contrato, destino, límites y vencimiento, revalidación e invalidación ante cambios. PR #26 Quality PASS. Cuarto incremento M2: consentimiento nativo de un solo uso ligado al borrador exacto, revocación, relectura de contrato importado antes de aprobar, descarte al cambiar contexto, y estado localizado. PR #27 Quality PASS; serialización completa pendiente.
- [ ] Target policy, DNS/TLS, timeout, límites y cancelación. Quinto incremento M2: transporte HTTP literal loopback GET/HEAD, un request, sin proxy ni redirecciones, deadline total, cancelación, límite de headers/body y rechazo de codificación; observación sin cuerpo ni headers. PR #28 Quality PASS. DNS/TLS externo y políticas ampliadas pendientes.
- [ ] Aserciones HTTP, schema por dialecto y JSON Pointer. Sexto incremento M2: cobertura de status declarado OpenAPI con prioridad exacto/rango/default, veredictos conservadores, procedencia del plan y UI EN/ES/PT-BR. PR #29 Quality PASS. Séptimo incremento M2: cobertura de tipo de contenido base de la respuesta declarada, con reglas exactas y comodines, sin retener cabeceras; PR #30 Quality PASS. Octavo incremento M2: presencia de cabeceras explícitamente obligatorias del status seleccionado, nombres normalizados, sin retención de valores ni nombres observados ajenos; PR #31 Quality PASS. Noveno incremento M2: cobertura de presencia/ausencia de bytes del cuerpo frente a la representación declarada, sin retener payload; HEAD/204/304 excluidos por límites del parser, cuerpo opcional vacío inconcluso. PR #32 Quality PASS. Décimo incremento M2: expectativa manual explícita de presencia/ausencia de bytes del cuerpo, ligada al hash del plan y al consentimiento, independiente de cobertura declarada; sin retención del cuerpo, ausencia de evidencia o supresión por protocolo no PASS; PR #33 Quality PASS. Undécimo incremento M2: aserción JSON de esquemas limitados al tipo raíz, dialectos 3.0 nullable y 3.1 unión de tipos, selección de media type y status, sin retención de payload ni ejemplos, keywords no soportadas no PASS; PR #34 Quality PASS. Duodécimo incremento M2: schemas estructurales recursivos con properties, required, additionalProperties booleano e items homogéneos, límites, claves duplicadas inconclusas y enteros exactos anidados; PR #35 Quality PASS. Decimotercer incremento M2: restricciones min/maxLength por puntos de código Unicode, min/maxItems y min/maxProperties, incluidos descendientes y uniones de tipos; límites inválidos no PASS, sin conservar valores. PR #36 Quality PASS. Decimocuarto incremento M2: minimum/maximum/exclusiveMinimum/exclusiveMaximum/multipleOf con límites de esquema enteros seguros, semántica por dialecto, observaciones decimales exactas acotadas y sin retención; límites numéricos y cardinalidad requieren literales enteros canónicos en la fuente, descarte conservador si hay enteros no canónicos. PR #37 Quality PASS. Decimoquinto incremento M2: additionalProperties como schema estructural acotado para nombres no declarados, recursión, restricciones numéricas exactas y pruebas HTTP good/regressed; PR #38 Quality PASS. Decimosexto incremento M2: composición allOf/anyOf/oneOf acotada, ramas completas, precedencia de siblings, cardinalidad exacta de oneOf y presupuesto de evaluación; pruebas HTTP good/regressed. PR #39 Quality PASS. Decimoséptimo incremento M2: referencias puras a components.schemas del mismo documento para schemas de respuesta, incluyendo cadenas y descendientes, ciclos y límites fail-closed; diagnósticos consumidos solo tras compilación completa. PR #40 Quality PASS. Decimoctavo incremento M2: not en ambos dialectos, schemas booleanos y condicionales if/then/else en 3.1; compilación íntegra de ramas, presupuesto compartido y agotamiento INCONCLUSIVE incluso bajo negación. CI PENDING. Referencias entre archivos, otros destinos internos, schemas recursivos, límites decimales de esquema y restricciones adicionales, dialectos personalizados, status manual, igualdad de headers, parámetros de media type, datos y framing pendientes.
- [ ] Vista plan/run, no red automática; negativos de seguridad. Quinto incremento M2: Run confirmado por modal nativo, relectura de fuente, consumo de autorización y progreso cancelable; resultados de transporte localizados sin veredicto. PR #28 Quality PASS; aceptación real de interacción y aserciones pendientes.

### M3–M4: negocio y autorización
- [ ] DSL estricta, variables, escenarios, CRUD y selección.
- [ ] Fixtures sintéticas, precondiciones, cleanup y reporte de residuos.
- [ ] Identidades y matrices RBAC, ownership y tenant.
- [ ] Idempotencia con observación de efectos.
- [ ] Paginación, filtros, casos generados con seed y límites.
- [ ] Transiciones e invariantes de negocio; controles positivos.
- [ ] Pruebas E2E locales con fixture good/regressed.

### M5–M7: evidencia y distribución
- [ ] Report v1, redaction, integridad, retención, import/export.
- [ ] Comparación por aserción y clasificación conservadora.
- [ ] CLI validate/plan/run/compare/report, exit codes y gates.
- [ ] Adaptadores de formatos sin scripts; mocks locales explícitos.
- [ ] Consumer contract verification y compatibilidad.
- [ ] Adapters ArmoTuSitio, no dependencias obligatorias.
- [ ] Onboarding, guía EN/ES/PT-BR, teclado/zoom/temas y soporte; revisión de diseño premium frente a Vivativo, capturas reales y gate RF-26.

### M8–M10: release y expansión
- [ ] Cross-platform Extension Host/CLI, benchmark, hardening y release evidence.
- [ ] VSIX, SBOM, checksum, revisión nombre y publicación autorizada.
- [ ] Capturas reales y documentación de comandos.
- [ ] GraphQL/gRPC/AsyncAPI por RFC separado, después de v1 REST.

## Gobierno

No mover hitos a done por cantidad de commits. Cada PR referencia IDs, tests y limitaciones. El checklist se marca con SHA + comando + evidencia; roadmap refleja estado real. En conflictos de alcance preservar seguridad y funciones existentes, actualizar ADR y no romper identidad. Priorizar bloques funcionales completos, acumulativos, integrados; no agregar código ornamental.
