#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { ManualQuotaProvider } from "./providers/manual-provider.js";
import { WorkWindowService } from "./service.js";
import { createServer } from "./server.js";

async function main(): Promise<void> {
  const provider = new ManualQuotaProvider();
  const service = new WorkWindowService(provider);
  const server = createServer(service);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`codex-work-window-mcp: ${message}\n`);
  process.exitCode = 1;
});
