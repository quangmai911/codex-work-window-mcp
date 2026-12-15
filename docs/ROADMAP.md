# Roadmap

## v0.1 — Foundation

- [x] Work Window policy engine
- [x] Reserve/caution/hard-stop controls
- [x] Job-class segment sizing
- [x] Atomic JSON checkpoint state
- [x] MCP tools: plan, checkpoint, resume
- [x] Manual provider for safe testing
- [x] Unit tests for core policy

## v0.2 — Codex read-only provider

- [x] Implement `CodexAppServerQuotaProvider`
- [ ] Validate account/quota response schema
- [ ] Fail closed on unsupported identity modes
- [x] Record quota samples without credentials
- [ ] Derive burn rate from real observations
- [x] macOS acceptance test

## v0.3 — Work Window scheduler

- [x] Convert reset time into explicit park/resume recommendation
- [ ] Add scheduler capability abstraction
- [x] Same-job resume targeting
- [ ] Early capacity recovery detection
- [ ] No persistent background daemon

## v0.4 — Operational controls

- [ ] Configurable policy profiles
- [ ] `normal`, `conservative`, `overnight` profiles
- [ ] Git cleanliness/reversibility hints
- [x] Test-result checkpoint fields
- [ ] Safe destructive-operation gate

## v1.0 — Production candidate

- [ ] Cross-platform acceptance: macOS, Windows, Linux
- [ ] Dependency/security audit
- [ ] Upgrade/uninstall path
- [ ] Threat model review
- [ ] Versioned state migration
- [ ] Stable MCP contract
