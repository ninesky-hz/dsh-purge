// 插件管理详情页的更新入口：只对自己的 bundle 出现，并复用 check / update 接口。
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const vm = require("node:vm"),
  path = require("node:path");
const React = require("react"),
  { create, act } = require("react-test-renderer");
const { buildSync } = require("esbuild");

const bundle = buildSync({
  entryPoints: [path.join(__dirname, "../src/components/plugin-update.js")],
  bundle: true,
  write: false,
  format: "cjs",
  platform: "browser",
  external: ["react", "react-dom"],
}).outputFiles[0].text;

const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });

function harness(transport, { confirm = () => true } = {}) {
  const calls = [],
    context = {
      module: { exports: {} },
      exports: {},
      require,
      console,
      URL,
      AbortController,
      setTimeout,
      clearTimeout,
      window: { location: { origin: "http://test" }, confirm },
      fetch: async (url, init = {}) => {
        const call = {
          url: String(url),
          method: init.method || "GET",
          body: init.body ? JSON.parse(init.body) : null,
        };
        calls.push(call);
        return transport(call);
      },
    };
  context.exports = context.module.exports;
  vm.runInNewContext(bundle, context);
  return { mod: context.module.exports, calls };
}

const bundleSubject = (name, version = "1.7.21") => ({
  subject: {
    kind: "bundle",
    pkg: { name, version, installed: true, availability: "available", enabled: true, rows: [] },
  },
});

const text = (tree) => JSON.stringify(tree.toJSON());
const button = (tree, pattern) =>
  tree.root
    .findAllByType("button")
    .find((b) => pattern.test(b.children.join("")));
const flush = () => new Promise((resolve) => setImmediate(resolve));

async function mount(h, name, props) {
  let tree;
  await act(async () => {
    tree = create(React.createElement(h.mod[name], props || {}));
  });
  return tree;
}

test("only this plugin's bundle gets the entry", async () => {
  const h = harness(async () => reply({ ok: true }));
  const other = await mount(h, "PluginUpdateActions", bundleSubject("some-other-plugin"));
  assert.equal(other.toJSON(), null);
  const ours = await mount(h, "PluginUpdateActions", bundleSubject("dsh-purge-community"));
  assert.match(text(ours), /检查更新/);
  assert.equal(h.calls.length, 0, "渲染时不发请求");
});

test("check then install reuses /dsh-purge/community", async () => {
  const h = harness(
    async (call) =>
      call.body.op === "check"
        ? reply({
            ok: true,
            hasUpdate: true,
            remoteVersion: "1.7.22",
            localVersion: "1.7.21",
            updateTarget: "v1.7.22",
            versions: [
              { ref: "v1.7.22", version: "1.7.22", current: false },
              { ref: "v1.7.21", version: "1.7.21", current: true },
            ],
          })
        : reply({ ok: true, applied: true, pendingVersion: "1.7.22" }),
  );
  const tree = await mount(h, "PluginUpdateActions", bundleSubject("dsh-purge-community"));

  await act(async () => {
    button(tree, /检查更新|pluginsUpdate\.check/).props.onClick();
    await flush();
  });
  assert.equal(h.calls[0].method, "POST");
  assert.equal(h.calls[0].body.op, "check");
  assert.match(text(tree), /发现新版本/);
  const install = button(tree, /更新到/);
  assert.ok(install, "发现新版本后出现更新按钮");

  await act(async () => {
    install.props.onClick();
    await flush();
  });
  assert.equal(h.calls[1].body.op, "update");
  assert.equal(h.calls[1].body.ref, "v1.7.22");
  assert.match(text(tree), /完整退出 DSH/);
});

test("already latest says so and offers no install", async () => {
  const h = harness(async () =>
    reply({ ok: true, hasUpdate: false, remoteVersion: "1.7.21", localVersion: "1.7.21", versions: [] }),
  );
  const tree = await mount(h, "PluginUpdateActions", bundleSubject("dsh-purge-community"));
  await act(async () => {
    button(tree, /检查更新|pluginsUpdate\.check/).props.onClick();
    await flush();
  });
  assert.match(text(tree), /已是最新/);
  assert.equal(button(tree, /更新到/), undefined);
});

test("backend refusal surfaces the error", async () => {
  const h = harness(async () => reply({ ok: false, error: "网络超时" }));
  const tree = await mount(h, "PluginUpdateActions", bundleSubject("dsh-purge-community"));
  await act(async () => {
    button(tree, /检查更新|pluginsUpdate\.check/).props.onClick();
    await flush();
  });
  assert.match(text(tree), /更新失败/);
  assert.match(text(tree), /网络超时/);
});

test("badge follows the saved update status", async () => {
  const h = harness(async () =>
    reply({ ok: true, update_status: { hasUpdate: true, availableVersion: "1.7.22" } }),
  );
  const tree = await mount(h, "PluginUpdateBadge", bundleSubject("dsh-purge-community"));
  await act(async () => {
    await flush();
  });
  assert.match(text(tree), /新版/);
  assert.match(text(tree), /1\.7\.22/);
});
