<div align="center">
  <img src="branding/assets/contractivo-icon-256.png" width="120" alt="Contractivo: code brackets enclosing a verified contract"/>
  <h1>Contractivo</h1>
  <p><strong>API & Business Contract Intelligence</strong></p>
  <p><em>Don't assume. Verify the contract.</em></p>
  <p><a href="https://armotusitio.com.ar">ArmoTuSitio</a> · Visual Studio Code · Local-first · MIT</p>
  <p><a href="docs/README_ES.md">Español</a> · <a href="docs/PRODUCT_SCOPE.md">Product scope</a> · <a href="docs/ROADMAP.md">Roadmap</a> · <a href="branding/README.md">Brand identity</a></p>
</div>

> **Project status: M1/M2 development.** The initial local JSON/YAML OpenAPI inventory and domain model are implemented. Internal JSON Pointer chains for Path Items are supported; external references, general schema expansion, the full extension workflow, CLI and integrations remain under development. The central Control Center supports trusted local workspace selection and explicit JSON/YAML contract inventory. It also supports a single explicitly authorized, bounded GET/HEAD loopback request (literal or restricted synthetic scalar, homogeneous array and closed flat object path/query bindings with bounded declared schema constraints) and metadata-only observation; declared status coverage (exact/range/default), explicit manual final-status alternatives (exact/class/inclusive range), up to four explicit allowlisted header expectations (presence/absence/exact value/base media type), base media type, required header presence, body presence and a bounded JSON response-schema subset are supported. Schema support includes nested properties, required fields, boolean or typed additional properties, homogeneous items, length/cardinality, safe integer numeric constraints, bounded allOf/anyOf/oneOf composition and not, OpenAPI 3.1 boolean and conditional schemas, bounded structural enum/const (const in 3.1 only), uniqueItems, 3.1 prefixItems/contains/minContains/maxContains/dependentRequired/propertyNames/dependentSchemas, explicit date/date-time/time/uuid/ipv4/ipv6/hostname/int32/int64/json-pointer/relative-json-pointer/byte formats (potential leap seconds inconclusive), and pure references to named response-schema components in the same document. Up to four ordered explicit JSON Pointer expectations per request can independently check presence, absence, JSON type, typed structural JSON equality, array membership, uniqueness by relative scalar key, exact inclusive decimal range, collection cardinality or Unicode string length independently of the declared schema, bound to the reviewed plan. Unsupported schemas never receive PASS. Full E2E acceptance remains pending. There is no released VSIX at this stage.

## Why Contractivo?

An API may return HTTP 200 while breaking a consumer's contract, exposing another tenant's data, charging twice or violating a business invariant. Schema validation and manual requests alone cannot establish that the workflow works as intended.

Contractivo is designed to turn explicit expectations into **reproducible, bounded, evidence-backed API checks**, directly inside the editor and later in CI. It will distinguish declared contracts, observed behavior, verified assertions and unknowns.

## Planned capabilities

| Area | Intended capability |
| --- | --- |
| Contract discovery | Import local OpenAPI 3.0/3.1; map operations, schemas, security and source provenance |
| Functional verification | Assert status, headers, content type, response schema and business invariants |
| Business scenarios | Ordered workflows, typed variables, fixtures, preconditions, cleanup and state checks |
| Authorization | Explicit test identities and role/ownership/tenant access matrices against authorized environments |
| Reliability | Idempotency, pagination, invalid input, retry semantics and bounded property-based checks |
| Regression intelligence | Compare compatible runs and distinguish observed regressions from existing failures |
| Evidence | Redacted JSON, Markdown and JUnit; versioned reports with source and run fingerprints |
| Automation | Shared deterministic engine for VS Code, headless CLI and CI gates |
| Interoperability | Optional evidence handoff to ArmoTuSitio tools without requiring them |

## Intended experience

1. Click the Contractivo icon in the Activity Bar to open or focus the **Control Center in the main editor area**; never in either sidebar.
2. Select the workspace, API specification and an explicitly authorized test environment.
3. Define or review assertions, test identities and execution limits.
4. Inspect the exact plan, including mutating operations, before authorizing execution.
5. Run the checks, investigate evidence, compare a compatible baseline and export results.

![Conceptual Control Center layout, not a real screenshot](branding/assets/control-center-concept.svg)

The project is not intended to replace Postman, Bruno, load-testing engines or a security scanner. The focus is repeatable business-contract verification and honest evidence. See [product scope](docs/PRODUCT_SCOPE.md) and [trust model](docs/SECURITY_PRIVACY.md).

## Engineering principles

- Local-first; no account or remote AI required for the core.
- Explicit authorization, no hidden network execution or automatic production mutations.
- Deterministic assertions, bounded execution, reproducible reports.
- Shared engine decoupled from VS Code; strict TypeScript and small, testable modules.
- Premium central-editor UI, with [Vivativo](https://github.com/Drako01/vivativo) as the mandatory UX benchmark; English, Spanish and Brazilian Portuguese planned.
- Independent operation; optional versioned adapters to the ArmoTuSitio ecosystem.

## Documentation

| Document | Purpose |
| --- | --- |
| [Documentation index](docs/README.md) | Complete specification map |
| [Product scope](docs/PRODUCT_SCOPE.md) | Vision, requirements, non-goals |
| [Architecture](docs/ARCHITECTURE.md) | Boundaries, data flow, technology |
| [Roadmap](docs/ROADMAP.md) | Dependency-ordered implementation milestones |
| [Acceptance checklist](docs/ACCEPTANCE_CHECKLIST.md) | Traceable release gates |
| [Development mandate](docs/PROMPT_MAESTRO.md) | Rules for engineering contributors and agents |
| [Brand system](branding/README.md) | Logo, moodboard, tokens and assets |

## Development and availability

The local inventory tests and strict TypeScript check run on Node.js 22.16 or later:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

For local extension-host evaluation only, open `packages/extension` as a development extension after building. Select a trusted local workspace (switching between roots restores each root's in-memory inventory), choose Import contract, and select a JSON or YAML file inside the selected project. The inventory displays declared operations, parameters, content and security metadata, source SHA-256 and diagnostics without executing requests. Operations and diagnostics are independently paginated in batches of 100, so larger inventories can be inspected without rendering the entire list at once. Alternatively, use Add manual operation to declare method/path pairs without an OpenAPI file; manual declarations are session-only. Edit or remove them through native dialogs in the central panel; removal and replacement of an existing inventory require explicit confirmation. The Activity Bar container command has real host smoke coverage; a physical click and visual accessibility still require validation.

The development suite also includes a read-only synthetic HTTP fixture with deterministic good/regressed responses. Start it explicitly with `node fixtures/shop/server.mjs good` (or `regressed`); it binds only to 127.0.0.1 on an ephemeral port and prints its origin. Stop it with Ctrl+C. The fixture rejects mutations; the extension can send a single approved GET/HEAD request (literal or restricted synthetic scalar, homogeneous array and closed flat object path/query bindings with bounded declared schema constraints; exact URL shown in native consent, values hidden in the webview) to an explicitly configured loopback target, after native confirmation. Declared OpenAPI status coverage is evaluated separately; it does not establish business success. No released extension installation is available yet. Follow the roadmap and open an [issue](https://github.com/Drako01/contractivo/issues) to discuss a use case or contribute a proposal. Target distribution: Visual Studio Marketplace and Open VSX, subject to release qualification.

## License and credits

[MIT](LICENSE). Developed by **Alejandro Daniel Di Stefano** · [ArmoTuSitio.com.ar](https://armotusitio.com.ar).

Contractivo is an independent project, not affiliated with Microsoft, Postman or any standards organization. Brand clearance is pending.
