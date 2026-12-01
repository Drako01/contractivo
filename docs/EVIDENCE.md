# Modelo de evidencia y regresiones

## Veredictos

| Estado | Significado |
| --- | --- |
| PASS | Aserción soportada ejecutada y satisfecha sobre observación completa |
| FAIL | Aserción ejecutada con evidencia suficiente que contradice expectativa |
| INCONCLUSIVE | Evidencia incompleta, error operativo, schema parcial, contexto no comparable |
| BLOCKED | Precondición o política impidió ejecutar |
| SKIP | Exclusión explícita y justificada |
| CANCELLED | Interrupción del usuario o lifecycle |
| UNSUPPORTED | Capacidad/dialecto no soportado |

Separar execution status (completed/error/cancelled) de resultado funcional. Sin datos no hay PASS. Un 403 por token inválido no prueba RBAC; una latencia medida no es benchmark; un schema válido no demuestra reglas de negocio.

## Reporte propuesto v1

```json
{
  "schemaVersion": 1,
  "runId": "example-run",
  "engineVersion": "planned",
  "projectId": "sample",
  "contractSha256": "example-only",
  "scenarioSha256": "example-only",
  "planSha256": "example-only",
  "environment": {"id": "local-test", "kind": "disposable"},
  "seed": 42,
  "executionStatus": "completed",
  "results": [
    {
      "scenarioId": "ownership.read-own-order",
      "stepId": "other-read",
      "assertionId": "other-denied",
      "verdict": "FAIL",
      "expected": {"statuses": [403, 404]},
      "observed": {"status": 200},
      "source": {"kind": "scenario", "path": "scenarios/ownership.yaml"},
      "limitations": ["synthetic fixture only"]
    }
  ],
  "redaction": {"policyVersion": 1, "omittedFields": ["authorization"]},
  "complete": true
}
```

Valores ilustrativos, hashes no reales. Schema formal se implementará con fixtures; incluir tiempos UTC, request fingerprint sin secretos, operación, source location, identity alias, fixture fingerprint, run budget, engine/adapter versions, counts, coverage scope y cleanup status. Recuentos deben reconciliar con resultados y no presentar faltantes como éxito. Los hashes no firman autenticidad por sí mismos.

## Comparación

Identidad estable = scenarioId + stepId + assertionId + operation reference. Compatibilidad: misma semántica de aserción, política de destino, identidad/rol, fixture y seed, engine version compatible; hash de contrato puede diferir si el contrato relevante a esa aserción conserva semántica comparable. Si cambia la expectativa, marcar changed-contract, no regresión. Comparar observación de efecto solo con precondiciones equivalentes. No equiparar datos dinámicos distintos.

| Base | Actual | Clasificación |
| --- | --- | --- |
| PASS | FAIL | Introduced (solo comparable) |
| FAIL | FAIL | Existing |
| FAIL | PASS | Resolved |
| PASS | PASS | Stable |
| ausente | FAIL | New finding, no atribución a regresión |
| cualquier | INCONCLUSIVE/BLOCKED/CANCELLED | Unknown |
| no comparable | cualquiera | Not comparable |

No atribuir causalidad a commit automáticamente: el reporte identifica diferencias observadas. Registrar baseline digest, motivos y limitaciones. Baseline siempre explícito.

## Exportación

JSON canónico versionado como fuente de verdad; Markdown legible con tabla de resultados y limitaciones; JUnit mapping documentado: FAIL -> failure, error operativo -> error, SKIP/BLOCKED/CANCELLED/UNSUPPORTED -> skipped con reason y gate independiente; INCONCLUSIVE -> error si evidencia obligatoria. Nunca insertar cuerpos sin redacción ni datos sensibles en XML/Markdown. Escapar contenido y prevenir inyección en salida. Exportar atómicamente o fallar con mensaje; truncamiento explícito. Integración optional: envelope de Vinculivo evaluado conforme a su schema real, con provenance y limitations, no duplicar su registro de decisiones.

## Implementación inicial: evidencia de una solicitud

El formato `schemaVersion: 1`, `kind: single-request` es un subconjunto independiente del futuro reporte de escenarios. Incluye ID aleatorio, timestamps UTC en milisegundos, contrato/plan SHA-256, método, status operativo, observación mínima, IDs técnicos de aserción, veredictos y reason codes, recuentos reconciliables, limitaciones y digest SHA-256 sobre el JSON sin el campo digest. No incluye destino, rutas, cuerpos, headers, operandos, bindings, credenciales ni datos observados salvo status y bytes. PASS se refiere a aserciones evaluadas, no a cobertura integral; expectativas no configuradas quedan SKIP y no cuentan como PASS. La ausencia de evidencia relevante impide PASS agregado. El historial volátil retiene hasta 100 ejecuciones por raíz local confiable durante 30 días; reiniciar el Extension Host lo pierde. El baseline debe elegirse explícitamente. Comparación solo GET/HEAD de configuración idéntica, contrato idéntico y equivalencia de fixture/precondiciones confirmada manualmente. HMAC privado de sesión sobre plan canónico sin timestamps/projectId transitorios; no se exporta. Mutaciones, errores y configuraciones distintas no comparables. No atribuye causalidad.

Exportación explícita JSON, Markdown y JUnit (IDs técnicos, veredictos y motivos estables). JUnit añade un caso de error de transporte cuando la ejecución no completó y mapea los resultados según la tabla anterior; no sustituye un gate estricto. Revisión nativa del reporte y destino; copia al portapapeles o creación de archivo de nombre generado en la raíz seleccionada. Archivo temporal exclusivo, sync y hard link atómico sin reemplazar existentes; si el filesystem no soporta la operación, falla sin fallback no atómico. No importar reportes aún; digest no constituye firma. Persistencia, retención entre reinicios, comparación de escenarios/fixtures verificadas y CI/CLI pendientes.

## Validación e importación de evidencia v1

El importador y renderer reconstruyen una proyección canónica con claves exactas, versión, hashes, timestamps enteros exactos, status/bytes, orden e IDs de aserción únicos y acotados, motivos permitidos, recuentos, veredicto y limitaciones reconciliadas. Se rechaza JSON duplicado, números no canónicos, campos inesperados y digest inválido; máximo 32 KiB, UTF-8 y archivo regular dentro de la raíz explícita. Digest no autentica origen. Importación nativa con revisión del reporte antes de registrar en historial volátil; deduplicación por ID/digest, conflicto no destructivo, retención 100/30 días, fechas futuras rechazadas. El historial identifica local/importado y nunca compara reportes importados como equivalentes, aunque sus hashes sean válidos. Export JSON/Markdown/JUnit de reportes canónicos; no se guarda procedencia autenticada ni configuración privada en archivos. Gate CLI strict de evidencia individual requiere confianza explícita para reportes importados y no implica certificación de negocio.

## Evidencia agregada inicial de escenario

JSON v1 `scenario-run`: índices de pasos y omitidos, hash de plan, timestamps, resultados individuales redactados o razón estable de bloqueo, exit code y digest SHA-256. Los IDs/tags/configs de usuario no se exportan. No se admite importación, comparación ni conversión de este formato agregado todavía. No constituye firma ni prueba de cobertura de negocio.

## Validación y exportación de evidencia agregada

Límite 128 KiB, UTF-8, claves y números canónicos, digest, informes individuales revalidados, índices únicos y partición completa entre ejecutados y omitidos, tiempos y exit codes reconciliados conservadoramente. JUnit de escenario cuenta pasos (no aserciones), omitidos como skipped y bloqueos como error; Markdown incluye aserciones anidadas. Comparación CLI exige reconstrucción exacta y atestación explícita; no se confunde un informe importado con procedencia autenticada.

## Catálogo durable opt-in

RF-12/22/24/25/27/34/38/39; RNF-08/09: catálogo JSON durable de raíz explícita, CRUD/import de definiciones, duplicación, búsqueda por ID/tag, lectura y retención de informes individuales/agregados redactados y baseline persistido no autenticado. Escritura explícita con lease SHA-256 exacto, lock exclusivo, temp fsync y rename/link atómico, sin sobrescritura inicial ni fallback; rechazo de symlink, conflictos y corrupción. Máximo 32 escenarios/32 reportes/1 MiB y retención 30 días. CLI funcional, no restaura autorización ni claves HMAC; comparación de persistidos exige atestación explícita. UI integrada de catálogo y hardening de filesystem concurrente/plataformas siguen pendientes. Tests NOT RUN/PENDING.

Scenario-run v2 conserva estructura v1 y cambia versión/limitaciones; permite motivos `captureUnavailable`, `capturedReviewedValue` y `variableUnavailable` con semántica reconciliada. No se exporta valor capturado ni índice de variante; hash del request observado no autentica procedencia. Comparación CLI v2 bloqueada conservadoramente.

RF-22/23/24/25/28/29/39: validación canónica acotada de agregados lifecycle/transition/idempotency/paginación/matriz con motivos allowlist, evidencia individual reconciliada, digest, secuencia, residuo y exit; reportes JSON/Markdown/JUnit, gate estricto offline y catálogo. Comparación escenario v2 solo misma variante observada y consumidor que permita atestar captura no unívoca, bloqueo de no comparable. Vinculivo export opt-in basado en schema real `vinculivo-evidence-v1` de Drako01/vinculivo src/intelligence.ts (normalizeEvidenceReport), sin claims de autenticidad ni SHA Git inferido. CI NOT RUN/PENDING.

### Authorization matrix selective evidence v2

When a reviewed actor filter is present, authorization-matrix evidence uses schemaVersion 2 with original case indices and a sorted omitted index array forming an exact partition of the configured matrix. Selected cases retain positive controls. Omitted cases are not verified or counted as PASS; Markdown and JUnit expose omissions, and Vinculivo projection counts them as SKIP. Full matrices retain the existing v1 schema.
