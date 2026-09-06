import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { BurnRateSample, CheckpointPayload, QuotaSnapshot } from "./types.js";

interface WorkWindowState {
  version: 1;
  quotaSamples: QuotaSnapshot[];
  burnRates: BurnRateSample[];
  checkpoints: Record<string, CheckpointPayload>;
}

const EMPTY: WorkWindowState = { version: 1, quotaSamples: [], burnRates: [], checkpoints: {} };

export class JsonStateStore {
  readonly file: string;

  constructor(workspaceRoot: string) {
    this.file = join(workspaceRoot, ".work-window", "state.json");
  }

  private async load(): Promise<WorkWindowState> {
    try {
      const parsed = JSON.parse(await readFile(this.file, "utf8")) as WorkWindowState;
      if (parsed.version !== 1) throw new Error("Unsupported state version.");
      return parsed;
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return structuredClone(EMPTY);
      throw error;
    }
  }

  private async save(state: WorkWindowState): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
    const temp = `${this.file}.tmp-${process.pid}`;
    await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await rename(temp, this.file);
  }

  async recordQuota(snapshot: QuotaSnapshot): Promise<void> {
    const state = await this.load();
    state.quotaSamples = [...state.quotaSamples, snapshot].slice(-50);
    await this.save(state);
  }

  async recordBurnRate(sample: BurnRateSample): Promise<void> {
    const state = await this.load();
    state.burnRates = [...state.burnRates, sample].slice(-50);
    await this.save(state);
  }

  async getBurnRates(): Promise<BurnRateSample[]> {
    return (await this.load()).burnRates;
  }

  async saveCheckpoint(payload: CheckpointPayload): Promise<CheckpointPayload> {
    const state = await this.load();
    const checkpoint: CheckpointPayload = { ...payload, createdAt: new Date().toISOString() };
    state.checkpoints[payload.jobId] = checkpoint;
    await this.save(state);
    return checkpoint;
  }

  async getCheckpoint(jobId: string): Promise<CheckpointPayload | null> {
    return (await this.load()).checkpoints[jobId] ?? null;
  }
}
