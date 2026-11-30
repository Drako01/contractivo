# Local development and evaluation

The local inventory tests and strict TypeScript check run on Node.js 22.16 or later:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

For local extension-host evaluation only, open `packages/extension` as a development extension after building. Select a trusted local workspace (switching between roots restores each root's in-memory inventory), choose Import contract, and select a JSON or YAML file inside the selected project. The inventory displays declared operations, parameters, content and security metadata, source SHA-256 and diagnostics without executing requests. Operations and diagnostics are independently paginated in batches of 100, so larger inventories can be inspected without rendering the entire list at once. Alternatively, use Add manual operation to declare method/path pairs without an OpenAPI file; manual declarations are session-only. Edit or remove them through native dialogs in the central panel; removal and replacement of an existing inventory require explicit confirmation. For release acceptance, validate the Activity Bar interaction and accessibility against the UX specification and checklist.

The development suite also includes a read-only synthetic HTTP fixture with deterministic good/regressed responses. Start it explicitly with `node fixtures/shop/server.mjs good` (or `regressed`); it binds only to 127.0.0.1 on an ephemeral port and prints its origin. Stop it with Ctrl+C. The fixture rejects mutations; the extension can send a single approved GET/HEAD request (literal or restricted synthetic scalar, homogeneous array and closed flat object path/query bindings with bounded declared schema constraints; exact URL shown in native consent, values hidden in the webview) to an explicitly configured loopback target, after native confirmation. Declared OpenAPI status coverage is evaluated separately; it does not establish business success. Follow the [roadmap](ROADMAP.md) and open an [issue](https://github.com/Drako01/contractivo/issues) to discuss a use case or contribute a proposal. See the release checklist for distribution readiness.


For milestone status, test evidence and unresolved gates, see [Roadmap](ROADMAP.md) and [Acceptance checklist](ACCEPTANCE_CHECKLIST.md). Do not use this guide as a release certification.

After an authorized run, the central Evidence section records redacted assertion outcomes in memory. Choose a baseline from retained runs, then compare the latest read-only run with an equivalent fixture confirmed explicitly; mismatched configurations and mutations are not comparable. Export a selected report as JSON, Markdown or JUnit after reviewing its content and destination, either to the clipboard or a new generated file in the selected workspace root. Existing files are never overwritten. The history is isolated by root, capped at 100 runs/30 days, and lost when the Extension Host restarts. This does not replace the release gates or prove complete business coverage.

Use Import JSON evidence in the central panel to review a bounded, canonical report inside the selected root. Imported reports are marked unverified and cannot establish regression equivalence; duplicate IDs with changed content are rejected. For local CLI usage, run `pnpm cli --help` and see [CLI and CI](CLI_CI_RELEASE.md). `pnpm build` also bundles the CLI; no external dependencies were added. CLI runs require explicit approval and are limited to GET/HEAD loopback synthetic requests.
