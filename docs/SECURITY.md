# Security model

## Security guarantees

- No API keys are accepted.
- No Codex auth files are read.
- No browser/OAuth login is performed.
- No daemon, launch agent, service or scheduled task is installed.
- No remote telemetry is implemented.
- No quota/reset purchase mechanism exists.
- Workspace state is limited to `.work-window/state.json`.

## Data minimisation

Checkpoints are intended to store operational continuity only:

- objective summary;
- completed items;
- pending items;
- next safe action;
- optional git/test/risk summaries.

Do not store secrets, credentials, full prompts, full responses, customer data
or private source material in checkpoints.

## Production integration gate

A future Codex quota provider must be security-reviewed separately before it is
presented as production-ready.
