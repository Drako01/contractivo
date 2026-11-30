# Interoperabilidad ArmoTuSitio

Contractivo opera de manera independiente. Los adaptadores son opcionales, con consentimiento, schema versionado y procedencia. No declarar integración efectiva hasta probar contra la versión real de cada extensión.

| Extensión | Responsabilidad / propuesta de intercambio |
| --- | --- |
| [Probato PR](https://github.com/Drako01/probato-pr) | Revisión y regresiones de código; consumir reporte de Contractivo como evidencia funcional externa |
| [Noditrivo](https://github.com/Drako01/noditrivo) | Impacto estático; sugerir operaciones afectadas sin afirmar que el cambio causó un fallo |
| [Orquestivo](https://github.com/Drako01/orquestivo) | Pipeline y contratos de intención; proponer integración CLI y gate verificable |
| [Vinculivo](https://github.com/Drako01/vinculivo) | Contexto/decisiones; adaptar reporte a vinculivo-evidence-v1 tras verificar schema y API real |
| [Indizivo](https://github.com/Drako01/indizivo) | Diagnóstico de entorno; recibir evidencia de readiness opcional, no autoriza red |
| [Saturivo](https://github.com/Drako01/saturivo) | Carga/concurrencia; compartir referencia a operación, no comparar latencia de smoke con benchmark |
| [Vestigivo](https://github.com/Drako01/vestigivo) | RCA; transferir evidencia redactada de un fallo, no causalidad automática |
| [Vivativo](https://github.com/Drako01/vivativo) | Servicios/emulador; consumir perfil local tras aprobación, sin arrancar ni detener servicios ajenos |
| Persistivo | Proyecto separado; futuro ensayo de migraciones y evidencia de integridad de datos, no dependencia |

Envelope propuesto: schemaVersion, producer name/version, artifact kind, report digest, scope, limitations, createdAt UTC y results redactados. Importados = external/unverified hasta validación propia; validación de schema no prueba veracidad. Adapters disabled by default, no auto-discovery de secretos, no socket compartido ni dependencia obligatoria. Primero export/import explícitos; luego APIs públicas de extensión si hay necesidad, pruebas de compatibilidad y rollback. Contratos externos se versionan independientemente.
