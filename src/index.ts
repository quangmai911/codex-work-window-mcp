#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";

import { CodexAppServerQuotaProvider } from "./providers/codex-app-server-provider.js";
import { ManualQuotaProvider } from "./providers/manual-provider.js";
import type { QuotaProvider } from "./providers/quota-provider.js";
import { createServer } from "./server.js";
import { WorkWindowService } from "./service.js";

function createQuotaProvider(): QuotaProvider {
  const mode = process.env.CODEX_WORK_WINDOW_PROVIDER ?? "manual";

  switch (mode) {
    case "manual":
      return new ManualQuotaProvider();

    case "codex":
      return new CodexAppServerQuotaProvider();

    default:
      throw new Error(
        `Unsupported CODEX_WORK_WINDOW_PROVIDER "${mode}". Expected "manual" or "codex".`,
      );
  }
}

async function main(): Promise<void> {
  const provider = createQuotaProvider();
  const service = new WorkWindowService(provider);
  const server = createServer(service);
  const transport = new StdioServerTransport();

  process.stderr.write(
    `codex-work-window-mcp: quota provider=${provider.name}\n`,
  );

  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`codex-work-window-mcp: ${message}\n`);
  process.exitCode = 1;
});
