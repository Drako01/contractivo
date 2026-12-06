# Changelog

## 0.2.0 — 2026-12-06

- Read-only MCP server (`dist/mcp.mjs`, built with `@armotusitio/mcp-kit`): `contractivo_analyze_contract` reads one OpenAPI 3.0/3.1 contract of the project with the same offline importer as the Control Center and returns its operations, parameters, media types, declared security and diagnostics. No request is sent, so Lola in the ArmotuSitio IDE runs it without asking. The extension declares it under `armotusitio.mcp`, with its tool manifest in `dist/mcp-tools.json`.

## 0.1.2 — 2026-11-30

- Fix Windows workspace file identity checks and preserve security validation.
- Retain dark and light illustrative PNG previews in the packaged README using HTTPS links.

- Clarify environment setup and explicit saved-profile persistence in English, Spanish and Brazilian Portuguese.
- Preserve the isolated VSIX staging, official 256px icon and packaged changelog validated in Quality.

## 0.1.1 — 2026-11-30

- Use the official 256×256 PNG for the extension listing icon, independently of the Activity Bar symbol.
- Explicit VSIX file allowlist, canonical asset validation before packaging and installed-package icon verification in release CI.
- Automatic version-change publishing via the existing Trusted Publishing workflow, subject to registry authorization and activation.

## 0.1.0 — 2026-11-30

Initial distribution of Contractivo for Visual Studio Code.

- Central Control Center with theme-aware cards, explicit primary and secondary actions, local SVG icons and EN/ES/PT-BR localization.
- Local OpenAPI 3.0/3.1 JSON/YAML inventory, manual operations and bounded local reference resolution.
- Explicitly approved REST verification, response assertions and redacted evidence for authorized disposable loopback HTTP APIs.
- Synthetic lifecycle, pagination, authorization (read-only identities), consumer scenarios and regression comparison within documented supported subsets.
- Shared CLI, structured reports, versioned evidence, VSIX packaging and trusted publishing workflow.

Scope: local disposable REST verification; external HTTPS targets and full product qualification are not claimed. Publication and registry availability depend on successful release workflow and registry authorization.
