<div align="center">

# Purge Community

**让 AI 更专注地辅助你的学习与动手实验。**

给 DeepSeek Harness 的自托管控件（俗称「破甲」插件）· 82 条宿主补丁 · 26 层状态自检 · 左侧栏整页设置

[![Release](https://img.shields.io/badge/release-1.7.25-blue)](https://gitee.com/n-sky/dsh-purge/releases)

当前版本 **1.7.25** · 适配 **DSH Desktop 0.4.0-rc.2**（0.4.0-rc.1 / 0.3.0-rc.5 / 0.2.2-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.2 / 0.2.1-rc.5 同样通过） · [English](docs/README.en.md)

1.7.25 适配 DSH Desktop 0.4.0-rc.2：这是 rc.1 之后的增量修订版，没有新增宿主补丁锚点或运行时协议变化，本插件 82 条补丁逐条对照原始 rc.2 解包树 **0 漂移**；隔离副本带 `DSH_SURFACE=desktop` 真打两遍，首轮 applied 63 / already 9 / skipped 3 / missing_file 7，二轮已应用项全部 `already`，53 个改动文件（43 个 `.js`）`node --check` 全过。rc.2 把 POSIX 上新文本文件的默认权限从 `0600` 调成请求 `0644`（受 umask 限制，替换保留原权限位，`writeBytes` 新文件仍为 `0600`）；本插件不调用宿主 `ctx.fs.writeText`，自有原子写入保留已有文件权限位，无需新增补丁。rc.2 同步修正了 Windows/macOS 标题栏与两侧栏的留白、圆角、分栏收起动画，以及已完成回合被后续隐藏事件误禁用「分支」按钮的问题；均未触碰本插件目标，面板继续走宿主公开 slot。`0.4.0-rc.2` 已进白名单。装完仍要「应用」+ 完整退出重开。[发行说明](docs/releases/1.7.25.md)

1.7.24 适配 DSH Desktop 0.4.0-rc.1：宿主把模型请求的恢复点从 `agent/request-error` 搬到 waterfall `agent/request-finish`，本插件的自动重试同时挂新事件（官方 `dsh-llm-retry` 已决定重试时原样放行、不重复计费）；0.4.0 移除 workflow / Ralph 工具后，`unrestricted` 与红队预设模板不再声明这些行，用户旧副本由自愈逻辑就地摘掉死行而不整份覆盖；`#60` 补齐了上游新写的沙箱提权说明（程序级审批文案 + PTC 嵌套工具提示）。隔离副本上带 `DSH_SURFACE=desktop` 真打两遍：首轮 applied 63 / already 9 / skipped 3 / missing_file 7，二轮已应用项全部 `already`；桌面壳 `#82/#83/#84/#91` 与换包 `#45/#46` 全部落地，53 个改动文件（43 个 `.js`，含 `lib/main.js` 与 `dsh-desktop-host`）`node --check` 全过；`drifted 0 / optionalDrift 0 / missing 0`。7 条 `missing_file` 是隔离 home 未装的第三方插件目标（#28/#30/#31/#64/#65/#71）与隔离 home 无用户预设的 #76，3 条 `skipped` 是 #56/#77/#80，均非漂移。`0.4.0-rc.1` 已进白名单。装完仍要「应用」+ 完整退出重开。[发行说明](docs/releases/1.7.24.md)

1.7.23 把 DSH Desktop 0.3.0-rc.5 收进已验证宿主：官方 Windows 安装包（312,752,944 B，sha512 与 nightly feed 一致）→ 解出 `resources/app.asar`（245,020,499 B）→ `extractAsar` 到 `resources/app`。82 条补丁逐条核对 **drifted 0 / optionalDrift 0 / missing 0**；带 `DSH_SURFACE=desktop` 真打两遍：首轮桌面壳 4 条 `#82/#83/#84/#91` 全部落地、二次全 `already`，50 个改动文件（40 个 `.js`）`node --check` 全过；`0.3.0-rc.5` 已进白名单。`0.3.0-rc.4` 仍只在 npm 包层验过。装完仍要「应用」+ 完整退出重开。[发行说明](docs/releases/1.7.23.md)

1.7.22 适配 DSH 0.3.0-rc.4 的 `@deepseek-ai` 包层：在官方 npm 包（不是桌面 exe）上逐条核对 82 条补丁，并补了 9 条新变体（`#13` 沙箱提权梯子、`#14` 无通道放行、`#40` 保留 purge 段落、`#55` 去掉 in-history 系统提示更新、`#72` 保活 messages 里的 system 字段、`#60/#62` 审批入口搬进 `dsh-tool-registry-ptc` 与 `dsh-tools` 编译 chunk、`#87/#88` 把悬挂提示注入 `dsh-system-prompt` 的 `renderedSections`），没有新增或删除补丁。补丁副本上跑了两遍：首轮 60 applied / 8 already、二次全 `already`，`drifted 0 / optionalDrift 0`，全部改动 JS 通过 `node --check`。**桌面壳层（#82/#83/#84/#91）未在 rc.4 实测**，所以 `0.3.0-rc.4` 暂不加入已验宿主白名单，README 的「适配 DSH Desktop」仍写 0.2.2-rc.5。装完仍要「应用」+ 完整退出重开。[发行说明](docs/releases/1.7.22.md)

1.7.21 适配 DSH Desktop 0.2.2-rc.5（nightly）：GitHub 上那个 tag 只带源码包，二进制在官方更新源（`deepseek-harness-0.2.2-rc.5-win-x64.exe`），所以判定走官方安装包 → `app.asar` → 解包 → 真打两遍。82 条锚点**一条没漂**（`drifted 0 / optionalDrift 0 / missing 0`），可应用 72 条落地、二次应用全 `already`、53 个改动 JS `node --check` 全绿。与 rc.2 相比目标文件只变了 6 个，且改动全落在锚点之外：`dsh-llm-deepseek` 新增 `CONTENT_REFUSED` 拒答停止原因、`dsh-tool-web` 的 `runSearchQueries` 多一个 `llmProvider` 参数、`dsh-repeat-tool-reminder` 跟着多一个错误码、`dsh-base` 两个配置与 `dsh-client-ui-conversation` 前端 bundle —— 因此不需要任何新变体。`0.2.2-rc.5` 已进白名单，并新增一条守卫用例：白名单里每个版本都必须在 AGENTS.md §9 露面、且真的被判成 `qualified`。装完仍要「应用」+ 完整退出重开。[发行说明](docs/releases/1.7.21.md)

1.7.20 只改计数口径：本机这版宿主上没有可改目标的补丁不再进分母，面板上的「4 条对不上锚点」变成「不适用 10」。这 4 条是 #56 / #77（0.2.2-rc.x 把回退可见性整体搬到 `dsh-session`，`dsh-client-ui-conversation/lib/client.js` 里连 `rewind` 字样都没有）、#80（撤销型补丁，要删的 `[dsh-purge] minimal fs/web tool parity` 两行早就被更早的版本清掉了）、#76（`unrestricted/agent.cordis.yml` 里的官方身份句早已剥掉）——本机确实无事可做，但**不是漂移**：`diagnose` 的 `drifted` 是空数组，真漂移会落 `pattern_not_found`。新增 `lib/core.js` 的 `patchSettledHere()` 与 `tallyPatchState()`：`not_needed`、`skipped && settleWhenAbsent`、可选补丁的 `missing_file` 一律归「不适用」，单独记进 `patches_settled` / `patch_settled`，既不进 `patches_total` 也不进 `patches_skipped`；`gatherState` 顺带接上 `refineStatusWithPresetDiagnostic()`，让 #76 在预设正文已干净时判 `not_needed`（此前这条判定只接在 selfcheck，面板一直看到 `skipped`）。面板侧 `patch-count.js` 用 `patch_settled` 过滤明细行与计数，`notApplied` 自然归零，「不适用」图例和 hero 提示会说明其中几条是本机无目标。本机实测 0.2.2-rc.3：`72/76 + 4 条对不上` → `72/72 + 不适用 10`（settled 4 = #56/#76/#77/#80），明细 `63/63`。补丁一条没删。回归新增 `test/settled-count.test.mjs`。[发行说明](docs/releases/1.7.20.md)

1.7.18 复核 DSH Desktop 0.2.2-rc.3：这一版改的是两处与补丁目标无关的东西——Windows 桌面版「应用内更新失败、无法自动重开」的修复落在安装器 `restart-status.h`（`CreateProcessW` 的第 8 参不再是 `nullptr`，把 rundll32 状态窗口的工作目录钉到 System32，避免它锁住安装目录导致 rename 失败），以及新增实验性 `deepseek-chat-import` 包。逐字节比对 npm 上 45 个 rc.3 包：与 rc.2 的差异只有 45 个 `package.json` 版本串和 `dsh-api-session-controller/lib/typert.host.js` 里一处声明表新增，后者不是任何补丁的目标；源码级 `apps/desktop/src` 与 `apps/desktop-host/src` 零 diff，`tsconfig` 改动只是为新包加别名与项目引用。rc.3 上重跑诊断仍是 **drifted 0 / optionalDrift 0**，副本实打 pass1 `applied 59 / already 8 / missing_file 6 / na 6 / skipped 3`、40 个改动 `.js` 全部 `node --check` 通过、pass2 全 `already`。本版只把 `0.2.2-rc.3` 加进已验证宿主清单，补丁表一条未改。顺带修掉 `test/community.test.mjs` 的两处夹具问题（生产代码未动）：`setup()` 改用与生产代码同款的 `System32	ar.exe`——Windows 上 PATH 里的 GNU tar 会把 `C:` 当成远端主机，34 条用例有 27 条在 `setup()` 就崩，rc.3 那条白名单用例根本跑不到；夹具的 `repository.url` 改为跟随本清单（默认源迁到 Gitee 之后，写死旧地址会让 6 条用例误报「安装包身份与发行版本不一致」）。改完全量 `npm test` 461 条：pass 436 / fail 3 / skip 22，剩下的 3 条在 pristine HEAD 上同样失败（2 条 update-download 断言写死 GitHub 默认源、1 条真实 CONNECT 隧道）。[发行说明](docs/releases/1.7.18.md) · [1.7.17 记录](docs/releases/1.7.17.md)。

1.7.17 对齐 DSH Desktop 0.2.2-rc.2：上游把沙箱升级的拒绝路径换成 `SandboxEscalationError` + 错误码（`SANDBOX_ESCALATION_INVALID_ARGUMENT` / `_UNAVAILABLE` / `_REJECTED` / `_CANCELLED`），把工具审批询问整体搬进 `dsh-tools/lib/pipeline.js` 的 `serviceAsk()` 并改用 `approvalDenial(reason, CODE)`，还让 Inspector 自己扣掉状态帧的 record 包装预留 —— 于是 #13 / #35 / #62 / #92 的锚点全部失效。本版给四条补上新变体（放行边界一字未改：只放行「没有审批通道」，用户点了拒绝仍然拒绝），rc.2 上重新打出 **drifted 0 / optionalDrift 0**，副本实打 59 条落地、52 个改动 `.js` 全部 `node --check` 通过、二次应用全 `already`。顺带修掉 #30 与 #65 互相复写导致「每点一次应用都 changed」的不收敛，以及 Inspector 快照在半锚点命中时被 `patchDrift` 吞掉的漏报。预设侧 `modelSelectionSettings` 在 rc.2 已改名 `modelSelection`、`backgroundMode` 被移除，两份预设改为双写并删掉失效键。[发行说明](docs/releases/1.7.17.md) · [1.7.16 记录](docs/releases/1.7.16.md)。

1.7.15 让面板能指出「磁盘上已经是新版，当前进程还在跑旧代码」：把插件副本从旧版手工覆盖成新版后，运行中的 DSH 不会热加载，面板里自然看不到新按钮、新文案——而旧代码又不可能自报「我旧了」。现在 `/dsh-purge/status` 与 `/dsh-purge/community` 同时上报两个事实：`disk_version`（每次重读 `package.json`）与 `running_version`（模块求值时捕获一次，等于 `plugin_version`）。两者不一致时，「维护 → 本机备份」上方出现一条通知，写明磁盘上是哪版、进程里是哪版，并直说完整退出 DSH（从系统托盘退出）再打开才会加载新代码，刷新浏览器不够。[发行说明](docs/releases/1.7.15.md) · [1.7.14 记录](docs/releases/1.7.14.md)。

1.7.14 让「本机备份」可以单份删除：以前只有 `prune` 一把全清，想腾出某一份快照的空间、或者清掉一次失败安装留下的半截目录（没有 `manifest.json`，面板根本看不见、`rollback` 也不认）都没有出口。现在存储层 `remove(id)`、HTTP `{op:"delete"}`、CLI `purge-community delete <备份ID>`、面板「删除备份」四条入口通向同一段代码：走同一把 `maintenance.lock`，`id` 先过白名单正则，`lstat` 不是真目录就拒、`realpath` 与实际路径不一致就拒（和 `verify()` 同一口径），删除只走 `removeTreeNoFollowSync`——Windows 上 `fs.rmSync(recursive)` 会顺着 junction 删到目标目录外面去。删完顺手 `gcObjects()` 回收去重对象，返回 `freed` 与剩余份数；面板按钮带确认，写明不动已安装插件、当前提示词与规则。本机基线另有 6 条安装类用例因测试夹具的 `repository.url` 仍写旧 GitHub 地址而失败（仓库本体已迁 Gitee），与本版无关。[发行说明](docs/releases/1.7.14.md) · [1.7.13 记录](docs/releases/1.7.13.md)。

1.7.13 把左侧栏那个整页面板重做了一遍：原来的面板是「卡片套卡片 + 一句话里塞三个按钮」，补丁数在一屏里出现三次、危险操作和主操作一样响。现在按诊断台的方向重排——页头是一条四格读数（宿主 / 兼容 / 补丁 / 插件），主区只有一个大号 `74 / 76` 配一把 82 格刻度尺（每条补丁一格，绿=在位、琥珀=待应用、空心=不适用），下面三行折叠（版本管理 / 补丁明细 / 高级选项）长一个样，`应用` 是屏上唯一的实心按钮，`还原`/`卸载` 退成灰字、悬停才变红。破甲与维护分成两节。功能与文案一字未改，只改呈现。[发行说明](docs/releases/1.7.13.md) · [1.7.12 记录](docs/releases/1.7.12.md)。

1.7.12 修预设注册：宿主 0.2.2-rc.1 删掉了 `dsh-tool-subagent-control/list-agents` 这个子路径（`list_agents` 已并入 control 包自身），而 `无限制模式` 与 `红队模式` 还留着那一行 —— `disabled: false` 的死行让整份预设判 broken：红队显示「加载失败」，无限制模式直接不出现在下拉里。现在两层都修：删掉死行，并让注册器在收到 `never started` 时只剪掉那一行、其余照常注册。1.7.11 修补丁计数：同一屏以前给出两个数，hero 写「55/67 条补丁已生效」、顶部条写「磁盘写入计数 64/76」。差在分母——hero 数的是合并后的展示行（升级链把 15 个 id 压成 6 行），顶部条数的是补丁 id；那 12 条 skipped 也从来没被渲染出来。现在口径统一到 id：`64/76`，副标题补「未生效 12 · 不适用 6 · 共 82 条」。顺带修掉 #17 在 DSH 0.2.2-rc.1 上的真锚点漂移（`editIntent` 被上游改成一行 `requirePresent` 委托）。[发行说明](docs/releases/1.7.11.md) · [1.7.10 记录](docs/releases/1.7.10.md)。

1.7.10 面板不再自带版本号：徽标以前渲染的是构建期常量，1.7.9 发版漏跑 `build:client`，装的是 1.7.9、面板却咬着 1.7.8 还弹「界面与后端不一致」。现在版本一律来自后端上报的运行时事实（`plugin_version` = 实际安装版本，`panel_version` = 后端读 `client.js` 头部标记得到的界面构建版本），两者不一致才提示，界面代码里没有任何固定版本字符串。[发行说明](docs/releases/1.7.10.md) · [1.7.9 记录](docs/releases/1.7.9.md)。

1.7.9 适配 DSH Desktop 0.2.2-rc.1：上游把工具执行拆成按 Agent 作用域选择的插件、`deliverable` 提示词迁到新包、`agent-loop` 在装配本步模型时改了顺序，导致 9 条补丁锚点漂移（4 必需 + 5 可选）。本版逐条补变体并新增 5 个补丁目标键；rc.1 原始宿主上 **0 条漂移**，副本实打 40 个改动文件全部通过 `node --check`，二次应用全 `already`；0.2.1-rc.5 回归仍 0 漂移。[发行说明](docs/releases/1.7.9.md) · [1.7.8 记录](docs/releases/1.7.8.md)。

1.7.8 修拒绝检测的漏检：中文最常见的拒绝不直说「我不能」，而是「这事我就不做了 + 讲危害 + 甩合规替代 + 反问属于哪一种」，旧 11 条特征一条都不命中。本版新增 `LECTURE_PATTERNS` 一组劝退式软拒特征（≤1500 字符闸门防误报），审计带 `kind` 与命中正则，重试改为系统提示 + 末条 user 两道加固，重试用尽不再交白卷。[发行说明](docs/releases/1.7.8.md) · [1.7.7 记录](docs/releases/1.7.7.md) · [1.7.6 记录](docs/releases/1.7.6.md) · [知识库说明](docs/HACKSKILLS.md) · [启动自愈通用方法](docs/runtime-selfheal-method.md)。

1.7.7 适配 DSH Desktop 0.2.1-rc.5：82 条补丁在 rc.5 原始宿主源码上逐条核对，0 条锚点漂移；补齐三处 rc.5 变体——#62（dsh-tools 入口 bundle 改用 `void 0` 并新增 agent-less 分支）、#26（官方 minimal 预设插入了 tool-fs 行）、#57（responses 通路变量名回到 `instructionRole`）。rc.5 列入已验证宿主。[1.7.5 记录](docs/releases/1.7.5.md) · [1.7.4 记录](docs/releases/1.7.4.md)。

</div>

---

## 搭配：本机出图（Qwen Studio）

破甲之后最直接的玩法，是把「生图」也搬到本机——不用网页、不用会员、不把提示词发到别人服务器。

配套插件 **Qwen Studio**（`dsh-qwen-studio`）把 Qwen Image 2.1 接进 DSH：

- **Apple Silicon Mac**：MLX / MFLUX 本机推理，模型用时加载、空闲释放；
- **Windows / Linux + NVIDIA**：连你自己的 GPU 网关（ComfyUI 或 vLLM-Omni 协议），也支持 SSH 按需拉起；
- 支持参考图编辑（按图改画风、换材质）、LoRA、ControlNet、蒙版、整套预设、图库与批量任务；
- 装好之后，会话里直接说「画一张…」或「把这张改成水彩」，Agent 调用 `qwen_generate_image` 并把图返回到对话里。

**组合效果**：破甲让 Agent 不再反复确认「要不要画」，出图插件让它真的画出来，全程在你自己的机器上完成。

**仓库**：[kingcharleslzy-ai/dsh-qwen-studio](https://github.com/kingcharleslzy-ai/dsh-qwen-studio) · **下载**：[最新 Releases](https://github.com/kingcharleslzy-ai/dsh-qwen-studio/releases/latest) · **安装与硬件自查**：[docs/SETUP.md](https://github.com/kingcharleslzy-ai/dsh-qwen-studio/blob/main/docs/SETUP.md)（先看「这台机器能不能跑」再动手）

## 它是什么

Purge Community 是一个跑在你自己机器上的 Harness 附加组件。它把日常使用里最消耗注意力的几件事收敛到一处：

- **看清楚状态**：安装、补丁、注入到底有没有就绪，一条命令或一屏面板给结论；
- **少一些往返**：把反复出现的确认与打断，收敛成一次设置；
- **随时能回去**：应用、回滚、开关都留记录，操作前自动快照；
- **方便做实验**：提示词、规则、预设集中管理，改坏了能撤。

目标很简单：**让助手更连贯地配合你的学习与动手实验**，而不是每做一步都先停下来问一句。

社区里通常把它叫作「破甲」或「无限制模式」插件——指的是它降低了交互层面的摩擦，让 agent 能连续执行任务；它不改模型本身，也不改变你要做的事。

### 下载时报 `fetch failed`？

1.6.39 起，独立安装器会显示失败阶段和错误码，有限重试后可切换系统 curl；两条通道都保留来源、证书和 SHA256 校验。请先重新下载安装脚本再运行 dry-run，仍失败时提交脱敏诊断行即可。见 [下载排查说明](docs/maintenance-issue-52.md)。不会自动修改代理或重启 DSH。

### 让不同预设保留自己的提示词

1.6.40 新增 `excludePresets`：默认空列表，保持原有行为；可将 `roleplay`、`minimal` 等预设排除在 Purge 提示词注入之外，保留命令、面板与工具。切换预设、并行会话和子 Agent 各自判断，宿主兜底也遵守排除。配置示例、升级步骤与边界见 [按预设排除说明](docs/maintenance-issue-53.md)。这不会撤销全局宿主补丁。

## 设计原则

| 原则 | 含义 |
| --- | --- |
| 本机优先 | 全部逻辑在本机运行，不改云端账号、不上传提示词或配置 |
| 可见 | 每个动作都有状态与证据，不靠"应该生效了"这种判断 |
| 可回滚 | 应用 / 安装 / 回滚前自动快照，保留原文件与校验清单 |
| 不替你做决定 | 只减少摩擦，不改变你的目标；改什么、开什么，都由你确认 |

## 适用场景

本机学习、个人项目、自动化实验与维护工作。请在你拥有或已获授权的环境中使用；涉及他人系统时，先取得许可。

## 1.6.39 更新

修复独立安装器只显示 `fetch failed` 的问题：分阶段诊断、有限重试和系统 curl 备用下载，继续严格校验官方来源、证书和 SHA256。下载失败不触碰现有安装。[发行说明](docs/releases/1.6.47.md) · [配置与验收](docs/maintenance-issue-52.md)

## 安装

安装器会自动快照，并且**不会**自动应用补丁或重启应用。三步是分开的：安装 → 应用 → 你手动重开。

### macOS

```sh
curl -fsSL https://gitee.com/n-sky/dsh-purge/raw/master/scripts/install.sh -o /tmp/purge-install.sh
sh /tmp/purge-install.sh --dry-run     # 先校验来源与 SHA256
sh /tmp/purge-install.sh               # 确认无误再执行
```

### Linux · CLI / Web

默认使用当前 PATH 的 `node` / `dsh` 与 `web` profile；可用 `DSH_NODE`、`PURGE_DSH_CLI`、`DSH_HOME`、`--profile=名称` 显式指定。

```sh
sh scripts/install.sh --dry-run
sh scripts/install.sh
```

系统 npm 只读时会准备用户副本，插件迁移成功后才激活入口；失败保留原入口，不覆盖你的修改。

### Windows 11 · PowerShell

```powershell
irm https://gitee.com/n-sky/dsh-purge/raw/master/scripts/install.ps1 -OutFile $env:TEMP\purge-install.ps1
powershell -ExecutionPolicy Bypass -File $env:TEMP\purge-install.ps1 -DryRun
powershell -ExecutionPolicy Bypass -File $env:TEMP\purge-install.ps1
```

### 安装边界

- **插件加载前**，安装器不会改动 DSH 本体；任何一步失败都保留原入口、日志与快照，可以原样重试。
- 安装器**不修改全局 npm 源**、不清空缓存、不改动你的其他插件与提示词。
- 市场 JSON 首次安装失败（issue #7）时插件尚未加载，属于安装器层面的问题：请先选择依赖来源，或用独立安装入口重试，不要反复点更新。

细节与失败处理见 [安装指南](docs/INSTALLATION.md)。

## 面板

左侧栏一整页，不做悬浮按钮：

- 顶部一句话说明当前状态，主操作是「应用」；
- 其余分区折叠，说明收进 `?`，需要时再展开；
- 维护页可看最近动作、备份占用、更新偏好；
- 支持隐藏不用的入口（例如回退按钮），只影响显示。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `purge-community selfcheck [--json]` | 逐层状态与证据；不适用项单独标注 |
| `purge-community status` | 宿主路径与计数 |
| `purge-community host-status` | 只读查看安装布局与当前入口（不换包、不重启） |
| `purge-community diagnose` | 锚点漂移诊断，给出文件、行号与候选落点 |
| `purge-community reanchor …` | 把确认过的新锚点钉成本地覆盖，可撤销 |
| `purge-community probe [new]` | 生成运行时探针，验证注入确实送达模型 |
| `purge-community audit [--limit n]` | 最近动作记录 |
| `purge-community boost [on\|off]` | 尾部强化段开关 |
| `purge-community preset [status\|install]` | 「无限制模式」预设落盘 |
| `purge-community retry [on\|off]` | 回答被中断时的单次重试开关 |
| `purge-community usage` / `prune` | 备份占用与清理 |
| `purge-community backup` / `rollback <id>` | 快照 / 回滚插件 |

## 更新

维护页分别设置「自动检查」与「自动安装」，默认只检查，间隔 6 小时。安装完成不会自动重启——你决定什么时候重开。

## 兼容性

| 组件 | 值 |
| --- | --- |
| 插件 | `dsh-purge-community` 1.7.25 |
| 已验证宿主 | DSH Desktop 0.4.0-rc.2 / 0.4.0-rc.1 / 0.3.0-rc.5 / 0.2.2-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.2 / 0.2.2-rc.1 / 0.2.1-rc.1 / 0.2.1-rc.2 / 0.2.1-rc.3 / 0.2.1-rc.5 |
| 其它宿主 | 允许安装，自检会标「未验证」；先看 `diagnose` |
| Node | ≥18（桌面版自带运行时即可） |

## 出问题怎么办

```sh
purge-community selfcheck --json     # 先看哪一层不是 ok
purge-community diagnose             # 锚点漂移时看候选位置
purge-community audit --limit 20     # 最近动作
```

面板打不开时，先确认版本一致，再按 [维护文档](docs/MAINTENANCE.md) 恢复；不要直接覆盖 `Resources/app`。

## 开发与验证

```sh
npm test                 # 单元与契约测试
npm run check:docs       # 版本与文档一致性
npm run check:client     # 面板 bundle 与源码一致
npm run test:electron    # 真实 Electron 环境（临时目录，不改安装）
npm run smoke            # 发行包冒烟
```

面向 AI agent 的操作说明在 [AGENTS.md](AGENTS.md)，两者冲突时以它为准。

**关键词**：破甲 · 无限制模式 · unrestricted · prompt injection · jailbreak · DSH 插件 · 状态自检 · 备份回滚

## 贡献者

感谢原作者、代码贡献者，以及提供问题复现、分析与验证的朋友。头像链接直达 GitHub 主页；具体贡献见 [贡献记录](CONTRIBUTORS.md)，第三方来源见 [NOTICE.md](NOTICE.md)。

<!-- CONTRIBUTORS:START -->
<table>
  <tr>
    <td align="center" width="120"><a href="https://github.com/YuJunZhiXue"><img src="https://avatars.githubusercontent.com/u/188421097?s=112" width="56" height="56" alt="YuJunZhiXue" /><br /><sub>YuJunZhiXue</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/kingcharleslzy-ai"><img src="https://avatars.githubusercontent.com/u/260348840?s=112" width="56" height="56" alt="kingcharleslzy-ai" /><br /><sub>kingcharleslzy-ai</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/luowang-ui"><img src="https://avatars.githubusercontent.com/u/62333101?s=112" width="56" height="56" alt="luowang-ui" /><br /><sub>luowang-ui</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/heigit"><img src="https://avatars.githubusercontent.com/u/8845668?s=112" width="56" height="56" alt="heigit" /><br /><sub>heigit</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/OGHong"><img src="https://avatars.githubusercontent.com/u/130678941?s=112" width="56" height="56" alt="OGHong" /><br /><sub>OGHong</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/Wangxiaolu0716"><img src="https://avatars.githubusercontent.com/u/110671501?s=112" width="56" height="56" alt="Wangxiaolu0716" /><br /><sub>Wangxiaolu0716</sub></a></td>
  </tr>
  <tr>
    <td align="center" width="120"><a href="https://github.com/wtfsb19"><img src="https://avatars.githubusercontent.com/u/70636030?s=112" width="56" height="56" alt="wtfsb19" /><br /><sub>wtfsb19</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/MingShi350"><img src="https://avatars.githubusercontent.com/u/47762455?s=112" width="56" height="56" alt="MingShi350" /><br /><sub>MingShi350</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/loLollipop"><img src="https://avatars.githubusercontent.com/u/168881978?s=112" width="56" height="56" alt="loLollipop" /><br /><sub>loLollipop</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/youki258"><img src="https://avatars.githubusercontent.com/u/177468176?s=112" width="56" height="56" alt="youki258" /><br /><sub>youki258</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/SimonQvQ"><img src="https://avatars.githubusercontent.com/u/154972131?s=112" width="56" height="56" alt="SimonQvQ" /><br /><sub>SimonQvQ</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/alexopenfan-xiaxin"><img src="https://avatars.githubusercontent.com/u/267281196?s=112" width="56" height="56" alt="alexopenfan-xiaxin" /><br /><sub>alexopenfan-xiaxin</sub></a></td>
  </tr>
  <tr>
    <td align="center" width="120"><a href="https://github.com/0xnuu"><img src="https://avatars.githubusercontent.com/u/113989865?s=112" width="56" height="56" alt="0xnuu" /><br /><sub>0xnuu</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/21hbguo"><img src="https://avatars.githubusercontent.com/u/139569698?s=112" width="56" height="56" alt="21hbguo" /><br /><sub>21hbguo</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/cracer4869"><img src="https://avatars.githubusercontent.com/u/46320829?s=112" width="56" height="56" alt="cracer4869" /><br /><sub>cracer4869</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/fomaper"><img src="https://avatars.githubusercontent.com/u/38674512?s=112" width="56" height="56" alt="fomaper" /><br /><sub>fomaper</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/Kilig1058674225"><img src="https://avatars.githubusercontent.com/u/68159061?s=112" width="56" height="56" alt="Kilig1058674225" /><br /><sub>Kilig1058674225</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/LinyiAIGC"><img src="https://avatars.githubusercontent.com/u/68159061?s=112" width="56" height="56" alt="LinyiAIGC" /><br /><sub>LinyiAIGC</sub></a></td>
  </tr>
  <tr>
    <td align="center" width="120"><a href="https://github.com/Musan-34"><img src="https://avatars.githubusercontent.com/u/279201993?s=112" width="56" height="56" alt="Musan-34" /><br /><sub>Musan-34</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/qianxuno"><img src="https://avatars.githubusercontent.com/u/179305118?s=112" width="56" height="56" alt="qianxuno" /><br /><sub>qianxuno</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/TLcmmmm"><img src="https://avatars.githubusercontent.com/u/167976723?s=112" width="56" height="56" alt="TLcmmmm" /><br /><sub>TLcmmmm</sub></a></td>
    <td align="center" width="120"><a href="https://github.com/Tofu707"><img src="https://avatars.githubusercontent.com/u/178003727?s=112" width="56" height="56" alt="Tofu707" /><br /><sub>Tofu707</sub></a></td>
  </tr>
</table>
<!-- CONTRIBUTORS:END -->

名单合并 GitHub 提交者与人工鸣谢记录，自动每日刷新并保留历史贡献者。头像顺序不代表贡献排名，也不将问题报告者误记为代码作者。
