# Watched sessions

[简体中文](README.zh.md)

Keep chosen sessions in a **Watched** section at the top of the DeepSeek Harness sidebar.
Drag a session to the top drop row or use its `…` or right-click menu to watch, reorder, or stop watching it.
Archiving removes it from **Watched**. This client saves the watched sessions and their order.
If saving fails, changes apply only on this page.
Choose **Retry saving** in the sidebar or the quick-jump dialog to save the latest list, even if it is empty.

On the plugin detail page, choose **All** (the default), **Collapsed**, or **Needs attention** for **Default view**.
Your DSH profile saves this choice separately from the regular list
and applies it the next time you open or reload the page.
Applying a default through Atlas Profile also switches this page immediately.
Other open pages keep their current view.
Click the **Watched** heading to cycle through **All → Collapsed → Needs attention**.
Watching a new session switches the section to **All**.
These view changes last only for the current page and leave your default intact.

On the same settings page, turn on **you're being watched** to switch the icons to watches,
rename the heading to **Watches**, and show live running duration.
This switch is local to this browser or desktop app.

When the left sidebar is collapsed and at least one watched session exists, a compact eye (or watch) count appears
at the leading edge of the right conversation header and opens a centered quick-jump dialog on click.

Enable **Session workspace subtitle** and choose **In one list** to see the workspace below each ordinary session title.
Turning it off restores single-line rows.
The **Watched** section stays unchanged.

With **View archived chats** enabled, select an archived row or search result to read it in place.
The list temporarily shows the archive you are reading even when other archives are hidden.
Switching list providers can reset the search and scroll position.
Saved preferences and watched sessions remain intact.

Select the built directory in **Plugins → Add plugin** and enable **Watched sessions**.
The shared list ships inside the plugin.

To build from this workspace, run `pnpm --dir ../../packages/dsh-client-preferences install --frozen-lockfile`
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
