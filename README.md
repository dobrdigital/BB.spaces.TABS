# BB.spaces.TABS — BB workspace tabs

Duet-style workspace tab bar pinned to the top of the BB window. One colored pill per workspace (environment), with agent status, per-tab menu, overflow burger, pinning and EN/RU UI.

## Features

- **Workspace tabs** — one pill per workspace/environment. Click switches the sidebar filter to that workspace and opens its last thread (seamless: if the thread is already open, nothing navigates).
- **Status dot** — black idle, blinking green while working, red on error / pending interaction.
- **Counters** — white session count on each tab; the **All** tab shows the total number of sessions.
- **Chevron menu** (active tab) — list of the workspace's threads, including subagents nested under their parent session.
- **Tab menu** (⋯) — change color, rename (inline input), pin/unpin, new workspace, new thread, close workspace.
- **Pin tabs** — pinned tabs come first; state is synced across windows via the plugin server kv.
- **Burger** (≡) — every tab that does not fit the bar; also holds the UI language switch (English / Русский).
- **⊕ New workspace** — creates a new `SPACE N` workspace in the personal project and activates it.
- **⟳ Restore closed** — brings back hidden workspaces.
- **All view badges** — with the All tab selected, every session row in the sidebar gets a mini workspace pill in the workspace's own color.
- **Keyboard shortcuts** — `Alt+1…9` switches to the N-th workspace tab, `Alt+0` selects All.
- **New thread** — the sidebar "New dialog" button and the empty-workspace navigation open the composer pinned to the active workspace (`projectId` + `environmentId`).
- **Subagent support** — child threads follow their root ancestor's workspace, so clicking a session shows its subagents.
- **Collapsed shelf** — the collapsed `Active (N)` sidebar shelf auto-expands when the active workspace has sessions.
- **Per-window state** — `activeEnv` and `lastThread` live in `sessionStorage`; shared state (`hidden`, `colors`, `createdIds`, `pinned`, `lang`) lives in plugin server kv via RPC.
- Works on desktop, web and Android APK (`safe-area-inset-top` respected).

## Install

The plugin lives in the BB plugins source folder, e.g. `/home/ubuntu/plugins-src/tabs-top`:

```bash
bb plugin build
bb plugin reload tabs-top
```

Enable it in BB if needed: `bb plugin enable tabs-top`.

## Structure

- `app.tsx` — the plugin UI (React) + sidebar filter/badges + RPC calls
- `server.ts` — RPC contract and kv-backed shared state (`getState`, `setHidden`, `setColor`, `setCreated`, `addCreated`, `setPinned`, `setLang`)
- `package.json` — plugin metadata

## UI language

English by default; switch to Russian in the burger menu (≡). The choice is stored on the server and shared by all windows.
