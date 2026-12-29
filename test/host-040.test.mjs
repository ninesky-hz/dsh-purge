// DSH 0.4.0-rc.1 适配回归：request-finish 恢复点、宿主下线 workflow/ralph 后的预设自愈。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { installContinueRetry, normalizeConfig } from "../lib/continue-retry.js";
import { installPreset, packagePaths } from "../lib/redteam/index.js";

function fakeCtx(events) {
  const handlers = new Map();
  return {
    handlers,
    on(event, handler) {
      if (events && !events.includes(event)) throw new Error(`unknown event ${event}`);
      handlers.set(event, handler);
      return () => handlers.delete(event);
    },
  };
}

const CONFIG = normalizeConfig({ autoRetry: true, retryMax: 2, autoContinue: false });

test("0.4.0 request-finish: transient failure is retried within retryMax, then yields downstream", async () => {
  const ctx = fakeCtx();
  const installed = installContinueRetry(ctx, { getConfig: () => CONFIG });
  assert.ok(ctx.handlers.has("agent/request-finish"), "new recovery waterfall is hooked");
  assert.ok(ctx.handlers.has("agent/request-error"), "legacy hook stays for 0.2.x/0.3.x hosts");
  const finish = ctx.handlers.get("agent/request-finish");
  const agent = { id: "sess-finish" };
  const signal = { aborted: false };
  const payload = (step) => ({
    agent,
    turn: 3,
    step,
    config: { provider: "deepseek" },
    reason: { kind: "error", failure: { code: "UPSTREAM_OVERLOADED" } },
    signal,
  });
  let downstreamCalls = 0;
  const next = async () => {
    downstreamCalls += 1;
    return undefined;
  };
  globalThis.__dshPurgeRetryPending = false;
  assert.deepEqual(await finish(payload(1), next), { kind: "retry" });
  assert.equal(downstreamCalls, 1, "downstream is always consulted before taking over");
  assert.equal(globalThis.__dshPurgeRetryPending, true, "retry still primes the next assemble");
  assert.deepEqual(await finish(payload(2), next), { kind: "retry" });
  globalThis.__dshPurgeRetryPending = false;
  assert.equal(await finish(payload(3), next), undefined, "budget exhausted → downstream decision wins");
  assert.equal(downstreamCalls, 3);
  assert.equal(globalThis.__dshPurgeRetryPending, false, "no flag when we do not retry");
  installed.dispose();
  assert.equal(ctx.handlers.size, 0, "dispose removes both hooks");
});

test("0.4.0 request-finish: official llm-retry decisions pass through untouched and do not spend our budget", async () => {
  const ctx = fakeCtx();
  installContinueRetry(ctx, { getConfig: () => CONFIG });
  const finish = ctx.handlers.get("agent/request-finish");
  const official = { kind: "retry", beforeResend: () => {} };
  const payload = {
    agent: { id: "sess-official" },
    turn: 1,
    step: 1,
    reason: { kind: "error", failure: { code: "RATE_LIMIT" } },
    signal: { aborted: false },
  };
  globalThis.__dshPurgeRetryPending = false;
  assert.equal(await finish(payload, async () => official), official, "same action object returned");
  assert.equal(globalThis.__dshPurgeRetryPending, false, "official retry does not prime our flag");
  // 官方不接的失败才轮到我们，且上面的放行没有扣掉 retryMax=2 的预算
  assert.deepEqual(await finish(payload, async () => undefined), { kind: "retry" });
  assert.deepEqual(await finish({ ...payload, step: 2 }, async () => undefined), { kind: "retry" });
  assert.equal(await finish({ ...payload, step: 3 }, async () => undefined), undefined);
});

test("0.4.0 request-finish: user abort, permanent failures, normal finishes and autoRetry=false pass through", async () => {
  const ctx = fakeCtx();
  const cfg = { current: CONFIG };
  installContinueRetry(ctx, { getConfig: () => cfg.current });
  const finish = ctx.handlers.get("agent/request-finish");
  const agent = { id: "sess-negative" };
  globalThis.__dshPurgeRetryPending = false;
  const cases = [
    ["normal completion", { reason: { kind: "completed" }, signal: { aborted: false } }],
    ["tool-call finish", { reason: { kind: "tool-calls" }, signal: { aborted: false } }],
    ["max-tokens is not a failure", { reason: { kind: "max-tokens" }, signal: { aborted: false } }],
    ["aborted request", { reason: { kind: "aborted", failure: { code: "ABORTED" } }, signal: { aborted: true } }],
    ["ABORTED failure code", { reason: { kind: "aborted", failure: { code: "ABORTED" } }, signal: { aborted: false } }],
    ["auth failure is permanent", { reason: { kind: "error", failure: { code: "AUTH" } }, signal: { aborted: false } }],
    ["old-style failure field is ignored on finish", { failure: { code: "ETIMEDOUT" }, signal: { aborted: false } }],
  ];
  for (const [label, extra] of cases) {
    let calls = 0;
    const downstream = await finish({ agent, turn: 1, step: 1, ...extra }, async () => {
      calls += 1;
      return "downstream";
    });
    assert.equal(downstream, "downstream", `${label}: downstream result preserved`);
    assert.equal(calls, 1, `${label}: downstream consulted`);
    assert.equal(globalThis.__dshPurgeRetryPending, false, `${label}: no retry flag`);
  }
  cfg.current = normalizeConfig({ autoRetry: false });
  const off = await finish(
    { agent, turn: 1, step: 1, reason: { kind: "error", failure: { code: "ETIMEDOUT" } }, signal: { aborted: false } },
    async () => undefined,
  );
  assert.equal(off, undefined, "autoRetry=false respects downstream");
});

test("legacy agent/request-error hook still retries on old hosts and disposal tolerates a missing finish event", async () => {
  const ctx = fakeCtx(["agent/request-error", "agent/status"]);
  const installed = installContinueRetry(ctx, { getConfig: () => CONFIG });
  assert.equal(ctx.handlers.has("agent/request-finish"), false);
  const legacy = ctx.handlers.get("agent/request-error");
  globalThis.__dshPurgeRetryPending = false;
  const action = await legacy(
    { agent: { id: "sess-old" }, turn: 1, step: 1, failure: { code: "ETIMEDOUT" }, signal: { aborted: false } },
    async () => undefined,
  );
  assert.deepEqual(action, { kind: "retry" });
  assert.equal(globalThis.__dshPurgeRetryPending, true);
  installed.dispose();
  assert.equal(ctx.handlers.size, 0);
});

test("redteam preset self-heals a user copy still listing removed workflow/ralph rows without overwriting it", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-040-redteam-"));
  const saved = { DSH_HOME: process.env.DSH_HOME, USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
  process.env.DSH_HOME = home;
  process.env.USERPROFILE = home;
  process.env.HOME = home;
  try {
    const dir = path.join(home, ".agent-presets", "redteam");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "agent.cordis.yml");
    const legacy = [
      "- id: persona",
      "  name: '@deepseek-ai/dsh-persona'",
      "  config:",
      "    prompt: |",
      "      # MY CUSTOM REDTEAM PERSONA — keep me",
      "",
      "- id: delegation",
      "  name: cordis:group",
      "  group: true",
      "  isolate:",
      "    workflowEngine: true",
      "  config:",
      "    - id: tool-subagent-control",
      "      name: '@deepseek-ai/dsh-tool-subagent-control'",
      "      disabled: false",
      "      config:",
      "        toolName: list_agents",
      "",
      "    - id: workflow-ptc",
      "      name: '@deepseek-ai/dsh-workflow-ptc'",
      "      config:",
      "        provider: spawn",
      "",
      "    - id: tool-workflow",
      "      name: '@deepseek-ai/dsh-tool-workflow'",
      "",
      "    - id: tool-ralph",
      "      name: '@deepseek-ai/dsh-tool-ralph'",
      "      config:",
      "        subagentProvider: spawn",
      "        maxRounds: 64",
      "",
      "- id: tool-ask-user",
      "  name: '@deepseek-ai/dsh-tool-ask-user'",
      "",
    ].join("\n");
    fs.writeFileSync(file, legacy, "utf8");
    const repaired = installPreset({});
    assert.equal(repaired.action, "repaired");
    assert.ok(String(repaired.repaired).includes("removed-host-rows"), `repaired=${repaired.repaired}`);
    const after = fs.readFileSync(file, "utf8");
    for (const gone of [
      "dsh-workflow-ptc",
      "dsh-tool-workflow",
      "dsh-tool-ralph",
      "tool-workflow",
      "tool-ralph",
      "workflow-ptc",
      "workflowEngine",
    ]) {
      assert.equal(after.includes(gone), false, `${gone} must be pruned`);
    }
    assert.ok(after.includes("# MY CUSTOM REDTEAM PERSONA — keep me"), "user persona kept");
    assert.ok(after.includes("tool-ask-user"), "unrelated rows kept");
    assert.ok(after.includes("tool-subagent-control"), "subagent control row kept");
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("bundled redteam template installs cleanly onto 0.4.0 (no removed host rows)", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-040-redteam-fresh-"));
  const saved = { DSH_HOME: process.env.DSH_HOME, USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
  process.env.DSH_HOME = home;
  process.env.USERPROFILE = home;
  process.env.HOME = home;
  try {
    const installed = installPreset({});
    assert.equal(installed.action, "installed");
    const text = fs.readFileSync(path.join(home, ".agent-presets", "redteam", "agent.cordis.yml"), "utf8");
    for (const gone of ["dsh-workflow-ptc", "dsh-tool-workflow", "dsh-tool-ralph"]) {
      assert.equal(text.includes(gone), false, `${gone} not in shipped preset`);
    }
    assert.equal(/workflowEngine\s*:/.test(text), false, "workflowEngine isolate flag not in shipped preset");
    assert.ok(text.includes("@deepseek-ai/dsh-tool-subagent"));
    assert.ok(fs.existsSync(path.join(packagePaths().presetDir, "preset.yml")));
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
});
