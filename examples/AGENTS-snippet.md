# Optional AGENTS.md snippet

For substantial tasks, treat Codex capacity as a scheduled Work Window:

1. Call `window_plan` before starting a substantial segment.
2. Never exceed `admittedSegmentMinutes` or continue past `validUntil` without a fresh plan.
3. When `checkpointRequired=true`, checkpoint before further substantial work.
4. Before parking a job, leave the repository in a reversible state where practical.
5. Save a checkpoint containing completed work, pending work, risks, test status and one exact `nextSafeAction`.
6. On resume, call `resume_contract` before making changes.
7. Stop when the plan is `PARK` or `WAIT`.
8. Never claim Work Window increases or bypasses Codex quota.
