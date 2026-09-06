export type Confidence = "low" | "medium" | "high";
export type WindowDecision = "OPEN" | "CAUTION" | "PARK" | "WAIT";
export type JobClass = "small" | "medium" | "long";
export type QuotaWindowName = "primary" | "secondary";

export interface QuotaWindowSnapshot {
  name: QuotaWindowName;
  usedPercent: number;
  remainingPercent: number;
  windowDurationMins: number | null;
  resetAt: string | null;
}
export interface QuotaSnapshot {
  remainingPercent: number;
  resetAt: string | null;
  fetchedAt: string;
  source: string;
  confidence: Confidence;
  governingWindow?: QuotaWindowName;
  windows?: QuotaWindowSnapshot[];
}

export interface BurnRateSample {
  observedAt: string;
  percentPerHour: number;
}

export interface WorkWindowPolicy {
  reservePercent: number;
  cautionPercent: number;
  hardStopPercent: number;
  coldStartSegmentMinutes: number;
  maxSegmentMinutes: number;
  planningHorizonMinutes: number;
  snapshotMaxAgeSeconds: number;
}

export interface WorkWindowPlan {
  decision: WindowDecision;
  quotaRemainingPercent: number;
  usableQuotaPercent: number;
  reservePercent: number;
  estimatedSafeMinutes: number | null;
  admittedSegmentMinutes: number;
  checkpointRequired: boolean;
  validUntil: string;
  resetAt: string | null;
  governingWindow: QuotaWindowName | null;
  blockingReason: string | null;
  rationale: string[];
}

export interface CheckpointPayload {
  jobId: string;
  workspaceRoot: string;
  objective: string;
  completed: string[];
  pending: string[];
  nextSafeAction: string;
  gitStatus?: string;
  lastTest?: string;
  riskNotes?: string[];
  createdAt?: string;
}

export interface ResumeContract {
  jobId: string;
  checkpointCreatedAt: string;
  resumeAfter: string | null;
  firstAction: string;

  decision: WindowDecision;
  governingWindow: QuotaWindowName | null;
  quotaRemainingPercent: number;
  blockingReason: string | null;

  stopConditions: string[];
}
