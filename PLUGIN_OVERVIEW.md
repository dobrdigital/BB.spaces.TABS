# BB.spaces.TABS

Duet-style workspace tabs at the top of the BB window: switch workspaces, filter
the chat list, and keep an eye on what every agent is doing.

## What you get

- A colored pill per workspace (environment) with a status dot (idle / working
  / needs attention) and the number of sessions in that workspace.
- Clicking a tab filters the sidebar to that workspace and reopens its last
  session. The **All** tab shows everything and marks each row with a mini
  workspace pill in the workspace's own color.
- Per-tab menu: change color, rename, pin/unpin, new workspace, new thread,
  close workspace.
- Overflow burger with the remaining tabs and the English / Русский language
  switch.
- Keyboard shortcuts: `Alt+1…9` for workspace tabs, `Alt+0` for All.

## How it works

The plugin renders an app overlay above the BB window and shifts the root shell
down by the bar height (`#root` transform keeps BB's fixed sidebar aligned). It
reacts to BB's live sidebar thread list: tabs are workspaces, subagents follow
their root ancestor's workspace, and the sidebar is filtered through DOM
visibility flags without unmounting BB's virtualized rows.

Shared state (`hidden` workspaces, per-tab colors, created workspace ids,
pinned tabs, UI language) is stored in the plugin server kv and shared by all
windows over RPC. Active tab and last-opened thread stay per window
(`sessionStorage`).

## Notes

- New threads created from the "New dialog" button or an empty workspace open
  the composer pinned to the active workspace.
- Works on desktop, web and Android APK; the bar respects
  `env(safe-area-inset-top)`.
