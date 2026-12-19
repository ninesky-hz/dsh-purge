// 宿主「插件管理」详情页里的更新入口（plugins.detail.actions / .badge）。
// 后端仍是 /dsh-purge/community 的 check / update，与维护页同一套逻辑，
// 因此不会出现"面板里能更新、插件管理里不能更新"两套状态。
import { h, useState, useEffect, useRef } from "../shared/react.js";
import { useT, zh } from "../shared/locale.js";
import { apiJson } from "../api/client.js";
import { Btn } from "./primitives.js";

/** 本插件可能出现的包名（社区版 / 原版面板）。 */
const OWN_PACKAGES = new Set([
  "dsh-purge-community",
  "dsh-purge",
  "dsh-purge-panel",
]);

/** 只有本插件自己的 bundle 详情页才显示这些入口。 */
function ownPackage(subject) {
  if (!subject || subject.kind !== "bundle" || !subject.pkg) return null;
  const name = String(subject.pkg.name || "");
  return OWN_PACKAGES.has(name) ? subject.pkg : null;
}

/* 详情页每次渲染都会问一次状态：60 秒缓存，避免打开/切换详情时刷接口。 */
const STATUS_TTL = 60_000;
let statusState = { at: 0, value: null, pending: null };

function loadStatus() {
  const now = Date.now();
  if (statusState.value && now - statusState.at < STATUS_TTL)
    return Promise.resolve(statusState.value);
  if (statusState.pending) return statusState.pending;
  statusState.pending = apiJson("/dsh-purge/community")
    .then((data) => {
      statusState = { at: Date.now(), value: data, pending: null };
      return data;
    })
    .catch(() => {
      statusState.pending = null;
      return null;
    });
  return statusState.pending;
}

/** 更新成功后强制下一次读状态（磁盘版本已变）。 */
function invalidateStatus() {
  statusState = { at: 0, value: null, pending: null };
}

function format(tr, key, vars) {
  // 面板装配前（或单测里）t 可能还没绑定，退回内置中文词条而不是裸 key。
  let text = tr(key);
  if (text === key && typeof zh[key] === "string") text = zh[key];
  for (const name of Object.keys(vars || {})) {
    text = text.split("{" + name + "}").join(String(vars[name]));
  }
  return text;
}

function targetRef(result) {
  const list = Array.isArray(result?.versions) ? result.versions : [];
  const hit = list.find(
    (item) =>
      item && item.version === result.remoteVersion && !item.current && item.ref,
  );
  return (hit && hit.ref) || result?.updateTarget || "";
}

/** 标题右侧的小标：自动检查已经发现新版本时提示，点击检查后由 actions 接管。 */
export function PluginUpdateBadge({ subject }) {
  const tr = useT();
  const pkg = ownPackage(subject);
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (!pkg) return undefined;
    let alive = true;
    loadStatus().then((data) => {
      if (alive) setStatus(data);
    });
    return () => {
      alive = false;
    };
  }, [pkg ? pkg.name : ""]);
  if (!pkg) return null;
  const update = status && status.update_status;
  if (!update || !update.hasUpdate || !update.availableVersion) return null;
  return h(
    "span",
    { className: "dshpp-embed dshpp-pill is-wait dshpp-plugins-badge" },
    format(tr, "pluginsUpdate.badge", { version: update.availableVersion }),
  );
}

/** 「检查更新 / 更新到 X」：复用维护页的 check / update 接口。 */
export function PluginUpdateActions({ subject }) {
  const tr = useT();
  const pkg = ownPackage(subject);
  const [stage, setStage] = useState("idle");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const running = useRef(false);

  async function check() {
    if (running.current) return;
    running.current = true;
    setStage("checking");
    setError("");
    setNotice("");
    try {
      const data = await apiJson("/dsh-purge/community", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ op: "check" }),
      });
      if (!data || data.ok === false)
        throw new Error((data && data.error) || "unknown");
      setResult(data);
      setStage("checked");
      setNotice(
        data.hasUpdate
          ? format(tr, "pluginsUpdate.found", {
              version: data.remoteVersion || "?",
            })
          : format(tr, "pluginsUpdate.latest", {
              version: data.localVersion || (pkg && pkg.version) || "?",
            }),
      );
      invalidateStatus();
    } catch (e) {
      setStage("error");
      setError(String((e && e.message) || e || "unknown"));
    } finally {
      running.current = false;
    }
  }

  async function install() {
    if (running.current) return;
    const version = (result && result.remoteVersion) || "?";
    if (
      typeof window !== "undefined" &&
      !window.confirm(format(tr, "pluginsUpdate.confirm", { version }))
    )
      return;
    running.current = true;
    setStage("installing");
    setError("");
    try {
      const data = await apiJson("/dsh-purge/community", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ op: "update", ref: targetRef(result) }),
      });
      if (!data || data.ok === false || data.applied === false)
        throw new Error((data && data.error) || "unknown");
      invalidateStatus();
      setStage("done");
      setNotice(
        format(tr, "pluginsUpdate.installed", {
          version:
            data.pendingVersion || (result && result.remoteVersion) || "?",
        }),
      );
    } catch (e) {
      setStage("error");
      setError(String((e && e.message) || e || "unknown"));
    } finally {
      running.current = false;
    }
  }

  if (!pkg) return null;
  const busy = stage === "checking" || stage === "installing";
  const available = result && result.hasUpdate;
  return h(
    "span",
    { className: "dshpp-embed dshpp-plugins-update" },
    h(
      Btn,
      { tiny: true, quiet: true, disabled: busy, onClick: check },
      stage === "checking" ? format(tr, "pluginsUpdate.checking") : format(tr, "pluginsUpdate.check"),
    ),
    available
      ? h(
          Btn,
          {
            tiny: true,
            disabled: busy,
            onClick: install,
          },
          stage === "installing"
            ? format(tr, "pluginsUpdate.installing")
            : format(tr, "pluginsUpdate.install", {
                version: result.remoteVersion || "?",
              }),
        )
      : null,
    notice ? h("span", { className: "dshpp-notice is-ok" }, notice) : null,
    error
      ? h(
          "span",
          { className: "dshpp-notice is-bad", role: "alert" },
          format(tr, "pluginsUpdate.fail", { error }),
        )
      : null,
  );
}
