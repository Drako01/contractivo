# Alcance integral — Product requirements

## 1. Resumen ejecutivo

Contractivo es una extensión local-first de VS Code y un motor reutilizable de validación de contratos técnicos y de negocio. Su trabajo es contrastar expectativas explícitas con respuestas y estados observados de APIs autorizadas, conservar evidencia y detectar regresiones comparables. Lema: **Don't assume. Verify the contract.** No promete inferir todas las reglas de negocio ni certificar la seguridad de una aplicación.

## 2. Problema y usuarios

- Backend: verificar que una implementación respeta OpenAPI, manejo de errores, invariantes y comportamiento por rol.
- Full Stack: evitar romper consumidores y validar cadenas API → estado → API sin cambiar de herramienta.
- QA/SDET: definir casos repetibles, matrices de identidades, precondiciones y datos controlados.
- Tech leads: convertir aceptación funcional en gates de CI y distinguir regresiones de fallos previos.
- Equipos asistidos por IA: entregar evidencia verificable, no afirmaciones de un agente.

Job to be done: ante una modificación de la API, saber qué comportamiento esperado se ha comprobado, con qué configuración y qué permanece sin verificar, antes de integrar o entregar.

## 3. Diferenciación

Cliente HTTP y runner de escenarios son medios, no el producto final. La unidad de trabajo es una aserción de contrato versionada, con alcance y evidencia. Bruno/Postman, Schemathesis, Pact y frameworks de testing son complementarios o adaptables; no se pretende replicar cada función de esas herramientas. El análisis estático de cambio corresponde principalmente a Noditrivo; rendimiento a Saturivo; revisión general de PR a Probato PR; diagnóstico ambiental a Indizivo; RCA a Vestigivo; ejecución de servicios a Vivativo; CI a Orquestivo; contexto y decisiones a Vinculivo.

## 4. Requisitos funcionales (RF)

| ID | Capacidad | Criterio de aceptación principal |
| --- | --- | --- |
| RF-01 | Workspace, monorepo y multi-root | Selector explícito; sesiones aisladas por proyecto; cambiar contexto invalida plan |
| RF-02 | OpenAPI 3.0/3.1 local | Importar JSON/YAML, operaciones, parámetros, media types y security; procedencia y errores por ubicación |
| RF-03 | Resolución de referencias | Referencias locales acotadas; ciclos, traversal, esquemas externos y dialectos no soportados señalados sin red implícita |
| RF-04 | Inventario manual | Operaciones sin OpenAPI declarables, diferenciando manual/estático/observado |
| RF-05 | Entornos | Base URL, política de destino, timeout, límites, variables no sensibles; secretos por referencia |
| RF-06 | Request builder | Método, path/query/header/body, serialización, content type y vista previa exacta redacted |
| RF-07 | Plan de ejecución | Orden, alcance, riesgos, identidades, número máximo de solicitudes y operaciones de limpieza; consentimiento ligado a hash |
| RF-08 | Transporte HTTP | TLS válido, no redirects automáticos, cancelación y límites; errores de red diferenciados |
| RF-09 | Aserciones de protocolo | Status exacto/rango, headers, content type, ausencia/presencia de cuerpo |
| RF-10 | Aserciones schema | Dialecto correcto, composición, nullability, formatos explícitos; no PASS ante validación parcial |
| RF-11 | Aserciones de datos | JSON Pointer, igualdad tipada, presencia/ausencia, rangos, colecciones, comparaciones sin coerción |
| RF-12 | Escenarios de negocio | Pasos secuenciales, dependencias, variables tipadas, extracción y límites; sin eval ni JS arbitrario |
| RF-13 | Fixtures y limpieza | Datos sintéticos con run ID, precondiciones, cleanup autorizado, registro de fallos y residuos |
| RF-14 | Identidades de prueba | Roles y principals etiquetados; inyección de secretos desde SecretStorage/CI; sin almacenar tokens en reportes |
| RF-15 | Matriz de autorización | Casos permitido/denegado explícitos, 401/403/404 según contrato; no tratar 500 como denegación válida |
| RF-16 | Aislamiento de tenants | Dos tenants y recursos sintéticos de propiedad conocida; probar controles positivos y negativos; no enumeración real |
| RF-17 | Ownership | Acceso cruzado a objetos y modificaciones solo bajo política y fixtures autorizadas |
| RF-18 | Idempotencia | Repetición acotada con misma clave y observación de efecto; distinguir respuesta igual de efecto igual |
| RF-19 | Paginación y filtros | Reglas de orden, unicidad, cursores, límites y resultados esperados para dataset estable |
| RF-20 | Errores y validación | Inputs inválidos, campos requeridos, límites y cuerpos de error; generación con semilla y presupuestos |
| RF-21 | Invariantes de negocio | Estados, cantidades, transiciones permitidas, efectos y consistencia observable |
| RF-22 | Baselines | Guardar reporte versionado con hashes; elección explícita de referencia |
| RF-23 | Comparación | Match por IDs estables; comparar solo configuración, contrato y fixtures compatibles; cambios new/existing/resolved/unknown |
| RF-24 | Historial | Sesiones locales, retención configurable, import/export, corrupción no destructiva |
| RF-25 | Reportes | JSON versionado, Markdown, JUnit; redacción y recuentos reconciliables; exportación atómica |
| RF-26 | Control Center | Overview, Contracts, Environments, Scenarios, Authorization, Runs, Evidence, Settings; editor central obligatorio; un clic Activity Bar abre/enfoca el panel; nunca sidebar |
| RF-27 | CLI | Plan, run, compare, report, validate; mismo motor; códigos estables; no ejecución sin opt-in explícito |
| RF-28 | Gates CI | Modo strict y regression-only; error operativo/inconclusive bloquean cuando política los exige |
| RF-29 | Integraciones | Exportación opcional de evidencia al ecosistema, importaciones versionadas con procedencia no confiable por defecto |
| RF-30 | Interoperabilidad de formatos | Importación parcial de colecciones/escenarios mediante adaptadores; pérdidas de semántica declaradas; nunca ejecutar scripts importados |
| RF-31 | Generación acotada | Casos positivos/negativos desde contratos, seed reproducible, revisión humana y límites |
| RF-32 | APIs avanzadas | GraphQL, gRPC y eventos/AsyncAPI como módulos posteriores con contratos específicos; no simular soporte REST |
| RF-33 | Perfil de accesibilidad/i18n | EN, ES, PT-BR completos; teclado, focus, lectores de pantalla y alto contraste |
| RF-34 | Gestión de escenarios | CRUD, duplicado, búsqueda, tags, importación validada y persistencia atómica |
| RF-35 | Trazabilidad | Cada aserción enlaza a una fuente, versión, operación, escenario, evidencia y limitación |
| RF-36 | Validación de consumidores | Comparar expectativas explícitas de consumidor/proveedor y compatibilidad, con adaptadores Pact evaluados |
| RF-37 | Mocks controlados | Fixtures HTTP locales para desarrollo/demos, claramente marcadas; nunca equivalentes a comportamiento real |
| RF-38 | Ejecución selectiva | Tags, operación, rol, suite; plan muestra lo omitido; reejecución genera nuevo run |
| RF-39 | Datos sensibles | Política configurable de omisión/redacción, revisión del reporte y sin captura raw por defecto |
| RF-40 | Documentación y onboarding | Demo offline sintética, guía de inicio, errores accionables y soporte de instalación real |

### RF-26 — UX obligatoria

El icono de Contractivo en la Activity Bar es un lanzador: un clic abre o enfoca directamente el Control Center en el área central de desarrollo. Nunca alojar el Control Center en Side Bar ni Secondary Side Bar. Vivativo es referencia obligatoria de calidad UX/UI. Aplicar el gate detallado en [UX_UI](UX_UI.md).

## 5. No funcionales (objetivos, no métricas logradas)

| ID | Objetivo inicial |
| --- | --- |
| RNF-01 | TypeScript strict; core sin imports de vscode; separación dominio/aplicación/infra/UI |
| RNF-02 | Límites por defecto: 100 solicitudes/run, 1 concurrente, 10 s/request, 120 s/run, 1 MiB de respuesta descomprimida; cancelación inmediata iniciada por usuario |
| RNF-03 | Sin telemetría por defecto; sin captura de credenciales; sin tráfico implícito |
| RNF-04 | Windows, Linux, macOS; WSL/SSH/Dev Containers solo declarados compatibles tras pruebas reales |
| RNF-05 | Navegación teclado, zoom 200%, contraste y estados no dependientes del color; objetivo WCAG 2.2 AA |
| RNF-06 | Importar 500 operaciones locales en <= 3 s y <= 150 MiB RSS adicional en fixture/hardware documentados; medir antes de afirmar |
| RNF-07 | Reproducibilidad de resultados deterministas para fixtures controladas; clocks, seeds, versiones y orden registrados |
| RNF-08 | Versionar esquemas, tolerar versiones anteriores soportadas y rechazar desconocidas con mensaje |
| RNF-09 | Persistencia atómica, retención acotada, recuperación ante corrupción y sin escribir fuera de rutas permitidas |
| RNF-10 | Calidad: cobertura de ramas del core >= 80% como piso inicial, 100% de casos críticos de seguridad especificados ejecutados; coverage no sustituye aceptación |

## 6. No objetivos y decisiones pendientes

No es proxy de producción, escáner ofensivo, pentest automatizado, servicio SaaS obligatorio, generador autónomo de exploits, herramienta de carga ni gestor de migraciones. No garantiza conformidad regulatoria, ausencia de vulnerabilidades, exhaustividad de casos ni corrección de todos los efectos internos. El usuario define los invariantes, autorización, fixtures y expectativas. GraphQL/gRPC/AsyncAPI quedan en expansión post-1.0; no bloquean el producto REST estable. Nombre/identidad sujetos a aprobación y revisión marcaria. No comprometer fechas antes de dimensionar ejecución y pruebas.

## 7. Indicadores de éxito

Medir localmente sin telemetría: proporción de aserciones explícitas ejecutadas respecto del alcance, resultados inconclusos, tiempo hasta primera verificación, repetibilidad sobre fixture, incidentes de fuga de secretos en pruebas y regresiones correctamente atribuidas en fixture controlada. No equiparar cobertura de endpoints a cobertura de negocio.
