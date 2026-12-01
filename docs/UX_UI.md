# UX/UI — Control Center

## Experiencia objetivo

**REQUISITO NO NEGOCIABLE:** un único clic sobre el icono de Contractivo en la Activity Bar abre o enfoca directamente el Control Center en la sección central de desarrollo de VS Code. Nunca alojar el dashboard en Side Bar ni Secondary Side Bar, ni requerir un botón intermedio. Usar un WebviewPanel central y reutilizar la misma instancia, preservando navegación y foco. Command Palette es una ruta alternativa equivalente. No abrir automáticamente al activar. La experiencia debe funcionar en VS Code y ArmoTuSitio IDE; pop-out solo si la API oficial y pruebas lo permiten, sin prometer soporte.

![Control Center conceptual](../branding/assets/control-center-concept.svg)

La imagen es un diseño conceptual, no una captura del producto.

## Referencia obligatoria: Vivativo

Estudiar el [README y capturas reales de Vivativo](https://github.com/Drako01/vivativo) antes de implementar cada pantalla. Adoptar su panel central, jerarquía visual, siguiente acción contextual única, agrupación por intención, estados accionables, transparencia del plan y cancelación visible. Mantener identidad propia. Contractivo debe igualar o superar esa calidad; no basta un dashboard genérico.

## Implementación y gate obligatorio

Usar vscode.window.createWebviewPanel/reveal. Prototipar en M1 el mecanismo público soportado de Activity Bar: si no existe binding de comando directo, explorar una vista lanzadora mínima mediante evento de visibilidad, sin acción adicional del usuario. No usar APIs privadas ni hacks. Validar en Extension Host real: un clic abre tab central; volver desde otra vista revela la misma tab; cerrar/reabrir no duplica ni pierde estado; ninguna sidebar contiene el dashboard; Command Palette abre el mismo panel. Si la API impide el comportamiento, documentar evidencia y resolver antes de cerrar RF-26, sin degradar a panel lateral.

Gate de excelencia visual: revisión comparativa con Vivativo mediante capturas reales, alineación y spacing coherentes, acción principal inequívoca, estados empty/loading/error/partial/success, cero overflow accidental, teclado, foco, alto contraste, zoom 200%, tres idiomas y recuperación de errores. Aprobación humana del diseño antes de release; no declarar cumplimiento antes de pruebas.

## Navegación y pantallas

| Vista | Contenido | Acción principal |
| --- | --- | --- |
| Overview | Estado, proyecto, origen del contrato, entorno, alcance y siguiente paso | Import contract / review plan |
| Contracts | Operaciones, métodos, paths, schemas, referencias y diagnósticos | Import/inspect |
| Environments | Destino, política, identidades, límites, aliases de secretos | Validate configuration |
| Scenarios | Lista, filtros, editor de pasos, assertions, variables, fixtures, cleanup | Review scenario |
| Authorization | Matriz identidad × operación × recurso conocido; controles positivos/negativos | Review matrix |
| Runs | Plan exacto, progress, cancel, resultados por paso, estado operativo | Approve and run / Cancel |
| Evidence | Resultados, fuente, comparación, límites, export preview | Compare / Export |
| Settings | Preferencias, i18n, retención, políticas, accesibilidad | Save reviewed changes |

Header persistente: proyecto, entorno, estado textual y acción contextual; durante ejecución, Cancel visible y alcanzable. El cambio de proyecto o entorno invalida planes y restaura sesión correcta. Plan diff si se modifica. No usar gráficas que confundan porcentajes de aserciones con cobertura de negocio.

## Flujos y estados

- Primera ejecución: Welcome → seleccionar proyecto → importar contrato o registrar operación → configurar entorno → elegir escenario → revisar plan → aprobación → resultados. Sin conexión automática.
- Contrato inválido: mostrar línea/origen, qué se puede corregir, qué operaciones fueron excluidas. No ocultar resultado parcial.
- Authorization: tabla con actor, recurso fixture, expectativa y resultado; mostrar 401/403/404 según expectativa, no asumir que una denegación prueba política.
- Baseline: seleccionar reporte compatible, explicar incompatibilidades, mostrar introduced/existing/resolved/unknown con filtros.
- Export: formato, contenido redactado, destino y confirmación; errores recuperables.
- Estado vacío, loading, stale, locked, partial, cancelled, offline, unsupported, no permission, failure y success explícitos. No toast como único canal de información; errores cerca del campo y resumen accesible.
- Ejecutar sin contrato requiere indicar modo manual y límites. No forzar un happy path ni simular progreso.

## Nielsen y accesibilidad

Visibilidad: estado y progreso basado en pasos reales. Correspondencia: lenguaje de API familiar. Control: cancelar, revisar, deshacer configuración cuando sea seguro. Consistencia: tokens VS Code y un solo patrón de diálogo. Prevención: validación antes del Run y consentimiento por plan. Reconocimiento: aliases, ejemplos y navegación contextual. Flexibilidad: comandos, filtros y teclado. Minimalismo: progresive disclosure; no 20 KPI. Recuperación: mensajes con causa observable y acción. Ayuda: documentación vinculada a la pantalla.

Objetivo WCAG 2.2 AA: landmarks, headings, aria-live moderado, labels, navegación sin mouse, foco visible y restaurado, dialogs con focus trap/Escape, tabla semántica y alternativa textual, estados por icono + texto, reduced motion, contrastes AA medidos, zoom 200%, ancho 320 px sin scroll horizontal salvo tabla explícita. Controles de al menos 24 CSS px con separación y objetivo 44 px cuando sea viable. Verificar temas claro/oscuro/alto contraste. Usar --vscode-* para UI funcional; colores de marca no sustituyen tokens de estado.

## Internacionalización

EN, es-AR (fallback es), pt-BR: externalizar strings desde primera PR; placeholders nombrados, pluralización, formato de fechas/horas localizadas, IDs y códigos técnicos no traducidos. Linter de keys faltantes/sobrantes y tests con cadenas largas. UI y comandos según VS Code; preferencia documentada cuando difiera. No mezclar traducciones.

## Contrato visual

Ver [branding](../branding/README.md). Icono Activity Bar monocromo; assets de producto no cambian por PR de ingeniería. Toda captura comercial debe proceder de Extension Host real y datos sintéticos, con versión y procedencia. El moodboard y prototipos deben etiquetarse como conceptos.

## Escenarios locales implementados parcialmente

RF-12/24/25/26/33/35/38/39: Control Center central con selección nativa de escenario JSON, tag opcional, revisión exacta de requests y aserciones en modal, consentimiento por hash, cancelación nativa y revalidación de contexto antes de IO. Importación de agregado con revisión de procedencia no autenticada, último reporte por root en memoria, purga por trust/root, resumen sin valores en webview, exportación revisada JSON/Markdown/JUnit o clipboard, textos EN/ES/PT-BR. Motor compartido en application, wrappers CLI compatibles. Gate de UI real interactiva y persistencia siguen pendientes.

### Advanced verification

RF-13/14/15/16/17/26/33/34/39: Control Center integra acciones nativas localizadas EN/ES/PT-BR para lifecycle, matriz y CRUD de catálogo; doble confirmación de limpieza, revisión de plan exacto, progreso/cancelación, resultado redactado copiable y guardas de root/trust. Tokens sintéticos por alias en SecretStorage con clave por raíz; se almacenan/eliminan por acción explícita y solo se leen después de aprobación de matriz. Webview recibe únicamente botones sin datos sensibles. CI pendiente; pruebas interactivas reales manuales pendientes.


## Refresh visual del Control Center

Referencia: mockup aprobado por owner, con identidad oficial preservada y estilos funcionales inspirados en Vivativo. Botones con superficie y borde inequívocos, iconos locales sin etiquetas duplicadas, tarjetas adaptativas, estados textuales, contraste y foco. Las previews de README son ilustrativas; la aceptación comercial requiere capturas reales. No modificar el bridge ni el consentimiento para mejorar estética.
