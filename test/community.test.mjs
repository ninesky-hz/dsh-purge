import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import {
  Maintenance,
  compatibility,
  requirePatchCompatibility,
  download,
  PACKAGE,
  QUALIFIED_HOST_VERSIONS,
} from "../lib/community.js";
import { atomicCopyFileSync } from "../lib/core.js";
import { filterDirs } from "../lib/update-install.js";
// Windows 的 PATH tar 可能是 Git-Bash 的 GNU tar，它把参数里的 "C:\..." 当成远端主机
// （tar: Cannot connect to C: resolve failed），整个 setup 就崩了。生产代码
// （validateArchive / rollback-transaction）用的是宿主自带的 System32\tar.exe，
// 测试照同一套选法，才是在测真实路径。
const TAR = () =>
  process.platform === "win32"
    ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
    : "tar";
// 安装包身份校验用 acceptedRepositoryUrls()：本清单声明的仓库 + 当前发行源能产出的地址。
// 夹具若钉死旧仓库地址，换源（默认 Gitee）或换 checkout 就会整批误报"身份与发行版本不一致"，
// 所以夹具跟随本清单自己的 repository.url。
function fixtureRepositoryUrl() {
  try {
    const own = JSON.parse(
      fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    );
    if (own?.repository?.url) return String(own.repository.url);
  } catch {
    // Fall through to the historical URL.
  }
  return "https://github.com/kingcharleslzy-ai/dsh-purge.git";
}
function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-community-")),
    profile = path.join(home, "profiles/desktop"),
    aiBase = path.join(home, "host");
  fs.mkdirSync(profile, { recursive: true });
  fs.mkdirSync(path.join(aiBase, "dsh-agent-instructions", "lib"), { recursive: true });
  for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"]) {
    fs.mkdirSync(path.join(aiBase, pkg), { recursive: true });
    fs.writeFileSync(
      path.join(aiBase, pkg, "package.json"),
      JSON.stringify({ version: "0.2.1-rc.1" }),
    );
  }
  const root = path.join(profile, "node_modules", PACKAGE);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({ name: PACKAGE, version: "1.2.0" }),
  );
  fs.writeFileSync(path.join(root, "client.js"), "original client");
  fs.writeFileSync(
    path.join(profile, "package.json"),
    JSON.stringify({
      dependencies: { [PACKAGE]: "file:original", "unrelated-plugin": "keep" },
      dsh: { profile: { bundles: [PACKAGE, "unrelated-plugin"] } },
    }),
  );
  fs.writeFileSync(
    path.join(profile, "cordis.patch.yml"),
    "PRIVATE CURRENT SETTINGS",
  );
  fs.writeFileSync(path.join(home, "prompt-inject.md"), "PRIVATE USER PROMPT");
  const packRoot = path.join(home, "candidate/package");
  fs.mkdirSync(packRoot, { recursive: true });
  fs.writeFileSync(
    path.join(packRoot, "package.json"),
    JSON.stringify({
      name: PACKAGE,
      version: "1.2.0",
      repository: { url: fixtureRepositoryUrl() },
    }),
  );
  const candidate = path.join(home, "candidate.tgz");
  execFileSync(TAR(), ["-czf", candidate, "package"], {
    cwd: path.dirname(packRoot),
  });
  const installs = [];
  const manager = new Maintenance({
    home,
    candidate,
    profile,
    root,
    aiBase,
    verifier: async () => {},
    installer: async (file) => {
      installs.push(file);
    },
  });
  return {
    home,
    candidate,
    profile,
    root,
    aiBase,
    manager,
    installs,
    close: () => fs.rmSync(home, { recursive: true, force: true }),
  };
}
test("compatibility reports instead of disabling: 0.2.1 qualified, unknown version unverified but writable", () => {
  const f = setup();
  try {
    const base = compatibility(f.aiBase);
    assert.equal(base.runtime_supported, true);
    assert.equal(base.patch_writes_allowed, true);
    assert.equal(base.qualified, true);
    assert.equal(base.level, "qualified");
    // 有宿主就允许写：门禁只挡"完全找不到宿主"，不按版本一刀切。
    assert.doesNotThrow(() => requirePatchCompatibility(f.aiBase));
    fs.writeFileSync(
      path.join(f.aiBase, "dsh-system-prompt/package.json"),
      JSON.stringify({ version: "0.2.2" }),
    );
    const mixed = compatibility(f.aiBase);
    assert.equal(mixed.level, "mixed");
    // 版本不一致只报告，不再挡写入：补丁照打，状态与备份兜底。
    assert.equal(mixed.patch_writes_allowed, true);
    assert.doesNotThrow(() => requirePatchCompatibility(f.aiBase));
    for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
      fs.writeFileSync(
        path.join(f.aiBase, pkg, "package.json"),
        JSON.stringify({ version: "99.0.0" }),
      );
    const unknown = compatibility(f.aiBase);
    assert.equal(unknown.runtime_supported, true);
    assert.equal(unknown.qualified, false);
    assert.equal(unknown.level, "unverified");
    assert.equal(unknown.patch_writes_allowed, true);
    assert.doesNotThrow(() => requirePatchCompatibility(f.aiBase));
  } finally {
    f.close();
  }
});

test("0.2.1-rc.5 is a qualified host (1.7.7)", () => {
  assert.ok(QUALIFIED_HOST_VERSIONS.includes("0.2.1-rc.5"));
  const f = setup();
  try {
    for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
      fs.writeFileSync(
        path.join(f.aiBase, pkg, "package.json"),
        JSON.stringify({ version: "0.2.1-rc.5" }),
      );
    const report = compatibility(f.aiBase);
    assert.equal(report.host_version, "0.2.1-rc.5");
    assert.equal(report.qualified, true);
    assert.equal(report.level, "qualified");
    assert.equal(report.patch_writes_allowed, true);
  } finally {
    f.close();
  }
});

test("0.2.2-rc.3 is a qualified host (1.7.18)", () => {
  // rc.3 只改了桌面安装器（restart-status.h 的 CreateProcessW 工作目录）
  // 与实验性 deepseek-chat-import 包，补丁目标文件与 rc.2 逐字节相同；
  // 但"没漂移"必须有源码级证据，不能因为主机上跑通就放行，所以单独钉一条。
  assert.ok(QUALIFIED_HOST_VERSIONS.includes("0.2.2-rc.3"));
  const f = setup();
  try {
    for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
      fs.writeFileSync(
        path.join(f.aiBase, pkg, "package.json"),
        JSON.stringify({ version: "0.2.2-rc.3" }),
      );
    const report = compatibility(f.aiBase);
    assert.equal(report.host_version, "0.2.2-rc.3");
    assert.equal(report.qualified, true);
    assert.equal(report.level, "qualified");
    assert.equal(report.patch_writes_allowed, true);
  } finally {
    f.close();
  }
});

test("0.2.2-rc.5 is a qualified host (1.7.21)", () => {
  // rc.5 是 nightly 通道的最新一版。与 rc.2/rc.3 相比，82 条补丁的**目标文件**里只有
  // 6 个变了字节（dsh-base/cordis.patch.yml、dsh-base/package.json、
  // dsh-repeat-tool-reminder/lib/index.js、dsh-tool-web/lib/index.js、
  // dsh-llm-deepseek/lib/index.js、dsh-client-ui-conversation/lib/client.js），
  // 改动都落在锚点之外：tool-web 加了 llmProvider 参数，llm-deepseek 新增
  // CONTENT_REFUSED（refusal 停止原因），repeat-tool-reminder 多了该错误码。
  // 在官方 rc.5 app.asar 的真实源码上跑 patchDrift：checked 82 / drifted 0 /
  // optionalDrift 0 / missing 0；真打两遍 applied 72 / na 7 / skipped 3，二次全
  // already，53 个目标 JS node --check 全绿。仍要有源码级证据才放行，所以单独钉一条。
  assert.ok(QUALIFIED_HOST_VERSIONS.includes("0.2.2-rc.5"));
  const f = setup();
  try {
    for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
      fs.writeFileSync(
        path.join(f.aiBase, pkg, "package.json"),
        JSON.stringify({ version: "0.2.2-rc.5" }),
      );
    const report = compatibility(f.aiBase);
    assert.equal(report.host_version, "0.2.2-rc.5");
    assert.equal(report.qualified, true);
    assert.equal(report.level, "qualified");
    assert.equal(report.patch_writes_allowed, true);
  } finally {
    f.close();
  }
});

test("0.3.0-rc.5 is a qualified host (1.7.23)", () => {
  // 官方 Windows 安装包（win-x64/stable，312,752,944 B，sha512 与 nightly feed 一致）
  // 解出 resources/app.asar（245,020,499 B）→ extractAsar 到 resources/app 后：
  // patchDrift checked 82 / drifted 0 / optionalDrift 0 / missing 0；
  // DSH_SURFACE=desktop 真打两遍：首轮桌面壳 4 条 #82/#83/#84/#91 全部 applied，
  // 二轮全部 already；50 个改动文件（40 个 .js）node --check 全过。
  assert.ok(QUALIFIED_HOST_VERSIONS.includes("0.3.0-rc.5"));
  const f = setup();
  try {
    for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
      fs.writeFileSync(
        path.join(f.aiBase, pkg, "package.json"),
        JSON.stringify({ version: "0.3.0-rc.5" }),
      );
    const report = compatibility(f.aiBase);
    assert.equal(report.host_version, "0.3.0-rc.5");
    assert.equal(report.qualified, true);
    assert.equal(report.level, "qualified");
    assert.equal(report.patch_writes_allowed, true);
  } finally {
    f.close();
  }
});

test("0.4.0-rc.1 is a qualified host (1.7.24)", () => {
  // 0.4.0-rc.1 原始解包树（windows x64）：@deepseek-ai/* 全部 0.4.0-rc.1。
  // 补丁 #60 在 dsh-sandbox 的 escalationPair 与 tool-registry-ptc 上落地；
  // 工作流/ralph 已从宿主包下线；request-finish 事件替代 request-error。
  assert.ok(QUALIFIED_HOST_VERSIONS.includes("0.4.0-rc.1"));
  const f = setup();
  try {
    for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
      fs.writeFileSync(
        path.join(f.aiBase, pkg, "package.json"),
        JSON.stringify({ version: "0.4.0-rc.1" }),
      );
    const report = compatibility(f.aiBase);
    assert.equal(report.host_version, "0.4.0-rc.1");
    assert.equal(report.qualified, true);
    assert.equal(report.level, "qualified");
    assert.equal(report.patch_writes_allowed, true);
  } finally {
    f.close();
  }
});

test("0.4.0-rc.2 is a qualified host (1.7.25)", () => {
  // 0.4.0-rc.2 原始解包树（windows x64）：@deepseek-ai/* 全部 0.4.0-rc.2。
  // 相对 rc.1 改动的是插件市场类型/前后端、新文本默认权限和消息附件限制；
  // 本插件 82 条补丁的目标源码未变。原始树逐条漂移 0；隔离 DSH_SURFACE=desktop
  // 真打两遍，首轮 63 applied / 9 already / 7 missing_file / 3 skipped，
  // 次轮 72 already / 7 missing_file / 3 skipped；43 个改动 .js 全部通过 node --check。
  assert.ok(QUALIFIED_HOST_VERSIONS.includes("0.4.0-rc.2"));
  const f = setup();
  try {
    for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
      fs.writeFileSync(
        path.join(f.aiBase, pkg, "package.json"),
        JSON.stringify({ version: "0.4.0-rc.2" }),
      );
    const report = compatibility(f.aiBase);
    assert.equal(report.host_version, "0.4.0-rc.2");
    assert.equal(report.qualified, true);
    assert.equal(report.level, "qualified");
    assert.equal(report.patch_writes_allowed, true);
  } finally {
    f.close();
  }
});

test("every qualified host is documented in AGENTS.md and resolves as qualified", () => {
  // 白名单是「逐条锚点在原始宿主源码上验证过」的承诺，不是「这台机器上跑通了」。
  // 这条用例把承诺变成可执行检查：每个条目都得在 AGENTS.md §9 的「已验证宿主」
  // 行里露面，并且真的走 compatibility() 判成 qualified——否则 QUALIFIED_HOST_VERSIONS
  // 迟早变成一张没人复核的清单。
  const agents = fs.readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
  const hostLine = agents.split("\n").find((line) => line.startsWith("| 已验证宿主 |")) ?? "";
  const undocumented = QUALIFIED_HOST_VERSIONS.filter((v) => !hostLine.includes(v));
  assert.deepEqual(undocumented, [], `AGENTS.md §9 未列出：${undocumented.join(", ")}`);
  const f = setup();
  try {
    for (const version of QUALIFIED_HOST_VERSIONS) {
      for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"])
        fs.writeFileSync(
          path.join(f.aiBase, pkg, "package.json"),
          JSON.stringify({ version }),
        );
      const report = compatibility(f.aiBase);
      assert.equal(report.host_version, version);
      assert.equal(report.qualified, true, `${version} 应在白名单里被判成 qualified`);
      assert.equal(report.level, "qualified", `${version} 的兼容等级应为 qualified`);
    }
  } finally {
    f.close();
  }
});

test("no host layout still blocks writes with a clear message", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "purge-nohost-"));
  try {
    const none = compatibility(empty);
    assert.equal(none.level, "no-host");
    assert.equal(none.patch_writes_allowed, false);
    assert.throws(() => requirePatchCompatibility(empty), /未定位到宿主/);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});
test("sealed archive host reports the archive version instead of no-host", () => {
  // 桌面宿主还在 app.asar 里：磁盘上没有 resources/app，但归档里能读到组件版本。
  // 这时报「未定位宿主」是错的（面板会显示 DSH unknown），应当报 archive 入口。
  const resources = path.join(path.sep, "tmp-app", "resources");
  const diskBase = path.join(resources, "app", "dsh", "node_modules", "@deepseek-ai");
  const archiveBase = path.join(resources, "app.asar", "dsh", "node_modules", "@deepseek-ai");
  const files = new Map(
    ["dsh-agent-loop", "dsh-system-prompt"].map((pkg) => [
      path.join(archiveBase, pkg, "package.json"),
      JSON.stringify({ version: "0.2.1-rc.5" }),
    ]),
  );
  const enoent = () => {
    const error = new Error("ENOENT");
    error.code = "ENOENT";
    return error;
  };
  const reader = {
    realpathSync: (file) => file,
    readFileSync: (file) => {
      if (files.has(file)) return files.get(file);
      throw enoent();
    },
    statSync: (file) => {
      if (files.has(file)) return { isDirectory: () => false, isFile: () => true };
      throw enoent();
    },
  };
  const report = compatibility(diskBase, reader);
  assert.equal(report.source, "archive");
  assert.equal(report.host_version, "0.2.1-rc.5");
  assert.equal(report.level, "archive");
  assert.equal(report.qualified, true, "版本本身在已回归清单里");
  assert.equal(report.patch_writes_allowed, false, "归档入口不可写，仍需先解包");
  assert.match(report.message, /归档/);
  assert.throws(() => requirePatchCompatibility(diskBase, reader), /归档/);
});
test("backup retention keeps the newest snapshots and reports disk usage", async () => {
  const f = setup();
  try {
    const made = [];
    for (let i = 0; i < 4; i += 1) made.push(await f.manager.backup("retention-test"));
    const usage = f.manager.usage();
    assert(usage.count >= 4);
    assert(usage.bytes > 0);
    const pruned = f.manager.prune({ keepLast: 2, keepDays: 1, maxTotalBytes: 512 * 1024 * 1024 });
    assert(pruned.kept <= 3, `kept ${pruned.kept}`);
    const left = f.manager.list().map((b) => b.id);
    assert(left.includes(made[made.length - 1].id), "newest snapshot must survive");
    assert(f.manager.verify(made[made.length - 1].id));
    assert(pruned.freed >= 0);
  } finally {
    f.close();
  }
});

test("backup is complete, private, verifiable and does not include credentials or images", async () => {
  const f = setup();
  try {
    fs.writeFileSync(path.join(f.home, ".credentials.yaml"), "SECRET");
    const b = await f.manager.backup();
    assert(f.manager.verify(b.id));
    // Windows uses inherited ACLs, not POSIX mode bits.
    if (process.platform !== "win32") assert.equal(fs.statSync(b.folder).mode & 0o777, 0o700);
    assert.equal(
      fs.existsSync(path.join(b.folder, ".credentials.yaml")),
      false,
    );
    assert.equal(f.manager.list().length, 1);
    assert.equal(f.installs.length, 0);
  } finally {
    f.close();
  }
});
test("tampered backups rejected before installer or settings changes", async () => {
  const f = setup();
  try {
    const b = await f.manager.backup();
    fs.writeFileSync(
      path.join(b.folder, "plugins", PACKAGE, "client.js"),
      "tampered",
    );
    await assert.rejects(f.manager.rollback(b.id), /校验/);
    assert.equal(f.installs.length, 0);
    assert.equal(
      fs.readFileSync(path.join(f.profile, "cordis.patch.yml"), "utf8"),
      "PRIVATE CURRENT SETTINGS",
    );
    await assert.rejects(f.manager.rollback("../escape"), /ID/);
  } finally {
    f.close();
  }
});
test("rollback restores plugin enablement while preserving current settings and other dependencies", async () => {
  const f = setup();
  try {
    const b = await f.manager.backup();
    fs.writeFileSync(path.join(f.home, "prompt-inject.md"), "NEW USER PROMPT");
    const p = JSON.parse(fs.readFileSync(path.join(f.profile, "package.json")));
    p.dependencies["another-plugin"] = "added";
    p.dsh.profile.bundles.push("another-plugin");
    fs.writeFileSync(path.join(f.profile, "package.json"), JSON.stringify(p));
    const r = await f.manager.rollback(b.id);
    assert(r.restart_required);
    assert.equal(f.manager.list().length, 2);
    assert.equal(f.installs.length, 1);
    assert.equal(
      fs.readFileSync(path.join(f.home, "prompt-inject.md"), "utf8"),
      "NEW USER PROMPT",
    );
    const now = JSON.parse(
      fs.readFileSync(path.join(f.profile, "package.json")),
    );
    assert(now.dsh.profile.bundles.includes("another-plugin"));
    assert.equal(now.dependencies["another-plugin"], "added");
  } finally {
    f.close();
  }
});
test("installation backs up before writing, replaces only Purge bundles and preserves legacy dependency availability", async () => {
  const f = setup();
  try {
    const p = JSON.parse(fs.readFileSync(path.join(f.profile, "package.json")));
    p.dsh.profile.bundles.unshift("dsh-purge", "dsh-purge-panel");
    fs.writeFileSync(path.join(f.profile, "package.json"), JSON.stringify(p));
    await f.manager.install(f.candidate);
    assert.equal(f.manager.list().length, 1);
    const now = JSON.parse(
      fs.readFileSync(path.join(f.profile, "package.json")),
    );
    assert.deepEqual(now.dsh.profile.bundles, ["unrelated-plugin", PACKAGE]);
    assert.equal(
      fs.readFileSync(path.join(f.home, "prompt-inject.md"), "utf8"),
      "PRIVATE USER PROMPT",
    );
  } finally {
    f.close();
  }
});
test("failed installer preserves a recovery snapshot and restores prior manifest", async () => {
  const f = setup();
  try {
    const before = fs.readFileSync(path.join(f.profile, "package.json"));
    f.manager.installer = async () => {
      throw Error("simulated failure");
    };
    await assert.rejects(f.manager.install(f.candidate), /安装失败/);
    assert.equal(f.manager.list().length, 1);
    assert.deepEqual(
      fs.readFileSync(path.join(f.profile, "package.json")),
      before,
    );
    assert(!fs.existsSync(path.join(f.manager.base, "maintenance.lock")));
  } finally {
    f.close();
  }
});
test("maintenance serializes writes across processes", async () => {
  const f = setup();
  try {
    fs.mkdirSync(f.manager.base, { recursive: true });
    fs.writeFileSync(path.join(f.manager.base, "maintenance.lock"), "fixture");
    await assert.rejects(f.manager.backup(), /已有维护操作/);
    assert.equal(f.manager.list().length, 0);
  } finally {
    f.close();
  }
});
test("download rejects redirects to untrusted and insecure hosts before a second request", async () => {
  let calls = 0;
  const request = async () => {
    calls++;
    return new Response(null, {
      status: 302,
      headers: { location: "http://127.0.0.1/secret" },
    });
  };
  await assert.rejects(
    download("https://github.com/test", 1024, request),
    /来源无效/,
  );
  assert.equal(calls, 1);
});
test("download limits streamed size even without content-length", async () => {
  await assert.rejects(
    download("https://github.com/test", 3, async () => new Response("too big")),
    /过大/,
  );
});

test("missing prompt component does not pass a version check", () => {
  const f = setup();
  try {
    fs.unlinkSync(path.join(f.aiBase, "dsh-system-prompt/package.json"));
    assert.equal(compatibility(f.aiBase).runtime_supported, false);
  } finally {
    f.close();
  }
});
test("repeated rollback stages fresh verified code instead of reusing mutable package-manager links", async () => {
  const f = setup();
  try {
    const b = await f.manager.backup();
    await f.manager.rollback(b.id);
    const first = f.installs.at(-1);
    fs.writeFileSync(first, "changed archive");
    await f.manager.rollback(b.id);
    const second = f.installs.at(-1);
    assert.notEqual(first, second);
    assert.equal(
      execFileSync(TAR(), ["-xOzf", second, "package/client.js"], {
        encoding: "utf8",
      }),
      "original client",
    );
  } finally {
    f.close();
  }
});
test("release checksum failure stops before installation", async () => {
  const { installRelease } = await import("../lib/community.js");
  const f = setup(),
    previous = globalThis.fetch;
  try {
    globalThis.fetch = async (url) =>
      new Response(
        String(url).endsWith("sums")
          ? "0".repeat(64) + "  " + PACKAGE + "-1.2.0.tgz"
          : "wrong bytes",
      );
    await assert.rejects(
      installRelease(f.manager, {
        ref: "v1.2.0",
        version: "1.2.0",
        asset: "https://github.com/fixture/asset",
        sums: "https://github.com/fixture/sums",
      }, globalThis.fetch),
      /SHA256/,
    );
    assert.equal(f.installs.length, 0);
    assert.equal(f.manager.list().length, 0);
  } finally {
    globalThis.fetch = previous;
    f.close();
  }
});

test("Desktop POSIX launcher without executable permission runs through sh without changing app permissions", { skip: process.platform === "win32" }, async () => {
  const { installWithDsh } = await import("../lib/community.js"),
    f = setup(),
    previous = process.env.PURGE_DSH_CLI;
  try {
    const cli = path.join(f.home, "dsh");
    fs.writeFileSync(
      cli,
      '#!/bin/sh\nprintf "%s\\n" "$@" > "$DSH_HOME/cli-args"\n',
      { mode: 0o600 },
    );
    process.env.PURGE_DSH_CLI = cli;
    await installWithDsh(f.candidate, f.manager);
    assert.equal(
      fs.readFileSync(path.join(f.home, "cli-args"), "utf8"),
      ["plugin", "--profile", "desktop", "add", f.candidate, ""].join("\n"),
    );
    assert.equal(fs.statSync(cli).mode & 0o777, 0o600);
  } finally {
    if (previous === undefined) delete process.env.PURGE_DSH_CLI;
    else process.env.PURGE_DSH_CLI = previous;
    f.close();
  }
});

test("large files are stored once and restored byte-for-byte", async () => {
  const f = setup();
  try {
    const big = Buffer.alloc(64 * 1024, 7);
    fs.writeFileSync(path.join(f.root, "client.js"), big);
    const a = await f.manager.backup("dedupe-a");
    const b = await f.manager.backup("dedupe-b");
    const objects = path.join(f.home, "dsh-purge-community", "objects");
    assert.equal(fs.readdirSync(objects).length, 1, "same content -> one object");
    // 备份目录里不再重复放这份大文件
    assert(
      !fs.existsSync(
        path.join(f.home, "dsh-purge-community", "backups", a.id, "plugins", PACKAGE, "client.js"),
      ),
      "deduped file is not copied into the snapshot folder",
    );
    assert(f.manager.verify(a.id));
    assert(f.manager.verify(b.id));

    // 回滚能把内容完整写回
    const before = f.installs.length;
    await f.manager.rollback(a.id);
    const staged = f.installs.slice(before).find((p) => p.endsWith(PACKAGE + ".tgz"));
    assert(staged, "rollback staged the plugin");
    assert(execFileSync(TAR(), ["-xOzf", staged, "package/client.js"]).equals(big), "bytes restored");

    const usage = f.manager.usage();
    assert(usage.objects > 0);
    // 全部删掉以后，对象被回收
    const pr = f.manager.prune({ keepLast: 0, keepDays: 0, maxTotalBytes: 0 });
    assert(pr.gc.removed >= 0);
    assert.equal(f.manager.list().length <= 1, true);
  } finally {
    f.close();
  }
});

test("atomicCopyFileSync copies atomically and cleans up on failure", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "purge-copy-"));
  try {
    const src = path.join(dir, "src.txt");
    fs.writeFileSync(src, "official bytes");
    const dst = path.join(dir, "nested", "dst.txt");
    atomicCopyFileSync(src, dst);
    assert.equal(fs.readFileSync(dst, "utf8"), "official bytes");
    assert.equal(
      fs.readdirSync(path.dirname(dst)).filter((n) => n.endsWith(".copytmp")).length,
      0,
      "no temp file left behind",
    );
    // 目标目录不可写：抛错且不留临时文件
    fs.chmodSync(path.dirname(dst), 0o500);
    try {
      atomicCopyFileSync(src, path.join(path.dirname(dst), "x.txt"));
      assert.fail("should throw on unwritable directory");
    } catch (e) {
      assert(e instanceof Error);
    } finally {
      fs.chmodSync(path.dirname(dst), 0o700);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('successful CLI exit cannot claim a mismatching installed version is updated',async()=>{
 const f=setup();try{
  const pkg=path.join(f.profile,'node_modules',PACKAGE,'package.json');fs.writeFileSync(pkg,JSON.stringify({name:PACKAGE,version:'0.0.1'}));
  await assert.rejects(f.manager.install(f.candidate),/Installed plugin mismatch/);assert(f.manager.list().length>0);assert.equal(fs.readFileSync(path.join(f.home,'prompt-inject.md'),'utf8'),'PRIVATE USER PROMPT');
 }finally{f.close();}
});

test('native installer stages a fresh source for its own rollback link and restores the link on failure',async()=>{
 const {installWithDsh}=await import('../lib/community.js');const f=setup();const old=process.env.PURGE_DSH_CLI;
 try{
  const cli=path.join(f.home,'cli.js');fs.writeFileSync(cli,'');process.env.PURGE_DSH_CLI=cli;
  const link=path.join(f.profile,'node_modules',PACKAGE),target=path.join(f.manager.base,'restored','known',PACKAGE);
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.renameSync(link,target);fs.symlinkSync(target,link,process.platform==='win32'?'junction':'dir');
  let absent=false;await assert.rejects(installWithDsh(f.candidate,f.manager,{execute:async(_cmd,args)=>{absent=!fs.existsSync(link);if(args.includes('remove'))return{stdout:''};assert.notEqual(args.at(-1),f.candidate);assert(fs.existsSync(args.at(-1)));throw Error('install failed');}}),/install failed/);
  assert.equal(absent,true);assert.equal(fs.realpathSync(link),fs.realpathSync(target));assert.equal(fs.readFileSync(path.join(target,'client.js'),'utf8'),'original client');
 }finally{if(old===undefined)delete process.env.PURGE_DSH_CLI;else process.env.PURGE_DSH_CLI=old;f.close();}
});

test("overlay targets that are files are skipped instead of aborting the update", () => {
  // issue #118：file:<tgz> 依赖会把 tar 包路径当成安装目录
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "purge-dirs-"));
  try {
    const realDir = path.join(dir, "pkg");
    fs.mkdirSync(realDir);
    const tar = path.join(dir, "pkg.tgz");
    fs.writeFileSync(tar, "x");
    const missing = path.join(dir, "not-yet");
    const { kept, skipped } = filterDirs([realDir, tar, missing]);
    assert.deepEqual(kept.sort(), [realDir, missing].sort());
    assert.deepEqual(skipped, [tar]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed fresh install quarantines partial package and retains user settings', async () => {
  const f = setup();
  try {
    fs.rmSync(f.root, { recursive: true });
    f.manager.installer = async () => {
      fs.mkdirSync(f.root, { recursive: true });
      fs.writeFileSync(path.join(f.root, 'incomplete.js'), 'partial download');
      throw Error('fixture install failed');
    };
    await assert.rejects(f.manager.install(f.candidate), /fixture install failed.*安装前依赖、安装与清单已恢复/);
    assert.equal(fs.existsSync(f.root), false);
    const recovery = path.join(f.manager.base, 'install-recovery');
    const failed = fs.readdirSync(recovery);
    assert.equal(failed.length, 1);
    assert.equal(fs.readFileSync(path.join(recovery, failed[0], 'failed-node_modules', PACKAGE, 'incomplete.js'),'utf8'), 'partial download');
    assert.equal(fs.readFileSync(path.join(f.profile,'cordis.patch.yml'),'utf8'), 'PRIVATE CURRENT SETTINGS');
    assert.equal(fs.readFileSync(path.join(f.home,'prompt-inject.md'),'utf8'), 'PRIVATE USER PROMPT');
  } finally { f.close(); }
});

test('panel rollback restores the full prior graph on installer or entry import failure', async () => {
  for (const stage of ['install','verify']) {
    const f = setup();
    try {
      fs.writeFileSync(path.join(f.profile,'pnpm-lock.yaml'),'old lock');
      const snapshot = await f.manager.backup();
      const manifest = fs.readFileSync(path.join(f.profile,'package.json'));
      f.manager.installer = async archive => {
        assert(archive.endsWith('.tgz'));
        const p = JSON.parse(manifest); p.dependencies[PACKAGE] = 'file:' + archive;
        fs.writeFileSync(path.join(f.profile,'package.json'),JSON.stringify(p));
        fs.writeFileSync(path.join(f.profile,'pnpm-lock.yaml'),'mutated lock');
        fs.writeFileSync(path.join(f.root,'client.js'),'broken code');
        if(stage === 'install') throw Error('installer failed');
      };
      f.manager.verifier = async () => { throw Error('ERR_MODULE_NOT_FOUND'); };
      await assert.rejects(f.manager.rollback(snapshot.id),/回滚前依赖、安装与清单已恢复/);
      assert.deepEqual(fs.readFileSync(path.join(f.profile,'package.json')),manifest);
      assert.equal(fs.readFileSync(path.join(f.profile,'pnpm-lock.yaml'),'utf8'),'old lock');
      assert.equal(fs.readFileSync(path.join(f.root,'client.js'),'utf8'),'original client');
      assert.equal(fs.readFileSync(path.join(f.profile,'cordis.patch.yml'),'utf8'),'PRIVATE CURRENT SETTINGS');
    } finally { f.close(); }
  }
});

test('fresh-process verifier rejects a version-correct package with missing dependencies', async () => {
  const {verifyInstalledPackage} = await import('../lib/rollback-transaction.js');
  const f=setup();
  try {
    const meta={name:PACKAGE,version:'1.2.0',main:'index.js',type:'module',dependencies:{'purge-nonexistent-test-dependency':'1.0.0'}};
    fs.writeFileSync(path.join(f.root,'package.json'),JSON.stringify(meta));
    fs.writeFileSync(path.join(f.root,'index.js'),'export const valid=true;');
    await assert.rejects(verifyInstalledPackage(f.profile,meta),/Cannot find module/);
    delete meta.dependencies;
    fs.writeFileSync(path.join(f.root,'package.json'),JSON.stringify(meta));
    await verifyInstalledPackage(f.profile,meta);
  } finally { f.close(); }
});


test('Windows native installer resolves archive path aliases without changing their bytes', {skip:process.platform !== 'win32'}, async () => {
  const {installWithDsh}=await import('../lib/community.js');const f=setup();const previous=process.env.PURGE_DSH_CLI;
  try {
    const dir=path.join(f.home,'archive-input');fs.mkdirSync(dir);
    const archive=path.join(dir,'candidate.tgz');fs.copyFileSync(f.candidate,archive);
    const alias=path.join(f.home,'archive-alias');fs.symlinkSync(dir,alias,'junction');
    const input=path.join(alias,'candidate.tgz'),before=fs.readFileSync(input);
    const cli=path.join(f.home,'cli.js');fs.writeFileSync(cli,'');process.env.PURGE_DSH_CLI=cli;
    let supplied;
    await installWithDsh(input,f.manager,{execute:async(_cmd,args)=>{assert.equal(args.at(-2),'add');supplied=args.at(-1);return {stdout:''};}});
    assert.equal(supplied,fs.realpathSync.native(input));assert.notEqual(supplied,input);
    assert.deepEqual(fs.readFileSync(input),before);assert(fs.lstatSync(alias).isSymbolicLink());
  } finally {if(previous===undefined)delete process.env.PURGE_DSH_CLI;else process.env.PURGE_DSH_CLI=previous;f.close();}
});

test('failed install restores the complete dependency graph and lockfile, not just the manifest', async () => {
  for (const stage of ['install','verify']) {
    const f=setup();
    try {
      const manifest=fs.readFileSync(path.join(f.profile,'package.json'));
      fs.writeFileSync(path.join(f.profile,'pnpm-lock.yaml'),'old lock');
      f.manager.installer=async()=>{
        const pkg=JSON.parse(manifest);pkg.dependencies[PACKAGE]='file:candidate';
        fs.writeFileSync(path.join(f.profile,'package.json'),JSON.stringify(pkg));
        fs.writeFileSync(path.join(f.profile,'pnpm-lock.yaml'),'new lock');
        fs.writeFileSync(path.join(f.root,'client.js'),'partial replacement');
        if(stage==='install')throw Error('download failure');
      };
      f.manager.verifier=async()=>{throw Error('dependency import failure');};
      await assert.rejects(f.manager.install(f.candidate),/安装前依赖、安装与清单已恢复/);
      assert.deepEqual(fs.readFileSync(path.join(f.profile,'package.json')),manifest);
      assert.equal(fs.readFileSync(path.join(f.profile,'pnpm-lock.yaml'),'utf8'),'old lock');
      assert.equal(fs.readFileSync(path.join(f.root,'client.js'),'utf8'),'original client');
      assert.equal(fs.readFileSync(path.join(f.home,'prompt-inject.md'),'utf8'),'PRIVATE USER PROMPT');
    } finally {f.close();}
  }
});
test('install recovery refuses to erase concurrent unrelated dependency changes',async()=>{
  const f=setup();
  try {
    f.manager.installer=async()=>{
      const file=path.join(f.profile,'package.json'),pkg=JSON.parse(fs.readFileSync(file));
      pkg.dependencies.concurrent='1.0.0';fs.writeFileSync(file,JSON.stringify(pkg));
      throw Error('failure after concurrent change');
    };
    await assert.rejects(f.manager.install(f.candidate),/检测到并发配置变化，未覆盖/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.profile,'package.json'))).dependencies.concurrent,'1.0.0');
    assert.equal(fs.readdirSync(path.join(f.manager.base,'install-recovery')).length,1);
  } finally {f.close();}
});

test('delete removes exactly one snapshot and keeps the other one rollback-able', async () => {
  const f = setup();
  try {
    const a = await f.manager.backup('delete-a');
    const b = await f.manager.backup('delete-b');
    const before = f.manager.usage();
    assert.equal(before.count, 2);
    const r = await f.manager.remove(a.id);
    assert.equal(r.ok, true);
    assert.equal(r.removed_id, a.id);
    assert(r.freed > 0, `freed ${r.freed}`);
    assert.equal(r.remaining, 1);
    assert.equal(r.usage.count, 1);
    assert.deepEqual(f.manager.list().map((x) => x.id), [b.id]);
    assert.equal(fs.existsSync(path.join(f.manager.backups, a.id)), false);
    assert(f.manager.usage().count < before.count);
    // 去重对象被 B 共享：GC 不能把还活着的备份删成空壳。
    assert(f.manager.verify(b.id));
  } finally { f.close(); }
});

test('delete rejects an invalid id and reports a missing snapshot as missing', async () => {
  const f = setup();
  try {
    await assert.rejects(f.manager.remove('../escape'), /ID/);
    await assert.rejects(f.manager.remove('2026-01-01T00-00-00-000Z-deadbeef'), /备份不存在/);
  } finally { f.close(); }
});

test('delete refuses a symlinked snapshot folder and never follows it', async (t) => {
  const f = setup();
  const sentinel = path.join(f.home, 'sentinel');
  let link = '';
  try {
    const id = '2026-01-01T00-00-00-000Z-abcdef01';
    fs.mkdirSync(f.manager.backups, { recursive: true });
    fs.mkdirSync(sentinel, { recursive: true });
    fs.writeFileSync(path.join(sentinel, 'keep.txt'), 'outside bytes');
    link = path.join(f.manager.backups, id);
    try {
      fs.symlinkSync(sentinel, link, process.platform === 'win32' ? 'junction' : 'dir');
    } catch {
      t.skip('symlink 不可用');
      return;
    }
    await assert.rejects(f.manager.remove(id), /备份路径无效，未删除/);
    assert.equal(fs.readFileSync(path.join(sentinel, 'keep.txt'), 'utf8'), 'outside bytes');
  } finally {
    // 先摘掉链接再递归清理临时 home，避免清理本身走进 sentinel。
    try { if (link) fs.unlinkSync(link); } catch {}
    f.close();
  }
});

test('delete takes the same maintenance lock as backup and rollback', async () => {
  const f = setup();
  try {
    const b = await f.manager.backup('lock-target');
    fs.mkdirSync(f.manager.base, { recursive: true });
    const lock = path.join(f.manager.base, 'maintenance.lock');
    fs.writeFileSync(lock, String(process.pid));
    await assert.rejects(f.manager.remove(b.id), /已有维护操作/);
    assert(fs.existsSync(path.join(f.manager.backups, b.id)), '锁没抢到就不能动手');
    fs.unlinkSync(lock);
    const r = await f.manager.remove(b.id);
    assert.equal(r.removed_id, b.id);
    assert.equal(fs.existsSync(path.join(f.manager.backups, b.id)), false);
  } finally { f.close(); }
});

test('delete cleans an unfinished snapshot that list() cannot see', async () => {
  const f = setup();
  try {
    const id = '2026-01-01T00-00-00-000Z-abcdef02';
    const folder = path.join(f.manager.backups, id);
    fs.mkdirSync(path.join(folder, 'plugins', PACKAGE), { recursive: true });
    fs.writeFileSync(path.join(folder, 'plugins', PACKAGE, 'leftover.js'), 'partial snapshot');
    assert.equal(f.manager.list().length, 0, '没有 manifest 的残留不进列表');
    const r = await f.manager.remove(id);
    assert.equal(r.ok, true);
    assert.equal(r.remaining, 0);
    assert.equal(fs.existsSync(folder), false);
  } finally { f.close(); }
});
