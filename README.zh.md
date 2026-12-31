# 常驻会话

[English](README.md)

把常用会话加入 DeepSeek Harness 侧栏顶部的「常驻会话」分区。
将普通会话拖到顶部投放行，或通过行内 `…` / 右键菜单即可设为常驻、排序或取消常驻。
归档会话时自动取消常驻。常驻列表及顺序保存在当前客户端。
如果保存失败，更改仅在本页生效。即使已清空列表，也可在侧栏或标题栏浮窗中点击 **重试保存**，保存最新列表和顺序。

在插件详情页中，将 **默认视图** 设为 **全部**（初始值）、**收起** 或 **需关注**。
使用同一 DSH 配置的客户端共用此设置，与普通会话列表的设置相互独立，下次打开或刷新页面时生效。
通过 Atlas Profile 应用默认视图时，本页立即切换，其他已打开的页面保留当前视图。
点击「常驻会话」标题按 **全部 → 收起 → 需关注** 循环切换。
新设为常驻时，分区会自动显示「全部」。
这两种视图切换都只影响当前页面，保留原先的默认设置。

在同一设置页打开 **你在被做成表** 后，图标会换成手表、标题变为「表会话」，并显示累计运行时长。
此开关仅保存在当前客户端。

左侧栏合起且存在常驻会话时，标题栏右侧按钮最左侧会显示独立的常驻/手表计数胶囊，点击可打开居中浮窗快速跳转或取消常驻。

启用 **会话工作区副标题** 并选择 **单列表** 后，普通会话标题下方会显示所属工作区。
停用副标题后恢复单行。顶部常驻分区保持原样。

搭配 **查看归档会话** 后，点选归档行或搜索结果即可在主区域阅读。
默认隐藏归档时，只有正在查看的那条归档会临时显示。
切换列表提供方可能重置搜索词和滚动位置，已保存的偏好和常驻记录保留。

从 **插件 → 添加插件** 选择已构建的插件目录，启用 **常驻会话**。
共享列表已随插件打包，无需单独安装。

从工作区源码构建时，在插件目录依次运行 `pnpm --dir ../../packages/dsh-client-preferences install --frozen-lockfile`
和 `pnpm install --frozen-lockfile`。

## 界面截图

**常驻会话分区**

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/main-dark.png"> <img
width="221" alt="常驻会话分区中的两条会话与计数" src="docs/assets/screenshots/main-light.png"> </picture>

**会话菜单**

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/entry-dark.png">
<img width="128" alt="会话菜单中的「设为常驻」操作" src="docs/assets/screenshots/entry-light.png"> </picture>

[项目文档](docs/README.md)
