# Codex Work Window MCP

[![CI](https://github.com/quangmai911/codex-work-window-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/quangmai911/codex-work-window-mcp/actions/workflows/ci.yml)

**Save the next step before a coding session runs out of capacity.**

This local MCP server helps a coding assistant decide how much work to start,
save a checkpoint and recover the next action in a new session. It reads Codex
quota or uses simulated inputs. It cannot change limits, execute the next
action or automatically restart a job.

## Try it without a Codex account

Use Git, Node.js 22.13+ and npm. From a clean directory run

```sh
git clone https://github.com/quangmai911/codex-work-window-mcp.git
cd codex-work-window-mcp
npm ci
npm run check
```

The check builds the server and runs a three-session example in a temporary
workspace. Repeat just the example with `npm run smoke` after building.

| Simulated remaining quota | Result | What happens |
| --- | --- | --- |
| 58% | OPEN | A 60-minute catalogue task gets 10 minutes. The client saves a checkpoint. |
| 10% | PARK | The next process finds the checkpoint and protects the 12% reserve. |
| 55% | OPEN | A fresh process recovers “Run the import tests against the sample catalogue”. |

These are synthetic readings. The demo removes its own temporary files.
For a single planning decision, run `npm run demo` in this checkout.

## MCP tools

| Tool | Purpose |
| --- | --- |
| `window_plan` | Convert current capacity into a bounded segment admission. |
| `checkpoint_save` | Store a concise handoff: completed, pending, risks, next safe action. |
| `resume_contract` | Reconstruct the first safe action and stop conditions before resuming. |

## Connect a client

Build first with `npm run build`. For a client using JSON configuration,
replace the path with the absolute path to your compiled file.

```json
{
  "mcpServers": {
    "work-window": {
      "command": "node",
      "args": ["/absolute/path/to/codex-work-window-mcp/dist/index.js"],
      "env": {
        "CODEX_WORK_WINDOW_PROVIDER": "manual",
        "WORK_WINDOW_QUOTA_PERCENT": "58"
      }
    }
  }
}
```

Manual mode uses the percentage you supply. To use a signed-in Codex CLI,
put `codex` on the server's PATH, set `CODEX_WORK_WINDOW_PROVIDER` to
`codex` and remove `WORK_WINDOW_QUOTA_PERCENT`. Restart the client.
Verify that `window_plan` reports `snapshot.source` as `codex-app-server`.
A read error stops planning. An explicit denial, unavailable permission
reported as null, or a reached spend control gives zero planning capacity.
Older responses without the permission field use the window data.

## Interpret the result

- **OPEN** or **CAUTION** allows at most the returned segment. Check
  `validUntil` before starting. Save a checkpoint when requested.
- **PARK** means stop. A reset timestamp is a hint for when to check again.
- **WAIT** requires a fresh reading. A null `resumeAfter` gives no start time.
- Always request a new plan before acting on a recovered checkpoint.
  Segment lengths are estimates. With no recorded burn rates, the server
  uses a cold-start cap. It does not yet derive rates automatically.

Use a trusted workspace and one writer at a time. Add `.work-window/` to
the workspace's Git ignore list. Checkpoints are local plaintext and the
server does not remove secrets from user input. See [security](docs/SECURITY.md).

## Report a test run

[Share a reproducible issue](https://github.com/quangmai911/codex-work-window-mcp/issues/new)
with the OS, Node version, provider, expected behaviour and actual result.
For live mode include the CLI version. Remove personal data, paths and tokens.
See [contributing](CONTRIBUTING.md) and the [changelog](CHANGELOG.md).

## Default policy

```text
hard stop      8%
reserve       12%
caution       22%
cold segment  15 min
max segment   45 min
plan horizon  90 min
snapshot TTL  90 sec
```

These are conservative development defaults, not claims about OpenAI's own quota
policy. They are user-side planning controls and can be made configurable later.

## Example of a long WordPress task

```text
Objective: refactor a WordPress integration module
Requested: 60 min
Quota: 58%
Job class: long

Work Window returns:
- OPEN
- admitted segment: bounded by forecast/policy
- reserve: 12%
- checkpoint required: yes
- validUntil: short-lived admission deadline

Before the segment ends:
- commit or leave a clean reversible state
- run the relevant tests
- call checkpoint_save
- state the exact next safe action
```

## Safety principles

- No credential collection.
- No direct Codex authentication-file reading.
- No daemon or background service.
- No automatic purchases or quota-reset purchases.
- No destructive resume action without separate authorisation.
- Local state is stored per workspace under `.work-window/` with restrictive file modes where supported.

See [`docs/SECURITY.md`](docs/SECURITY.md).

## Roadmap

See [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Attribution

This project is inspired by the problem and workflow explored by
`valentine-89/codex-quota-guard-mcp`, an MIT-licensed project by Val89.
See [`NOTICE.md`](NOTICE.md).

## Licence

MIT. See [`LICENSE`](LICENSE).
