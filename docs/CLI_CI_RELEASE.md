# CLI, CI/CD y release engineering

## CLI objetivo (implementación parcial abajo)

```sh
contractivo validate --config .contractivo/config.yaml
contractivo plan --config .contractivo/config.yaml --suite smoke --out plan.json
contractivo run --plan plan.json --allow-network --report run.json
contractivo compare --baseline base.json --current run.json --gate regression-only
contractivo report --input run.json --format junit --out result.xml
```

Comandos validate/plan no realizan red. Run valida el plan, el target y sus límites; configuración externa y mutaciones descartables requieren flags/política separados, no implícitos en --allow-network. CI sin prompts: rechazo explícito si falta autorización, secreto o precondición. No guardar secretos en plan, argumentos, stdout ni artefactos. JSON de máquina por stdout solo cuando se pide; mensajes a stderr. AbortSignal y códigos estables documentados.

| Exit | Significado |
| --- | --- |
| 0 | Gate satisfecho con evidencia requerida |
| 1 | Gate funcional incumplido |
| 2 | Configuración/plan inválido |
| 3 | Error operativo o evidencia obligatoria inconclusa |
| 4 | Bloqueo de seguridad/autorización |
| 130 | Interrupción de usuario |

Strict: cualquier FAIL obligatorio bloquea; regression-only: solo introduced comparable bloquea funcionalmente, pero evidencia obligatoria ausente/no comparable debe bloquear como operativo. Never treat skip as pass. Gate report explica cada criterio.

## CI y costos

PRs acumulativos con alcance coherente, no inflar número de archivos. Scripts locales únicos: pnpm format:check, lint, typecheck, test, build, package, test:e2e y verify; nombres propuestos hasta implementar. CI rápido para docs/branding (Markdown links relativos, XML/SVG sin scripts, tokens, raster dimensions); código: lockfile frozen, format/lint/types, unit/integration y build. E2E de release obligatorio, matrices optimizadas con cache y cancel-in-progress; no reducir gates para ahorrar minutos sin alternativa verificable. No secrets en PR de forks; permisos contents:read por defecto, acciones de terceros pin SHA y token mínimo. No pull_request_target ejecutando código no confiable.

## Release

1. Checklist del hito completo, changelog real, version SemVer, manifest publisher armotusitio, name contractivo, engines.vscode comprobado.
2. Build reproducible desde commit exacto, VSIX único, checksum SHA-256, SBOM CycloneDX, evidencia/provenance según capacidades del entorno.
3. Smoke install del VSIX, CLI parity, 3 plataformas, manual UX y seguridad; capturas reales del Extension Host con fixtures sintéticas.
4. Verificar Marketplace y Open VSX requisitos, nombre disponible, credenciales protegidas; README Marketplace con PNG y sin SVG locales incompatibles. No publicar tokens ni registrar marca como concedida.
5. Publicación protegida desde artefacto calificado (OIDC/trusted publishing solo si realmente soportado/configurado); comprobar versión descargable, checksum y notas; rollback documentado como nueva versión correctiva o procedimiento permitido por registry.

No activar publicación automática hasta que el owner autorice y configure credenciales. No prometer certificación ni versión estable antes de gates. MIT existente se preserva.

## CLI implementada — solicitud individual local

Desde la raíz del repositorio, `pnpm cli --help`; desde una raíz de trabajo local, `node /ruta/contractivo/packages/cli/dist/contractivo.mjs --help` después de `pnpm build`. El script de desarrollo usa Node 22.16+ y el bundle comparte motor con extensión. Config JSON v1 relativa a raíz actual, máximo 32 KiB, ejemplo:

```json
{"schemaVersion":1,"contract":"fixtures/shop/openapi.json","baseUrl":"http://127.0.0.1:8080","method":"GET","path":"/orders","statusExpectation":"200"}
```

Elegir un método/path realmente presente en el contrato y el puerto real de la fixture descartable. Opcional: bindings con el mismo formato canónico del motor, bodyExpectation de respuesta, headerExpectations y pointerExpectations; no cuerpos de solicitud, auth, secretos ni mutaciones CLI. Campos desconocidos, JSON ambiguo, paths externos, diagnósticos, destinos no loopback y métodos no permitidos se rechazan. Usar solo valores sintéticos.

```sh
pnpm cli validate --config contractivo-local.json
pnpm cli plan --config contractivo-local.json
# Revisar archivo exacto de config y contrato, copiar createdAt y planSha256 del recibo:
pnpm cli run --config contractivo-local.json --created-at <milliseconds> --approve <planSha256> --allow-network --json > run.json
pnpm cli report --input run.json --format junit > run.xml
pnpm cli gate --input run.json --trust-report
```

El recibo no contiene valores ni destino; config y contrato se revisan localmente. Hash exacto vincula config bytes, raíz, contrato, destino, bindings, aserciones y vigencia de cinco minutos. Run reimporta fuentes antes de IO; requiere aprobación explícita por invocación, no almacena autorización ni reintenta. stdout JSON solo para salida documentada, stderr con códigos no sensibles. Códigos 0/1/2/3/4/130 según tabla; gate strict de evidencia individual exige al menos una aserción PASS y ninguna evidencia obligatoria incompleta, SKIP sin expectativa no equivale a PASS. `--trust-report` es una atestación del operador, no firma. Report convierte localmente, sin red. Comparación CLI y regression-only no implementados hasta disponer de procedencia/configuración comparable; gate no acredita cobertura de negocio ni equivalencia de fixture.

## Escenarios secuenciales locales (M3 parcial)

Config JSON v1: `{"schemaVersion":1,"steps":[{"id":"read","config":"read.json"},{"id":"verify","config":"verify.json","dependsOn":["read"],"tags":["smoke"]}]}`. Cada config de paso usa el formato individual anterior. IDs/tags ASCII acotados; máximo ocho pasos, dependencias solo anteriores, un destino loopback, sin scripts ni interpolación. `scenario-plan --config scenario.json --tag smoke` incluye dependencias transitivas y lista índices omitidos. Revisar todos los archivos exactos antes de `scenario-run --config scenario.json --tag smoke --created-at <milliseconds> --approve <planSha256> --allow-network --json`. Omitir --tag ejecuta todos. El hash liga fuentes, selección y vencimiento. Antes de cada IO se releen todas las entradas seleccionadas; cambios bloquean el resto. Presupuesto global 120 s, sin retries; dependencias no PASS bloquean consumidores, independientes pueden continuar. Evidencia JSON agregada con índices, resultados individuales redactados, digest y código strict; no importable como single-request ni comparable todavía. Sin mutaciones, variables dinámicas, cleanup o UI de escenarios.

## Reportes y comparación de escenarios

`scenario-report --input scenario-run.json --format json|markdown|junit` convierte evidencia agregada validada offline. `scenario-gate --input scenario-run.json --trust-report` aplica el exit code reconciliado. `compare` y `scenario-compare` requieren `--baseline before.json --current after.json --config reviewed.json --baseline-created-at <ms> --current-created-at <ms> --trust-report --equivalent-fixture`. Usar los timestamps de los recibos originales, mismos archivos exactos, misma raíz/destino, misma selección (`--tag` opcional en escenarios), fixture equivalente confirmada por operador. Sin red. Si los hashes no coinciden o falta evidencia obligatoria, exit 3; si aparece un fallo nuevo comparable, exit 1; fallos existentes comparables no son regresiones. Un digest no autentica el origen. No se comparan mutaciones.

## Generación de candidatos

`generate --contract api.json --base-url http://127.0.0.1:8080 --seed 42 --limit 8` genera configuraciones individuales de solo lectura, sin escribir archivos ni realizar tráfico. Se excluyen operaciones no elegibles, con parámetros no resueltos o estados de éxito ambiguos; el resultado no es plan autorizado. Revisar y guardar explícitamente los candidatos seleccionados antes de validate/plan/run. No se generan pruebas negativas o reglas de negocio inferidas.

## Lifecycle descartable estático

`fixture-plan --config fixture.json` revisa cinco configs. JSON descriptor: `{"schemaVersion":1,"disposable":true,"precondition":"pre.json","create":"create.json","verify":"verify.json","cleanup":"cleanup.json","absence":"absence.json"}`. Configs GET v1; POST y DELETE v2 requieren `disposable:true` y opt-in OpenAPI. Ejecutar `fixture-run --config fixture.json --created-at <ms> --approve <hash> --allow-network --allow-mutation --confirm-cleanup --json` solo tras revisar recurso sintético, coincidencia create/cleanup, body y efectos. No retry; limpieza únicamente tras intento de create y contexto vigente; cancelación o fuente alterada impide nueva IO, residuo unknown si no se observó ausencia. El reporte agregado lifecycle no es el formato scenario-run.

## Catálogo persistente

`catalog-init --catalog demo --write` crea `contractivo-catalog-demo.json` en raíz local. `catalog-list --catalog demo [--query alpha] [--tag smoke]` devuelve revision y SHA actual; `catalog-get --catalog demo --id alpha` extrae la definición JSON (revisar y guardar explícitamente para plan). Comandos de escritura requieren `--catalog demo --expect <sha actual> --write`: `catalog-add/edit --id alpha --input scenario.json`, `catalog-duplicate --id alpha --new-id beta`, `catalog-delete --id beta`, `catalog-add-report --input report.json`, `catalog-baseline --id <runId>`, `catalog-prune`. Cada escritura usa lock exclusivo y lease exacto, no reintenta; si un proceso termina dejando lock, inspeccionar manualmente antes de retirarlo. No se persisten secretos/consentimientos ni se autentican informes. Retención 32 informes/30 días, 32 escenarios y 1 MiB; lectura aplica filtro, prune persistente requiere autorización de escritura.

DELETE 204 esperado: el gate individual conserva INCONCLUSIVE por cuerpo protocolExcluded. El lifecycle concluye cleanup únicamente si todos los demás checks requeridos pasan y el GET 404 independiente confirma ausencia; una expectativa explícita de cuerpo no observable sigue bloqueando el éxito. No prueba ausencia de bytes en wire.

Fixture v2: además de los cinco campos v1, declarar effectBefore/effectFirst/effectAfter/effectCleanup (config GET 200, mismo destino/bindings, primera expectativa pointer equals con operand 0/1/1/0). POST requiere header declarado x-contractivo-test-idempotency-key. `fixture-run` exige además `--confirm-replay`. El segundo POST tiene el mismo plan exacto, no es retry. Conteos son evidencia de efecto explícitamente acotado por operador.

`pagination-plan --config pages.json` y `pagination-run --config pages.json --created-at <ms> --approve <hash> --allow-network --json`: descriptor v1 con items/id/next JSON pointers, cursorParam, limitParam, limit 1–32, filter opcional {pointer,param,value}, pages (2–8) {config,expectedIds,expectedNext}. Cada GET 200 declara el límite, cursor anterior (ausente en primera), filtro fijo, y terminal null; no se sigue ningún cursor desconocido.

`collection-import --input collection.json --format postman --contract api.json --base-url http://127.0.0.1:8080` (o `--format bruno --input request.bru`) genera hasta ocho configuraciones revisables, jamás las ejecuta. `consumer-check --input consumer.json --contract api.json` lee descriptor {schemaVersion:1,requirements:[{method,path,status,media,headers}]} para operaciones literales sin inputs requeridos. `consumer-plan/run` usa escenario v1 de configuraciones con contrato proveedor único, status exacto 2xx y al menos una expectativa de datos explícita por paso. No certifica compatibilidad global.

Fixture v3: campos v1 más update, verifyUpdated, reject. El runner repite verifyUpdated como verifyUnchanged después de reject. `--confirm-transition`; estado inicial y posterior con pointer equals de strings sintéticos distintos, error explícito de estado/validación con expectativa de datos. `generate-negative --config update.json --seed 42 --limit 8` genera candidatos v3, agregar expectativa de error antes de usar. Solo PUT/PATCH descartables con opt-in contractual.

`profile-init --write`, `profile-list`, `profile-put --id demo --base-url http://127.0.0.1:8080 --expect <sha> --write`, `profile-delete --id demo --expect <sha> --write`: perfil local persistido, nunca restaura consentimiento ni habilita red.

`advanced-report --input run.json --format junit|markdown|json`, `advanced-gate --input run.json --trust-report`, `vinculivo-export --input run.json --trust-report` (JSON de resumen para importar explícitamente en Vinculivo). Los digests no autentican procedencia.

### Selective scenario and consumer execution

`scenario-plan/run/compare` and `consumer-plan/run/compare` accept optional `--tag <tag>`, `--step <id>` and `--operation "GET /path"` (or HEAD). Filters intersect; the plan includes transitive prerequisites and explicit omitted indices. Operation selection reads bounded request configs offline; selectors are bound to the exact reviewed digest and revalidated before every request. Consumer mode is preserved on revalidation and cannot reuse ordinary scenario approval. `consumer-compare` reconstructs consumer-mode plans using the same timestamps/selectors and explicit report/fixture attestation, without network. Consumer verification remains explicit read-only synthetic loopback, not full Pact/schema-subtyping support.

### Selective authorization matrix

`matrix-plan/run` accept optional `--role`, `--tenant` and `--identity` actor filters. Filters intersect on denied cases, then include all required preceding owner and authenticated actor controls. A selection without denied cases is invalid. The exact selection and omitted indices are bound to the plan; only selected aliases are resolved. The Control Center accepts one equivalent filter. Selective evidence v2 explicitly lists omitted indices; v1 full-matrix evidence remains readable.

### Publicación autorizada

Workflow `publish.yml` usa Trusted Publishing OIDC en environments `marketplace` y `open-vsx`, con version bump autorizado o dispatch explícito, candidato único, checksum, smoke de VSIX instalado, attestation y GitHub Release. Configuración y procedimiento en [RELEASE.md](RELEASE.md). Publicación real y disponibilidad NOT RUN hasta autorización y configuración.
