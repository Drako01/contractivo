# CLI, CI/CD y release engineering

## CLI propuesta (aún inexistente)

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
