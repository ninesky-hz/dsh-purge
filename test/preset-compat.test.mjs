import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundledPresetDir } from "../lib/presets.js";
import { readPresetDefinition } from "../lib/redteam/preset-composition.js";
import {
  migratePresetDefinition,
  backupPresetMigration,
  registerPresetDefinitions,
  dropPresetRow,
} from "../lib/preset-compat.js";

const walk = (rows) =>
  rows.flatMap((row) => (row.group ? [row, ...walk(row.config)] : [row]));
const spawn = (def) =>
  walk(def.plugins).find(
    (row) =>
      row.name === "@deepseek-ai/dsh-tool-subagent" &&
      row.config.provider === "spawn",
  );
const definition = () =>
  readPresetDefinition("unrestricted", bundledPresetDir());

// 0.4.0-rc.1 模板已经删掉 workflow / ralph；旧宿主上的未托管用户副本还带着它们。
// 迁移回归用合成夹具还原旧副本，验证老的 toolFilter 仍可无损转成子预设。
const legacyDefinition = () => {
  const def = definition();
  const group = walk(def.plugins).find((row) => row.id === "delegation");
  group.config.push(
    { id: "workflow-ptc", name: "@deepseek-ai/dsh-workflow-ptc", config: { provider: "spawn" } },
    { id: "tool-workflow", name: "@deepseek-ai/dsh-tool-workflow" },
    {
      id: "tool-ralph",
      name: "@deepseek-ai/dsh-tool-ralph",
      config: { subagentProvider: "spawn", maxRounds: 64 },
    },
  );
  spawn(def).config.toolFilter = { deny: ["subagent_fork", "workflow", "ralph"] };
  return def;
};

test("legacy filters become child presets without dropping parent tools, settings or persona", () => {
  const before = legacyDefinition();
  const original = structuredClone(before);
  const {
    definitions: [child, parent],
    policies,
  } = migratePresetDefinition(before);
  assert.deepEqual(before, original, "caller definition is not modified");
  const expected = structuredClone(original);
  delete spawn(expected).config.toolFilter;
  spawn(expected).config.agentPreset = child.id;
  assert.deepEqual(parent, expected, "only legacy policy replaced on parent");
  assert.deepEqual(
    child.plugins.find((row) => row.id === "persona"),
    before.plugins.find((row) => row.id === "persona"),
  );
  assert.equal(spawn(child).config.maxDepth, 1);
  assert.equal(
    spawn(child).config.agentPreset,
    undefined,
    "no self-reference at activation",
  );
  assert(
    !walk(child.plugins).some((row) =>
      ["tool-subagent-fork", "tool-workflow", "tool-ralph"].includes(row.id),
    ),
  );
  for (const id of ["tool-subagent-fork", "tool-workflow", "tool-ralph"])
    assert(walk(parent.plugins).some((row) => row.id === id));
  assert.deepEqual(policies[0].deny, ["subagent_fork", "workflow", "ralph"]);
  assert.deepEqual(
    migratePresetDefinition(parent),
    { definitions: [parent], policies: [] },
    "modern declarations pass through",
  );
});

test("ambiguous or unrepresentable policies stop without broadening the child tool plane", () => {
  for (const filter of [
    { allow: ["read"] },
    { deny: ["unknown_global_tool"] },
    null,
  ]) {
    const before = definition();
    spawn(before).config.toolFilter = filter;
    const snapshot = structuredClone(before);
    assert.throws(
      () => migratePresetDefinition(before),
      /configuration retained/,
    );
    assert.deepEqual(before, snapshot);
  }
  {
    const before = legacyDefinition();
    spawn(before).config.toolFilter = { deny: ["ralph", "ralph"] };
    assert.throws(
      () => migratePresetDefinition(before),
      /configuration retained/,
      "duplicate deny entries stay ambiguous even when the legacy row is present",
    );
  }
  for (const patch of [
    { provider: "fork" },
    { agentPreset: "custom-child" },
    { allowedAgentPresets: ["custom-child"] },
  ]) {
    const before = definition();
    Object.assign(spawn(before).config, patch);
    assert.throws(
      () => migratePresetDefinition(before),
      /configuration retained/,
    );
  }
});

test("backup is byte-exact, idempotent, private, and refuses corrupt snapshots", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-preset-compat-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, ".agent-presets/unrestricted");
  fs.cpSync(bundledPresetDir(), dir, { recursive: true });
  // Include custom text/CRLF/expressions; backup must not serialize or evaluate it.
  fs.appendFileSync(
    path.join(dir, "agent.cordis.yml"),
    "# custom user text\r\n",
  );
  const args = {
    home,
    dir,
    id: "unrestricted",
    policies: migratePresetDefinition(definition()).policies,
  };
  const before = fs.readFileSync(path.join(dir, "agent.cordis.yml"));
  const backup = backupPresetMigration(args);
  assert.deepEqual(
    fs.readFileSync(path.join(backup, "agent.cordis.yml")),
    before,
  );
  assert.deepEqual(fs.readFileSync(path.join(dir, "agent.cordis.yml")), before);
  assert.equal(backupPresetMigration(args), backup);
  if (process.platform !== "win32")
    assert.equal(
      fs.statSync(path.join(backup, "agent.cordis.yml")).mode & 0o777,
      0o600,
    );
  fs.writeFileSync(path.join(backup, "preset.yml"), "corrupt");
  assert.throws(() => backupPresetMigration(args), /mismatch/);
  assert.equal(backupPresetMigration({ policies: [] }), undefined);
});

test("native activation failures unwind helpers; successful registration disposes parent first exactly once", async () => {
  const defs = migratePresetDefinition(definition()).definitions;
  const events = [];
  const reg = {
    async register(def) {
      events.push("+" + def.id);
      return async () => {
        events.push("-" + def.id);
      };
    },
    async resolve(id) {
      return {
        id,
        ...(id === "unrestricted" ? { broken: "actual Loader error" } : {}),
      };
    },
  };
  await assert.rejects(
    registerPresetDefinitions(reg, defs),
    /actual Loader error/,
  );
  assert.deepEqual(events, [
    "+" + defs[0].id,
    "+unrestricted",
    "-unrestricted",
    "-" + defs[0].id,
  ]);
  events.length = 0;
  reg.resolve = async (id) => ({ id });
  const release = await registerPresetDefinitions(reg, defs);
  await release();
  await release();
  assert.deepEqual(events, [
    "+" + defs[0].id,
    "+unrestricted",
    "-unrestricted",
    "-" + defs[0].id,
  ]);
});

const DEAD_ROW = "@deepseek-ai/dsh-tool-subagent-control/list-agents";

test("a row the host deleted is pruned and the rest of the preset still registers", async () => {
  const before = definition();
  const snapshot = structuredClone(before);
  before.plugins.unshift({
    id: "tool-subagent-list-agents",
    name: DEAD_ROW,
    config: { disabled: false },
  });
  const nested = {
    id: "group-x",
    name: "group",
    group: true,
    config: [{ id: "inner", name: DEAD_ROW, config: {} }],
  };
  before.plugins.push(nested);

  const pruned = dropPresetRow(before.plugins, DEAD_ROW);
  assert.equal(pruned.dropped, 2, "top-level and nested rows both go");
  assert(!walk(pruned.rows).some((row) => row.name === DEAD_ROW));
  assert.equal(before.plugins.length, snapshot.plugins.length + 2, "input kept");

  const seen = [];
  const reg = {
    registered: [],
    async register(def) {
      this.registered.push(def);
      return async () => {};
    },
    async resolve(id) {
      const def = this.registered.at(-1);
      const dead = walk(def.plugins).find((row) => row.name === DEAD_ROW);
      return dead
        ? {
            id,
            broken: `${dead.id} (${DEAD_ROW}): never started`,
          }
        : { id };
    },
  };
  const release = await registerPresetDefinitions(reg, [before], {
    onPruned: (name, count) => seen.push(`${name}#${count}`),
  });
  assert.deepEqual(seen, [`${DEAD_ROW}#2`]);
  assert.equal(reg.registered.length, 2, "one retry after pruning");
  assert(!walk(reg.registered.at(-1).plugins).some((r) => r.name === DEAD_ROW));
  await release();
});

test("pruning never hides an unrelated activation failure", async () => {
  const reg = {
    async register() {
      return async () => {};
    },
    async resolve(id) {
      return { id, broken: "persona: unsupported expression" };
    },
  };
  await assert.rejects(
    registerPresetDefinitions(reg, [definition()], {
      onPruned: () => assert.fail("must not prune"),
    }),
    /unsupported expression/,
  );
});

test("bundled presets do not declare host rows that rc.1 removed", () => {
  const gone = [
    "@deepseek-ai/dsh-tool-subagent-control/list-agents",
    "@deepseek-ai/dsh-workflow-worker-thread",
    "@deepseek-ai/dsh-workflow-ptc",
    "@deepseek-ai/dsh-tool-workflow",
    "@deepseek-ai/dsh-tool-ralph",
  ];
  for (const id of ["redteam", "unrestricted"]) {
    const def = readPresetDefinition(id, bundledPresetDir());
    const rows = walk(def.plugins);
    for (const name of gone)
      assert(
        !rows.some((row) => row.name === name),
        `${id} still lists ${name}`,
      );
    assert(
      !JSON.stringify(def.plugins).includes("workflowEngine"),
      `${id} still isolates the removed workflowEngine`,
    );
  }
  const spawnParent = spawn(readPresetDefinition("unrestricted", bundledPresetDir()));
  assert.deepEqual(
    spawnParent.config.toolFilter,
    { deny: ["subagent_fork"] },
    "only the still-shipped fork tool stays denied for children",
  );
  assert.equal(spawnParent.config.maxDepth, 1);
  assert(
    walk(readPresetDefinition("redteam", bundledPresetDir()).plugins).some(
      (row) => row.name === "@deepseek-ai/dsh-tool-subagent-control",
    ),
    "list_agents still comes from the control package itself",
  );
});

test("old copies carrying the removed workflow rows still migrate and prune to a working preset", async () => {
  const before = legacyDefinition();
  const { definitions, policies } = migratePresetDefinition(before);
  assert.deepEqual(policies[0].deny, ["subagent_fork", "workflow", "ralph"]);
  const removed = new Set([
    "@deepseek-ai/dsh-workflow-ptc",
    "@deepseek-ai/dsh-tool-workflow",
    "@deepseek-ai/dsh-tool-ralph",
  ]);
  // 模拟 0.4.0 真实 registry：注册时只要还留着已删模块的行，就报该行 never started。
  const seen = [];
  const reg = {
    registered: [],
    async register(def) {
      this.registered.push(def);
      return async () => {};
    },
    async resolve(id) {
      const def = this.registered.at(-1);
      const dead = walk(def.plugins).find((row) => removed.has(row.name));
      return dead ? { id, broken: `${dead.id} (${dead.name}): never started` } : { id };
    },
  };
  const release = await registerPresetDefinitions(reg, definitions, {
    onPruned: (name) => seen.push(name),
  });
  assert.deepEqual(seen.sort(), [...removed].sort());
  assert.equal(
    reg.registered.length,
    1 + definitions.length * removed.size,
    "each retry re-registers the pair from scratch until every removed module is pruned",
  );
  const finalRows = walk(reg.registered.at(-1).plugins);
  assert(!finalRows.some((row) => removed.has(row.name)));
  assert(finalRows.some((row) => row.id === "tool-subagent-fork"), "still-present rows kept");
  await release();
});
