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
- Actualizar ROADMAP y ACCEPTANCE_CHECKLIST con evidencia verificable. Mantener README honesto y changelog factual.
- Antes de entregar, inspeccionar diff, evitar archivos generados innecesarios, verificar enlaces, formateo, tests y estado exacto del PR. Si una prueba no pudo ejecutarse, declararlo.

## Siguiente bloque

M1: scaffold del monorepo, core, parser local, workspace trust, Control Center y fixture. No empezar por integraciones ni protocolos post-1.0. No confundir fundación documental con implementación. No trabajar en Persistivo desde este mandato.
