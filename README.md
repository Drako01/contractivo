<div align="center">
  <img src="branding/assets/contractivo-icon-256.png" width="120" alt="Contractivo: code brackets enclosing a verified contract"/>
  <h1>Contractivo</h1>
  <p><strong>API & Business Contract Intelligence</strong></p>
  <p><em>Don't assume. Verify the contract.</em></p>
  <p><a href="https://armotusitio.com.ar">ArmoTuSitio</a> · Visual Studio Code · Local-first · MIT</p>
  <p><a href="docs/README_ES.md">Español</a> · <a href="docs/PRODUCT_SCOPE.md">Product scope</a> · <a href="docs/ROADMAP.md">Roadmap</a> · <a href="branding/README.md">Brand identity</a></p>
</div>

## Why Contractivo?

An API may return HTTP 200 while breaking a consumer's contract, exposing another tenant's data, charging twice or violating a business invariant. Schema validation and manual requests alone cannot establish that the workflow works as intended.

Contractivo is designed to turn explicit expectations into **reproducible, bounded, evidence-backed API checks**, directly inside the editor. Its product scope includes CI integration and distinguishes declared contracts, observed behavior, verified assertions and unknowns. The table below describes the product scope, not a release certification.

## Product capabilities

| Area | Product scope |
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
| [Development guide](docs/DEVELOPMENT.md) | Local setup and evaluation |
| [Brand system](branding/README.md) | Logo, moodboard, tokens and assets |

## Availability and resources

Contractivo is an independent Visual Studio Code extension project. Target distribution: Visual Studio Marketplace and Open VSX. See the [release gates](docs/ACCEPTANCE_CHECKLIST.md) for installation and release readiness, or the [local development guide](docs/DEVELOPMENT.md) for contributor setup.

Questions, suggestions and bug reports: [GitHub Issues](https://github.com/Drako01/contractivo/issues).

## License and credits

[MIT](LICENSE). Developed by **Alejandro Daniel Di Stefano** · [ArmoTuSitio.com.ar](https://armotusitio.com.ar).

Contractivo is an independent project, not affiliated with Microsoft, Postman or any standards organization.
