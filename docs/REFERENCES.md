# Referencias técnicas y evaluación competitiva

Referencias de implementación a verificar en cada spike; no se declara una auditoría de versiones ni adopción de dependencias en esta fase.

| Tema | Referencia | Uso |
| --- | --- | --- |
| OpenAPI | https://spec.openapis.org/oas/latest.html | Verificar semántica 3.0/3.1 contra versiones exactas |
| JSON Schema | https://json-schema.org/draft/2020-12 | Dialecto de OpenAPI 3.1; distinguir 3.0 |
| JSON Pointer | https://www.rfc-editor.org/rfc/rfc6901 | Rutas de aserciones |
| HTTP Semantics | https://www.rfc-editor.org/rfc/rfc9110 | Métodos/status/headers |
| API Security | https://owasp.org/www-project-api-security/ | Threat model; no certificación |
| VS Code webviews | https://code.visualstudio.com/api/extension-guides/webview | CSP, messages y UI |
| Workspace trust | https://code.visualstudio.com/api/extension-guides/workspace-trust | Política de activación |
| Accessibility | https://www.w3.org/TR/WCAG22/ | Objetivo AA y acceptance |
| Extension publishing | https://code.visualstudio.com/api/working-with-extensions/publishing-extension | Requisitos de release |
| Open VSX | https://open-vsx.org/ | Distribución secundaria |
| CycloneDX | https://cyclonedx.org/ | SBOM |

## Landscape (evaluación cualitativa inicial)

- [Bruno](https://www.usebruno.com/): cliente y colecciones local-first; evaluar import/export, no competir por número de clientes HTTP.
- [Schemathesis](https://schemathesis.io/): generación de casos desde schema; evaluar adaptador CLI y reproducibilidad.
- [Pact](https://docs.pact.io/): consumer-driven contracts; evaluar soporte de intercambio y proveedor.
- [Postman](https://www.postman.com/): colecciones y workflows; import limitado sin ejecución de scripts.
- [OpenAPI Diff](https://github.com/OpenAPITools/openapi-diff): compatibilidad estática; complementar con evidencia runtime, no duplicar Noditrivo.

Diferenciación propuesta: contratos explícitos + escenarios de negocio + matriz de identidad + evidencia comparativa conservadora + control de ejecución en VS Code. No afirmar exclusividad de mercado ni capacidades de competidores no verificadas. Antes de implementar un adaptador, verificar licencia, formato, límites y mantenimiento.
