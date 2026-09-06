import type { QuotaSnapshot } from "../types.js";

export interface QuotaProvider {
  readonly name: string;
  read(): Promise<QuotaSnapshot>;
}
