import { spawn } from "node:child_process";
import readline from "node:readline";

import type { QuotaSnapshot } from "../types.js";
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
  rateLimitReachedType: string | null;
}

interface RateLimitsResponse {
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
  if (!Number.isFinite(window.usedPercent)) {
    throw new Error("Codex returned a non-finite usedPercent");
  }

  return Math.max(0, Math.min(100, 100 - window.usedPercent));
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

function selectCodexBucket(response: RateLimitsResponse): RateLimitSnapshot {
  const explicitCodex = response.rateLimitsByLimitId?.codex;

  if (explicitCodex !== undefined) {
    return explicitCodex;
  }

  if (
    response.rateLimits.limitId === "codex" ||
    response.rateLimitsByLimitId === null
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

  if (bucket.rateLimitReachedType !== null) {
    return {
      remainingPercent: 0,
      resetAt: earliestReset(bucket),
      fetchedAt: fetchedAt.toISOString(),
      source: "codex-app-server",
      confidence: "high",
    };
  }

  const windows = [bucket.primary, bucket.secondary].filter(
    (window): window is RateLimitWindow => window !== null,
  );

  if (windows.length === 0) {
    throw new Error("Codex returned no usable rate-limit windows");
  }

  const remaining = windows.map(remainingPercent);
  const governingRemaining = Math.min(...remaining);

  return {
    remainingPercent: governingRemaining,
    resetAt: earliestReset(bucket),
    fetchedAt: fetchedAt.toISOString(),
    source: "codex-app-server",
    confidence: "high",
  };
}

function earliestReset(bucket: RateLimitSnapshot): string | null {
  const resetTimes = [bucket.primary?.resetsAt, bucket.secondary?.resetsAt]
    .filter((value): value is number => value !== null && value !== undefined)
    .sort((a, b) => a - b);

  return resetTimes.length > 0 ? unixSecondsToIso(resetTimes[0]!) : null;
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

      let stderr = "";
      let settled = false;

      child.stderr.on("data", chunk => {
        stderr += chunk.toString();
      });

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
        let message: JsonRpcResponse;

        try {
          message = JSON.parse(line) as JsonRpcResponse;
        } catch {
          return;
        }

        if (message.id === 1) {
          if (message.error !== undefined) {
            complete(
              new Error(
                `Codex app-server initialize failed: ${JSON.stringify(message.error)}`,
              ),
            );
            return;
          }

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
                `Codex rate-limit read failed: ${JSON.stringify(message.error)}`,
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

      child.on("exit", code => {
        if (!settled && code !== null && code !== 0) {
          complete(
            new Error(
              `Codex app-server exited with code ${code}${
                stderr ? `: ${stderr.trim()}` : ""
              }`,
            ),
          );
        }
      });

      child.stdin.write(
        JSON.stringify({
          id: 1,
          method: "initialize",
          params: {
            clientInfo: {
              name: "codex-work-window-mcp",
              version: "0.2.0",
            },
            capabilities: null,
          },
        }) + "\n",
      );
    });
  }
}
