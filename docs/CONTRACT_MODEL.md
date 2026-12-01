# Contratos, escenarios y motor de ejecución

## Jerarquía de fuentes

Contrato declarado (OpenAPI, escenario manual, expectativa consumidor) ≠ operación detectada por heurística ≠ respuesta observada. Mostrar origen y alcance en UI. OpenAPI 3.0 y 3.1 se interpretan con dialectos distintos; nullable de 3.0 no se interpreta como keyword de JSON Schema 2020-12. Respuestas default/rangos, content negotiation y parámetros style/explode se implementan y prueban por separado; sin soporte se marca UNSUPPORTED y no PASS.

## Configuración propuesta

Ejemplo de diseño, **no ejecutable todavía**:

```yaml
schemaVersion: 1
project: sample-shop
contract: ./openapi.yaml
environment:
  id: local-test
  baseUrl: http://127.0.0.1:8080
  kind: disposable
  allowedMethods: [GET, POST, DELETE]
  maxRequests: 25
identities:
  customerA:
    tokenRef: test.customerA
    tenant: tenant-a
  customerB:
    tokenRef: test.customerB
    tenant: tenant-b
scenarios:
  - id: ownership.read-own-order
    tags: [authorization, ownership]
    steps:
      - id: create
        operation: POST /orders
        identity: customerA
        body: {sku: synthetic-1, quantity: 1}
        assert:
          - {id: created, kind: status, equals: 201}
          - {id: schema, kind: response-schema}
        extract:
          orderId: {pointer: /id, type: string}
      - id: owner-read
        operation: GET /orders/{id}
        identity: customerA
        path:
          id: {var: orderId}
        assert:
          - {id: owner-allowed, kind: status, equals: 200}
      - id: other-read
        operation: GET /orders/{id}
        identity: customerB
        path:
          id: {var: orderId}
        assert:
          - {id: other-denied, kind: status, oneOf: [403, 404]}
    cleanup:
      - operation: DELETE /orders/{id}
        identity: customerA
        path:
          id: {var: orderId}
        assert:
          - {id: removed, kind: status, oneOf: [204, 404]}
```

Los códigos permitidos deben reflejar la política del servicio, no una regla universal. El ejemplo presupone dos identidades y fixture autorizado; no ejecutar contra producción. Todas las variables tienen tipo, ámbito del escenario y origen. Nunca interpolar en destino, método ni headers sensibles sin revalidar el plan; evitar concatenar URLs; codificar parámetros con semántica definida.

## DSL de aserciones

| Familia | Operadores iniciales |
| --- | --- |
| HTTP | status equals/oneOf/range, header exists/equals, media type, body absent |
| Schema | response-schema según operación/status/media type/dialecto |
| Datos | pointer exists/absent, typed equals, numeric range, string length, contains, uniqueBy |
| Relaciones | equalsVariable, greaterThanVariable, count, allowedTransition |
| Seguridad funcional | expected allow/deny, owner/tenant invariant sobre fixture conocida |
| Efectos | state observation via explicit subsequent read, idempotency key replay, cleanup |

JSON Pointer RFC 6901; sin eval, acceso a prototipos, expresiones JS, regex no acotada ni coerción silenciosa. Campos faltantes no son null. Limitar profundidad, longitud y cantidad de resultados. Predicados que requieren estado interno no observable quedan INCONCLUSIVE. Generadores usan semilla, tipos y máximo de casos; nunca aumentar presupuesto automáticamente.

## Semántica de ejecución

Planificar con DAG de dependencias acíclico; v1 ejecución secuencial. Cada paso tiene timeout, identityRef, request template, assertions, dependency list y mutability. Al fallar dependencia, no ejecutar consumidores ni fabricar valores. Cleanup es fase separada con presupuesto reservado y consentimiento previo; no reintentar mutaciones automáticamente. Un fallo de conexión no equivale a fallo de negocio. Cancelación deja pasos no ejecutados como CANCELLED/BLOCKED según origen.

### Patrones de prueba

- RBAC: control positivo para cada rol válido y negativo explícito para rol sin permiso; distinguir credenciales inválidas de denegación.
- Tenant: A y B con recurso de propiedad conocida; confirmar que A puede leer su recurso, B no; no enumerar IDs ni inferir ausencia de fuga global.
- Idempotencia: misma clave/mismo payload y observación de efecto único; distinta carga con misma clave verifica política explícita; no inferir un único efecto solo por respuestas iguales.
- Paginación: dataset fijo y orden declarado; recorrer hasta límite de páginas, verificar duplicados y expectativas sin asumir snapshot consistente.
- Máquina de estados: transición permitida, transición rechazada y lectura posterior; una respuesta exitosa no basta.
- Compatibilidad: comparar expectativas de consumidor y contrato proveedor, luego ejecutar tests autorizados cuando se pueda.

## Validaciones previas

Schema estricto con campos desconocidos rechazados cuando impliquen conducta; IDs únicos, referencias existentes, resolución de ciclos, límites, método y target allowlist, secretos sin literal, cleanup coherente, operaciones de mutación explicitadas. Generación de plan no abre conexiones. El motor registra versión del DSL y su compatibilidad; futuras versiones requieren migrador y fixtures golden.

### Subconjunto de esquema de respuesta M2

- enum/const estructural: igualdad estricta de tipos, claves de objetos sin orden, arrays ordenados; identidad decimal observada exacta. Literales numéricos declarados limitados a enteros seguros de fuente exacta; const solo 3.1. Identidad de contrato acotada a 256 nodos, profundidad 16, 64 hijos por contenedor y 8192 caracteres por literal; enum hasta 64 alternativas y 32768 caracteres totales.
- uniqueItems comprueba identidad estructural (ambos dialectos). OpenAPI 3.1 admite prefixItems (hasta 16 posiciones) y aplica items solo a la cola; contains con minContains por defecto 1 y maxContains opcional; dependentRequired y propertyNames con tipo de objeto explícito. Los tipos estructurales deben estar declarados; keywords no soportadas invalidan la compilación.
- Presupuesto de evaluación compartido con composición; no retener identidades observadas, valores ni claves en resultados. Sin redes ni regex de usuario. La compilación de una regla no implica aceptación productiva; consultar checklist y CI.

- dependentSchemas (3.1): cada clave presente activa un schema sobre el objeto completo; ramas inactivas también se compilan y las no soportadas invalidan la regla. Formatos json-pointer y relative-json-pointer verifican únicamente sintaxis, no resolución; manipulación de índices de drafts posteriores queda inconclusa. byte verifica base64 estándar sin decodificar, con bits de padding no canónicos inconclusos. Todos conservan los límites de observación y no realizan IO.

### Subconjunto de request builder M2

- GET/HEAD en loopback descartable con hasta 12 parámetros declarados, schema primitivo explícito sin restricciones adicionales: string, integer seguro o boolean. Path simple de segmento completo, query form escalar con orden canónico. Sin encoding general, cuerpos, headers, cookies, objetos ni secretos. Valores sintéticos ASCII acotados y opcionales omitibles; nombres potencialmente sensibles rechazados. Nunca se toman defaults ni examples de la fuente.
- Selección y captura nativas, vista webview redactada, revisión exacta de URL y hash en modal de aprobación. Reconstruir desde inventario y bindings al crear/revalidar el plan y reconstruir el target en transporte. Cualquier cambio requiere nuevo consentimiento.

- Arrays homogéneos de 1–16 valores sintéticos ASCII, hasta 12 bindings y target de 2048 caracteres: path simple CSV (segmento completo), query form CSV/repetido, spaceDelimited `%20` y pipeDelimited `%7C` con explode false o ausente. El operador ingresa una lista separada por comas sin espacios; la serialización es derivada de metadata declarada, no elegida por texto importado ni por la webview. El orden de los ítems es significativo y el modo se incluye en el hash. `number` acepta lexema decimal exacto sin exponente, sin conversión a float. Esquemas de parámetros con restricciones adicionales, objetos, arrays vacíos y delimitadores en ítems se excluyen. Referencia: [OpenAPI 3.1, Parameter Object](https://spec.openapis.org/oas/v3.1.0#parameter-object).

- Editar parámetros reutiliza los valores anteriores únicamente en el diálogo nativo, conserva las aserciones explícitas de la misma operación, aplica la sustitución atómicamente tras validación y revoca plan/consentimiento; cancelar el diálogo no altera la vista previa.

- Objetos planos cerrados (`additionalProperties: false`), 1–8 campos primitivos explícitos, requeridos y opcionales, sin restricciones adicionales. Entrada nativa `clave:valor,clave:valor`; claves únicas, nombres seguros, valores tipados, orden canónico de claves. Path simple CSV o pares `clave=valor`; query form CSV o expandido por claves, deepObject con explode true y corchetes codificados. Rechazo de posibles colisiones de nombres de query antes de seleccionar la operación y de colisiones reales al reconstruir el target. No objetos vacíos/anidados ni claves arbitrarias. Valores ocultos en webview y revisión exacta nativa.

- Validación de restricciones del request builder: reutiliza el compilador/evaluador de schemas de respuesta para el subconjunto serializable (tipo primitivo explícito, array homogéneo u objeto plano cerrado). Longitudes, límites enteros exactos, exclusividad según dialecto, multipleOf, enum/const, formatos soportados, cardinalidad, uniqueItems, contains y dependentRequired donde corresponda. Se construye JSON transitorio preservando lexemas numéricos; únicamente PASS permite construir o editar la preview y revalidar el plan. No se ejecutan regex ni scripts, no se amplía el alfabeto URI, no se publican valores de enum/const ni entradas del usuario en la webview. Los dialectos personalizados y restricciones no soportadas excluyen la operación de ejecución.

- Path label (`.valor`) y matrix (`;nombre=valor`) para escalares, arrays y objetos cerrados, con explode false por defecto y true explícito. El modo exacto se conserva en binding/hash, no se infiere del URL. Solo segmentos completos; los puntos en ítems o claves/valores de colecciones label explode se rechazan por ambigüedad. Los delimitadores `.`/`;`/`=` se generan en serializer, nunca se incorporan como entrada arbitraria. No se habilita encoding general ni mutaciones.

- Headers sintéticos de solicitud: únicamente `Accept-Language` y `x-contractivo-test-` seguido de nombre ASCII acotado y no sensible. Estilo simple, escalares/arrays CSV/objetos cerrados CSV o pares con explode true; se reutilizan restricciones del schema y binding normalizado con nombre lowercase. Máximo 4 headers, 256 caracteres por valor, 1024 bytes combinados (nombre, valor, separador). Se derivan exclusivamente de bindings ligados al hash; no se incorporan al URL. Aprobación nativa muestra nombre y valor exactos; panel y evidencia solo metadata. No cabeceras arbitrarias, credenciales, cookies, routing ni framing.

- POST JSON descartable: únicamente OpenAPI con `x-contractivo-disposable: true`, `requestBody.required: true`, único `application/json` y schema raíz `type: object`, `additionalProperties: false` compilable. Texto sintético ingresado explícitamente (no ejemplos), exacto UTF-8 máximo 4096 bytes, 128 nodos, profundidad 8, 16 campos/ítems por colección, claves seguras, sin controles ni duplicados. Se conserva el texto exacto en plan/hash, valida schema antes de preview y transporte, muestra bytes y tipo en panel, texto solo en consentimiento nativo. Framing derivado. POST exige inventario actual y doble confirmación de autorización, efectos, precondiciones y cleanup manual. No automatiza cleanup ni habilita producción. PUT/PATCH usan el mismo contrato JSON y límites. DELETE solo si la operación OpenAPI tiene opt-in explícito, carece de requestBody y declara un parámetro de path requerido para un recurso sintético revisado. No permite cuerpos en DELETE, requiere inventario actual y consentimiento reforzado; precondiciones y cleanup siguen manuales.

### Escenario secuencial inicial M3

RF-07/08/12/25/27/28/35/38/39; RNF-02/03/07/08: DSL JSON v1 de hasta 8 pasos GET/HEAD, dependencias anteriores, selección por tag con cierre transitivo y omitidos explícitos, mismo destino loopback, plan offline y hash ligado a inputs exactos y selección, relectura antes de cada IO, presupuesto global 120 s, cancelación, dependencia fallida bloqueada e independientes ejecutables, evidencia redactada por paso y digest agregado. CLI scenario-plan/scenario-run. Tests DSL, selección, HTTP real, seguridad y modificación de fuentes NOT RUN/PENDING para SHA nuevo. Sin variables dinámicas, mutaciones, cleanup, persistencia de escenarios, UI o importación de evidencia agregada; gates parciales.

El gate regression-only utiliza el mismo conjunto de archivos exactos y los timestamps originales para reconstruir los hashes de ambos planes; no permite comparar cambios de configuración como si fueran regresiones de comportamiento. Las filas sin observación quedan unknown o notComparable y bloquean el gate.

### Lifecycle de fixture estática

RF-06/07/08/12/13/21/27/35/39: lifecycle CLI separado para fixture sintética estática: precondición GET 404, POST opt-in contractual, lectura 200, DELETE opt-in y observación final GET 404 del mismo recurso, mismo contrato/destino; hash exacto de las cinco configs, opt-in de red/mutación/cleanup, relectura antes de cada IO, cleanup una vez incluso ante fallo de creación, residuo desconocido ante ausencia no verificada. Config v2 de mutación solo habilitada en lifecycle; CLI/escenarios v1 conservan solo lectura. Sin autorización por defecto ni tráfico externo. Pruebas HTTP real NOT RUN/PENDING; no variables dinámicas ni cleanup tras cancelación/contexto inválido.

### Variables finitas de escenario v2

RF-06/07/12/21/26/27/33/35/38/39: DSL escenario v2 con captura tipada de un valor JSON Pointer entre hasta cuatro candidatos sintéticos preautorizados, dependencia directa obligatoria, binding escalar path/query de tipo contractual idéntico, precompilación de todas las variantes y hash conjunto. Captura transitoria únicamente tras PASS; valor ausente/no permitido genera INCONCLUSIVE y bloquea consumidores. UI nativa revisa variantes exactas; webview/evidencia no contienen valores. Evidencia v2 validada, comparación externa fail-closed por ahora. V1 y catálogo compatibles. Sin interpolación arbitraria, secretos, extracción libre ni mutaciones dinámicas. CI NOT RUN/PENDING.
Ejemplo de paso productor: `{"id":"read","config":"read.json","capture":{"name":"item","pointer":"/id","type":"string","allowed":["synthetic-a","synthetic-b"]}}`. Consumidor: `{"id":"verify","config":"verify.json","dependsOn":["read"],"bind":{"variable":"item","in":"path","name":"id"}}`. El config consumidor debe declarar binding inicial válido perteneciente a allowed. Cada variante se valida contra contrato y se revisa antes de IO; la respuesta solo selecciona una variante existente. Capturas de número se restringen a integer seguro; boolean/string sin coerción.

RF-03/07/35: referencias JSON locales entre archivos mediante opt-in raíz x-contractivo-local-references:true, expansión pura con fragmentos contextuales, hasta 16 documentos/1 MiB/1000 refs, hash compuesto de bytes y grafo, sin red, traversal, symlinks, ciclos ni rebasing de recursos JSON Schema. Conserva comportamiento previo sin opt-in; YAML multiarchivo y números control no canónicos quedan fuera. CI NOT RUN/PENDING.
