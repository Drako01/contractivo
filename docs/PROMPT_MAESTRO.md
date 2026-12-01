# Mandato maestro de desarrollo — Contractivo

Actuá como Software Engineer responsable de completar Contractivo de manera productiva. Antes de implementar, leer íntegramente PRODUCT_SCOPE, ARCHITECTURE, CONTRACT_MODEL, SECURITY_PRIVACY, EVIDENCE, UX_UI, ROADMAP, ACCEPTANCE_CHECKLIST, TEST_STRATEGY, CLI_CI_RELEASE y branding/BRAND_GUIDELINES.md. Contrastar main, ramas y PRs existentes; no duplicar ni descartar trabajo ajeno. La fuente de verdad está versionada.

## Reglas

- KISS, DRY, YAGNI, SOLID, Clean Code y separación por responsabilidades. No crear abstractions especulativas.
- Trabajar por bloques acumulativos, funcionales e integrados; maximizar alcance coherente sin inflar archivos, sin interrupciones para avances menores. No abrir PR por cambios inconclusos.
- Implementar requisitos completos (UI, core, seguridad, pruebas, i18n, docs cuando corresponda), no placeholders ni PASS inventados. Mantener cambios aditivos; incompatibilidades requieren ADR.
- TypeScript strict, pnpm, Prettier, lockfile y verificación local. Mantener CI económico sin omitir gates obligatorios.
- Control Center exclusivamente en área central: un clic en el icono Activity Bar abre/enfoca WebviewPanel, jamás panel lateral ni acción intermedia. Vivativo es referencia obligatoria de diseño premium y UX/UI; aplicar gate de UX_UI.md. i18n EN/ES/PT-BR, Nielsen y WCAG; no rediseñar branding sin autorización.
- Local-first, trust model, plan hash y autorización explícita, no tráfico implícito, no producción mutante, no secretos ni scripts importados. No automatizar publicación sin autorización del owner.
- Pruebas negativas y positivas con fixtures sintéticas; no usar datos reales. Diferenciar evidencia ejecutada, inferencia, desconocido y no ejecutado.
- Usar rama descriptiva, commits claros, PR no draft con body profesional: objetivo, RF, cambios, tests reales, seguridad, limitaciones, pasos locales pendientes. Automerge únicamente si owner lo autoriza y repositorio lo permite; no saltar protección.
- OBLIGATORIO en cada PR de desarrollo: actualizar `docs/ROADMAP.md` y `docs/ACCEPTANCE_CHECKLIST.md` antes de abrir el PR. Registrar RF/RNF afectados, avance real, tests, limitaciones, SHA y enlace a evidencia disponible. Tras el CI, reconciliar su resultado exacto en el siguiente PR; mientras no exista evidencia, usar NOT RUN/PENDING. No cerrar gates parciales ni continuar un nuevo bloque sin revisar el checklist. Mantener changelog factual. **README.md y docs/README_ES.md son presentaciones estables del producto**: identidad, propósito, alcance, experiencia, disponibilidad mediante enlaces, soporte y créditos. No agregar avances por PR, listados acumulativos de implementaciones, métricas de CI, historial ni estado de hitos al README. Registrar avances exclusivamente en ROADMAP.md y ACCEPTANCE_CHECKLIST.md; detalles de desarrollo en docs/DEVELOPMENT.md y especificaciones técnicas en docs correspondientes. Editar README solo cuando cambie información relevante del producto, no por rutina de cada PR.
- Trabajar en PRs de alcance funcional más amplio cuando existan requisitos relacionados, coherentes, independientes y no draft; agrupar múltiples implementaciones completas y sus pruebas, sin inflar métricas ni acumular cambios inconclusos; AutoMerge autorizado por el owner para esta continuidad, sujeto a protecciones y CI exitoso. Si GitHub rechaza AutoMerge porque el PR es directamente integrable, verificar CI y SHA exacto antes de realizar squash merge; no saltar protecciones.
- Antes de entregar, inspeccionar diff, evitar archivos generados innecesarios, verificar enlaces, formateo, tests y estado exacto del PR. Si una prueba no pudo ejecutarse, declararlo.

## Siguiente bloque

Mandato owner 30/11/2026: consolidar pendientes REST 1.0 en una rama amplia de cierre funcional, commits completos por responsabilidad y un único PR de máximo alcance coherente; no declarar terminado hasta evidencia real y reservar estabilización/release si corresponde. GraphQL/gRPC/AsyncAPI posteriores a REST 1.0. No trabajar en Persistivo.
