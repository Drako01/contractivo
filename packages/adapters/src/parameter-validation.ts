import { arrayBindingValues, objectBindingEntries, validBindingValue, validObjectBinding } from '../../core/src/request-bindings.ts';
import type { ScalarType } from '../../core/src/request-bindings.ts';
import { assertRootSchema } from '../../core/src/schema-assertion.ts';
import type { DeclaredParameter } from './operation-parameters.ts';

/** Preserve exact numeric lexemes; never round input through Number or JSON.stringify(number). */
function jsonScalar(type: ScalarType, value: string): string {
  return type === 'string' ? JSON.stringify(value) : value;
}

/** Shared validation for native capture, editing and plan reconstruction. No IO. */
export function validDeclaredParameterValue(parameter: DeclaredParameter, value: string): boolean {
  let json: string;
  if (parameter.scalarType) {
    if (!validBindingValue(parameter.scalarType, value)) return false;
    json = jsonScalar(parameter.scalarType, value);
  } else if (parameter.arrayItemType && parameter.arraySerialization) {
    const type = parameter.arrayItemType;
    const items = arrayBindingValues(type, value);
    if (!items) return false;
    json = '[' + items.map((item) => jsonScalar(type, item)).join(',') + ']';
  } else if (parameter.objectFields && parameter.objectSerialization) {
    if (!validObjectBinding(parameter.objectFields, value)) return false;
    const entries = objectBindingEntries(value);
    if (!entries) return false;
    const fields = parameter.objectFields;
    json = '{' + entries.map(([key, part]) => JSON.stringify(key) + ':' +
      jsonScalar(fields.find((field) => field.name === key)!.type, part)).join(',') + '}';
  } else return false;
  return !parameter.validationRule || assertRootSchema(parameter.validationRule, json).verdict === 'PASS';
}
