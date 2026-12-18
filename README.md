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

Enable **Session workspace subtitle** and choose **In one list** to see the workspace below each ordinary session title.
Turning it off restores single-line rows.
The **Watched** section stays unchanged.

Requires DeepSeek Harness `>=0.3.0-alpha.1 <0.3.1-0` on Desktop or Web.
Enable **Watched sessions** in **List Modular Improvement Plan**, or run `pnpm install` in this directory
and select it in **Plugins → Add plugin**.

## Screenshots

The screenshots show the Chinese interface.

| | Light | Dark |
| --- | --- | --- |
| Watched section | ![Watched section showing two sessions and their count (light theme)](docs/assets/screenshots/main-light.png) | ![Watched section showing two sessions and their count (dark theme)](docs/assets/screenshots/main-dark.png) |
| Session menu | ![Session menu with the Watch action (light theme)](docs/assets/screenshots/entry-light.png) | ![Session menu with the Watch action (dark theme)](docs/assets/screenshots/entry-dark.png) |

[Project documentation](docs/README.md)
