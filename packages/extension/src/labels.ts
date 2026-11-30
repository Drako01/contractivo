const catalog = {
  "en": {
    "lang": "en",
    "title": "Contractivo Control Center",
    "eyebrow": "YOUR NEXT STEP",
    "overview": "Workspace overview",
    "project": "Project",
    "trust": "Workspace trust",
    "trusted": "Trusted",
    "restricted": "Restricted",
    "none": "No project selected",
    "pick": "Select project",
    "change": "Change project",
    "openFolder": "Open a local workspace",
    "openHint": "Open a folder in VS Code to select a project. No files have been read.",
    "lockedTitle": "Workspace trust required",
    "lockedHint": "Grant Workspace Trust in VS Code before selecting a project or accessing contracts.",
    "selectTitle": "Select your project",
    "selectHint": "Choose a local workspace folder explicitly. Nothing connects to a service.",
    "readyTitle": "Project selected",
    "readyHint": "The workspace is selected. Contract import in the editor is not available in this development build yet.",
    "privacy": "Local-first",
    "privacyHint": "No network traffic, telemetry, or credentials. Contract execution is not available.",
    "scope": "Development preview",
    "scopeHint": "Workspace selection is available. The full contract validation workflow is under development.",
    "picker": "Choose the project for Contractivo"
  },
  "es": {
    "lang": "es",
    "title": "Centro de Control de Contractivo",
    "eyebrow": "TU PRÓXIMO PASO",
    "overview": "Resumen del espacio de trabajo",
    "project": "Proyecto",
    "trust": "Confianza del espacio de trabajo",
    "trusted": "Confiable",
    "restricted": "Restringido",
    "none": "Sin proyecto seleccionado",
    "pick": "Seleccionar proyecto",
    "change": "Cambiar proyecto",
    "openFolder": "Abrí un espacio de trabajo local",
    "openHint": "Abrí una carpeta en VS Code para seleccionar un proyecto. No se leyeron archivos.",
    "lockedTitle": "Se requiere confianza",
    "lockedHint": "Otorgá confianza al espacio de trabajo en VS Code antes de seleccionar un proyecto o acceder a contratos.",
    "selectTitle": "Seleccioná tu proyecto",
    "selectHint": "Elegí explícitamente una carpeta local. No se establece ninguna conexión con servicios.",
    "readyTitle": "Proyecto seleccionado",
    "readyHint": "El espacio de trabajo está seleccionado. La importación de contratos en el editor aún no está disponible en esta versión de desarrollo.",
    "privacy": "Local-first",
    "privacyHint": "Sin tráfico de red, telemetría ni credenciales. La ejecución de contratos no está disponible.",
    "scope": "Versión de desarrollo",
    "scopeHint": "La selección de proyectos está disponible. El flujo completo de validación está en desarrollo.",
    "picker": "Elegí el proyecto para Contractivo"
  },
  "pt": {
    "lang": "pt-BR",
    "title": "Central de Controle do Contractivo",
    "eyebrow": "SEU PRÓXIMO PASSO",
    "overview": "Visão geral do espaço de trabalho",
    "project": "Projeto",
    "trust": "Confiança do espaço de trabalho",
    "trusted": "Confiável",
    "restricted": "Restrito",
    "none": "Nenhum projeto selecionado",
    "pick": "Selecionar projeto",
    "change": "Alterar projeto",
    "openFolder": "Abra um espaço de trabalho local",
    "openHint": "Abra uma pasta no VS Code para selecionar um projeto. Nenhum arquivo foi lido.",
    "lockedTitle": "Confiança necessária",
    "lockedHint": "Conceda confiança ao espaço de trabalho no VS Code antes de selecionar um projeto ou acessar contratos.",
    "selectTitle": "Selecione seu projeto",
    "selectHint": "Escolha explicitamente uma pasta local. Nenhuma conexão com serviços será estabelecida.",
    "readyTitle": "Projeto selecionado",
    "readyHint": "O espaço de trabalho foi selecionado. A importação de contratos no editor ainda não está disponível nesta versão de desenvolvimento.",
    "privacy": "Local-first",
    "privacyHint": "Sem tráfego de rede, telemetria ou credenciais. A execução de contratos não está disponível.",
    "scope": "Versão de desenvolvimento",
    "scopeHint": "A seleção de projetos está disponível. O fluxo completo de validação está em desenvolvimento.",
    "picker": "Escolha o projeto para o Contractivo"
  }
} as const;

export type Labels = { readonly [K in keyof typeof catalog.en]: string };

export function labelsFor(language: string): Labels {
  const normalized = language.toLowerCase();
  if (normalized === 'es' || normalized.startsWith('es-')) return catalog.es;
  if (normalized === 'pt' || normalized.startsWith('pt-')) return catalog.pt;
  return catalog.en;
}
