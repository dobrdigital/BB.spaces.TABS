# BB.spaces.TABS — workspace tabs for BB

Duet-style workspace tabs pinned to the top of the BB window: one colored pill per workspace, with agent status, a sidebar filter and subagent-aware session lists.

## Features

- **Workspace tabs** — one colored pill per workspace/environment. Click switches the sidebar filter to that workspace and opens its last root thread; if the thread is already open nothing navigates.
- **Status dot** — black idle, green while working (including background agents/workflows/commands/plan mode), red on error, amber `?` when the agent waits for your answer. Tooltip lists background activity. The green working pulse is kept even under `prefers-reduced-motion`.
- **Counters** — white session count on each tab; the **All** tab shows the total number of sessions.
- **Quick switcher (`Ctrl+K` / `⌘K`)** — opens from the toolbar search button or hotkey. Searches **all sessions and workspaces** through the server (`threads.search`): every project, active and archived threads, titles and message contents. Shows Workspaces / Sessions / Archived sections, message snippets with highlighted terms, and jumps to the matched message (`messageSeq`) when opened. Empty query shows Pinned workspaces, per-window Recent history and All sessions; supports `↑/↓/Home/End/Enter/Esc`, mouse/touch and WAI-ARIA combobox/listbox.
- **Chevron menu** (active tab) — the workspace's threads as cards (title, relative time, agent icon, model, background activity), unread sessions bold, subagents included, with live search by title or id and full keyboard navigation.
- **Color palette** — pick any of the 18 palette colors (or a random one) from the tab menu.
- **Tab menu** (⋯) — color palette, rename (inline input or `F2` / double-click), pin/unpin, new workspace, new thread, close workspace.
- **`+` menu (left edge of the bar)** — new chat in the active workspace, new workspace, or new chat in any project (project picker).
- **Pinned tabs & drag reorder** — pinned tabs come first; reorder tabs with mouse drag, or on touch/pen with **long-press (380 ms) then drag** (haptic feedback, drop indicator, rAF edge auto-scroll, sticky drop target). Pinned and unpinned groups are independent; order, pins and state are shared across windows via the plugin server kv.
- **Touch targets (Android / coarse pointer)** — bar height grows to 44 dp and the search/burger/plus controls get **44×44 dp** physical hit areas (negative margins keep the 36 dp visual pitch). Workspace tabs keep their compact 26/32 dp visual height with a full-bar transparent hit slop; every tab has an accessible name via `aria-label` and meets WCAG 2.2 AA 24 dp targets.
- **Mouse actions** — right-click a tab opens its menu, middle-click closes the workspace.
- **Burger** (≡) — lists **all open workspace tabs** in strip order, UI language switch (`Auto` / English / Русский), and **Restore closed** — opens a list of closed tabs and restores **one tab at a time** via atomic `unhideWorkspace`.
- **⊕ New workspace** — creates a new `SPACE N` workspace in the personal project and activates it.
- **All view badges** — with the All tab selected, every session row in the sidebar gets a mini workspace pill in the workspace's own color.
- **Agent icon + model label** — sidebar session rows show the agent/provider icon instead of the project icon, plus the session's short model name in tiny text next to the project name.
- **Keyboard shortcuts** — `Alt+1…9` switches to the N-th workspace tab, `Alt+0` selects All, `Alt+←/→` cycles through tabs, `Ctrl+Tab` / `Ctrl+Shift+Tab` cycles workspaces, `F2` renames the active workspace. On narrow windows (<640 px) / Android APK inactive tabs stay compact but keep the first 5 characters of the workspace name next to the dot and count, while the active tab keeps its full label. The strip follows WAI-ARIA Tabs: focus a tab, then `←/→`, `Home/End`, `Delete` closes, `Shift+F10` opens the tab menu. In the session list/quick switcher: `↑/↓/Home/End`, `Enter` opens the highlighted item.
- **New thread in the active workspace** — the sidebar "New dialog" button and empty-workspace navigation pin the composer to the active workspace (`projectId` + `environmentId`).
- **Subagents and shelves** — child threads follow their root ancestor's workspace; the collapsed `Active (N)` sidebar shelf auto-expands when the active workspace has sessions.
- **Theme & font** — popup/menu/input/hover/border colors follow BB theme CSS tokens (`--popover`, `--popover-foreground`, `--surface-recessed-solid`, `--border`, `--accent`, `--subtle-foreground`) with dark fallbacks; compact bar keeps the Duet dark look. JetBrains Mono (Latin + Cyrillic woff2, SIL OFL 1.1) is embedded in the bundle — no external/CDN requests.
- Works on desktop, web and Android APK; safe-area insets are respected without double-offsetting BB's own layout (fixes the Android top gap), and the quick switcher stays open when the Android soft keyboard resizes the viewport.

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

`npm test` builds the plugin, compiles `touchGesture.ts` for unit tests and runs:
- `tests/server.test.mjs` — shared state (concurrency, revisioning, prune, broken kv, queue, dispose, atomic move/unhide);
- `tests/touchGesture.test.mjs` — pure touch gesture FSM (tap, scroll cancel, long-press, drag, reorder, cancel, pointer isolation).

### Real Android device e2e

`tests/android/device-e2e.mjs` drives the BB Android app through real ADB/InputManager touch injection, UIAutomator dumps and screenshots (no WebView debugging required):

```sh
node tests/android/device-e2e.mjs
# env: ADB_BIN, ADB_SERIAL, ANDROID_PACKAGE (default app.getbb.mobile)
```

It checks 44×44 dp bar controls, accessible tab names/targets, quick switcher + IME resize, global search results, long-press drag reorder + restore, horizontal scroll without reorder, order persistence across app restart, crash logcat and gfxinfo metrics. Artifacts (screenshots, JSON results, raw device/gfxinfo dump) are written to `tests/android/artifacts/` (ignored by git; contains device/session data). See `docs/ANDROID_TOUCH_REPORT.md` for the latest run on a physical Samsung SM-G973F (Android 12).

## State

Shared tab state (`hidden`, `colors`, `createdIds`, `pinned`, `order`, `lang`, monotonic `revision`) lives in the plugin server kv via RPC, so every window and browser sees the same tabs and colors. `activeEnv`, `lastThread` and quick-switcher history are per-window (`sessionStorage`). Close/unhide, pin, reorder, prune and add-created use atomic mutations with a revision/epoch guard against late focus resyncs.

## UI language

`Auto` (follows the browser/BB language), English, or Русский. The choice is stored on the server and shared by all windows.

## Structure

- `app.tsx` — plugin UI (React), sidebar filter/badges, RPC calls, touch drag adapter
- `touchGesture.ts` — pure touch gesture state machine (`idle → pressing → dragging`) with effect list
- `design.ts` — design system: tokens (colors, sizes, radii, typography, shadows), all styles and global CSS
- `font.ts` — embedded JetBrains Mono woff2 subsets (offline)
- `server.ts` — RPC contract and kv-backed shared state (`getState`, `hideWorkspace`, `unhideWorkspace`, `setHidden`, `pruneHidden`, `setColor`, `setCreated`, `pruneCreated`, `addCreated`, `setPinnedOne`, `setPinned`, `movePinned`, `setOrder`, `moveOrder`, `setLang`)
- `tests/` — server + touch FSM unit tests; `tests/android/` — real-device e2e harness and local artifacts
- `package.json` — plugin metadata and scripts
