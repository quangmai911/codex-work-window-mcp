# Architecture

## Design principle

Quota is treated as **capacity**. Capacity is translated into a short-lived
admission decision for a bounded segment of work.

```text
QuotaProvider
    │ QuotaSnapshot
    ▼
Burn-rate estimator
    │
    ▼
Window Planner ── policy/reserve/job class
    │
    ├── OPEN
    ├── CAUTION
    ├── PARK
    └── WAIT
         │
         ▼
Checkpoint Store
         │
         ▼
Resume Contract
```

## Separation of concerns

### QuotaProvider
Host-specific. Its only job is to return a normalised snapshot. No planning
rules belong here.

### Policy engine
Host-agnostic and deterministic. It decides whether work may start and how long
the segment may be.

### State store
Stores bounded operational state. It should not store credentials, complete
prompts or complete model responses.

### MCP surface
Small. v0.1 exposes only the operations needed for planning/checkpoint/resume.

## Future provider contract

A production Codex provider should:

1. use a supported/read-only Codex interface;
2. accept only signed-in ChatGPT sessions intended by the host;
3. fail closed on ambiguous account/quota data;
4. never read authentication files directly;
5. never fabricate a quota percentage from token estimates;
6. report freshness and confidence.
