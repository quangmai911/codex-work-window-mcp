import { estimateBurnRate, planWorkWindow, DEFAULT_POLICY } from "./policy.js";
import { JsonStateStore } from "./state.js";
import type { CheckpointPayload, JobClass, ResumeContract, WorkWindowPolicy } from "./types.js";
import type { QuotaProvider } from "./providers/quota-provider.js";

export class WorkWindowService {
  constructor(
    private readonly provider: QuotaProvider,
    private readonly policy: WorkWindowPolicy = DEFAULT_POLICY,
  ) {}

  async status(workspaceRoot: string, requestedMinutes = 30, jobClass: JobClass = "medium") {
    const store = new JsonStateStore(workspaceRoot);
    const snapshot = await this.provider.read();
    await store.recordQuota(snapshot);
    const burnRate = estimateBurnRate(await store.getBurnRates());
    return {
      snapshot,
      burnRatePercentPerHour: burnRate,
      plan: planWorkWindow({ snapshot, burnRatePercentPerHour: burnRate, requestedMinutes, jobClass, policy: this.policy }),
    };
  }

  async checkpoint(payload: CheckpointPayload) {
    return new JsonStateStore(payload.workspaceRoot).saveCheckpoint(payload);
  }

  async resume(workspaceRoot: string, jobId: string): Promise<ResumeContract | null> {
    const store = new JsonStateStore(workspaceRoot);
    const checkpoint = await store.getCheckpoint(jobId);
    if (!checkpoint?.createdAt) return null;

    const snapshot = await this.provider.read();
    const plan = planWorkWindow({
      snapshot,
      burnRatePercentPerHour: estimateBurnRate(await store.getBurnRates()),
      requestedMinutes: 15,
      jobClass: "long",
      policy: this.policy,
    });

    return {
      jobId,
      checkpointCreatedAt: checkpoint.createdAt,
      resumeAfter: plan.decision === "WAIT" ? null
        : plan.decision === "PARK" ? plan.resetAt : new Date().toISOString(),
      firstAction: checkpoint.nextSafeAction,
      decision: plan.decision,
      governingWindow: plan.governingWindow,
      quotaRemainingPercent: plan.quotaRemainingPercent,
      blockingReason: plan.blockingReason,
      stopConditions: [
        "Stop if quota plan returns PARK or WAIT.",
        "Stop before destructive or irreversible operations unless separately authorised.",
        "Checkpoint again before leaving the admitted work segment.",
      ],
    };
  }
}
