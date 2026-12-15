// Exercise the compiled MCP server with synthetic quota and a disposable workspace.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const workspaceRoot = await mkdtemp(join(tmpdir(), "work-window-demo-"));
const jobId = "catalogue";
const nextSafeAction = "Run the import tests against the sample catalogue";

async function session(percent, run) {
  const env = { ...process.env, CODEX_WORK_WINDOW_PROVIDER: "manual", WORK_WINDOW_QUOTA_PERCENT: String(percent) };
  delete env.WORK_WINDOW_RESET_AT;
  const child = spawn(process.execPath, ["dist/index.js"], { env, stdio: ["pipe", "pipe", "inherit"] });
  const closed = once(child, "close");
  const timeout = setTimeout(() => child.kill(), 15000);
  const lines = createInterface({ input: child.stdout });
  const replies = lines[Symbol.asyncIterator]();
  let id = 0;
  function send(message) {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  }
  async function request(method, params) {
    send({ id: ++id, method, params });
    for (;;) {
      const line = await replies.next();
      assert.ok(!line.done, "Server closed before replying");
      const reply = JSON.parse(line.value);
      if (reply.id === undefined) continue;
      assert.equal(reply.id, id);
      assert.ok(!reply.error, JSON.stringify(reply.error));
      return reply.result;
    }
  }
  try {
    await request("initialize", {
      protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" },
    });
    send({ method: "notifications/initialized" });
    await run(async (name, args) => {
      const reply = await request("tools/call", { name, arguments: { workspaceRoot, ...args } });
      assert.ok(!reply.isError, JSON.stringify(reply.content));
      return JSON.parse(reply.content[0].text);
    });
  } finally {
    child.stdin.end();
    lines.close();
    const [code] = await closed;
    clearTimeout(timeout);
    assert.equal(code, 0);
  }
}

try {
  await session(58, async call => {
    const { plan } = await call("window_plan", { requestedMinutes: 60, jobClass: "long" });
    assert.equal(plan.decision, "OPEN");
    assert.equal(plan.admittedSegmentMinutes, 10);
    await call("checkpoint_save", {
      jobId, objective: "Validate a sample catalogue", completed: ["Read fixture"],
      pending: ["Run tests"], nextSafeAction,
    });
    console.log("58% | OPEN | 10 minutes | checkpoint saved");
  });
  await session(10, async call => {
    const saved = await call("resume_contract", { jobId });
    assert.equal(saved.decision, "PARK");
    assert.equal(saved.resumeAfter, null);
    console.log("10% | PARK | reserve protected after restart");
  });
  await session(55, async call => {
    const saved = await call("resume_contract", { jobId });
    assert.equal(saved.decision, "OPEN");
    assert.equal(saved.firstAction, nextSafeAction);
    console.log("55% | OPEN | " + saved.firstAction);
  });
} finally {
  await rm(workspaceRoot, { recursive: true, force: true });
}
