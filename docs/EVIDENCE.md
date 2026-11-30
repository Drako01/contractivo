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
