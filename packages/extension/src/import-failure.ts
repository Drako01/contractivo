export type ImportFailure =
  | 'importSource'
  | 'importFormat'
  | 'importLimit'
  | 'importDuplicate'
  | 'importChanged'
  | 'importFailed';

/** Map only known internal codes; never forward raw error details to the webview. */
export function classifyImportFailure(error: unknown): ImportFailure {
  if (!(error instanceof Error)) return 'importFailed';
  switch (error.message) {
    case 'OUTSIDE_WORKSPACE':
    case 'INVALID_SOURCE':
    case 'UNSAFE_SOURCE':
    case 'UNSAFE_KEY':
      return 'importSource';
    case 'UNSUPPORTED_FORMAT':
    case 'INVALID_UTF8':
    case 'INVALID_JSON':
    case 'INVALID_YAML':
    case 'YAML_ALIAS_UNSUPPORTED':
    case 'YAML_NON_STRING_KEY':
    case 'INVALID_NUMBER':
    case 'INVALID_OPENAPI':
    case 'UNSUPPORTED_DIALECT':
    case 'INVALID_PATHS':
      return 'importFormat';
    case 'DOCUMENT_LIMIT':
    case 'REFERENCE_LIMIT':
    case 'OPERATION_LIMIT':
      return 'importLimit';
    case 'DUPLICATE_JSON_KEY':
      return 'importDuplicate';
    case 'SOURCE_CHANGED':
      return 'importChanged';
    default:
      return 'importFailed';
  }
}
