import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { WorkWindowService } from "../src/service.js";
import type { QuotaProvider } from "../src/providers/quota-provider.js";
import type { QuotaSnapshot } from "../src/types.js";

class ParkedQuotaProvider implements QuotaProvider {
  readonly name = "test-parked";

  async read(): Promise<QuotaSnapshot> {
    return {
      remainingPercent: 1,
      resetAt: "2026-09-07T10:56:01.000Z",
      fetchedAt: new Date().toISOString(),
      source: this.name,
      confidence: "high",
      governingWindow: "secondary",
      windows: [
        {
          name: "primary",
          usedPercent: 0,
          remainingPercent: 100,
          windowDurationMins: 300,
          resetAt: "2026-09-06T10:25:59.000Z",
        },
        {
          name: "secondary",
          usedPercent: 99,
          remainingPercent: 1,
          windowDurationMins: 10_080,
          resetAt: "2026-09-07T10:56:01.000Z",
        },
      ],
    };
  }
}

test("resume contract waits for the governing quota reset", async () => {
  const workspaceRoot = await mkdtemp(
    join(tmpdir(), "codex-work-window-mcp-"),
  );

  try {
    const service = new WorkWindowService(new ParkedQuotaProvider());

    await service.checkpoint({
      jobId: "job-001",
      workspaceRoot,
      objective: "Complete a bounded engineering task",
      completed: ["Initial implementation"],
      pending: ["Continue implementation"],
      nextSafeAction: "Run the next bounded implementation segment",
    });

    const contract = await service.resume(workspaceRoot, "job-001");

    assert.ok(contract);

    assert.equal(contract.decision, "PARK");
    assert.equal(contract.governingWindow, "secondary");
    assert.equal(contract.quotaRemainingPercent, 1);
    assert.equal(
      contract.resumeAfter,
      "2026-09-07T10:56:01.000Z",
    );

    assert.match(
      contract.blockingReason ?? "",
      /7-day quota window/,
    );

    assert.equal(
      contract.firstAction,
      "Run the next bounded implementation segment",
    );
  } finally {
    await rm(workspaceRoot, {
      recursive: true,
      force: true,
    });
  }
});

test("WAIT never recommends immediate resume", async t => {
  const workspaceRoot = await mkdtemp(join(tmpdir(), "stale-job-"));
  t.after(() => rm(workspaceRoot, { recursive: true, force: true }));
  const service = new WorkWindowService({
    name: "stale",
    async read() {
      return { ...await new ParkedQuotaProvider().read(), fetchedAt: new Date(0).toISOString() };
    },
  });
  await service.checkpoint({
    workspaceRoot, jobId: "demo", objective: "Check resume", completed: [],
    pending: ["Run tests"], nextSafeAction: "Run npm test",
  });
  const contract = await service.resume(workspaceRoot, "demo");
  assert.equal(contract?.decision, "WAIT");
  assert.equal(contract.resumeAfter, null);
});
