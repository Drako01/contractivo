# Publicación de Contractivo

Modelo de [Vivativo](https://github.com/Drako01/vivativo/blob/main/.github/workflows/publish.yml), adaptado a Contractivo: OIDC Trusted Publishing sin PAT persistentes, un solo VSIX por ejecución y GitHub Release después de las publicaciones solicitadas.

## Configuración única por repositorio

1. En [Settings → Environments](https://github.com/Drako01/contractivo/settings/environments) crear `marketplace` y `open-vsx`, limitar deployments a `main` y configurar aprobación del owner donde esté disponible.
2. En [Visual Studio Marketplace](https://marketplace.visualstudio.com/manage), publisher `armotusitio`, comprobar nombre `contractivo` y configurar Trusted Publishing: owner `Drako01`, repo `contractivo`, workflow `publish.yml`, environment `marketplace`.
3. En [Open VSX](https://open-vsx.org/user-settings/extensions), namespace `armotusitio`, registrar publicador de confianza para el mismo owner/repo/workflow y environment `open-vsx`.
4. Si una tienda exige primera publicación manual antes de habilitar OIDC, subir el VSIX calificado desde el workflow **Release candidate (manual)** después de aprobación. No agregar PAT como fallback automático.

Los entornos y las relaciones OIDC de Vivativo no se heredan. Este PR no verifica acceso administrativo ni configura las tiendas.

## Preparar y publicar

- Completar y acreditar el checklist REST, UX manual, seguridad y release; no modificar la versión antes de que el owner apruebe la publicación.
- Primera publicación 0.1.0: conservar la versión actual del manifest, preparar el changelog y ejecutar manualmente `publish` en `main` con `PUBLISH_CONTRACTIVO`, `0.1.0`, `both`. Si una tienda requiere alta inicial manual, usar el mismo VSIX calificado de Release candidate (manual).
- Para versiones posteriores, preparar PR de release: cambiar `packages/extension/package.json` a SemVer superior y agregar sección real `## x.y.z — AAAA-MM-DD` en `CHANGELOG.md` (sin Unreleased).
- La integración aprobada del PR que cambia la versión en main dispara publish; no habilitar AutoMerge para un cambio de versión sin autorización específica de publicación. Una versión idéntica no publica.
- Alternativa manual: Actions → publish → Run workflow, branch main, `PUBLISH_CONTRACTIVO`, versión exacta y registries both (o una tienda para terminar una publicación parcial).
- El workflow ejecuta typecheck, tests, build, benchmark strict y Extension Host en tres plataformas. En Linux crea el VSIX, registra SHA-256/SBOM/commit, instala en perfil descartable, prueba el contenido instalado en Extension Host y atestigua el artefacto. Ambos registros descargan el mismo artefacto, revalidan su huella y publican vía OIDC. GitHub Release adjunta VSIX, checksum, SBOM y SHA cuando los registros solicitados finalizan sin fallos.
- Revisar disponibilidad efectiva: [Marketplace](https://marketplace.visualstudio.com/items?itemName=armotusitio.contractivo) y [Open VSX](https://open-vsx.org/extension/armotusitio/contractivo). Open VSX puede aceptar un paquete y mantenerlo inactivo; un aviso no equivale a disponibilidad.

## Recuperación

Los comandos usan skip-duplicate; una ejecución manual nueva reconstruye el VSIX, por lo que su huella puede diferir de una ejecución anterior. Si se necesita igualdad exacta entre publicaciones parciales, usar el VSIX conservado en el artefacto de la primera ejecución y completar la tienda manualmente. No reemplazar versiones ya publicadas; corregir mediante una versión superior. El workflow nunca modifica un GitHub Release existente. El tooling de publicación usa versiones directas fijadas vía pnpm dlx, no lockfile transitivo propio (igual limitación del empaquetador existente).

No se ha ejecutado una publicación real ni se ha acreditado todavía la configuración de OIDC, el nombre disponible o la instalación multiplataforma del paquete.
