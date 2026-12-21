# 项目文档

- [产品设计](../DESIGN.md)：问题定位、目标体验、边界与成功标准。
- [安装与使用（简体中文）](../README.zh.md) · [Installation and usage (English)](../README.md)
- [插件详情（简体中文）](DETAIL.zh.md) · [Plugin details (English)](DETAIL.md)

## 侧栏集成

[客户端入口](../src/client/index.ts)调用 `@miorin/dsh-session-list` 的 `mountSessionList`，
以 `watched` 身份在 `sidebar.workspaces` 登记优先级 −2 的浏览区。
归档插件为 −1，原生列表为 0。登记顺序不影响结果。
常驻插件停用时，归档列表能继续显示当前归档并重新定位，无需再次打开会话。

原生工作区提供视图状态、选择器和命令。
[共享列表接入说明](../../../packages/dsh-session-list/docs/README.md) 记录浏览区交接、
自动定位、行内扩展、正文和旧标题搜索的约定。
两个插件各自打入客户端代码和样式。
修改共享库后按[联动检查步骤](../../../packages/dsh-session-list/docs/README.md#构建与升级检查)构建相关插件，
再在库目录运行 `npm run test:clients`。

### 常驻分区

常驻列表按顺序保存会话 ID，普通视图在计算可见行时跳过这些 ID。
普通排序继续使用完整的会话顺序，取消常驻后按该顺序归位。
[分区接入](../src/client/browser.tsx)提供排除集、跨分区拖拽、菜单操作后的焦点恢复和计时显示。
归档自动取消常驻。共享列表通过 `ordinaryListScope` 发布分组方式、当前排除集、归档筛选和正在查看的归档编号，
供「会话列表视图」计算计数和「需关注」范围，工作区标题标签也能同步分组方式。
选中常驻会话时，普通列表取消对应工作区的高亮与自动展开。

工作区添加按钮打开原生选择器，会话菜单通过 `contextMenus` 执行。
草稿铅笔、计划任务标记、置顶和归档等操作来自原生行扩展，优先显示原生状态点。
`sessionDraftIndicators` 为「需关注」提供草稿 ID。
[会话工作区副标题](../../dsh-session-workspace-label/README.zh.md)只在普通单列表和相应的悬停卡片中显示。
开启计时时，在常驻行的行尾和悬停卡片中追加计时组件，保留已有扩展。

## 合起侧栏标题栏入口与居中浮窗

[标题栏浮窗模块](../src/client/header-dialog.tsx)在左侧栏合起且存在有效常驻会话时提供独立入口，
与合起侧栏状态插件零耦合：

- 普通会话页挂载于公开槽位 `conversation.session.header.utilities`（`order: -60`，
  位于合起侧栏状态胶囊右侧）；空白 Hero 页由 `shell.overlay` 通过 `@miorin/dsh-sidebar-anchors` 的
  `useBlankHeaderAnchor` 在 `[data-conversation-header-corner]` 左侧按相同顺序回退挂载。
  左侧栏展开时仅保留隐藏探针，不订阅会话目录或工作区 store。
- 点击胶囊通过 `@miorin/dsh-global-overlay` 切换居中原生 `Modal`（`680×520`，窄屏全屏，`OVERLAY_MODAL` 互斥作用域），
  展示有效常驻会话列表、状态点（复用 `@miorin/dsh-session-list/attention` 的 `sessionActivity`）、所属工作区、
  待处理提示 / 相对时间或表会话实时累计时长（复用 `useSessionRuntime`）以及行尾取消常驻按钮。

## 「你在被做成表」彩蛋模式

在独立插件详情页（`plugins.bundle.config`）打开 **你在被做成表** 后，开关状态作为客户端偏好保存在 `localStorage` 中，
并经由 `shell.overlay` 生效（聚合包自动提取成员的 `plugins.bundle.config` 注册）：

- 客户端通过样式规则将插件卡片、详情页和拖放提示中的眼睛图标替换为手表，并把分区标题、提示和菜单文案切为「表会话」。
- 仅表会话分区（`WatchedArea`）显示累计时长，使用 `sidebar.session.row.trailing` 与 `sidebar.session.row.hover`。
  普通列表（`SessionTree`、`FlatList`）保持原生相对时间且不触发请求。
- 运行时客户端按会话并发隔离发起 `GET /api/watched-sessions/runtime` 鉴权请求（兼容页内 `__DSH_TRANSPORT__.fetch`），
  在超时或瞬时失败时按退避策略重试，并在 `connection/reset` 时自动重置并重新拉取。
- 宿主在 [运行时长模块](../src/lib/runtime.ts) 中经由 `ctx.sessionQuery.observeSession(..., { projectionMode: 'none' })`
  汇总已结束回合时长，仅对当前存活且运行中的会话回传活跃回合起始时间，由客户端按秒跳表，
  同时保留待审批等交互标签；非 `SESSION_QUERY_SESSION_NOT_FOUND` 的单会话异常通过日志警告记录，不阻断同批其余会话。

## 分区视图

分区标题的盒模型、文字颜色、悬停反馈、
焦点环以及标题后的紧贴计数与 [后台任务侧栏](../../dsh-background-jobs-sidebar/README.zh.md) 和原生侧栏分区标题一致；
点击整个标题按钮按「全部 → 收起 → 需关注」循环切换，
沿用 [会话列表视图](../../dsh-session-list-toggle/README.zh.md) 的循环顺序与判据。
实心箭头朝下表示展开，朝右表示收起，空心箭头表示只显示一部分。
「需关注」与该插件采用同一判据：当前会话、原生置顶、有草稿，以及等待审批、
计划审阅或回答、正在运行（含子代理）或完成未读的会话。
[会话草稿插件](../../dsh-session-draft/docs/README.md) 启用时，可选的 `sessionDraftIndicators` 服务提供草稿 ID。

独立插件和聚合包共用 `plugins.bundle.config` 中的「默认视图」设置。
`@miorin/dsh-session-list/preferences` 提供常驻区与普通列表共用的三态切换顺序，每个区域分别保存默认视图。
客户端在 `apply` 中调用 `createWatched`，从 `localStorage` 的 `dsh.watched-sessions.default-view.v1` 读取 `all`、
`collapsed` 或 `attention` 作为分区初始视图。
缺少该键、读取失败或值无效时回退到 `all`。
设置面板只有在写入成功后才更新选中项，失败时在行下显示本地化错误。
其他标签页改动默认视图时，`storage` 事件也只同步设置项。
常驻会话 ID、表会话开关和普通列表视图各用独立的存储键。
[Atlas 静态声明](../atlas/settings.json)将插件开关 `enabled` 与设备偏好 `default-view` 分开，
客户端运行时以 `atlas:@miorin/dsh-watched-sessions#default-view` 提供 `version: 1` 服务（`view`），
区分 `explicit`、`inherited`（`all`）与 `unavailable`，写后回读并立即切换当前页面视图，停用时释放订阅。

当前视图保留在本次 `apply` 创建的状态中，侧栏重新挂载时继续使用。
点击标题只切换当前视图。新增常驻会话时，当前视图回到「全部」，避免刚放下的会话被收起或过滤。
排序和取消常驻不改变视图。这些操作都不写入默认视图。

折叠用 CSS grid 在零高度和自然高度之间过渡，分区整体、行列表和「需关注」下的单行都走同一机制。
收起的部分保持挂载并设为 `inert`，从焦点顺序和命中测试中移除。
「需关注」下无匹配常驻行时，以对齐会话标题列（34 px 内容轨）的 28 px、
`--dsw-alias-label-caption` 单行提示说明状态（`role="status"`），展开的常驻分区与下方普通列表保持 6 px 间距。
列表过长时，行区域最高为视口一半并在内部滚动，这是兜底，日常用折叠控制高度。

## 拖放

从普通列表拖起会话时，分区底部展开一行与会话行同高的投放行，放下即追加到末尾；放到常驻行之间则插入到对应位置。
从常驻分区拖起时，退回提示浮在普通列表顶部，普通列表整体着色，放到其中任意位置即取消常驻。
两处提示都不改变布局，起拖时源行不会被挤离指针。投放行在起拖的下一帧才展开，
原因见 [Desktop 拖拽回归](../../../archive/tasks/2026/2026-11-23-dsh-super-pin-desktop-drag/README.md)。

### 上游来源

当前构建使用 `@deepseek-ai/dsh-client-ui-workspace@0.3.0-rc.4`，
随包保留[共享库许可](../LICENSE.dsh-session-list)和 [DeepSeek 许可](../LICENSE.deepseek-harness)。

| 位置 | 上游源码和符号 |
| --- | --- |
| [浏览区](../../../packages/dsh-session-list/src/WorkspaceBrowser.tsx) | 共享库维护普通列表、分组、搜索和排序逻辑，沿用宿主行、菜单和对话框。 |
| [常驻分区](../src/client/watched-area.tsx) | `src/client/rows/Rows.tsx` 的 `SessionNodeItem`。标题与图形沿用 `@deepseek-ai/dsh-client-ui-primitives@0.2.2-rc.5` 的 `DisclosureRow`、`SearchBlock` 和 `IconTriangleRightFillRegular`。 |
| [常驻行](../src/client/browser.tsx) | `src/client/tree.ts` 的 `deriveFlat`、`owningGroupKey` 和 `src/client/rows/Rows.module.css` 中的时间样式。 |

`@miorin/dsh-session-list` 统一维护[需关注判据](../../../packages/dsh-session-list/src/attention.ts)
和[草稿服务连接](../../../packages/dsh-session-list/src/drafts.ts)。
标题栏布局与样式对齐 `@miorin/dsh-background-jobs-sidebar`。

[第三方依赖许可](../LICENSE.clsx)随构建产物一并打包。
