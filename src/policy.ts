import type {
  BurnRateSample,
  JobClass,
  QuotaSnapshot,
  QuotaWindowName,
  WorkWindowPlan,
  WorkWindowPolicy,
} from "./types.js";

export const DEFAULT_POLICY: WorkWindowPolicy = {
  reservePercent: 12,
  cautionPercent: 22,
  hardStopPercent: 8,
  coldStartSegmentMinutes: 15,
  maxSegmentMinutes: 45,
  planningHorizonMinutes: 90,
  snapshotMaxAgeSeconds: 90,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function minutesUntil(iso: string, now: Date): number {
  return Math.max(0, (new Date(iso).getTime() - now.getTime()) / 60_000);
}

function governingWindowName(snapshot: QuotaSnapshot): QuotaWindowName | null {
  return snapshot.governingWindow ?? null;
}

function governingWindowLabel(snapshot: QuotaSnapshot): string {
  const name = governingWindowName(snapshot);

  if (name === null) {
    return "quota";
  }

  const window = snapshot.windows?.find(item => item.name === name);

  if (!window) {
    return `${name} quota window`;
  }

  if (window.windowDurationMins === 300) {
    return `${name} 5-hour quota window`;
  }

  if (window.windowDurationMins === 10_080) {
    return `${name} 7-day quota window`;
  }

  if (window.windowDurationMins !== null) {
    return `${name} ${window.windowDurationMins}-minute quota window`;
  }

  return `${name} quota window`;
}

export function validatePolicy(policy: WorkWindowPolicy): void {
  const pct = [policy.reservePercent, policy.cautionPercent, policy.hardStopPercent];
  if (pct.some(value => !Number.isFinite(value) || value < 0 || value > 100)) {
    throw new Error("Policy percentages must be between 0 and 100.");
  }
  if (!(policy.hardStopPercent <= policy.reservePercent && policy.reservePercent < policy.cautionPercent)) {
    throw new Error("Expected hardStopPercent <= reservePercent < cautionPercent.");
  }
  if (policy.coldStartSegmentMinutes <= 0 || policy.maxSegmentMinutes <= 0) {
    throw new Error("Segment durations must be positive.");
  }
  if (policy.coldStartSegmentMinutes > policy.maxSegmentMinutes) {
    throw new Error("coldStartSegmentMinutes cannot exceed maxSegmentMinutes.");
  }
}

export function estimateBurnRate(samples: BurnRateSample[]): number | null {
  const usable = samples
    .map(sample => sample.percentPerHour)
    .filter(rate => Number.isFinite(rate) && rate > 0 && rate <= 200);
  if (usable.length < 2) return null;

  // Conservative weighted mean: recent samples matter more, then add a 15% buffer.
  const recent = usable.slice(-6);
  let weighted = 0;
  let weights = 0;
  for (let i = 0; i < recent.length; i += 1) {
    const weight = i + 1;
    weighted += recent[i]! * weight;
    weights += weight;
  }
  return (weighted / weights) * 1.15;
}

export function planWorkWindow(input: {
  snapshot: QuotaSnapshot;
  burnRatePercentPerHour: number | null;
  requestedMinutes: number;
  jobClass?: JobClass;
  policy?: WorkWindowPolicy;
  now?: Date;
}): WorkWindowPlan {
  const policy = input.policy ?? DEFAULT_POLICY;
  validatePolicy(policy);
  const now = input.now ?? new Date();

  const ageSeconds = (now.getTime() - new Date(input.snapshot.fetchedAt).getTime()) / 1000;
  const reset = input.snapshot.resetAt === null ? Infinity : Date.parse(input.snapshot.resetAt);
  if (!Number.isFinite(input.snapshot.remainingPercent)) throw new Error("Invalid quota percentage.");
  if (Number.isNaN(reset)) throw new Error("Invalid quota reset timestamp.");
  const stale = !Number.isFinite(ageSeconds) || ageSeconds < 0 || ageSeconds >= policy.snapshotMaxAgeSeconds;
  const validUntil = stale ? now.toISOString() : new Date(Math.min(
    Date.parse(input.snapshot.fetchedAt) + policy.snapshotMaxAgeSeconds * 1000,
    reset,
  )).toISOString();
  const remaining = clamp(input.snapshot.remainingPercent, 0, 100);
  const usable = Math.max(0, remaining - policy.reservePercent);
  const requested = clamp(input.requestedMinutes, 1, policy.planningHorizonMinutes);
  const rationale: string[] = [];

  if (stale) {
    return {
      decision: "WAIT",
      quotaRemainingPercent: remaining,
      usableQuotaPercent: usable,
      reservePercent: policy.reservePercent,
      estimatedSafeMinutes: null,
      admittedSegmentMinutes: 0,
      checkpointRequired: true,
      validUntil,
      resetAt: input.snapshot.resetAt,
      governingWindow: governingWindowName(input.snapshot),
      blockingReason: "Quota snapshot is stale or has an invalid timestamp and must be refreshed before admitting work.",
      rationale: ["Quota snapshot is stale or has an invalid timestamp; refresh before admitting new work."],
    };
  }

  if (usable === 0) {
    const threshold = remaining <= policy.hardStopPercent
      ? `${policy.hardStopPercent}% hard-stop threshold`
      : `${policy.reservePercent}% reserve`;
    const blockingReason =
      `${governingWindowLabel(input.snapshot)} has ${remaining}% remaining, at or below the ${threshold}.`;

    return {
      decision: "PARK",
      quotaRemainingPercent: remaining,
      usableQuotaPercent: usable,
      reservePercent: policy.reservePercent,
      estimatedSafeMinutes: 0,
      admittedSegmentMinutes: 0,
      checkpointRequired: true,
      validUntil,
      resetAt: input.snapshot.resetAt,
      governingWindow: governingWindowName(input.snapshot),
      blockingReason,
      rationale: [blockingReason],
    };
  }

  let estimatedSafeMinutes: number | null = null;
  if (input.burnRatePercentPerHour && input.burnRatePercentPerHour > 0) {
    estimatedSafeMinutes = Math.floor((usable / input.burnRatePercentPerHour) * 60);
    rationale.push(`Burn-rate forecast: ${input.burnRatePercentPerHour.toFixed(2)}% per hour.`);
  } else {
    rationale.push("Burn rate is not yet reliable; using cold-start segment limit.");
  }

  let limit = input.burnRatePercentPerHour
    ? Math.max(0, estimatedSafeMinutes ?? 0)
    : policy.coldStartSegmentMinutes;
  limit = Math.min(limit, policy.maxSegmentMinutes, requested);

  if (input.snapshot.resetAt) {
    limit = Math.min(limit, Math.floor(minutesUntil(input.snapshot.resetAt, now)));
  }

  const jobMultiplier: Record<JobClass, number> = { small: 1, medium: 0.85, long: 0.7 };
  const jobClass = input.jobClass ?? "medium";
  limit = Math.floor(limit * jobMultiplier[jobClass]);

  if (limit <= 0) {
    const blockingReason =
      "No safe work segment fits inside the current capacity envelope.";

    return {
      decision: "PARK",
      quotaRemainingPercent: remaining,
      usableQuotaPercent: usable,
      reservePercent: policy.reservePercent,
      estimatedSafeMinutes,
      admittedSegmentMinutes: 0,
      checkpointRequired: true,
      validUntil,
      resetAt: input.snapshot.resetAt,
      governingWindow: governingWindowName(input.snapshot),
      blockingReason,
      rationale: [...rationale, blockingReason],
    };
  }

  const decision = remaining <= policy.cautionPercent ? "CAUTION" : "OPEN";
  const checkpointRequired = decision === "CAUTION" || jobClass === "long";

  if (decision === "CAUTION") {
    rationale.push(
      "Quota is inside the caution band; checkpoint before substantial work.",
    );
  }

  if (jobClass === "long") {
    rationale.push(
      "Long jobs use a tighter admission multiplier and mandatory checkpoints.",
    );
  }

  rationale.push(
    `Admitted ${limit} minute segment from a ${requested} minute request.`,
  );

  return {
    decision,
    quotaRemainingPercent: remaining,
    usableQuotaPercent: usable,
    reservePercent: policy.reservePercent,
    estimatedSafeMinutes,
    admittedSegmentMinutes: limit,
    checkpointRequired,
    validUntil,
    resetAt: input.snapshot.resetAt,
    governingWindow: governingWindowName(input.snapshot),
    blockingReason: null,
    rationale,
  };
}
