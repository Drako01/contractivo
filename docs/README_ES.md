# Contractivo — Inteligencia de contratos de API y negocio

![Identidad Contractivo](../branding/assets/contractivo-icon-256.png)

**No supongas. Verificá el contrato.**

Extensión para Visual Studio Code, local-first, pensada para Backend, Full Stack y QA. Permite proyectar verificaciones de OpenAPI, reglas de negocio, autorización, aislamiento entre tenants, idempotencia y regresiones con evidencia reproducible.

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

![Vista conceptual de Contractivo](../branding/assets/previews/control-center-es.svg)

*Vista ilustrativa del diseño, no una captura de ejecución.*

### Seguridad y disponibilidad

Contractivo se orienta a verificaciones reproducibles en entornos de prueba expresamente autorizados, con límites, consentimiento y evidencia redactada. El alcance de producto no equivale a una certificación de disponibilidad: consultá el [checklist](ACCEPTANCE_CHECKLIST.md) para el estado de publicación y la [guía de desarrollo](DEVELOPMENT.md) para evaluación local.
