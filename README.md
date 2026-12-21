# Watched sessions

[简体中文](README.zh.md)

Keep chosen sessions in a **Watched** section at the top of the DeepSeek Harness sidebar.
Drag a session to the top drop row or use its `…` or right-click menu to watch, reorder, or stop watching it.
Archiving removes it from **Watched**.
This client saves the watched sessions and their order.

On the plugin detail page or under **Watched sessions** in **List Modular Improvement Plan**,
choose **All** (the default), **Collapsed**, or **Needs attention** for **Default view**.
This client saves the choice separately from the regular session list
and applies it the next time you open or reload the page.
Click the **Watched** heading to cycle through **All → Collapsed → Needs attention**.
Watching a new session switches the section to **All**.
These view changes last only for the current page and leave your default intact.

On the same settings page, turn on **you're being watched** to switch the icons to watches,
rename the heading to **Watches**, and show live running duration.

When the left sidebar is collapsed and at least one watched session exists, a compact eye (or watch) count appears
at the leading edge of the right conversation header and opens a centered quick-jump dialog on click.

Enable **Session workspace subtitle** and choose **In one list** to see the workspace below each ordinary session title.
Turning it off restores single-line rows.
The **Watched** section stays unchanged.

With **View archived chats** enabled, select an archived row or search result to read it in place.
The list temporarily shows the archive you are reading even when other archives are hidden.
Switching list providers can reset the search and scroll position.
Saved preferences and watched sessions remain intact.

Requires DeepSeek Harness `>=0.3.0-alpha.1 <0.3.1-0` on Desktop or Web.
Enable **Watched sessions** in **List Modular Improvement Plan**,
or select the built directory in **Plugins → Add plugin**.
The shared list ships inside the plugin.

To build from this workspace, run `pnpm --dir ../../packages/dsh-session-list install --frozen-lockfile`
and then `pnpm install --frozen-lockfile` from the plugin directory.

## Screenshots

The screenshots show the Chinese interface.

**Watched section**

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/main-dark.png"> <img width="221"
alt="Watched section showing two sessions and their count" src="docs/assets/screenshots/main-light.png"> </picture>

**Session menu**

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/entry-dark.png">
<img width="128" alt="Session menu with the Watch action" src="docs/assets/screenshots/entry-light.png"> </picture>

[Project documentation](docs/README.md)
