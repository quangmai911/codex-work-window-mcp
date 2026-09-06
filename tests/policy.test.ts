import test from "node:test";
import assert from "node:assert/strict";
import { estimateBurnRate, planWorkWindow } from "../src/policy.js";
import type { QuotaSnapshot } from "../src/types.js";

const NOW = new Date("2026-09-06T08:00:00+08:00");

function snapshot(remainingPercent: number): QuotaSnapshot {
  return {
    remainingPercent,
    resetAt: "2026-09-06T13:00:00+08:00",
    fetchedAt: NOW.toISOString(),
    source: "test",
    confidence: "high",
  };
}

test("parks below hard stop", () => {
  const plan = planWorkWindow({ snapshot: snapshot(7), burnRatePercentPerHour: 15, requestedMinutes: 30, now: NOW });
  assert.equal(plan.decision, "PARK");
  assert.equal(plan.admittedSegmentMinutes, 0);
  assert.equal(plan.checkpointRequired, true);
});

test("uses cold-start limit when burn rate is unknown", () => {
  const plan = planWorkWindow({ snapshot: snapshot(70), burnRatePercentPerHour: null, requestedMinutes: 60, jobClass: "small", now: NOW });
  assert.equal(plan.decision, "OPEN");
  assert.equal(plan.admittedSegmentMinutes, 15);
});

test("long jobs receive a tighter segment", () => {
  const plan = planWorkWindow({ snapshot: snapshot(70), burnRatePercentPerHour: 20, requestedMinutes: 45, jobClass: "long", now: NOW });
  assert.equal(plan.decision, "OPEN");
  assert.equal(plan.admittedSegmentMinutes, 31);
  assert.equal(plan.checkpointRequired, true);
});

test("burn-rate estimate is conservative", () => {
  const rate = estimateBurnRate([
    { observedAt: NOW.toISOString(), percentPerHour: 10 },
    { observedAt: NOW.toISOString(), percentPerHour: 12 },
    { observedAt: NOW.toISOString(), percentPerHour: 14 },
  ]);
  assert.ok(rate !== null && rate > 12);
});
