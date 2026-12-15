import test from "node:test";
import assert from "node:assert/strict";

import { normalizeCodexRateLimits } from "../src/providers/codex-app-server-provider.js";

test("uses the most restrictive Codex rate-limit window", () => {
  const snapshot = normalizeCodexRateLimits(
    {
      rateLimits: {
        limitId: "codex",
        primary: {
          usedPercent: 0,
          windowDurationMins: 300,
          resetsAt: 2_000_000_000,
        },
        secondary: {
          usedPercent: 99,
          windowDurationMins: 10_080,
          resetsAt: 2_000_100_000,
        },
        rateLimitReachedType: null,
      },
      rateLimitsByLimitId: null,
    },
    new Date("2026-09-06T00:00:00Z"),
  );

  assert.equal(snapshot.remainingPercent, 1);
  assert.equal(snapshot.confidence, "high");
  assert.equal(snapshot.source, "codex-app-server");
  assert.equal(snapshot.governingWindow, "secondary");
  assert.equal(snapshot.windows?.length, 2);
  assert.equal(snapshot.windows?.[0]?.remainingPercent, 100);
  assert.equal(snapshot.windows?.[1]?.remainingPercent, 1);
});

test("uses the governing window reset rather than the earliest reset", () => {
  const snapshot = normalizeCodexRateLimits({
    rateLimits: {
      limitId: "codex",
      primary: {
        usedPercent: 0,
        windowDurationMins: 300,
        resetsAt: 2_000_000_000,
      },
      secondary: {
        usedPercent: 99,
        windowDurationMins: 10_080,
        resetsAt: 2_000_100_000,
      },
      rateLimitReachedType: null,
    },
    rateLimitsByLimitId: null,
  });

  assert.equal(snapshot.governingWindow, "secondary");
  assert.equal(
    snapshot.resetAt,
    new Date(2_000_100_000 * 1000).toISOString(),
  );
});

test("fails closed when usedPercent is outside the expected range", () => {
  assert.throws(
    () =>
      normalizeCodexRateLimits({
        rateLimits: {
          limitId: "codex",
          primary: {
            usedPercent: 120,
            windowDurationMins: 300,
            resetsAt: null,
          },
          secondary: null,
          rateLimitReachedType: null,
        },
        rateLimitsByLimitId: null,
      }),
    /usedPercent outside/,
  );
});

test("prefers the explicit codex bucket", () => {
  const snapshot = normalizeCodexRateLimits({
    rateLimits: {
      limitId: "legacy",
      primary: {
        usedPercent: 10,
        windowDurationMins: 300,
        resetsAt: null,
      },
      secondary: null,
      rateLimitReachedType: null,
    },
    rateLimitsByLimitId: {
      codex: {
        limitId: "codex",
        primary: {
          usedPercent: 40,
          windowDurationMins: 300,
          resetsAt: null,
        },
        secondary: null,
        rateLimitReachedType: null,
      },
    },
  });

  assert.equal(snapshot.remainingPercent, 60);
});

test("fails closed when no rate-limit windows exist", () => {
  assert.throws(
    () =>
      normalizeCodexRateLimits({
        rateLimits: {
          limitId: "codex",
          primary: null,
          secondary: null,
          rateLimitReachedType: null,
        },
        rateLimitsByLimitId: null,
      }),
    /no usable rate-limit windows/,
  );
});

test("reports zero remaining when Codex says a limit is reached", () => {
  const snapshot = normalizeCodexRateLimits({
    rateLimits: {
      limitId: "codex",
      primary: {
        usedPercent: 50,
        windowDurationMins: 300,
        resetsAt: null,
      },
      secondary: null,
      rateLimitReachedType: "rate_limit_reached",
    },
    rateLimitsByLimitId: null,
  });

  assert.equal(snapshot.remainingPercent, 0);
});

const available = {
  limitId: "codex",
  primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: null },
  secondary: null,
  rateLimitReachedType: null,
};

test("backend permission overrides apparent capacity and supports legacy responses", () => {
  const data = { rateLimits: available, rateLimitsByLimitId: null };
  assert.equal(normalizeCodexRateLimits(data).remainingPercent, 90);
  for (const ordinaryUsageAllowed of [true, false, null]) {
    const result = normalizeCodexRateLimits({ ...data, ordinaryUsageAllowed });
    assert.equal(result.remainingPercent, ordinaryUsageAllowed ? 90 : 0);
  }
  assert.equal(normalizeCodexRateLimits({
    ...data, rateLimits: { ...available, spendControlReached: true },
  }).remainingPercent, 0);
});

test("rejects a different product's legacy quota bucket", () => {
  assert.throws(() => normalizeCodexRateLimits({
    rateLimits: { ...available, limitId: "other" }, rateLimitsByLimitId: null,
  }), /codex bucket/);
});
