import type { QuotaProvider } from "./quota-provider.js";
import type { QuotaSnapshot } from "../types.js";

/**
 * Safe v0.1 provider used to validate policy/orchestration without touching
 * Codex authentication files or relying on an unstable host integration.
 *
 * Configure with:
 *   WORK_WINDOW_QUOTA_PERCENT=64
 *   WORK_WINDOW_RESET_AT=2026-09-06T15:30:00+08:00
 */
export class ManualQuotaProvider implements QuotaProvider {
  readonly name = "manual-env";

  async read(): Promise<QuotaSnapshot> {
    const raw = process.env.WORK_WINDOW_QUOTA_PERCENT;
    if (!raw) throw new Error("WORK_WINDOW_QUOTA_PERCENT is required in v0.1 manual-provider mode.");
    const remainingPercent = Number(raw);
    if (!Number.isFinite(remainingPercent) || remainingPercent < 0 || remainingPercent > 100) {
      throw new Error("WORK_WINDOW_QUOTA_PERCENT must be a number between 0 and 100.");
    }
    return {
      remainingPercent,
      resetAt: process.env.WORK_WINDOW_RESET_AT ?? null,
      fetchedAt: new Date().toISOString(),
      source: this.name,
      confidence: "high",
    };
  }
}
