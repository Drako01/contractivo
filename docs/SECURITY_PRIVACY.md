# Security, privacy and trust model

## Principio fundamental

Una herramienta de verificación funcional no es autorización para probar cualquier servicio. Solo ejecutar operaciones sobre destinos autorizados, preferentemente locales o descartables. No escanear rangos, descubrir hosts, enumerar IDs reales, ejecutar payloads ofensivos ni utilizar datos de terceros. Producción deshabilitada por defecto; el alcance v1 no admite mutaciones sobre producción.

## Activos y límites de confianza

Workspace y archivos importados son no confiables, incluso si Git los contiene. Webview y mensajes entrantes son no confiables; secretos, filesystem, transporte, reports e integraciones son límites distintos. El operador debe declarar la autorización y el entorno. Cualquier configuración que amplíe el alcance invalida un consentimiento previo.

| Riesgo | Control requerido | Verificación |
| --- | --- | --- |
| SSRF / DNS rebinding | Loopback por defecto; destinos externos exactos allowlist opt-in; resolver A/AAAA, fijar IP autorizada al conectar, preservar hostname/TLS SNI, revalidar por solicitud; bloquear metadata/link-local y redes privadas no autorizadas | Fixtures resolver/connector, IPv4/IPv6, redirects |
| Redirecciones y credenciales | No seguir redirects; no enviar secretos a otro origen; TLS verificado, no disable validation | 30x, certificados inválidos, header exfiltration |
| Mutación accidental | Plan exacto, método/operación clasificados, entorno descartable, confirmación reforzada, presupuesto y cleanup | Plan modificado, entorno cambiado, cancelación |
| Secret leakage | SecretStorage en editor; CI env efímero; refs no valores; redacción por defecto, nunca token en webview/logs/report; opt-out no habilita credenciales | Canary en todos los canales, errores, request/response |
| Traversal/symlink | Root allowlist, realpath/identity checks, archivos acotados y sin follow peligroso | Escape de root, TOCTOU, symlink en padres |
| Resource exhaustion | Límite de bytes antes/después de descompresión, profundidad YAML/JSON, alias/ciclos, regex, timeout, presupuesto de run | Bombas, body truncado, streaming infinito |
| Webview XSS | CSP nonce, localResourceRoots estrictos, textContent/escape, no remote scripts, mensajes validados y capability checks | Payloads HTML, mensajes maliciosos, CSP test |
| Shell injection | Sin shell ni eval en DSL; spawn argv fijo solo si adaptador explícito autorizado | Metacaracteres, argumentos, configuración maliciosa |
| Replay / stale consent | Hash de plan, expiración, projectId, contract hash, target y límites, approval de un solo run | Cambio de archivo/destino/identidad |
| Evidencia manipulada | Hash, esquema, procedencia, atomicidad, import no confiable | Duplicados, alteraciones, archivo parcial |
| Supply chain | Lockfile, versiones CI fijadas, audit/SBOM, revisión de dependencias, mínimo permiso y publicación protegida | Release gates y artefacto verificable |

## Red y secretos

Default: loopback explícito (127.0.0.1/::1) y sin red hasta Run. Hostname localhost requiere resolver y verificar loopback. Externos: consentimiento separado, origen exacto scheme/host/port y resolución fijada, sin redirects. Bloquear credenciales en URL, esquemas no HTTP(S), puertos no declarados, proxies implícitos y nombres ambiguos. HTTP no TLS permitido solo loopback descartable; otros destinos HTTPS. No auth discovery ni adquisición de tokens mediante scripts de usuario. API key/header/bearer/basic mediante referencia; OAuth client credentials y flows interactivos requieren ADR, protección y fixture antes de soporte.

Las mutaciones incluyen no solo POST/PUT/PATCH/DELETE: GET con efecto declarado también se clasifica mutante. Métodos no reconocidos bloqueados. Precondiciones y cleanup se declaran por separado. Nada automático en activación, importación o al guardar. No reintentar mutaciones ni cancelar trabajo de terceros.

## Datos y retención

Persistir metadata y valores mínimos requeridos por aserciones; no body crudo por defecto. Redactar headers sensibles, query/path variables marcadas, cookies, tokens, valores extraídos y campos configurables; limitar tamaño y exportar preview. Las reglas heurísticas no garantizan anonimización; si no se puede sanear, omitir. No enviar repositorio, logs, secretos o reportes a servicios externos sin decisión explícita. Retención inicial propuesta 30 días/100 runs por proyecto, con límites de tamaño y eliminación explícita. Sin telemetría ni AI por defecto.

## Disclosure y operación

Reportar vulnerabilidades por canal privado (GitHub private vulnerability reporting cuando el owner lo active); no publicar secretos en issues. Rotar tokens expuestos. Documentar política de soporte y actualizar threat model por cada superficie. No afirmar certificación OWASP, pentest ni compliance. Workspace no confiable: mostrar documentación y bloquear lecturas sensibles, ejecución y persistencia de configuración.

### Headers sintéticos de solicitud en loopback

Allowlist limitada a `accept-language` y nombres `x-contractivo-test-*` acotados y no sensibles; no auth, cookie, host, framing, proxy, override ni headers arbitrarios. Solo valores ASCII sintéticos con delimitadores generados, límites 4/256/1024 y deduplicación case-insensitive. El transporte reconstruye headers desde bindings canónicos, mantiene `accept-encoding: identity` y `connection: close`, y no sigue redirecciones. El adaptador revalida planes con bindings contra el contrato actual antes de IO. Los valores solo se muestran en consentimiento nativo exacto, no en webview ni resultado de ejecución. No es un mecanismo de secretos.

### Mutaciones descartables — subconjunto acotado

Solo operaciones POST/PUT/PATCH OpenAPI marcadas explícitamente `x-contractivo-disposable: true`, schema cerrado JSON requerido, loopback exacto, sin auth, con consentimiento reforzado de efectos, autorización, precondiciones y cleanup manuales y segunda confirmación antes de consumir el plan. No se infiere permiso del contrato por sí solo. Cuerpo sintético acotado y validado; texto exacto ligado al hash, sin datos reales, ejemplos, interpolación, secretos ni archivos. Revalidar inventario antes de IO y bloquear cualquier mutación sin inventario; framing generado por transporte y sin retries ni redirects. Panel/evidencia no contienen cuerpo. Automatización de precondiciones/cleanup y mutaciones generales permanecen pendientes.

DELETE solo es elegible con opt-in contractual explícito, sin requestBody y con binding de path requerido para un recurso sintético revisado. Las mismas dos confirmaciones, límites de destino y validación de plan se aplican; no se permite cuerpo ni framing proporcionado por el usuario. No equivale a cleanup automatizado ni prueba efectos internos.

### Evidencia de ejecución inicial

Proyección por allowlist de campos, IDs de aserción técnicos y códigos de resultado, sin valores de solicitud/respuesta (salvo status y bytes), paths, URL ni credenciales. HMAC de comparación privado por raíz y no exportable, historial volátil 100/30 días purgado al perder trust o remover raíz. Export explícito con revisión nativa; archivo exclusivo de nombre generado y publicación atómica sin overwrite en raíz local validada, sin rutas recibidas de webview. No fallback en filesystems sin hard links. La API de filesystem no garantiza atomicidad frente a un atacante concurrente que renombra directorios padre: exportar solo en raíz local de confianza; el gate de plataforma y hardening TOCTOU permanece abierto. Portapapeles requiere acción explícita; puede conservar datos fuera del control de la extensión.

### Importación de evidencia y CLI local

La evidencia externa no es confiable por digest solamente. Parser versionado de claves exactas, números enteros canónicos, reason codes, límites, recuentos y digest, sin texto arbitrario ni credenciales. Lectura acotada compartida con contrato (no symlinks, no escapes, identidad de archivo); importación nativa revisada, sin escrituras ni red; origen no autenticado y comparación bloqueada. CLI usa el mismo plan/transport de GET/HEAD descartable, config/contrato locales y hash de plan exacto con vencimiento y aprobación explícita; no mutaciones CLI, auth, secretos, destinos externos ni scripts. No se imprime URL, valores ni errores crudos. No equivale a control de replay entre invocaciones explícitas ni a prueba de identidad del emisor de reportes. Hardening filesystem frente a renombres concurrentes sigue pendiente.

## Matriz de autorización descartable

RF-05/07/08/14/15/16/17/27/35/39: matriz read-only bearer en loopback, solo operación con x-contractivo-auth-test true y único HTTP bearer declarado; identidades/roles/tenants etiquetados, casos positivos owner, denegación explícita 403/404 o anónimo 401/403/404 con controles positivos previos de owner/recurso y actor. Tokens resueltos únicamente después de aprobación, env aliases en CLI, distintos y sintácticamente seguros; no retención en plan/reporte/webview, no redirects/retries ni 500 como denegación. Hash exacto, relectura antes de cada IO. UI SecretStorage y TLS externo pendientes. CI NOT RUN/PENDING.
Aliases CLI `CONTRACTIVO_TEST_TOKEN_<ALIAS>` uppercase con guiones convertidos en underscores, solo variables de entorno de ejecución sintética. No argumentos ni archivos de token. El resultado no autentica la identidad ni demuestra política global; operadores confirman credenciales y ownership. Tokens se resuelven una vez por run y se liberan al terminar.

RF-13/14/15/16/17/26/33/34/39: Control Center integra acciones nativas localizadas EN/ES/PT-BR para lifecycle, matriz y CRUD de catálogo; doble confirmación de limpieza, revisión de plan exacto, progreso/cancelación, resultado redactado copiable y guardas de root/trust. Tokens sintéticos por alias en SecretStorage con clave por raíz; se almacenan/eliminan por acción explícita y solo se leen después de aprobación de matriz. Webview recibe únicamente botones sin datos sensibles. CI pendiente; pruebas interactivas reales manuales pendientes.
