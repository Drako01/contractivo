# Arquitectura técnica

Estado: propuesta. Cambios importantes requieren ADR revisado.

## Topología

```mermaid
flowchart TD
  UI[VS Code Control Center] --> Host[Extension host / application services]
  CLI[CLI] --> App[Application use cases]
  Host --> App
  App --> Core[Domain core: contracts / scenarios / assertions]
  App --> Ports[Ports: transport / secret resolver / stores / clock]
  Ports --> HTTP[Bounded HTTP adapter]
  Ports --> FS[Local filesystem / evidence store]
  Ports --> Secrets[SecretStorage or CI environment]
  App --> Evidence[Versioned evidence and comparison]
  Evidence --> Exports[JSON / Markdown / JUnit / optional adapters]
```

## Límites de módulos

| Ruta propuesta | Responsabilidad | No puede |
| --- | --- | --- |
| packages/core | Tipos, invariantes, evaluadores puros, IDs, semántica de veredictos | Importar vscode, filesystem o HTTP |
| packages/application | Planificación, ejecución, cancelación, comparación, coordinación de puertos | Acceder directamente a credenciales persistidas |
| packages/adapters | OpenAPI, HTTP, filesystem, formatos, clock, secrets | Tomar decisiones de dominio o omitir políticas |
| packages/cli | Parseo de argumentos, config, exit codes, stdout/stderr | Reimplementar runner |
| packages/extension | Activación lazy, comandos, context keys, secretos, webview bridge | Pasar tokens a webview |
| packages/ui | Render y view models, i18n, tokens, eventos validados | Ejecutar red o confiar en mensajes arbitrarios |
| fixtures | APIs sintéticas, casos negativos, golden reports | Contener datos de clientes |

Monorepo pnpm workspace con TypeScript strict. Iniciar con límites simples y paquetes solo cuando exista separación real; evitar un microservicio para una extensión. Node runtime compatible con la versión mínima de VS Code comprobada en spike; fijar engines y toolchain al implementar. Usar pnpm lockfile, Prettier, ESLint, tsc noEmit, test runner documentado, esbuild o equivalente tras spike. Evaluar Ajv para JSON Schema y parser YAML con límites; no adoptar dependencias sin verificar licencias, mantenimiento y dialectos. Core sin dependencia de IA.

## Flujo de ejecución

1. Cargar fuentes locales, calcular SHA-256, validar esquema y normalizar OperationRef (method + path + source).
2. Resolver referencias con política; registrar unsupported y alcance excluido.
3. Compilar escenarios y plan inmutable con límites, precondiciones, destino e identidades por alias.
4. Mostrar plan redacted; en UI aprobar hash exacto; en CI requerir flags/política explícita.
5. Revalidar workspace trust, DNS/IP y plan antes de cada request; resolver secreto justo a tiempo.
6. Ejecutar aserciones independientes de transporte; dependencias fallidas quedan BLOCKED; cancelar con AbortSignal.
7. Intentar únicamente cleanup preaprobado dentro de presupuesto reservado; registrar residuos si no se logra.
8. Persistir reporte saneado de manera atómica; exportar a petición y comparar solo equivalentes.

## Datos y estado

ProjectId = identidad local estable, no path absoluto exportado. ContractSnapshot = origen, hash, dialecto, operations, diagnostics. ScenarioDefinition = versión, ID, steps, assertions, fixtures, roles. EnvironmentProfile = destino, policy, refs de secretos. ExecutionPlan = hash canónico, budget, mutability, timestamp de expiración. RunReport = metadata, observations, assertion results, warnings, completeness. BaselineRef = digest del reporte y contexto comparable.

Estados UI: empty → imported → configured → planned → authorized → running → completed/failed/cancelled → report. No autorizar un plan stale; exclusión mutua por proyecto, cancelación idempotente, descartes de mensajes viejos por runId y projectId. Extensión desactivada: abortar trabajo propio y no afectar procesos ajenos.

## Persistencia

Configuración pública del proyecto en .contractivo/ (opt-in, versionable, sin secretos). Historial por workspace en storage de extensión o directorio CLI explícito, no en Git por defecto. JSON con schemaVersion, tamaño máximo, atomic replace donde el proveedor lo soporta; reportar proveedor no atómico. Hash canónico, protección contra traversal, symlinks, corrupción y cambio de archivo entre revisión/escritura. Limpiar historial solo a petición.

## ADR iniciales

| ADR | Decisión propuesta | Motivo |
| --- | --- | --- |
| ADR-001 | Local-first, sin backend SaaS | Privacidad, reproducibilidad y menor operación |
| ADR-002 | Engine compartido y puertos explícitos | Paridad CLI/UI, SOLID sin framework excesivo |
| ADR-003 | DSL declarativa, no scripts | Seguridad, serialización y trazabilidad |
| ADR-004 | REST/OpenAPI primero | Alcance estable verificable |
| ADR-005 | Consentimiento por plan hash | Evitar ejecutar operaciones que el usuario no revisó |
| ADR-006 | Evidence antes que inferencia | No confundir cobertura con garantías |
| ADR-007 | UI central y tokens VS Code | Coherencia y accesibilidad |
| ADR-008 | Integración opcional | Ninguna extensión depende de otra para el core |

## Requisitos de evolución

No introducir plugins dinámicos ni ejecución de código remoto por anticipado. Adaptadores externos solo con necesidad demostrada, interfaces versionadas, allowlist y tests de compatibilidad. No romper formatos sin migración explícita. Registrar decisiones sobre autenticación OAuth interactiva, GraphQL y gRPC en ADR separados cuando corresponda.

## Motor compartido de escenarios

`packages/application/src/local-request-config.ts` y `scenario-runner.ts` son compartidos por CLI y Extension Host. La UI solo autoriza tras revisión nativa; el runner verifica hash, límites y contexto antes de cada IO. La webview recibe únicamente resumen redactado. No se incorpora dependencia de VS Code al motor.
