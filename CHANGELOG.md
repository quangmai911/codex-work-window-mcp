# Changelog

All notable changes to Codex Work Window MCP are documented here.

## [0.2.0] - 2026-09-06

### Added

- Read-only Codex app-server quota provider.
- Live `account/rateLimits/read` integration.
- Primary and secondary quota-window preservation.
- Governing-window selection based on the most restrictive available capacity.
- Governing reset-boundary propagation into work plans.
- Quota-aware deterministic resume contracts.
- Live macOS acceptance test against Codex CLI 0.153.4.
- Service-level deterministic resume test coverage.

### Changed

- Production build output now uses `dist/index.js`.
- CI uses deterministic `npm ci`.
- MCP server version aligned to `0.2.0`.
- Manual provider retained as the default provider for CI and controlled simulation.
- Quota-window validation fails closed on malformed live data.

### Security

- Live provider does not read Codex authentication files.
- No credential extraction or token scraping.
- No quota bypass or manipulation.
- No reset-credit consumption.
- No background scheduler or daemon in v0.2.0.

## [0.1.0]

### Added

- Initial work-window policy engine.
- Manual quota provider.
- Bounded segment admission.
- Checkpoint persistence.
- Resume-contract foundation.
- MCP tools: `window_plan`, `checkpoint_save`, `resume_contract`.
