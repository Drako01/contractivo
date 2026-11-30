# Estrategia de testing y calidad

Estado: plan, sin pruebas ejecutadas todavía. Ningún PASS se registra sin evidencia.

## Pirámide

| Nivel | Qué se verifica | Herramienta propuesta |
| --- | --- | --- |
| Unidad | Evaluadores puros, IDs, parseos, comparabilidad, límites, veredictos | Vitest o node:test tras spike |
| Property-based | Inputs inválidos, serialización, invariantes, seeds | fast-check evaluado |
| Integración | HTTP/TLS local, resolver falso, timeout, cancelación, filesystem y secretos simulados | Fixture server efímero |
| Contrato | OpenAPI 3.0/3.1, DSL, report JSON, JUnit y migraciones | Golden files y schema validators |
| E2E | VS Code Extension Host, navegación, autorización, Run, report, compare, export | @vscode/test-electron y pruebas de UI |
| Packaging | VSIX install/smoke, assets y manifests; CLI parity | vsce y entorno aislado |

## Fixtures de referencia

Shop API sintética con tenants A/B, roles admin/customer/reader, órdenes y pagos ficticios, un recurso por actor, datos deterministas por seed, reloj controlable y versiones good/regressed. Introducir cambios aislados: schema incorrecto, status inválido, fuga cross-tenant sintética, idempotency duplicada, orden inconsistente, transición inválida, ausencia de fixture, timeout, malformed body, cleanup failure. Servidor local ligado a puerto efímero, sin pagos ni datos reales.

Casos de baseline: PASS→FAIL comparable, FAIL→FAIL, FAIL→PASS, cambio de expectativa, cambio de fixture, error red, reporte corrupto. Tests afirman clasificación y detalle, no solo contador.

## Matriz obligatoria de seguridad

- Import YAML/JSON grande, alias bomb, referencia circular, $ref externo, escape del workspace.
- Host IPv4/IPv6, IPv4-mapped IPv6, nombres alternativos, DNS rebinding simulado, metadata/link-local, redirect a host no autorizado, TLS inválido, proxy implícito.
- Consentimiento expirado/alterado, cambio de proyecto durante run, reentrancy, doble click, cancelación durante DNS/HTTP/persistencia.
- Canary secret en headers, query, JSON, error, clipboard, JUnit y Markdown; no tokens en webview.
- Inyección HTML/Markdown/XML, proto pollution, mensajes webview inválidos, rutas/symlinks, archivos cambiados entre lectura y escritura.
- Timeout, respuesta comprimida excesiva, disconnect, retry de mutación rechazado, limpieza con recursos residuales.
- Reportes truncados/corruptos, import desconocido, cantidades reconciliadas, preservación del archivo original.

## Matriz de plataforma

Ubuntu/Windows/macOS: install lockfile, lint, format, typecheck, unit/integration, build; E2E Extension Host al menos Linux en PR y tres plataformas para release. VS Code mínimo y estable soportados definidos por spike; WSL/SSH/Containers no declarados compatibles hasta prueba documentada. Manual: teclado/lector de pantalla, zoom, temas, i18n, entorno externo autorizado de prueba.

## Gates y objetivos

Cobertura de ramas core >=80% inicialmente; no disminuir sin ADR; casos críticos de security/privacy ejecutados, cero FAIL sin resolver, sin SKIP silencioso. Tests deterministas, timeout global, sin sleeps arbitrarios ni internet requerido para suite local. Benchmarks con fixture, hardware, versión, warmup y percentiles; objetivo RNF-06 no es resultado medido. CI conserva artifacts por tiempo acotado y sin secretos.

Cada RF tiene gate en [ACCEPTANCE_CHECKLIST](ACCEPTANCE_CHECKLIST.md). Cada PR aporta casos de aceptación y negativos, actualiza checklist con comando, SHA y resultado real. Manual y CI distinguidos; no confundir compilación con E2E. Capturas de UI únicamente con fixture sintética y versión real.
