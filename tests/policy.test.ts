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

test("reports the governing window when quota causes PARK", () => {
  const plan = planWorkWindow({
    snapshot: {
      remainingPercent: 1,
      resetAt: "2026-09-07T10:56:01.000Z",
      fetchedAt: "2026-09-06T05:04:28.758Z",
      source: "codex-app-server",
      confidence: "high",
      governingWindow: "secondary",
      windows: [
        {
          name: "primary",
          usedPercent: 0,
          remainingPercent: 100,
          windowDurationMins: 300,
          resetAt: "2026-09-06T10:04:28.000Z",
        },
        {
          name: "secondary",
          usedPercent: 99,
          remainingPercent: 1,
          windowDurationMins: 10_080,
          resetAt: "2026-09-07T10:56:01.000Z",
        },
      ],
    },
    burnRatePercentPerHour: null,
    requestedMinutes: 30,
    jobClass: "medium",
    now: new Date("2026-09-06T05:04:30.000Z"),
  });

  assert.equal(plan.decision, "PARK");
  assert.equal(plan.governingWindow, "secondary");
  assert.match(plan.blockingReason ?? "", /7-day quota window/);
  assert.match(plan.blockingReason ?? "", /1% remaining/);
  assert.match(plan.blockingReason ?? "", /8% hard-stop/);
});

test("preserves the reserve with or without a forecast", () => {
  for (const remaining of [8, 9, 10, 12]) {
    for (const rate of [null, 20]) {
      const plan = planWorkWindow({ snapshot: snapshot(remaining), burnRatePercentPerHour: rate, requestedMinutes: 30, now: NOW });
      assert.equal(plan.decision, "PARK");
      assert.equal(plan.admittedSegmentMinutes, 0);
    }
  }
  const plan = planWorkWindow({ snapshot: snapshot(13), burnRatePercentPerHour: null, requestedMinutes: 30, now: NOW });
  assert.equal(plan.decision, "CAUTION");
});

test("snapshot expiry starts at collection and respects earlier resets", () => {
  const plan = (age: number, resetAt: string | null = null) => planWorkWindow({
    snapshot: { ...snapshot(70), fetchedAt: new Date(NOW.getTime() - age * 1000).toISOString(), resetAt },
    burnRatePercentPerHour: null, requestedMinutes: 30, now: NOW,
  });
  assert.equal(Date.parse(plan(85).validUntil), NOW.getTime() + 5000);
  assert.equal(plan(90).decision, "WAIT");
  assert.equal(plan(-1).decision, "WAIT");
  const reset = new Date(NOW.getTime() + 65000).toISOString();
  assert.equal(plan(0, reset).validUntil, reset);
  assert.throws(() => plan(0, "bad date"), /reset timestamp/);
});
