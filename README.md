# BB.spaces.TABS — workspace tabs for BB

Duet-style workspace tabs pinned to the top of the BB window: one colored pill per workspace, with agent status, a sidebar filter and subagent-aware session lists.

## Features

- **Workspace tabs** — one colored pill per workspace/environment. Click switches the sidebar filter to that workspace and opens its last root thread; if the thread is already open nothing navigates.
- **Status dot** — black idle, green while working (including background agents/workflows/commands/plan mode), red on error, amber `?` when the agent waits for your answer. Tooltip lists background activity.
- **Counters** — white session count on each tab; the **All** tab shows the total number of sessions.
- **Quick switcher (`Ctrl+K` / `⌘K`)** — search across all sessions and workspaces, with per-window history, pinned workspaces and keyboard navigation (`↑/↓/Home/End/Enter`).
- **Chevron menu** (active tab) — the workspace's threads as cards (title, relative time, agent icon, model, background activity), unread sessions bold, subagents included, with live search by title or id and full keyboard navigation.
- **Color palette** — pick any of the 18 palette colors (or a random one) from the tab menu.
- **Tab menu** (⋯) — color palette, rename (inline input or `F2` / double-click), pin/unpin, new workspace, new thread, close workspace.
- **`+` menu** — new chat in the active workspace, new workspace, or new chat in any project (project picker).
- **Pinned tabs & drag reorder** — pinned tabs come first; drag tabs to reorder them (pinned and unpinned groups separately). Order, pins and state are shared across windows via the plugin server kv.
- **Mouse actions** — right-click a tab opens its menu, middle-click closes the workspace (restorable with ⟳).
- **Burger** (≡) — tabs that do not fit the bar, plus UI language switch (`Auto` / English / Русский).
- **⊕ New workspace** — creates a new `SPACE N` workspace in the personal project and activates it.
- **⟳ Restore closed** — brings back hidden workspaces.
- **All view badges** — with the All tab selected, every session row in the sidebar gets a mini workspace pill in the workspace's own color.
- **Agent icon + model label** — sidebar session rows show the agent/provider icon instead of the project icon, plus the session's short model name in tiny text next to the project name.
- **Keyboard shortcuts** — `Alt+1…9` switches to the N-th workspace tab, `Alt+0` selects All, `Alt+←/→` cycles through tabs, `Ctrl+Tab` / `Ctrl+Shift+Tab` cycles workspaces, `F2` renames the active workspace. On narrow windows (<640px) inactive tabs collapse to compact dots/count while the active tab keeps its label. The strip follows WAI-ARIA Tabs: focus a tab, then `←/→`, `Home/End`, `Delete` closes, `Shift+F10` opens the tab menu. In the session list/quick switcher: `↑/↓/Home/End`, `Enter` opens the highlighted item.
- **New thread in the active workspace** — the sidebar "New dialog" button and empty-workspace navigation pin the composer to the active workspace (`projectId` + `environmentId`).
- **Subagents and shelves** — child threads follow their root ancestor's workspace; the collapsed `Active (N)` sidebar shelf auto-expands when the active workspace has sessions.
- Works on desktop, web and Android APK (`safe-area-inset-top` respected).

## Install

```sh
bb plugin install git:https://github.com/dobrdigital/BB.spaces.TABS.git@main
```

Or from a local checkout:

```sh
bb plugin build
bb plugin reload tabs-top
```

## Development

```sh
npm run typecheck
npm test
```

`npm test` builds the plugin and runs the server state tests (`node --test`). Shared state mutations are serialized and revisioned; close/hide, pin, reorder, prune and add-created are atomic per workspace, so two windows cannot lose each other's changes.

## State

Shared tab state (`hidden`, `colors`, `createdIds`, `pinned`, `order`, `lang`, monotonic `revision`) lives in the plugin server kv via RPC, so every window and browser sees the same tabs and colors. `activeEnv`, `lastThread` and quick-switcher history are per-window (`sessionStorage`).

## UI language

`Auto` (follows the browser/BB language), English, or Русский. The choice is stored on the server and shared by all windows.

## Structure

- `app.tsx` — plugin UI (React), sidebar filter/badges, RPC calls
- `design.ts` — design system: tokens (colors, sizes, radii, typography, shadows) and all style helpers
- `server.ts` — RPC contract and kv-backed shared state (`getState`, `hideWorkspace`, `setHidden`, `pruneHidden`, `setColor`, `setCreated`, `pruneCreated`, `addCreated`, `setPinnedOne`, `setPinned`, `setOrder`, `setLang`)
- `tests/` — server state unit tests (concurrency, validation, revisioning)
- `package.json` — plugin metadata

## Font

Bundles JetBrains Mono (Latin + Cyrillic woff2 subsets, SIL Open Font License 1.1) directly inside the plugin, so desktop and web render the same font offline with no external/CDN requests.
