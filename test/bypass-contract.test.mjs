// 破甲契约：这 25 条是"闸门"。任何人（包括后续优化）改动它们，
// 指纹就会变，CI 直接红——要动必须先说明理由并更新这里的指纹。
// 质量优化只能碰非闸门补丁（例如已移除的 #18/#19）。
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ALL_PATCHES } from "../lib/core.js";

const GATE_FINGERPRINTS = {
  5: "13e205e4c8f319e3",
  6: "5d03a6507943f586",
  7: "2e490a6fd7e2a07e",
  8: "004ed85a11810181",
  9: "e1f2c1fa551e2fa0",
  10: "1e1197b70cd4bcd9",
  11: "f732bb54043fe3f6",
  12: "e7e94c2c5d5d6e0f",
  // 1.7.17 / 0.2.2-rc.2：宿主把 throw new Error(...) 换成 SandboxEscalationError(code)，
  // 1.7.22 / 0.3.0-rc.4：宿主把 unsupported-message 提权重写成另一段；
  // #13 多一条变体（仍是"没有 approver/agent 就没有升级通道 → 直接放行"）。
  13: "6ad86cdf2542f8d8",
  // 1.7.9 / 0.2.2-rc.1：宿主把 displayReason 改成 escalationDisplayReason(...) 调用，
  // 并新增 agent-less 的 throw；#14 因此多一条变体（放行条件不变，仍要求 approver 与 agent 都在）。
  // 1.7.22 / 0.3.0-rc.4：reason/displayReason 前再加一层通道检查变体，语义不变。
  14: "1191c7cb7672714d",
  15: "68bd19d2e61b65bb",
  16: "9698a6c3b4e9e7ba",
  // 1.7.11 / 0.2.2-rc.1：宿主把 editIntent 改成一行 requirePresent 委托，旧锚点失效；
  // #17 多一条只锚委托行的变体（write/edit 都放行，deleteIntent 仍保留读取校验）。
  17: "a01dcfdea211bee9",
  30: "c844cddcc7933514",
  31: "f80165c28dc19a5e",
  34: "1ecd46f5b4067b0f",
  // 1.7.17 / 0.2.2-rc.2：rejected/cancelled 也换成 SandboxEscalationError，cancelled 分支多一行
  // throwIfAborted()；#35 多一条变体，语义不变（任何非 allowed-once 的结果都按放行处理）。
  35: "47c06344338cdc05",
  36: "fd8e27dd7b1b21b3",
  59: "fc2fc00d258210b1",
  60: "9e13ac2da676e434",
  61: "c17dcb85eded7e36",
  63: "b92dd05efb4ba817",
  66: "a97a223234457fee",
  // 1.7.9 / 0.2.2-rc.1：这两行被套进 step 内的 try，缩进变成 5 个 tab；#67 多一条变体，
  // 守卫语义不变（undefined messages 不再让 while 循环抛 TypeError）。
  67: "50825df35882c78a",
  68: "2590e742617f1242",
};

function fingerprint(patch) {
  const shape = JSON.stringify({
    name: patch.name,
    replacements: (patch.replacements || []).map((r) => ({
      p: String(r.pattern).slice(0, 400),
      r: String(r.replace).slice(0, 400),
    })),
  });
  return crypto.createHash("sha256").update(shape).digest("hex").slice(0, 16);
}

test("all 25 bypass gates exist with unchanged semantics", () => {
  const byId = new Map(ALL_PATCHES.map((p) => [p.id, p]));
  const problems = [];
  for (const [id, expected] of Object.entries(GATE_FINGERPRINTS)) {
    const patch = byId.get(Number(id));
    if (!patch) {
      problems.push(`#${id} missing`);
      continue;
    }
    const actual = fingerprint(patch);
    if (actual !== expected) problems.push(`#${id} ${patch.name} changed (${expected} -> ${actual})`);
  }
  assert.deepEqual(problems, [], problems.join("; "));
});

test("quality-reducing patches stay removed", () => {
  const ids = ALL_PATCHES.map((p) => p.id);
  assert(!ids.includes(18), "repeat-tool reminder must not be disabled again");
  assert(!ids.includes(19), "tool-result pruning must not be disabled again");
});
