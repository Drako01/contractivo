# Local development and evaluation

The local inventory tests and strict TypeScript check run on Node.js 22.16 or later:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

For local extension-host evaluation only, open `packages/extension` as a development extension after building. Select a trusted local workspace (switching between roots restores each root's in-memory inventory), choose Import contract, and select a JSON or YAML file inside the selected project. The inventory displays declared operations, parameters, content and security metadata, source SHA-256 and diagnostics without executing requests. Operations and diagnostics are independently paginated in batches of 100, so larger inventories can be inspected without rendering the entire list at once. Alternatively, use Add manual operation to declare method/path pairs without an OpenAPI file; manual declarations are session-only. Edit or remove them through native dialogs in the central panel; removal and replacement of an existing inventory require explicit confirmation. The Activity Bar container command has real host smoke coverage; a physical click and visual accessibility still require validation.

The development suite also includes a read-only synthetic HTTP fixture with deterministic good/regressed responses. Start it explicitly with `node fixtures/shop/server.mjs good` (or `regressed`); it binds only to 127.0.0.1 on an ephemeral port and prints its origin. Stop it with Ctrl+C. The fixture rejects mutations; the extension can send a single approved GET/HEAD request (literal or restricted synthetic scalar, homogeneous array and closed flat object path/query bindings with bounded declared schema constraints; exact URL shown in native consent, values hidden in the webview) to an explicitly configured loopback target, after native confirmation. Declared OpenAPI status coverage is evaluated separately; it does not establish business success. No released extension installation is available yet. Follow the [roadmap](ROADMAP.md) and open an [issue](https://github.com/Drako01/contractivo/issues) to discuss a use case or contribute a proposal. Target distribution: Visual Studio Marketplace and Open VSX, subject to release qualification.


For milestone status, test evidence and unresolved gates, see [Roadmap](ROADMAP.md) and [Acceptance checklist](ACCEPTANCE_CHECKLIST.md). Do not use this guide as a release certification.
