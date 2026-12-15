import { spawn } from "node:child_process";
import readline from "node:readline";

import type {
  QuotaSnapshot,
  QuotaWindowName,
  QuotaWindowSnapshot,
} from "../types.js";
import type { QuotaProvider } from "./quota-provider.js";

interface RateLimitWindow {
  usedPercent: number;
  windowDurationMins: number | null;
  resetsAt: number | null;
}

interface RateLimitSnapshot {
  limitId: string | null;
  primary: RateLimitWindow | null;
  secondary: RateLimitWindow | null;
  spendControlReached?: boolean | null;
  rateLimitReachedType: string | null;
}

interface RateLimitsResponse {
  ordinaryUsageAllowed?: boolean | null;
  rateLimits: RateLimitSnapshot;
  rateLimitsByLimitId:
    | Record<string, RateLimitSnapshot | undefined>
    | null;
}

interface JsonRpcResponse {
  id?: number | string;
  result?: unknown;
  error?: unknown;
}

function remainingPercent(window: RateLimitWindow): number {
  if (
    !Number.isFinite(window.usedPercent) ||
    window.usedPercent < 0 ||
    window.usedPercent > 100
  ) {
    throw new Error(
      "Codex returned usedPercent outside the expected 0-100 range",
    );
  }

  return 100 - window.usedPercent;
}

function unixSecondsToIso(value: number | null): string | null {
  if (value === null) {
    return null;
  }

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Codex returned an invalid resetsAt value");
  }

  return new Date(value * 1000).toISOString();
}

function normalizeWindow(
  name: QuotaWindowName,
  window: RateLimitWindow,
): QuotaWindowSnapshot {
  if (
    window.windowDurationMins !== null &&
    (
      !Number.isFinite(window.windowDurationMins) ||
      window.windowDurationMins <= 0
    )
  ) {
    throw new Error("Codex returned an invalid windowDurationMins value");
  }

  return {
    name,
    usedPercent: window.usedPercent,
    remainingPercent: remainingPercent(window),
    windowDurationMins: window.windowDurationMins,
    resetAt: unixSecondsToIso(window.resetsAt),
  };
}

function selectCodexBucket(response: RateLimitsResponse): RateLimitSnapshot {
  const explicitCodex = response.rateLimitsByLimitId?.codex;

  if (explicitCodex !== undefined) {
    return explicitCodex;
  }

  if (
    response.rateLimits.limitId === "codex" ||
    (response.rateLimitsByLimitId === null && response.rateLimits.limitId === null)
  ) {
    return response.rateLimits;
  }

  throw new Error("Codex rate-limit response did not contain a codex bucket");
}

export function normalizeCodexRateLimits(
  response: RateLimitsResponse,
  fetchedAt = new Date(),
): QuotaSnapshot {
  const bucket = selectCodexBucket(response);

  const windows: QuotaWindowSnapshot[] = [];

  if (bucket.primary !== null) {
    windows.push(normalizeWindow("primary", bucket.primary));
  }

  if (bucket.secondary !== null) {
    windows.push(normalizeWindow("secondary", bucket.secondary));
  }

  if (windows.length === 0) {
    throw new Error("Codex returned no usable rate-limit windows");
  }

  const governing = windows.reduce((current, candidate) => {
    if (candidate.remainingPercent < current.remainingPercent) {
      return candidate;
    }

    if (candidate.remainingPercent > current.remainingPercent) {
      return current;
    }

    // Equal remaining capacity: conservatively prefer the later reset.
    const currentReset =
      current.resetAt === null ? 0 : new Date(current.resetAt).getTime();

    const candidateReset =
      candidate.resetAt === null ? 0 : new Date(candidate.resetAt).getTime();

    return candidateReset > currentReset ? candidate : current;
  });

  // Newer servers can withhold ordinary usage even with quota left.
  // Older servers omit this field entirely.
  const limitReached = bucket.rateLimitReachedType !== null ||
    bucket.spendControlReached === true ||
    ("ordinaryUsageAllowed" in response && response.ordinaryUsageAllowed !== true);

  return {
    remainingPercent: limitReached ? 0 : governing.remainingPercent,
    resetAt: governing.resetAt,
    fetchedAt: fetchedAt.toISOString(),
    source: "codex-app-server",
    confidence: "high",
    governingWindow: governing.name,
    windows,
  };
}

export class CodexAppServerQuotaProvider implements QuotaProvider {
  readonly name = "codex-app-server";
  async read(): Promise<QuotaSnapshot> {
    const result = await this.readRateLimits();
    return normalizeCodexRateLimits(result);
  }

  private readRateLimits(): Promise<RateLimitsResponse> {
    return new Promise((resolve, reject) => {
      const child = spawn("codex", ["app-server", "--stdio"], {
        stdio: ["pipe", "pipe", "pipe"],
      });

      const stdout = readline.createInterface({
        input: child.stdout,
      });

      child.stderr.resume();
      let settled = false;

      const finish = (
        error: Error | null,
        value?: RateLimitsResponse,
      ): void => {
        if (settled) {
          return;
        }

        settled = true;
        stdout.close();

        if (!child.killed) {
          child.kill();
        }

        if (error !== null) {
          reject(error);
        } else {
          resolve(value!);
        }
      };

      const timer = setTimeout(() => {
        finish(new Error("Timed out reading Codex rate limits"));
      }, 10_000);

      const complete = (
        error: Error | null,
        value?: RateLimitsResponse,
      ): void => {
        clearTimeout(timer);
        finish(error, value);
      };

      stdout.on("line", line => {
        if (settled) return;
        let message: JsonRpcResponse;

        try {
          message = JSON.parse(line) as JsonRpcResponse;
        } catch {
          return;
        }

        if (!message || typeof message !== "object") return;
        if (message.id === 1) {
          if (message.error !== undefined) {
            complete(
              new Error(
                "Codex app-server initialize failed",
              ),
            );
            return;
          }

          child.stdin.write(JSON.stringify({ method: "initialized" }) + "\n");
          child.stdin.write(
            JSON.stringify({
              id: 2,
              method: "account/rateLimits/read",
            }) + "\n",
          );

          return;
        }

        if (message.id === 2) {
          if (message.error !== undefined) {
            complete(
              new Error(
                "Codex rate-limit read failed. Check Codex sign-in and account support.",
              ),
            );
            return;
          }

          if (
            message.result === null ||
            typeof message.result !== "object"
          ) {
            complete(new Error("Codex returned an invalid rate-limit response"));
            return;
          }

          complete(null, message.result as RateLimitsResponse);
        }
      });

      child.on("error", error => {
        complete(error);
      });

      child.stdin.on("error", error => complete(error));
      child.on("close", code => {
        if (!settled) complete(new Error(`Codex app-server closed before replying (code ${code})`));
      });

      child.stdin.write(
        JSON.stringify({
          id: 1,
          method: "initialize",
          params: {
            clientInfo: {
              name: "codex-work-window-mcp",
              version: "0.2.1",
            },
            capabilities: null,
          },
        }) + "\n",
      );
    });
  }
}
