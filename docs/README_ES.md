# Contractivo — Inteligencia de contratos de API y negocio

![Identidad Contractivo](../branding/assets/contractivo-icon-256.png)

**No supongas. Verificá el contrato.**

Extensión en planificación para Visual Studio Code, local-first, pensada para Backend, Full Stack y QA. Permite proyectar verificaciones de OpenAPI, reglas de negocio, autorización, aislamiento entre tenants, idempotencia y regresiones con evidencia reproducible.

**Estado actual:** desarrollo M1/M2; Control Center compilable, importación local y ejecución HTTP literal autorizada. Todavía no hay VSIX publicado ni CLI instalable.

El flujo previsto es importar un contrato, seleccionar un entorno autorizado, definir escenarios, revisar el plan, ejecutar bajo límites y consultar resultados con procedencia. No hay red implícita ni dependencias obligatorias con otras extensiones. No reemplaza un pentest, un cliente HTTP genérico ni un motor de carga.

- [Alcance completo](PRODUCT_SCOPE.md)
- [Arquitectura](ARCHITECTURE.md)
- [Roadmap](ROADMAP.md)
- [Checklist](ACCEPTANCE_CHECKLIST.md)
- [Identidad visual](../branding/README.md)
- [README en inglés](../README.md)

Autor: Alejandro Daniel Di Stefano · [ArmoTuSitio.com.ar](https://armotusitio.com.ar). [MIT](../LICENSE).

## Experiencia de usuario

Un clic en el icono de Contractivo de la Activity Bar abre o enfoca directamente el Control Center en el área central de desarrollo, nunca en la barra lateral. [Vivativo](https://github.com/Drako01/vivativo) es la referencia de diseño y UX/UI.

### Ejecución local en desarrollo (M2)

El Control Center admite una solicitud literal GET/HEAD a una API loopback descartable y autorizada, con plan SHA-256, consentimiento de un solo uso, confirmación nativa, límites y cancelación. La observación conserva únicamente estado HTTP y cantidad de bytes; no es un veredicto de contrato. La cobertura del status declarado (exacto, rango, default) se evalúa por separado, sin inferir éxito de negocio. Otras aserciones, destinos externos y aceptación E2E siguen pendientes.
