<div align="center">
  <img src="branding/assets/contractivo-icon-256.png" width="112" alt="Contractivo"/>
  <h1>Contractivo</h1>
  <p><strong>API & Business Contract Intelligence for VS Code</strong></p>
  <p>Don't assume. Verify the contract.</p>
  <p><a href="docs/README_ES.md">Español</a> · <a href="https://armotusitio.com.ar">ArmoTuSitio</a> · MIT</p>
</div>

Contractivo is a local-first developer tool for reviewing and verifying REST API contracts, business rules and regressions inside Visual Studio Code. Inspect what an API declares, explicitly authorize a bounded execution and retain redacted evidence of what was actually observed.

## Control Center

![Contractivo dark theme design preview](branding/assets/previews/control-center-dark.png)

*Illustrative design preview, not a runtime screenshot or execution evidence.*

![Contractivo light theme design preview](branding/assets/previews/control-center-light.png)

*Illustrative light theme preview.*

The Control Center opens in the main editor from the Activity Bar. It groups contextual actions, environment configuration, scenarios, advanced verification and evidence. English, Spanish and Brazilian Portuguese are supported.

## What you can do

| Capability | Workflow |
| --- | --- |
| Contract inventory | Import local OpenAPI 3.0/3.1 JSON or YAML, inspect operations, declared media, parameters and diagnostics. |
| Request verification | Review exact requests, status, headers, schema and explicit business assertions before execution. |
| Business scenarios | Execute bounded scenarios, synthetic fixtures, lifecycle transitions and pagination checks. |
| Authorization | Review read-only synthetic role, tenant and ownership matrices with explicit test identities. |
| Regression evidence | Compare compatible results and export redacted JSON, Markdown or JUnit. |
| Headless execution | Use the shared engine through the CLI and CI. |
| AI agents (MCP) | `contractivo_analyze_contract` gives Lola in the ArmotuSitio IDE, Claude Code, Codex and any MCP client the offline inventory of a project contract: operations, parameters, media, security and diagnostics. It only reads; no request is sent. Start it with `node dist/mcp.mjs mcp` from the extension folder. |

Current execution targets are explicitly authorized disposable loopback HTTP APIs; mutating fixtures require additional consent. Contractivo is not a generic HTTP client, penetration-testing tool or load-testing engine.

## Getting started

1. Open a trusted local workspace in VS Code 1.99 or later.
2. Open Contractivo from the Activity Bar and select your project.
3. Import an OpenAPI file or declare a manual operation.
4. Configure an authorized disposable local API, choose an operation and review the exact plan.
5. Explicitly approve execution and inspect the results and evidence.

No request is sent before approval. Contractivo does not require a cloud account or other extensions.

## Installation and documentation

For available builds, see [GitHub Releases](https://github.com/Drako01/contractivo/releases). To evaluate from source, follow the [local development guide](docs/DEVELOPMENT.md). Distribution is intended for Visual Studio Marketplace and Open VSX; availability depends on a published release.

[CLI & CI](docs/CLI_CI_RELEASE.md) · [Security and privacy](docs/SECURITY_PRIVACY.md) · [Product scope](docs/PRODUCT_SCOPE.md) · [Documentation](docs/README.md) · [Report an issue](https://github.com/Drako01/contractivo/issues)

## License

[MIT](LICENSE) · Developed by **Alejandro Daniel Di Stefano** · [ArmoTuSitio.com.ar](https://armotusitio.com.ar). Independent project, not affiliated with Microsoft or any standards organization.
