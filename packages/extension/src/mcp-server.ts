// MCP server of Contractivo: the offline contract inventory of the Control Center, offered as a read-only tool to
// Lola (ArmotuSitio IDE) and any MCP client. Planning and running requests against an API stay in the Control Center.
import { defineServer, defineTool, ToolError } from '@armotusitio/mcp-kit';
import type { ServerDefinition } from '@armotusitio/mcp-kit';
import { importWorkspaceContract } from '../../adapters/src/workspace-contract.ts';

/** Keeps the structured result under the kit's data budget; the summary says when it was cut. */
const MAX_OPERATIONS = 300;
const MAX_DIAGNOSTICS = 100;
/** Failure codes of the contract adapters (`DOCUMENT_LIMIT`, `INVALID_JSON`, `OUTSIDE_WORKSPACE`...). */
const ADAPTER_CODE = /^[A-Z][A-Z0-9_]+$/u;

type AnalyzeInput = Readonly<{ contract: string }>;

/** Builds the server; the entry point passes the version the build reads from package.json. */
export function createServer(version: string): ServerDefinition {
  return defineServer({
    name: 'contractivo',
    version,
    // Widened until @armotusitio/mcp-kit 0.1.2, which types tool outputs for exactOptionalPropertyTypes.
    tools: [
      defineTool<AnalyzeInput, Record<string, unknown>>({
        name: 'contractivo_analyze_contract',
        description:
          'Reads one OpenAPI 3.0 or 3.1 contract of the project (JSON or YAML) offline and returns its operations with their parameters, request and response media types, declared security, and the problems found in the document. No request is sent to any API.',
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
        inputSchema: {
          type: 'object',
          properties: {
            contract: {
              type: 'string',
              minLength: 1,
              maxLength: 512,
              description: 'Project-relative path of the contract (.json, .yaml or .yml).',
            },
          },
          required: ['contract'],
          additionalProperties: false,
        },
        timeoutMs: 60_000,
        run: async (input, context) => {
          // Refuses paths and links that leave the project; the adapter checks the file again before reading it.
          const absolute = await context.resolvePath(input.contract);
          let inventory;
          try {
            inventory = await importWorkspaceContract(context.root, absolute);
          } catch (error) {
            const code = error instanceof Error ? error.message : '';
            if (ADAPTER_CODE.test(code)) {
              throw new ToolError(
                'EXT_CONTRACTIVO_' + code,
                `${input.contract} could not be read as a contract (${code}).`,
              );
            }
            throw error;
          }
          const operations = inventory.operations
            .slice(0, MAX_OPERATIONS)
            .map(({ id, method, path }) => {
              const content = inventory.content[id];
              const security = inventory.security[id];
              return {
                method,
                path,
                parameters: (inventory.parameters[id] ?? []).map(
                  ({ name, in: location, required }) => ({ name, in: location, required }),
                ),
                requestMediaTypes: content?.request ?? [],
                responses: (content?.responses ?? []).map(({ status, mediaTypes }) => ({
                  status,
                  mediaTypes,
                })),
                security: security
                  ? {
                      complete: security.complete,
                      alternatives: security.alternatives.map((schemes) =>
                        schemes.map(({ name, type }) => ({ name, type })),
                      ),
                    }
                  : null,
              };
            });
          const unsecured = operations.filter(
            (operation) => !operation.security || operation.security.alternatives.length === 0,
          ).length;
          const summary = [
            `${inventory.source.path}: OpenAPI ${inventory.dialect}, ${inventory.operations.length} operation(s)` +
              (inventory.operations.length > MAX_OPERATIONS
                ? ` (the first ${MAX_OPERATIONS} are listed)`
                : '') +
              `, ${unsecured} without declared security, ${inventory.diagnostics.length} problem(s) in the document. Read offline: no request was sent.`,
            ...inventory.diagnostics
              .slice(0, 10)
              .map(({ code, pointer }) => `- ${code} at ${pointer || '/'}`),
          ].join('\n');
          return {
            summary,
            data: {
              contract: inventory.source.path,
              dialect: inventory.dialect,
              operationCount: inventory.operations.length,
              operations,
              diagnostics: inventory.diagnostics.slice(0, MAX_DIAGNOSTICS),
            },
          };
        },
      }),
    ] as unknown as ServerDefinition['tools'],
  });
}
