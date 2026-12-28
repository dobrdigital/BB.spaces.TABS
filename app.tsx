// tabs-top — Duet-style workspace tabs pinned to the top of the BB window.
//
// Features: colored pills (one per workspace/environment), click switches the
// workspace (sidebar filters to its threads, last-opened thread reopens),
// status dot (black idle / green blinking working / red needs-attention),
// per-tab menu (change color / rename inline / new workspace / new thread /
// close), burger overflow menu, ⊕ create, ⟳ restore closed.
// State shared across windows via the plugin server kv (RPC).
// UI language: English default, Russian switchable (burger menu).
import { definePluginApp, experimental_showErrorToast, experimental_useProviders, experimental_useSidebarThreads, useBbNavigate, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import { Component, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { idleTouchState, reduceTouch, TOUCH_CONFIG, type TouchEffect, type TouchEvent as TouchGestureEvent, type TouchState, type TouchTarget } from "./touchGesture";
import { ds, dropLineShadow, globalCss, interactions, menuItemStyle, palette, pendingBadge, pillStyle, statusDotBase, statusDotInner, style, swatchStyle, threadDotColor } from "./design";

const STORAGE_KEY = "tabs-top.activeEnv";
const LAST_THREAD_KEY = "tabs-top.lastThread";
const QUICK_HISTORY_KEY = "tabs-top.quickHistory";
const MAX_ENVS = 50;

type Lang = "en" | "ru";
type LangPref = Lang | "auto";

const T = {
  all: { en: "All", ru: "Все" },
  tabsLabel: { en: "Workspaces", ru: "Воркспейсы" },
  sessionsLabel: { en: "Sessions", ru: "Сессии" },
  needsInput: { en: "Needs input", ru: "Ждёт ответа" },
  dotsTitle: { en: "Tab menu", ru: "Меню вкладки" },
  changeColor: { en: "Change color", ru: "Сменить цвет" },
  colorTitle: { en: "Tab color", ru: "Цвет вкладки" },
  randomColor: { en: "Random color", ru: "Случайный цвет" },
  searchThreads: { en: "Search sessions…", ru: "Поиск сессий…" },
  noSessions: { en: "No sessions found", ru: "Сессии не найдены" },
  rename: { en: "Rename workspace", ru: "Переименовать воркспейс" },
  pin: { en: "Pin tab", ru: "Закрепить вкладку" },
  unpin: { en: "Unpin tab", ru: "Открепить вкладку" },
  newWorkspace: { en: "New workspace", ru: "Новый воркспейс" },
  newThread: { en: "New thread", ru: "Новый тред" },
  closeWorkspace: { en: "Close workspace", ru: "Закрыть воркспейс" },
  burgerTitle: { en: "All tabs", ru: "Все вкладки" },
  plusTitle: { en: "New…", ru: "Создать…" },
  newChat: { en: "New chat", ru: "Новый чат" },
  newChatDefault: { en: "Default workspace", ru: "Воркспейс по умолчанию" },
  chooseProject: { en: "New chat in project…", ru: "Новый чат в проекте…" },
  projects: { en: "Projects", ru: "Проекты" },
  back: { en: "Back", ru: "Назад" },
  loading: { en: "Loading…", ru: "Загрузка…" },
  noProjects: { en: "No projects", ru: "Нет проектов" },
  loadProjectsFail: { en: "Failed to load projects", ru: "Не удалось загрузить проекты" },
  quickSwitcher: { en: "Quick switcher", ru: "Быстрый переход" },
  quickSearch: { en: "Search sessions and workspaces…", ru: "Поиск по сессиям и воркспейсам…" },
  quickPinned: { en: "Pinned workspaces", ru: "Закреплённые воркспейсы" },
  quickHistory: { en: "Recent", ru: "Недавние" },
  quickWorkspaces: { en: "Workspaces", ru: "Воркспейсы" },
  quickSessions: { en: "Sessions", ru: "Сессии" },
  quickArchived: { en: "Archived", ru: "Архивные" },
  quickSearching: { en: "Searching all sessions…", ru: "Поиск по всем сессиям…" },
  quickAllSessions: { en: "All sessions", ru: "Все сессии" },
  quickNoResults: { en: "Nothing found", ru: "Ничего не найдено" },
  quickHint: { en: "navigate · Enter open · Esc close", ru: "выбор · Enter открыть · Esc закрыть" },
  chevronTitle: { en: "Workspace threads", ru: "Треды этого воркспейса" },
  restore: { en: "Restore closed", ru: "Вернуть закрытые" },
  noClosedTabs: { en: "No closed tabs", ru: "Нет закрытых вкладок" },
  newThreadIn: { en: "New thread in this workspace", ru: "Новый тред в этом воркспейсе" },
  createFail: { en: "Failed to create workspace", ru: "Не удалось создать воркспейс" },
  renameFail: { en: "Failed to rename workspace", ru: "Не удалось переименовать воркспейс" },
  saveFail: { en: "Failed to save tab state", ru: "Не удалось сохранить состояние вкладок" },
  renamePrompt: { en: "New workspace name", ru: "Новое имя воркспейса" },
  langItem: { en: "Русский", ru: "English" },
  langAuto: { en: "Auto", ru: "Авто" },
} as const;

const tr = (lang: Lang, key: keyof typeof T, n?: number): string => {
  const v = T[key][lang] ?? T[key].en;
  return n === undefined ? v : v.replace("$", String(n));
};

// Inline Lucide icons (ISC license, lucide-static v0.468.0) used in menus and
// hints; replaces emoji glyphs with crisp themeable vectors.
type IconName =
  | "sparkles"
  | "message-square-plus"
  | "circle-plus"
  | "folder-open"
  | "chevron-right"
  | "arrow-left"
  | "rotate-ccw"
  | "globe"
  | "dices"
  | "palette"
  | "pencil"
  | "pin"
  | "pin-off"
  | "message-square"
  | "x"
  | "arrow-up-down";

function Icon({ name, size = 14, strokeWidth = 2 }: { name: IconName; size?: number; strokeWidth?: number }) {
  let body: ReactNode = null;
  switch (name) {
    case "sparkles":
      body = (
        <>
          <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
          <path d="M20 3v4" />
          <path d="M22 5h-4" />
          <path d="M4 17v2" />
          <path d="M5 18H3" />
        </>
      );
      break;
    case "message-square-plus":
      body = (
        <>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M12 7v6" />
          <path d="M9 10h6" />
        </>
      );
      break;
    case "circle-plus":
      body = (
        <>
          <circle cx="12" cy="12" r="10" />
          <path d="M8 12h8" />
          <path d="M12 8v8" />
        </>
      );
      break;
    case "folder-open":
      body = <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />;
      break;
    case "chevron-right":
      body = <path d="m9 18 6-6-6-6" />;
      break;
    case "arrow-left":
      body = (
        <>
          <path d="m12 19-7-7 7-7" />
          <path d="M19 12H5" />
        </>
      );
      break;
    case "rotate-ccw":
      body = (
        <>
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
        </>
      );
      break;
    case "globe":
      body = (
        <>
          <circle cx="12" cy="12" r="10" />
          <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
          <path d="M2 12h20" />
        </>
      );
      break;
    case "dices":
      body = (
        <>
          <rect width="12" height="12" x="2" y="10" rx="2" ry="2" />
          <path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6" />
          <path d="M6 18h.01" />
          <path d="M10 14h.01" />
          <path d="M15 6h.01" />
          <path d="M18 9h.01" />
        </>
      );
      break;
    case "palette":
      body = (
        <>
          <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
          <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
          <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
          <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
          <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
        </>
      );
      break;
    case "pencil":
      body = (
        <>
          <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
          <path d="m15 5 4 4" />
        </>
      );
      break;
    case "pin":
      body = (
        <>
          <path d="M12 17v5" />
          <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
        </>
      );
      break;
    case "pin-off":
      body = (
        <>
          <path d="M12 17v5" />
          <path d="M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89" />
          <path d="m2 2 20 20" />
          <path d="M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11" />
        </>
      );
      break;
    case "message-square":
      body = <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />;
      break;
    case "x":
      body = (
        <>
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </>
      );
      break;
    case "arrow-up-down":
      body = (
        <>
          <path d="m21 16-4 4-4-4" />
          <path d="M17 20V4" />
          <path d="m3 8 4-4 4 4" />
          <path d="M7 4v16" />
        </>
      );
      break;
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {body}
    </svg>
  );
}



// "openrouter/anthropic/claude-haiku-latest" -> "claude-haiku",
// "ollama/qwen2.5:0.5b" -> "qwen2.5:0.5b" — a short model label for a row.
function shortModel(raw?: string | null): string {
  if (!raw) return "";
  const parts = raw.split("/").filter(Boolean);
  let s = parts.length > 0 ? parts[parts.length - 1] : raw;
  s = s.replace(/-latest$/i, "").replace(/:(free|beta)$/i, "");
  return s;
}

function activityText(a?: { workflows?: number; backgroundAgents?: number; backgroundCommands?: number; planMode?: number } | null): string {
  if (!a) return "";
  const parts: string[] = [];
  if (a.backgroundAgents) parts.push(`${a.backgroundAgents} agent${a.backgroundAgents > 1 ? "s" : ""}`);
  if (a.workflows) parts.push(`${a.workflows} workflow${a.workflows > 1 ? "s" : ""}`);
  if (a.backgroundCommands) parts.push(`${a.backgroundCommands} cmd${a.backgroundCommands > 1 ? "s" : ""}`);
  if (a.planMode) parts.push("plan");
  return parts.join(" · ");
}

function shortAgo(ts: number): string {
  const diff = Date.now() - ts;
  if (!Number.isFinite(diff) || diff < 0) return "";
  const m = Math.floor(diff / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

let renameMeasureCtx: CanvasRenderingContext2D | null = null;

// Size the inline rename field to the tab name (capped to the viewport) so a
// long name is not clipped on the right while editing.
function renameWidthFor(value: string): number {
  const minW = ds.sizes.renameInputWidth;
  const viewport = typeof window !== "undefined" ? window.innerWidth : 1024;
  const maxW = Math.max(minW, Math.min(560, viewport - ds.sizes.edgeMargin * 2 - ds.gaps.menu * 2 - 2));
  let textW = value.length * 8.5;
  try {
    if (!renameMeasureCtx) renameMeasureCtx = document.createElement("canvas").getContext("2d");
    if (renameMeasureCtx) {
      renameMeasureCtx.font = `${ds.typography.sizes.input}px ${ds.typography.family}`;
      textW = renameMeasureCtx.measureText(value).width;
    }
  } catch {
    // fall back to the character estimate above
  }
  return Math.min(maxW, Math.max(minW, Math.ceil(textW) + 24));
}

type QuickSearchThread = {
  id: string;
  title?: string | null;
  titleFallback?: string | null;
  updatedAt?: number;
  providerId?: string | null;
  parentThreadId?: string | null;
  environmentId?: string | null;
  environmentName?: string | null;
  environmentPath?: string | null;
  status?: string | null;
  runtimeStatus?: string | null;
  hasPendingInteraction?: boolean;
  isUnread?: boolean;
  activity?: SidebarThread["activity"] | null;
};

type QuickSearchMatch = { text?: string; sourceKind?: string; sourceSeq?: number | null };
type ServerSearchResult = { thread: QuickSearchThread; matches?: QuickSearchMatch[] };
type QuickSearchState = {
  query: string;
  loading: boolean;
  failed: boolean;
  active: ServerSearchResult[];
  archived: ServerSearchResult[];
};

type QuickItem = {
  key: string;
  domId: string;
  kind: "workspace" | "thread";
  envId: string;
  label: string;
  envLabel?: string;
  updatedAt?: number;
  snippet?: string;
  messageSeq?: number;
  archived?: boolean;
  env?: EnvironmentRow;
  thread?: QuickSearchThread;
};

type QuickRow = { kind: "header"; label: string } | { kind: "item"; item: QuickItem };

// Highlight every query token occurrence inside a result title.
function highlightText(text: string, query: string, highlightStyle: CSSProperties): ReactNode {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || !text) return text;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let pos = 0;
  let key = 0;
  while (pos < text.length) {
    let best = -1;
    let bestLen = 0;
    for (const tok of tokens) {
      const idx = lower.indexOf(tok, pos);
      if (idx >= 0 && (best < 0 || idx < best || (idx === best && tok.length > bestLen))) {
        best = idx;
        bestLen = tok.length;
      }
    }
    if (best < 0) {
      parts.push(text.slice(pos));
      break;
    }
    if (best > pos) parts.push(text.slice(pos, best));
    parts.push(
      <span key={key++} style={highlightStyle}>
        {text.slice(best, best + bestLen)}
      </span>,
    );
    pos = best + bestLen;
  }
  return parts.length > 0 ? parts : text;
}

type ColorMap = Record<string, string>;

// Colors assigned locally but not yet persisted to the server kv.
const unpersistedColors = new Map<string, string>();

function pickColor(envId: string, map: ColorMap): string {
  if (map[envId]) return map[envId];
  const color = palette[Math.floor(Math.random() * palette.length)];
  map[envId] = color;
  unpersistedColors.set(envId, color);
  return color;
}

function nextSpaceName(existing: EnvironmentRow[]): string {
  // Derive the next number from existing SPACE names across ALL environments.
  let max = 0;
  for (const env of existing) {
    const m = /^SPACE (\d+)$/i.exec((env.name ?? "").trim());
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `SPACE ${max + 1}`;
}

type SidebarThread = {
  id: string;
  projectId: string;
  providerId?: string | null;
  title: string | null;
  titleFallback?: string | null;
  parentThreadId?: string | null;
  updatedAt: number;
  isHidden?: boolean;
  isArchived?: boolean;
  isUnread?: boolean;
  hasPendingInteraction?: boolean;
  activity?: { workflows?: number; backgroundAgents?: number; backgroundCommands?: number; planMode?: number } | null;
  runtimeStatus?: string | null;
  environment?: { id: string } | null;
};

type EnvironmentRow = {
  id: string;
  name: string | null;
  path: string | null;
  projectId: string;
  hostId?: string;
  status?: string | null;
  environmentProviderId?: string | null;
};

function baseLabel(env: EnvironmentRow): string {
  if (env.name) return env.name;
  if (env.path) {
    const parts = env.path.split(/[\\/]+/).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return env.id.slice(0, 8);
}

function labelOf(env: EnvironmentRow, envThreads?: SidebarThread[]): string {
  const base = baseLabel(env);
  // Auto personal-workspace environments are named/pathed after their thread
  // ("thr_…"); show that thread's title instead of the raw id. Prefer a root
  // session so a noisy subagent never renames the workspace tab.
  if (/^thr_[a-z0-9]+$/i.test(base)) {
    const latest = envThreads?.find((t) => !t.parentThreadId) ?? envThreads?.[0];
    if (latest) return latest.title ?? latest.id;
  }
  return base;
}

// A subagent's own environment may differ from its parent's; it is shown under
// its ROOT ancestor's workspace everywhere (threadsByEnv / sidebar filter).
function resolveThreadEnv(t: SidebarThread, byId: Map<string, SidebarThread>): string | null {
  let cur = t;
  const seen = new Set<string>();
  while (cur.parentThreadId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const parent = byId.get(cur.parentThreadId);
    if (!parent) break;
    cur = parent;
  }
  return cur.environment?.id ?? t.environment?.id ?? null;
}

function commonAncestor(nodes: Element[]): HTMLElement | null {
  if (nodes.length < 2) return null;
  let anc: HTMLElement | null = nodes[0].parentElement;
  for (const n of nodes) while (anc && !anc.contains(n)) anc = anc.parentElement;
  return anc;
}

function currentThreadIdFromLocation(): string | null {
  const m = window.location.pathname.match(/\/threads\/([a-zA-Z0-9_]+)/);
  return m ? m[1] : null;
}

// Shared history patch with reference counting: multiple hook instances
// never overwrite each other's wrappers, cleanup removes only the listener.
const historyListeners = new Set<() => void>();
let historyPatched = false;
let historyOrigPush: typeof window.history.pushState | null = null;
let historyOrigReplace: typeof window.history.replaceState | null = null;
function useCurrentThreadId(): string | null {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const listener = () => setPath(window.location.pathname);
    historyListeners.add(listener);
    if (!historyPatched) {
      historyPatched = true;
      const origPush = window.history.pushState;
      const origReplace = window.history.replaceState;
      historyOrigPush = origPush;
      historyOrigReplace = origReplace;
      window.history.pushState = (...args) => {
        const result = origPush.apply(window.history, args);
        historyListeners.forEach((fn) => fn());
        return result;
      };
      window.history.replaceState = (...args) => {
        const result = origReplace.apply(window.history, args);
        historyListeners.forEach((fn) => fn());
        return result;
      };
    }
    window.addEventListener("popstate", listener);
    return () => {
      historyListeners.delete(listener);
      if (historyListeners.size === 0 && historyPatched) {
        if (historyOrigPush) window.history.pushState = historyOrigPush;
        if (historyOrigReplace) window.history.replaceState = historyOrigReplace;
        historyOrigPush = null;
        historyOrigReplace = null;
        historyPatched = false;
      }
      window.removeEventListener("popstate", listener);
    };
  }, []);
  return useMemo(() => currentThreadIdFromLocation(), [path]);
}

function ShellShift() {
  // No external font/CDN requests: use locally installed JetBrains Mono if
  // present, otherwise the bundled system monospace stack (offline/CSP-safe).
  return <style>{globalCss}</style>;
}

type WorkspaceState = "idle" | "working" | "error" | "pending";

function workspaceState(envThreads: SidebarThread[]): WorkspaceState {
  let working = false;
  for (const t of envThreads) {
    if (t.hasPendingInteraction) return "pending";
    const state = typeof t.runtimeStatus === "string" ? t.runtimeStatus : null;
    if (state === "error") return "error";
    if (state === "active" || state === "starting" || state === "stopping" || state === "provisioning" || state === "waiting-for-host") working = true;
    const act = t.activity;
    if (act && ((act.workflows ?? 0) > 0 || (act.backgroundAgents ?? 0) > 0 || (act.backgroundCommands ?? 0) > 0 || (act.planMode ?? 0) > 0)) working = true;
  }
  return working ? "working" : "idle";
}

// Status dot: the black idle dot is the backing layer (bigger); green/red
// render on top of it at the regular size. Pending input gets a "?" badge.
function StatusDot({
  state,
  size = ds.sizes.statusDotSize,
  onDark = false,
  title,
}: {
  state: WorkspaceState;
  size?: number;
  onDark?: boolean;
  title?: string;
}) {
  if (state === "pending") return <span style={pendingBadge(size)} title={title}>?</span>;
  const innerStyle = statusDotInner(state, size, onDark);
  return <span style={statusDotBase(size)}>{innerStyle && <span style={innerStyle} />}</span>;
}

class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    const e = error as Error;
    return { error: ((e?.stack ?? String(error)) as string).slice(0, 500) };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={style.errorToast}>
          <span>tabs-top error: {this.state.error}</span>
          <button type="button" style={style.retryButton} onClick={() => this.setState({ error: null })}>
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function WorkspaceTabs() {
  const { threads, status: threadsStatus } = experimental_useSidebarThreads({
    experimental_lifecycles: ["active", "archived"],
  });
  const providersState = experimental_useProviders();
  const navigate = useBbNavigate();
  const sdk = useSdk();
  const rpc = useRpc<typeof rpcContract>();
  const [environments, setEnvironments] = useState<EnvironmentRow[] | null>(null);
  const [langPref, setLangPref] = useState<LangPref>("en");
  const [lang, setLang] = useState<Lang>("en");
  const [stateLoaded, setStateLoaded] = useState(false);
  // Shared tab state (server kv): hidden workspaces + colors are the same in
  // every window/browser; activeEnv and lastThread stay per window.
  const [hiddenEnvs, setHiddenEnvs] = useState<string[]>([]);
  const [createdIds, setCreatedIds] = useState<string[]>([]);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [modelTick, setModelTick] = useState(0);
  const modelCacheRef = useRef<Map<string, string>>(new Map());
  const modelsAskedRef = useRef<Map<string, number>>(new Map());
  const colorMapRef = useRef<ColorMap>({});
  const [colorTick, setColorTick] = useState(0);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const [activeEnv, setActiveEnvState] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const setActiveEnv = (envId: string) => {
    setActiveEnvState(envId);
    try {
      if (envId === "") window.sessionStorage.removeItem(STORAGE_KEY);
      else window.sessionStorage.setItem(STORAGE_KEY, envId);
    } catch {
      // private mode: session-only
    }
  };

  // Last thread the user actually opened per workspace: switching back to a
  // tab reopens it (subagent/background threads never hijack the tab).
  const [lastThread, setLastThread] = useState<Record<string, string>>(() => {
    try {
      const raw = window.sessionStorage.getItem(LAST_THREAD_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  const [menu, setMenu] = useState<{ envId: string; x: number; y: number } | null>(null);
  const [threadMenu, setThreadMenu] = useState<{ envId: string; x: number; y: number } | null>(null);
  const [burger, setBurger] = useState<{ x: number; y: number; ids: string[]; view: "main" | "closed" } | null>(null);
  const [renaming, setRenaming] = useState<{ envId: string; value: string; x: number; y: number } | null>(null);
  const [paletteFor, setPaletteFor] = useState<{ envId: string; x: number; y: number } | null>(null);
  const [plusMenu, setPlusMenu] = useState<{
    x: number;
    y: number;
    view: "main" | "projects";
    projects: { id: string; name: string }[];
    loading: boolean;
  } | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState("");
  const [quickSel, setQuickSel] = useState(0);
  const [quickHistory, setQuickHistory] = useState<string[]>(() => {
    try {
      const raw = window.sessionStorage.getItem(QUICK_HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string").slice(0, 30) : [];
    } catch {
      return [];
    }
  });
  const [quickSearch, setQuickSearch] = useState<QuickSearchState>({
    query: "",
    loading: false,
    failed: false,
    active: [],
    archived: [],
  });
  const [threadQuery, setThreadQuery] = useState("");
  const [threadSel, setThreadSel] = useState(0);
  const [, setClockTick] = useState(0);
  const [dragEnv, setDragEnv] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<{ envId: string; after: boolean } | null>(null);
  const touchStateRef = useRef<TouchState>(idleTouchState);
  const touchTimerRef = useRef<number | null>(null);
  const touchElRef = useRef<HTMLElement | null>(null);
  const suppressClickUntilRef = useRef(0);
  const suppressContextUntilRef = useRef(0);
  const autoScrollDirRef = useRef(0);
  const autoScrollRafRef = useRef<number | null>(null);
  const touchDispatchRef = useRef<(event: TouchGestureEvent) => void>(() => {});
  const touchActionsRef = useRef<{
    pinnedIds: string[];
    reorderTabs: (draggedId: string, targetId: string, after: boolean) => void;
  }>({ pinnedIds: [], reorderTabs: () => {} });
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const creatingRef = useRef(false);
  const reqSeqRef = useRef(0);
  const loadSeqRef = useRef(0);
  const mutationEpochRef = useRef(0);
  const lastRevisionRef = useRef(-1);
  const pendingRef = useRef({ hidden: 0, created: 0, pinned: 0, order: 0, colors: 0, lang: 0 });
  const refreshEnvsRef = useRef<() => void>(() => {});

  const currentThreadId = useCurrentThreadId();
  const activeEnvRef = useRef(activeEnv);
  activeEnvRef.current = activeEnv;

  // Resolve the language preference ("auto" follows the system/browser UI
  // language) into the effective two-letter UI language.
  useEffect(() => {
    const apply = () => {
      if (langPref === "auto") {
        const nav = typeof navigator !== "undefined" ? (navigator.language || "").toLowerCase() : "";
        setLang(nav.startsWith("ru") ? "ru" : "en");
      } else {
        setLang(langPref);
      }
    };
    apply();
    if (langPref !== "auto") return;
    window.addEventListener("languagechange", apply);
    return () => window.removeEventListener("languagechange", apply);
  }, [langPref]);

  // Load shared state once + resync on window focus (other windows may have
  // changed hidden tabs, colors, pins, order or language meanwhile). A stale
  // response never overwrites a newer load or an in-flight local mutation.
  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | undefined;
    const load = () => {
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      const seq = ++loadSeqRef.current;
      const epoch = mutationEpochRef.current;
      rpc.call("getState", null).then((state) => {
        if (cancelled || seq !== loadSeqRef.current) return;
        if (typeof state.revision === "number" && state.revision < lastRevisionRef.current) return;
        const p = pendingRef.current;
        if (epoch !== mutationEpochRef.current || Object.values(p).some((v) => v > 0)) {
          retryTimer = window.setTimeout(load, 250);
          return;
        }
        if (typeof state.revision === "number") lastRevisionRef.current = state.revision;
        if (p.hidden === 0) setHiddenEnvs(state.hidden);
        if (p.created === 0) setCreatedIds(state.createdIds);
        if (p.pinned === 0) setPinnedIds(Array.isArray(state.pinned) ? state.pinned : []);
        if (p.order === 0) setOrderIds(Array.isArray(state.order) ? state.order : []);
        if (p.colors === 0) {
          // Replace local colors with the authoritative server map and drop any
          // random picks made before the state arrived (they must not overwrite
          // server colors).
          unpersistedColors.clear();
          colorMapRef.current = { ...state.colors };
          setColorTick((v) => v + 1);
        }
        if (p.lang === 0) setLangPref(state.lang);
        setStateLoaded(true);
        refreshEnvsRef.current?.();
      }).catch(() => {
        if (cancelled) return;
        retryTimer = window.setTimeout(load, 3000);
      });
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      window.removeEventListener("focus", load);
    };
  }, [rpc]);

  // Fetch environments with pagination (>MAX_ENVS workspaces supported). A
  // failed page rejects the whole refresh and leaves the current list intact
  // (never commits a partial list that would drop tabs or prune hidden ids).
  const envIdsKey = useMemo(
    () =>
      Array.from(
        new Set(
          (threads as readonly SidebarThread[]).map((t) => t.environment?.id).filter((x): x is string => typeof x === "string"),
        ),
      ).join(","),
    [threads],
  );
  const createdKey = createdIds.join(",");
  const fetchAllEnvironments = async (): Promise<EnvironmentRow[]> => {
    const out: EnvironmentRow[] = [];
    for (let offset = 0; ; offset += MAX_ENVS) {
      const page = (await sdk.environments.list({ limit: MAX_ENVS, offset })) as EnvironmentRow[];
      out.push(...page);
      if (page.length < MAX_ENVS) return out;
    }
  };
  const refreshEnvironments = () => {
    const seq = ++reqSeqRef.current;
    void fetchAllEnvironments()
      .then((rows) => {
        if (seq !== reqSeqRef.current) return;
        setEnvironments(rows);
      })
      .catch(() => undefined);
  };
  refreshEnvsRef.current = refreshEnvironments;
  useEffect(() => {
    void refreshEnvironments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envIdsKey, createdKey, sdk]);

  // All sidebar rows (active + archived) for filtering/DOM metadata, while
  // tabs/counters/menus stay on active sessions only.
  const sidebarThreads = useMemo(
    () => ((threads ?? []) as readonly SidebarThread[]).filter((t) => !t.isHidden),
    [threads],
  );
  const visibleThreads = useMemo(() => sidebarThreads.filter((t) => !t.isArchived), [sidebarThreads]);
  const threadById = useMemo(() => new Map(visibleThreads.map((t) => [t.id, t])), [visibleThreads]);
  const sidebarThreadById = useMemo(() => new Map(sidebarThreads.map((t) => [t.id, t])), [sidebarThreads]);

  // Subagents live in the sidebar nested under their parent session, so they
  // must be attributed to the workspace their ROOT ancestor is in — even if
  // the child thread's own environment differs (common when the parent moved
  // workspaces after the subagent was spawned).
  const sidebarEnvOfThread = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of sidebarThreads) {
      const envId = resolveThreadEnv(t, sidebarThreadById);
      if (envId) map.set(t.id, envId);
    }
    return map;
  }, [sidebarThreads, sidebarThreadById]);

  const envOfThread = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of visibleThreads) {
      const envId = sidebarEnvOfThread.get(t.id);
      if (envId) map.set(t.id, envId);
    }
    return map;
  }, [visibleThreads, sidebarEnvOfThread]);

  const threadsByEnv = useMemo(() => {
    const map = new Map<string, SidebarThread[]>();
    for (const t of visibleThreads) {
      const envId = envOfThread.get(t.id);
      if (!envId) continue;
      const arr = map.get(envId) ?? [];
      arr.push(t);
      map.set(envId, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => b.updatedAt - a.updatedAt);
    return map;
  }, [visibleThreads, envOfThread]);

  // Only RESOLVED workspace envs become tabs: a subagent's own raw environment
  // must not create a phantom empty tab when its root lives elsewhere.
  const threadEnvIds = useMemo(() => new Set(envOfThread.values()), [envOfThread]);

  const list = useMemo(() => {
    // Closed tabs must not flash before the server state arrives.
    if (!stateLoaded) return [];
    const rows = (environments ?? []).filter(
      (env) => !(hiddenEnvs ?? []).includes(env.id) && (threadEnvIds.has(env.id) || (createdIds ?? []).includes(env.id)),
    );
    // Pinned tabs come first (in the order they were pinned); unpinned tabs
    // follow the server-stored manual order (dragged by the user), and the
    // rest keep the server order.
    const pinIdx = new Map(pinnedIds.map((id, i) => [id, i]));
    const ordIdx = new Map(orderIds.map((id, i) => [id, i]));
    return rows.sort((a, b) => {
      const pa = pinIdx.get(a.id) ?? Infinity;
      const pb = pinIdx.get(b.id) ?? Infinity;
      if (pa !== pb) return pa - pb;
      if (pa !== Infinity) return 0;
      const oa = ordIdx.get(a.id) ?? Infinity;
      const ob = ordIdx.get(b.id) ?? Infinity;
      return oa === ob ? 0 : oa - ob;
    });
  }, [environments, hiddenEnvs, threadEnvIds, createdIds, pinnedIds, orderIds, stateLoaded]);

  // Drop hidden ids and createdIds of workspaces that no longer exist, so the
  // restore counter and empty-tab registry do not grow with ghosts.
  useEffect(() => {
    if (!stateLoaded || environments === null || environments.length === 0) return;
    const ids = new Set((environments ?? []).map((e) => e.id));
    for (const id of threadEnvIds) ids.add(id);
    const allowed = [...ids];
    const nextHidden = hiddenEnvs.filter((id) => ids.has(id));
    if (nextHidden.length !== hiddenEnvs.length) {
      mutationEpochRef.current++;
      setHiddenEnvs(nextHidden);
      pendingRef.current.hidden++;
      void rpc.call("pruneHidden", { allowed })
        .catch(() => undefined)
        .finally(() => { pendingRef.current.hidden--; });
    }
    const nextCreated = createdIds.filter((id) => ids.has(id));
    if (nextCreated.length !== createdIds.length) {
      mutationEpochRef.current++;
      setCreatedIds(nextCreated);
      pendingRef.current.created++;
      void rpc.call("pruneCreated", { allowed })
        .catch(() => undefined)
        .finally(() => { pendingRef.current.created--; });
    }
  }, [stateLoaded, environments, hiddenEnvs, createdIds, threadEnvIds, rpc]);

  // Fetch each session's model from its latest turn request event and cache
  // it for the sidebar row labels. A thread is re-queried after it changes
  // (updatedAt), so new turns with another model update the label.
  useEffect(() => {
    const missing = visibleThreads.filter((t) => modelsAskedRef.current.get(t.id) !== t.updatedAt);
    if (missing.length === 0) return;
    if (typeof sdk.threads?.events?.list !== "function") return;
    let dirty = false;
    for (const t of missing) modelsAskedRef.current.set(t.id, t.updatedAt);
    let cursor = 0;
    const worker = async () => {
      while (cursor < missing.length) {
        const t = missing[cursor++];
        if (!aliveRef.current) return;
        try {
          const rows = await sdk.threads.events.list({
            threadId: t.id,
            types: ["client/turn/requested"],
            order: "desc",
            limit: 1,
          });
          const row = rows[0] as { data?: { execution?: { model?: string }; request?: { model?: string } } } | undefined;
          const model = row?.data?.execution?.model ?? row?.data?.request?.model;
          if (typeof model === "string" && model) {
            modelCacheRef.current.set(t.id, model);
            dirty = true;
          }
        } catch {
          // no model info for this thread (yet)
        }
      }
    };
    const workers = Array.from({ length: Math.min(4, missing.length) }, () => worker());
    void Promise.all(workers).then(() => {
      if (dirty && aliveRef.current) setModelTick((v) => v + 1);
    });
  }, [visibleThreads, sdk]);

  // Labels for the sidebar header filter are built from ALL environments, so
  // headers of hidden/deleted workspaces still resolve and get hidden.
  const envLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const env of environments ?? []) map.set(env.id, labelOf(env, threadsByEnv.get(env.id)));
    return map;
  }, [environments, threadsByEnv]);

  // Workspace targeted by the "+" menu: the active tab, or the workspace of
  // the currently open thread when "All" is selected.
  const targetEnvId = activeEnv || (currentThreadId ? envOfThread.get(currentThreadId) ?? "" : "");
  const targetEnvLabel = targetEnvId ? envLabels.get(targetEnvId) ?? "" : "";

  // Reset a stored activeEnv that is not in the visible tab list anymore
  // (closed in another window, deleted, or hidden). Wait until threads and
  // environments are loaded so a slow fetch never resets it spuriously.
  useEffect(() => {
    if (!stateLoaded || environments === null || threadsStatus !== "ready" || activeEnv === "") return;
    if (!list.some((e) => e.id === activeEnv)) setActiveEnv("");
  }, [stateLoaded, environments, threadsStatus, activeEnv, list]);

  // Remember the last ROOT thread opened per workspace (subagents never hijack
  // the tab's default session).
  useEffect(() => {
    if (!currentThreadId) return;
    const thread = threadById.get(currentThreadId);
    if (thread && thread.parentThreadId) return;
    const envId = envOfThread.get(currentThreadId) ?? null;
    if (!envId) return;
    setLastThread((prev) => {
      if (prev[envId] === currentThreadId) return prev;
      return { ...prev, [envId]: currentThreadId };
    });
  }, [currentThreadId, envOfThread, threadById]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(LAST_THREAD_KEY, JSON.stringify(lastThread));
    } catch {
      // session-only
    }
  }, [lastThread]);

  // Per-window session visit history for the quick switcher.
  useEffect(() => {
    if (!currentThreadId) return;
    setQuickHistory((prev) => {
      if (prev[0] === currentThreadId) return prev;
      return [currentThreadId, ...prev.filter((id) => id !== currentThreadId)].slice(0, 30);
    });
  }, [currentThreadId]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(QUICK_HISTORY_KEY, JSON.stringify(quickHistory));
    } catch {
      // session-only
    }
  }, [quickHistory]);

  // Opening a thread from a link, notification, search or history switches the
  // active tab to that thread's workspace (unless "All" is selected).
  useEffect(() => {
    if (!currentThreadId || activeEnv === "" || threadsStatus !== "ready") return;
    const env = envOfThread.get(currentThreadId);
    if (env && env !== activeEnv) setActiveEnv(env);
  }, [currentThreadId, activeEnv, envOfThread, threadsStatus]);

  // Open the new-thread composer pinned to a workspace. Passing projectId is
  // essential: environmentId alone is ignored when the composer currently
  // points at another project (the new thread would land in the remembered
  // workspace instead of the active tab).
  const composeInEnv = (envId: string) => {
    const envRow = (environments ?? []).find((e) => e.id === envId);
    navigate.toCompose({
      environmentId: envId,
      ...(envRow?.projectId ? { projectId: envRow.projectId } : {}),
    });
  };

  const openWorkspace = (envId: string) => {
    // Seamless switch: if a thread of this workspace is already open, only the
    // sidebar filter changes — zero navigation, zero redraw. This also covers
    // an active thread that is not in the plugin's list yet (new/archived).
    if (currentThreadId) {
      const curEnv = envOfThread.get(currentThreadId);
      if (curEnv === envId || curEnv === undefined) return;
    }
    const all = threadsByEnv.get(envId) ?? [];
    const roots = all.filter((t) => !t.parentThreadId);
    const candidates = roots.length > 0 ? roots : all;
    const remembered = lastThread[envId];
    const target = (remembered && candidates.some((t) => t.id === remembered) ? remembered : candidates[0]?.id) ?? null;
    if (target && target !== currentThreadId) navigate.toThread(target);
    if (!target) composeInEnv(envId);
  };

  // A collapsed BB shelf ("Active (N)") does not even mount its rows, so
  // new sessions would be invisible under the active tab. Expand it ONCE per
  // tab switch; if the user collapses it again on the same tab we don't fight.
  const autoExpandedRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeEnv === "") return;
    if (autoExpandedRef.current === activeEnv) return;
    const envThreads = threadsByEnv.get(activeEnv);
    if (!envThreads || envThreads.length === 0) return;
    autoExpandedRef.current = activeEnv;
    const btn = document.querySelector<HTMLButtonElement>('button[data-unparent-shelf="active"]');
    if (btn && btn.getAttribute("aria-expanded") === "false") btn.click();
  }, [activeEnv, threadsByEnv]);

  // Keyboard shortcuts: Alt+1..9 switches to the N-th workspace tab, Alt+0
  // selects \"All\" (no filter), Alt+←/→ cycles through workspace tabs.
  // Ignored while typing in inputs.
  const listRef = useRef(list);
  listRef.current = list;
  const actionsRef = useRef({ setActiveEnv, openWorkspace });
  actionsRef.current = { setActiveEnv, openWorkspace };
  const renameActiveRef = useRef<(() => void) | null>(null);
  const quickOpenRef = useRef(false);
  quickOpenRef.current = quickOpen;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (quickOpenRef.current) {
          setQuickOpen(false);
          setQuickQuery("");
          setQuickSel(0);
          return;
        }
        setMenu(null);
        setBurger(null);
        setThreadMenu(null);
        setRenaming(null);
        setPaletteFor(null);
        setPlusMenu(null);
        setQuickQuery("");
        setQuickSel(0);
        setQuickOpen(true);
        return;
      }
      const inputTarget = e.target as HTMLElement | null;
      if (inputTarget && (inputTarget.tagName === "INPUT" || inputTarget.tagName === "TEXTAREA" || inputTarget.isContentEditable)) return;
      if (e.key === "F2" || e.code === "F2" || e.keyCode === 113) {
        if (renameActiveRef.current) {
          e.preventDefault();
          renameActiveRef.current();
        }
        return;
      }
      // Ctrl+Tab / Ctrl+Shift+Tab cycles workspace tabs (same as Top Tabs /
      // Workspace UI); browsers may reserve it, Electron lets the page see it.
      if (e.ctrlKey && !e.altKey && !e.metaKey && (e.code === "Tab" || e.key === "Tab")) {
        e.preventDefault();
        const arr0 = listRef.current;
        if (arr0.length === 0) return;
        const idx0 = arr0.findIndex((x) => x.id === activeEnvRef.current);
        const step0 = e.shiftKey ? -1 : 1;
        const next0 = idx0 < 0 ? 0 : (idx0 + step0 + arr0.length) % arr0.length;
        const env0 = arr0[next0];
        actionsRef.current.setActiveEnv(env0.id);
        actionsRef.current.openWorkspace(env0.id);
        return;
      }
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const isArrow = e.key === "ArrowLeft" || e.key === "ArrowRight";
      const digit = /^Digit([0-9])$/.exec(e.code)?.[1] ?? (/^[0-9]$/.test(e.key) ? e.key : null);
      if (!digit && !isArrow) return;
      e.preventDefault();
      if (digit === "0") {
        actionsRef.current.setActiveEnv("");
        return;
      }
      if (isArrow) {
        const arr = listRef.current;
        if (arr.length === 0) return;
        const idx = arr.findIndex((x) => x.id === activeEnvRef.current);
        const step = e.key === "ArrowRight" ? 1 : -1;
        const nextIdx = idx < 0 ? (step > 0 ? 0 : arr.length - 1) : (idx + step + arr.length) % arr.length;
        const env = arr[nextIdx];
        actionsRef.current.setActiveEnv(env.id);
        actionsRef.current.openWorkspace(env.id);
        return;
      }
      const env = listRef.current[Number(digit) - 1];
      if (!env) return;
      actionsRef.current.setActiveEnv(env.id);
      actionsRef.current.openWorkspace(env.id);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Mouse wheel over the tab strip scrolls it horizontally (no scrollbar).
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey || e.deltaY === 0) return;
      if (el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const closeWorkspace = (envId: string) => {
    const prev = hiddenEnvs;
    const next = prev.includes(envId) ? prev : [...prev, envId];
    mutationEpochRef.current++;
    setHiddenEnvs(next);
    pendingRef.current.hidden++;
    void rpc.call("hideWorkspace", { envId })
      .catch((error) => {
        if (!aliveRef.current) return;
        setHiddenEnvs(prev);
        experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
      })
      .finally(() => {
        pendingRef.current.hidden--;
      });
    if (activeEnv === envId) setActiveEnv("");
  };

  const togglePin = (envId: string) => {
    const prev = pinnedIds;
    const next = prev.includes(envId) ? prev.filter((x) => x !== envId) : [...prev, envId];
    mutationEpochRef.current++;
    setPinnedIds(next);
    pendingRef.current.pinned++;
    void rpc.call("setPinnedOne", { envId, pinned: next.includes(envId) })
      .catch((error) => {
        if (!aliveRef.current) return;
        setPinnedIds(prev);
        experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
      })
      .finally(() => {
        pendingRef.current.pinned--;
      });
  };

  // Drag-and-drop reorder: pinned tabs reorder inside the pinned group
  // (setPinned), unpinned inside the manual order (setOrder). Crossing the
  // pin boundary is ignored.
  const reorderTabs = (draggedId: string, targetId: string, after: boolean) => {
    if (draggedId === targetId) return;
    const draggedPinned = pinnedIds.includes(draggedId);
    if (draggedPinned !== pinnedIds.includes(targetId)) return;
    if (draggedPinned) {
      const arr = pinnedIds.filter((id) => id !== draggedId);
      let idx = arr.indexOf(targetId);
      if (idx < 0) return;
      if (after) idx++;
      arr.splice(idx, 0, draggedId);
      const prev = pinnedIds;
      mutationEpochRef.current++;
      setPinnedIds(arr);
      pendingRef.current.pinned++;
      void rpc.call("movePinned", { movedId: draggedId, targetId, after })
        .catch((error) => {
          if (!aliveRef.current) return;
          setPinnedIds(prev);
          experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
        })
        .finally(() => {
          pendingRef.current.pinned--;
        });
      return;
    }
    const base = list.filter((e) => !pinnedIds.includes(e.id)).map((e) => e.id);
    const arr = base.filter((id) => id !== draggedId);
    let idx = arr.indexOf(targetId);
    if (idx < 0) return;
    if (after) idx++;
    arr.splice(idx, 0, draggedId);
    const next = [...arr, ...orderIds.filter((id) => !arr.includes(id) && !pinnedIds.includes(id))];
    const prev = orderIds;
    mutationEpochRef.current++;
    setOrderIds(next);
    pendingRef.current.order++;
    void rpc.call("moveOrder", { movedId: draggedId, targetId, after, base })
      .catch((error) => {
        if (!aliveRef.current) return;
        setOrderIds(prev);
        experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
      })
      .finally(() => {
        pendingRef.current.order--;
      });
  };

  touchActionsRef.current = { pinnedIds, reorderTabs };

  // Apply the pure touch-gesture FSM effects to React state / DOM.
  touchDispatchRef.current = (ev: TouchGestureEvent) => {
    const prev = touchStateRef.current;
    const { state: next, effects } = reduceTouch(prev, ev, TOUCH_CONFIG);
    touchStateRef.current = next;
    if (prev.phase === "pressing" && next.phase !== "pressing" && touchTimerRef.current != null) {
      window.clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
    for (const eff of effects as TouchEffect[]) {
      if (eff.type === "start-drag") {
        setDragEnv(eff.envId);
        setDragTarget(null);
        try {
          touchElRef.current?.setPointerCapture(next.pointerId ?? 0);
        } catch {
          // synthetic/unsupported capture: global listeners still handle it
        }
        try {
          navigator.vibrate?.(15);
        } catch {
          // vibration optional
        }
      } else if (eff.type === "update-target") {
        setDragTarget(eff.target ? { envId: eff.target.id, after: eff.target.after } : null);
      } else if (eff.type === "suppress") {
        suppressClickUntilRef.current = Date.now() + eff.clickMs;
        suppressContextUntilRef.current = Date.now() + eff.contextMs;
      } else if (eff.type === "reorder") {
        touchActionsRef.current.reorderTabs(eff.movedId, eff.targetId, eff.after);
      }
    }
    if (prev.phase === "dragging" && next.phase !== "dragging") {
      setDragEnv(null);
      setDragTarget(null);
      autoScrollDirRef.current = 0;
      if (autoScrollRafRef.current != null) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }
      try {
        touchElRef.current?.releasePointerCapture(prev.pointerId ?? 0);
      } catch {
        // ignore
      }
      touchElRef.current = null;
    }
  };

  // Touch/pen drag-reorder: long-press a tab for 380ms, then drag it over
  // another tab of the same group (HTML5 DnD is not available on mobile).
  const startTouchDrag = (envId: string, e: ReactPointerEvent<HTMLDivElement>) => {
    if (touchStateRef.current.phase !== "idle") return;
    touchElRef.current = e.currentTarget;
    const pointerId = e.pointerId;
    touchDispatchRef.current({ type: "down", envId, pointerId, x: e.clientX, y: e.clientY });
    if (touchTimerRef.current != null) window.clearTimeout(touchTimerRef.current);
    touchTimerRef.current = window.setTimeout(() => {
      touchTimerRef.current = null;
      touchDispatchRef.current({ type: "long-press", pointerId });
    }, TOUCH_CONFIG.longPressMs);
  };

  useEffect(() => {
    const ensureAutoScroll = () => {
      if (autoScrollRafRef.current != null) return;
      const step = () => {
        const dir = autoScrollDirRef.current;
        const sc = scrollerRef.current;
        if (!dir || !sc || touchStateRef.current.phase !== "dragging") {
          autoScrollRafRef.current = null;
          return;
        }
        const max = Math.max(0, sc.scrollWidth - sc.clientWidth);
        sc.scrollLeft = Math.max(0, Math.min(max, sc.scrollLeft + dir * 8));
        autoScrollRafRef.current = requestAnimationFrame(step);
      };
      autoScrollRafRef.current = requestAnimationFrame(step);
    };
    const findTouchTarget = (x: number, y: number, envId: string): TouchTarget => {
      const sc = scrollerRef.current;
      if (!sc) return null;
      const sr = sc.getBoundingClientRect();
      if (y < sr.top - 28 || y > sr.bottom + 28) return null;
      const { pinnedIds: pins } = touchActionsRef.current;
      const stPinned = pins.includes(envId);
      const tabs = Array.from(sc.querySelectorAll<HTMLElement>('[role="tab"][data-env]'));
      for (const t of tabs) {
        const id = t.dataset.env;
        if (!id || id === envId) continue;
        if (pins.includes(id) !== stPinned) continue;
        const r = t.getBoundingClientRect();
        if (x >= r.left - 4 && x <= r.right + 4) {
          return { id, after: x > r.left + r.width / 2 };
        }
      }
      return null;
    };
    const onMove = (e: PointerEvent) => {
      const st = touchStateRef.current;
      if (st.phase === "idle" || e.pointerId !== st.pointerId) return;
      if (st.phase === "pressing") {
        touchDispatchRef.current({ type: "move", pointerId: e.pointerId, x: e.clientX, y: e.clientY, target: null });
        return;
      }
      e.preventDefault();
      const sc = scrollerRef.current;
      if (!sc) return;
      const sr = sc.getBoundingClientRect();
      if (e.clientX < sr.left + 18) autoScrollDirRef.current = -1;
      else if (e.clientX > sr.right - 18) autoScrollDirRef.current = 1;
      else autoScrollDirRef.current = 0;
      if (autoScrollDirRef.current !== 0) ensureAutoScroll();
      const insideStrip = e.clientY >= sr.top - 28 && e.clientY <= sr.bottom + 28;
      const found = insideStrip ? findTouchTarget(e.clientX, e.clientY, st.envId ?? "") : null;
      // Sticky drop target: while the finger stays inside the strip, keep the
      // last target if auto-scroll shifts tabs out from under the finger or
      // the finger is in a gap. Clear only when leaving the strip.
      const target = found ?? (insideStrip ? touchStateRef.current.target : null);
      touchDispatchRef.current({
        type: "move",
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        target,
      });
    };
    const finish = (e: PointerEvent, cancelled: boolean) => {
      const st = touchStateRef.current;
      if (st.phase === "idle" || e.pointerId !== st.pointerId) return;
      touchDispatchRef.current({ type: cancelled ? "cancel" : "up", pointerId: e.pointerId });
    };
    const onUp = (e: PointerEvent) => finish(e, false);
    const onCancel = (e: PointerEvent) => finish(e, true);
    const onTouchMove = (e: TouchEvent) => {
      if (touchStateRef.current.phase === "dragging" && e.cancelable) e.preventDefault();
    };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("touchmove", onTouchMove);
      if (touchTimerRef.current != null) {
        window.clearTimeout(touchTimerRef.current);
        touchTimerRef.current = null;
      }
      if (autoScrollRafRef.current != null) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }
      touchStateRef.current = idleTouchState;
    };
  }, []);

  // Restore ONE closed workspace at a time (atomic server mutation so other
  // windows' hides are preserved).
  const restoreOne = (envId: string) => {
    if (!hiddenEnvs.includes(envId)) return;
    const prev = hiddenEnvs;
    mutationEpochRef.current++;
    setHiddenEnvs(prev.filter((id) => id !== envId));
    pendingRef.current.hidden++;
    void rpc.call("unhideWorkspace", { envId })
      .catch((error) => {
        if (!aliveRef.current) return;
        setHiddenEnvs(prev);
        experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
      })
      .finally(() => {
        pendingRef.current.hidden--;
      });
  };

  const changeColor = (envId: string, chosen?: string) => {
    const map = colorMapRef.current;
    const current = map[envId];
    let color = chosen ?? current;
    if (!chosen) {
      do {
        color = palette[Math.floor(Math.random() * palette.length)];
      } while (palette.length > 1 && color === current);
    }
    const prevColor = current;
    mutationEpochRef.current++;
    map[envId] = color;
    unpersistedColors.set(envId, color);
    setColorTick((v) => v + 1);
    pendingRef.current.colors++;
    void rpc.call("setColor", { envId, color })
      .then(() => {
        if (unpersistedColors.get(envId) === color) unpersistedColors.delete(envId);
      })
      .catch((error) => {
        if (!aliveRef.current) return;
        if (prevColor) map[envId] = prevColor;
        else delete map[envId];
        unpersistedColors.delete(envId);
        setColorTick((v) => v + 1);
        experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
      })
      .finally(() => {
        pendingRef.current.colors--;
      });
  };

  const openQuick = () => {
    setMenu(null);
    setBurger(null);
    setThreadMenu(null);
    setRenaming(null);
    setPaletteFor(null);
    setPlusMenu(null);
    setQuickQuery("");
    setQuickSel(0);
    setQuickOpen(true);
  };

  const openPlusMenu = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (plusMenu) {
      setPlusMenu(null);
      return;
    }
    setMenu(null);
    setBurger(null);
    setThreadMenu(null);
    setRenaming(null);
    setPaletteFor(null);
    setQuickOpen(false);
    const r = e.currentTarget.getBoundingClientRect();
    setPlusMenu({
      x: Math.max(ds.sizes.edgeMargin, Math.min(r.left, window.innerWidth - ds.popup.clampWidths.plus)),
      y: clampPopupY(r.bottom + ds.popup.gap),
      view: "main",
      projects: [],
      loading: false,
    });
  };

  const openNewChat = (envId: string) => {
    setPlusMenu(null);
    if (envId) composeInEnv(envId);
    else navigate.toCompose({});
  };

  const openProjectPicker = () => {
    if (!plusMenu) return;
    setPlusMenu({ ...plusMenu, view: "projects", loading: true });
    void sdk.projects
      .list()
      .then((rows) => {
        if (!aliveRef.current) return;
        const projects = (Array.isArray(rows) ? rows : [])
          .map((p) => {
            const row = p as { id?: string; projectId?: string; name?: string | null; path?: string | null };
            const id = row.id ?? row.projectId ?? "";
            return { id, name: row.name ?? row.path ?? id };
          })
          .filter((p) => p.id);
        setPlusMenu((prev) => (prev && prev.view === "projects" ? { ...prev, projects, loading: false } : prev));
      })
      .catch((error) => {
        if (!aliveRef.current) return;
        setPlusMenu((prev) => (prev && prev.view === "projects" ? { ...prev, projects: [], loading: false } : prev));
        experimental_showErrorToast({ error, fallbackMessage: T.loadProjectsFail[lang] });
      });
  };

  const submitRename = (envId: string, rawName: string) => {
    const next = rawName.trim();
    if (!next) return;
    sdk.environments
      .update({ environmentId: envId, name: next })
      .then(() => {
        if (!aliveRef.current) return;
        setEnvironments((prev) => (prev ?? []).map((e) => (e.id === envId ? { ...e, name: next } : e)));
        refreshEnvsRef.current?.();
      })
      .catch((error) => {
        if (!aliveRef.current) return;
        experimental_showErrorToast({ error, fallbackMessage: T.renameFail[lang] });
      });
  };

  const createWorkspace = (name?: string) => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    // The personal-workspace provider only serves its own project — create in
    // the project of a healthy personal env (template). Skip broken/destroyed
    // environments so a leftover error entry cannot produce a 400.
    const personal = (environments ?? []).filter((e) => e.environmentProviderId === "personal-workspace");
    const template = personal.find((e) => e.status !== "error" && e.status !== "destroyed" && e.status !== "retiring");
    const pid = template?.projectId ?? personal.find((e) => e.projectId)?.projectId ?? null;
    if (!pid) {
      creatingRef.current = false;
      navigate.toCompose({});
      return;
    }
    const spaceName = name ?? nextSpaceName(environments ?? []);
    sdk.environments
      .experimental_create({
        projectId: pid,
        name: spaceName,
        hold: "user",
        provider: { id: "personal-workspace", inputs: null },
        ...(template?.hostId ? { machine: { type: "existing" as const, hostId: template.hostId } } : {}),
      })
      .then(
        (env) => {
          if (!aliveRef.current) return;
          const created = env as EnvironmentRow;
          pickColor(created.id, colorMapRef.current);
          setColorTick((v) => v + 1);
          mutationEpochRef.current++;
          setCreatedIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
          const syncCreated = (retries: number) => {
            pendingRef.current.created++;
            void rpc.call("addCreated", { envId: created.id })
              .then((res) => {
                if (aliveRef.current && Array.isArray(res?.createdIds)) {
                  setCreatedIds((prev) => Array.from(new Set([...prev, ...res.createdIds])));
                }
              })
              .catch(() => {
                if (retries > 0 && aliveRef.current) window.setTimeout(() => syncCreated(retries - 1), 1500);
              })
              .finally(() => {
                pendingRef.current.created--;
              });
          };
          syncCreated(2);
          setEnvironments((prev) => [...(prev ?? []).filter((e) => e.id !== created.id), created]);
          setActiveEnv(created.id);
          navigate.toCompose({ environmentId: created.id, projectId: pid });
          // authoritative refetch (seq-guarded) — merges the created env back
          // if the fetch raced past it. Refetch failures must not be shown as
          // "failed to create workspace" (the env already exists).
          const seq = ++reqSeqRef.current;
          void fetchAllEnvironments()
            .then((fetched) => {
              if (!aliveRef.current || seq !== reqSeqRef.current) return;
              setEnvironments((prev) =>
                fetched.some((e) => e.id === created.id) ? fetched : [...fetched.filter((e) => e.id !== created.id), created],
              );
            })
            .catch(() => undefined);
        },
        (error) => {
          if (!aliveRef.current) return;
          experimental_showErrorToast({ error, fallbackMessage: T.createFail[lang] });
        },
      )
      .finally(() => {
        creatingRef.current = false;
      });
  };

  // Snapshot for the observer callbacks (they read the freshest values
  // without re-subscribing on every render).
  const filterDeps = useRef({ activeEnv, envOfThread: sidebarEnvOfThread, envLabels, threadById });
  filterDeps.current = { activeEnv, envOfThread: sidebarEnvOfThread, envLabels, threadById };

  // Sidebar filter: hide rows of other workspaces + their group headers +
  // empty sections. Guarded writes prevent observer feedback loops.
  // Assign colors to workspaces missing one (side effect in an effect, not
  // render) and persist newly assigned ones to the server kv.
  useEffect(() => {
    if (!stateLoaded || list.length === 0) return;
    let changed = false;
    for (const env of list) {
      if (!colorMapRef.current[env.id]) {
        const color = palette[Math.floor(Math.random() * palette.length)];
        colorMapRef.current[env.id] = color;
        unpersistedColors.set(env.id, color);
        changed = true;
      }
    }
    if (changed) setColorTick((v) => v + 1);
    const batch = [...unpersistedColors.entries()];
    if (batch.length > 0) {
      mutationEpochRef.current++;
      unpersistedColors.clear();
      for (const [envId, color] of batch) {
        pendingRef.current.colors++;
        void rpc.call("setColor", { envId, color })
          .then(() => {
            if (unpersistedColors.get(envId) === color) unpersistedColors.delete(envId);
          })
          .catch(() => undefined)
          .finally(() => {
            pendingRef.current.colors--;
          });
      }
    }
  }, [list, rpc, stateLoaded]);

  // Hide/show a host element without losing its own inline display value.
  const setHiddenDisplay = (el: HTMLElement, hide: boolean) => {
    if (el.dataset.tabsTopOrigDisplay === undefined) el.dataset.tabsTopOrigDisplay = el.style.display;
    el.style.display = hide ? "none" : el.dataset.tabsTopOrigDisplay ?? "";
  };

  // Replace the project monogram with the session's agent/provider icon and
  // add its short model name as tiny text next to the project name.
  const applyRowMeta = (li: HTMLElement, thread: SidebarThread) => {
    const card = li.querySelector<HTMLElement>(":scope > [data-drag-visual] > [data-parent-card]");
    if (!card) return;
    const nameEl = card.querySelector<HTMLElement>(".bb-sidebar-project-name");
    const projectLine = nameEl?.parentElement;
    if (!nameEl || !projectLine) return;
    const provider = thread.providerId ?? "";
    // The row's own provider icon lives in the bottom meta line; we clone it
    // into the project line and hide the original so only one is visible.
    const meta = Array.from(card.children).find(
      (el): el is HTMLElement => el instanceof HTMLElement && el.classList.contains("text-2xs") && el.classList.contains("mt-0.5"),
    );
    const metaProviderIcon = meta?.querySelector<HTMLElement>("[data-provider-logo]")?.closest<HTMLElement>('[role="img"]') ?? null;
    let icon = projectLine.querySelector<HTMLElement>(":scope > [data-tabs-top-agent]");
    if (!icon || icon.dataset.provider !== provider) {
      if (icon) icon.remove();
      if (metaProviderIcon) {
        const clone = metaProviderIcon.cloneNode(true) as HTMLElement;
        delete clone.dataset.tabsTopProviderHidden;
        clone.dataset.tabsTopAgent = "1";
        clone.dataset.provider = provider;
        clone.classList.add("tabs-top-agent-icon");
        clone.title = metaProviderIcon.getAttribute("aria-label") ?? provider;
        projectLine.insertBefore(clone, nameEl);
        icon = clone;
      }
    }
    if (icon && metaProviderIcon) {
      if (metaProviderIcon.dataset.tabsTopProviderHidden !== "1") metaProviderIcon.dataset.tabsTopProviderHidden = "1";
    }
    // Hide the project icon (monogram letter or custom project image — both
    // sit right before the project name) only while an agent icon is shown.
    let projectIcon: HTMLElement | null = null;
    let prev = nameEl.previousElementSibling as HTMLElement | null;
    while (prev) {
      if (prev.dataset.tabsTopAgent === undefined && prev.dataset.tabsTopModel === undefined) {
        projectIcon = prev;
        break;
      }
      prev = prev.previousElementSibling as HTMLElement | null;
    }
    if (icon && projectIcon) {
      if (projectIcon.dataset.tabsTopProjectHidden !== "1") projectIcon.dataset.tabsTopProjectHidden = "1";
    } else if (projectIcon && projectIcon.dataset.tabsTopProjectHidden !== undefined) {
      delete projectIcon.dataset.tabsTopProjectHidden;
    }
    const short = shortModel(modelCacheRef.current.get(thread.id));
    let modelEl = projectLine.querySelector<HTMLElement>(":scope > [data-tabs-top-model]");
    if (!short) {
      if (modelEl) modelEl.remove();
    } else {
      if (!modelEl) {
        modelEl = document.createElement("span");
        modelEl.dataset.tabsTopModel = "1";
        modelEl.className = "tabs-top-model";
        nameEl.insertAdjacentElement("afterend", modelEl);
      }
      if (modelEl.textContent !== short) modelEl.textContent = short;
    }
  };

  const applyFilter = () => {
    const { activeEnv, envOfThread, envLabels, threadById } = filterDeps.current;
    const root = sidebarRootRef.current || document;
    if (activeEnv !== "") {
      for (const b of root.querySelectorAll<HTMLElement>("[data-tabs-top-badge]")) b.remove();
    }
    const rows = root.querySelectorAll<HTMLElement>("li");
    for (const li of rows) {
      const link = li.querySelector<HTMLAnchorElement>('a[href*="/threads/"]');
      if (link) {
        const href = link.getAttribute("href") ?? "";
        const m = href.match(/\/threads\/([a-zA-Z0-9_]+)/);
        const threadId = m ? m[1] : null;
        const env = threadId ? envOfThread.get(threadId) ?? null : null;
        const hide = activeEnv !== "" && env !== null && env !== activeEnv;
        const thread = threadId ? threadById.get(threadId) : undefined;
        if (thread && !hide) applyRowMeta(li, thread);
        if (li.dataset.tabsTopFiltered !== "1" || li.dataset.tabsTopHidden !== (hide ? "1" : "0")) {
          li.dataset.tabsTopFiltered = "1";
          li.dataset.tabsTopHidden = hide ? "1" : "0";
          setHiddenDisplay(li, hide);
        }
        // On the "All" tab every session row gets a mini workspace pill in
        // the workspace's own color so mixed lists stay readable.
        if (activeEnv === "" && env) {
          const card = li.querySelector<HTMLElement>(":scope > [data-drag-visual] > [data-parent-card]");
          const meta = card
            ? Array.from(card.children).find(
                (el): el is HTMLElement => el instanceof HTMLElement && el.classList.contains("text-2xs") && el.classList.contains("mt-0.5"),
              )
            : undefined;
          if (meta) {
            const label = envLabels.get(env) ?? env.slice(0, 8);
            // Read the map only: a random fallback here would race the server
            // colors and persist a mismatched color from the filter callback.
            const color = colorMapRef.current[env] ?? ds.colors.pillTextMuted;
            let badge = meta.querySelector<HTMLElement>(":scope > [data-tabs-top-badge]");
            if (!badge) {
              badge = document.createElement("span");
              badge.dataset.tabsTopBadge = "1";
              badge.className = "tabs-top-sidebar-badge";
              meta.appendChild(badge);
            }
            if (badge.dataset.env !== env || badge.dataset.color !== color || badge.textContent !== label) {
              badge.dataset.env = env;
              badge.dataset.color = color;
              badge.textContent = label;
              badge.style.background = color;
            }
          }
        }
        continue;
      }
      const text = (li.textContent ?? "").trim();
      if (activeEnv !== "" && text.length > 0) {
        const activeLabel = envLabels.get(activeEnv);
        let headerHide = false;
        for (const [envId, label] of envLabels) {
          // Never hide a header whose name belongs to the active workspace
          // (two workspaces may share a label); allow trailing counters.
          if (!label || envId === activeEnv || label === activeLabel) continue;
          if (text === label || text.startsWith(label + " ")) {
            headerHide = true;
            break;
          }
        }
        if (headerHide) {
          if (li.dataset.tabsTopFiltered === "1" && li.dataset.tabsTopHidden === "1") continue;
          li.dataset.tabsTopFiltered = "1";
          li.dataset.tabsTopHidden = "1";
          setHiddenDisplay(li, true);
        } else if (li.dataset.tabsTopFiltered === "1" && li.dataset.tabsTopHidden === "1") {
          li.dataset.tabsTopFiltered = "1";
          li.dataset.tabsTopHidden = "0";
          setHiddenDisplay(li, false);
        }
      }
    }
  };

  const applySections = () => {
    const { activeEnv } = filterDeps.current;
    for (const section of (sidebarRootRef.current || document).querySelectorAll<HTMLElement>("section")) {
      const label =
        Array.from(section.querySelectorAll("button"))
          .map((b) => (b.textContent ?? "").trim())
          .find((t) => /^(active|inactive|актив|неактив)/i.test(t)) ?? "";
      if (!label) continue;
      let visible = 1;
      if (activeEnv !== "") {
        visible = 0;
        let rendered = 0;
        for (const link of section.querySelectorAll<HTMLAnchorElement>('a[href*="/threads/"]')) {
          const row = link.closest("li");
          rendered++;
          if (!row || row.style.display !== "none") visible++;
        }
        // a section with a "new thread" action is never fully empty
        for (const btn of section.querySelectorAll<HTMLButtonElement>("button")) {
          if (/new (thread|chat)|новый (тред|чат|диалог)/i.test(btn.textContent ?? "")) visible++;
        }
        // The sidebar virtualizes long shelves: rows that are not mounted yet
        // must never make us hide a section (that would hide new sessions).
        // Only hide when the header states its total and we see ALL of them
        // rendered and filtered out.
        const totalM = label.match(/\((\d+)\)/);
        const total = totalM ? Number(totalM[1]) : null;
        if (total === null || rendered < total) visible = 1;
      }
      const hide = visible === 0;
      if (section.dataset.tabsTopFiltered !== "1" || section.dataset.tabsTopHidden !== (hide ? "1" : "0")) {
        section.dataset.tabsTopFiltered = "1";
        section.dataset.tabsTopHidden = hide ? "1" : "0";
        setHiddenDisplay(section, hide);
      }
    }
  };

  // Hijack BB's own "New dialog" button while a workspace tab is active:
  // the composer must start in the ACTIVE workspace, not in the environment
  // it remembers from the previous thread.
  const composeRef = useRef(composeInEnv);
  composeRef.current = composeInEnv;
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if ((activeEnvRef.current ?? "") === "") return;
      const btn = (e.target as Element | null)?.closest?.("button");
      if (!btn || btn.closest("[data-tabs-popup], [data-tabs-scroller]")) return;
      const label = (btn.getAttribute("aria-label") ?? btn.textContent ?? "").trim();
      if (!/^(new (thread|dialog|chat)|новый (тред|диалог|чат))$/i.test(label)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      composeRef.current(activeEnvRef.current);
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, []);

  // Keep fixed popups inside the viewport vertically.
  const clampPopupY = (y: number) => Math.max(ds.sizes.edgeMargin, Math.min(y, window.innerHeight - ds.popup.verticalReserve));

  const startRename = (envId: string, x: number, y: number) => {
    const env = (environments ?? []).find((e) => e.id === envId);
    if (!env) return;
    setRenaming({
      envId,
      value: labelOf(env, threadsByEnv.get(envId)),
      x: Math.max(ds.sizes.edgeMargin, Math.min(x, window.innerWidth - ds.popup.clampWidths.rename)),
      y: clampPopupY(y),
    });
  };

  // F2 renames the active workspace (or the workspace of the open thread when
  // "All" is selected), anchored to its tab when visible.
  const f2EnvId = activeEnv || (currentThreadId ? envOfThread.get(currentThreadId) ?? "" : "");
  renameActiveRef.current =
    f2EnvId && (environments ?? []).some((e) => e.id === f2EnvId)
      ? () => {
          const el = scrollerRef.current?.querySelector<HTMLElement>(`[role="tab"][data-env="${f2EnvId}"]`);
          const r = el?.getBoundingClientRect();
          startRename(
            f2EnvId,
            r ? r.left : ds.sizes.edgeMargin + 48,
            r ? r.bottom + ds.popup.gap : ds.sizes.barHeight + ds.popup.gap,
          );
        }
      : null;

  const sidebarObserverRef = useRef<MutationObserver | null>(null);
  const sidebarRootRef = useRef<HTMLElement | null>(null);
  const sidebarScheduleRef = useRef<() => void>(() => {});
  useEffect(() => {
    // Do not filter before the shared state (hidden tabs) is known.
    if (!stateLoaded) return;
    let raf = 0;
    let scrollBox: HTMLElement | null = null;
    let rootEl: HTMLElement | null = null;
    let observer: MutationObserver | null = null;

    const findRoot = (): HTMLElement | null => {
      const links = Array.from(document.querySelectorAll('a[href*="/threads/"]'));
      if (links.length === 0) return null;
      let anc: HTMLElement | null = commonAncestor(links);
      if (!anc) anc = (links[0].closest("ul, aside, nav") as HTMLElement | null) ?? links[0].parentElement;
      // The sidebar root must contain both thread rows and sections.
      while (anc && anc !== document.body && !anc.querySelector("section")) anc = anc.parentElement;
      return anc && anc !== document.documentElement ? anc : document.body;
    };
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        run();
      });
    };
    const attach = (el: HTMLElement) => {
      observer?.disconnect();
      observer = new MutationObserver(schedule);
      sidebarObserverRef.current = observer;
      observer.observe(el, { childList: true, subtree: true });
    };
    const run = () => {
      const firstLink = document.querySelector('a[href*="/threads/"]');
      if (!firstLink) {
        observer?.takeRecords();
        return;
      }
      const found = findRoot();
      if (found && found !== rootEl) {
        rootEl = found;
        sidebarRootRef.current = rootEl;
        attach(rootEl);
      }
      // preserve the sidebar's scroll position across hide/show batches
      if (!scrollBox) {
        let e2: HTMLElement | null = firstLink.closest("ul")?.parentElement ?? null;
        while (e2 && e2.scrollHeight <= e2.clientHeight + 2) e2 = e2.parentElement;
        scrollBox = e2;
      }
      const top = scrollBox?.scrollTop ?? 0;
      applyFilter();
      applySections();
      if (scrollBox) scrollBox.scrollTop = top;
      observer?.takeRecords();
    };
    rootEl = findRoot() ?? document.body;
    sidebarRootRef.current = rootEl;
    attach(rootEl);
    run();
    sidebarScheduleRef.current = schedule;
    return () => {
      observer?.disconnect();
      sidebarObserverRef.current = null;
      sidebarScheduleRef.current = () => {};
      if (raf) cancelAnimationFrame(raf);
      const scope = document;
      for (const el of scope.querySelectorAll<HTMLElement>('[data-tabs-top-filtered="1"]')) {
        el.style.display = el.dataset.tabsTopOrigDisplay ?? "";
        delete el.dataset.tabsTopFiltered;
        delete el.dataset.tabsTopHidden;
        delete el.dataset.tabsTopOrigDisplay;
      }
      for (const b of scope.querySelectorAll<HTMLElement>("[data-tabs-top-badge]")) b.remove();
      for (const b of scope.querySelectorAll<HTMLElement>("[data-tabs-top-agent], [data-tabs-top-model]")) b.remove();
      for (const m of scope.querySelectorAll<HTMLElement>("[data-tabs-top-project-hidden]")) delete m.dataset.tabsTopProjectHidden;
      for (const m of scope.querySelectorAll<HTMLElement>("[data-tabs-top-provider-hidden]")) delete m.dataset.tabsTopProviderHidden;
    };
  }, [stateLoaded]);

  // Re-apply the filter/row meta when inputs change without tearing down the
  // observer and re-hiding every row on each sidebar update.
  useEffect(() => {
    sidebarScheduleRef.current?.();
  }, [activeEnv, envOfThread, envLabels, currentThreadId, colorTick, modelTick, threadById]);

  // Close popups on outside click / Escape / scroll of the tab scroller.
  const anyPopupOpen = !!(menu || burger || threadMenu || renaming || paletteFor || plusMenu || quickOpen);
  useEffect(() => {
    if (!anyPopupOpen) return;
    const close = () => {
      setMenu(null);
      setBurger(null);
      setThreadMenu(null);
      setRenaming(null);
      setPaletteFor(null);
      setPlusMenu(null);
      setQuickOpen(false);
      setQuickQuery("");
      setQuickSel(0);
      setThreadQuery("");
      setThreadSel(0);
    };
    const onClick = (e: MouseEvent) => {
      // Ignore clicks inside open popups and on the "+" toggle button itself:
      // pointerdown outside would otherwise close the menu just before the
      // button's click handler reopens it.
      if ((e.target as Element | null)?.closest?.("[data-tabs-popup], [data-tabs-plus], [data-tabs-trigger]")) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    // The Android soft keyboard resizes the viewport and may scroll the page
    // when a popup input gets focus; do not let that close the search/rename
    // popup the user is typing in.
    const typingInPopup = () => {
      const active = document.activeElement as HTMLElement | null;
      return !!(
        active &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable) &&
        active.closest("[data-tabs-popup]")
      );
    };
    const onResize = () => {
      if (typingInPopup()) return;
      close();
    };
    const onScroll = (e: Event) => {
      const t = e.target as Element | null;
      if (t?.closest?.("[data-tabs-popup]")) return;
      if (typingInPopup()) return;
      close();
    };
    // attach async: the same click that opened the popup must not close it
    const attachTimer = setTimeout(() => {
      document.addEventListener("click", onClick, true);
      document.addEventListener("pointerdown", onClick, true);
    }, 0);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    // capture catches scrolling of any ancestor (window, sidebar, tab strip)
    window.addEventListener("scroll", onScroll, true);
    return () => {
      clearTimeout(attachTimer);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerdown", onClick, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [anyPopupOpen]);

  const providerById = useMemo(
    () => new Map(providersState.providers.map((p) => [p.id, p])),
    [providersState.providers],
  );
  const providerIcon = (providerId?: string | null) => {
    const info = providerId ? providerById.get(providerId) : undefined;
    const name = info?.displayName ?? providerId ?? "";
    const logo = info?.logoUrl ?? null;
    if (logo) {
      return (
        <span
          title={name}
          style={{
            width: 12,
            height: 12,
            flexShrink: 0,
            backgroundColor: ds.colors.textMenu,
            maskImage: `url(${logo})`,
            WebkitMaskImage: `url(${logo})`,
            maskRepeat: "no-repeat",
            maskPosition: "center",
            maskSize: "contain",
            WebkitMaskSize: "contain",
          }}
        />
      );
    }
    return (
      <span
        title={name}
        style={{
          width: 12,
          height: 12,
          borderRadius: 3,
          flexShrink: 0,
          background: ds.colors.textMuted,
          color: ds.colors.surface,
          fontSize: 8,
          fontWeight: 700,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {(name[0] ?? "?").toUpperCase()}
      </span>
    );
  };
  const threadMenuAll = threadMenu ? threadsByEnv.get(threadMenu.envId) ?? [] : [];
  const threadMenuQuery = threadQuery.trim().toLowerCase();
  const threadMenuItems = threadMenuQuery
    ? threadMenuAll.filter((t) => `${t.title ?? t.titleFallback ?? ""} ${t.id}`.toLowerCase().includes(threadMenuQuery))
    : threadMenuAll;
  const threadSelIdx = threadMenuItems.length === 0 ? -1 : Math.min(Math.max(threadSel, 0), threadMenuItems.length - 1);
  const threadSelectedId = threadSelIdx >= 0 ? `tabs-top-thread-${threadMenuItems[threadSelIdx].id}` : undefined;
  useEffect(() => {
    if (!threadSelectedId) return;
    document.getElementById(threadSelectedId)?.scrollIntoView({ block: "nearest" });
  }, [threadSelectedId]);

  // Global search goes through the server so it covers EVERY session
  // (all projects, workspaces, archived threads and message contents),
  // not only the sidebar rows currently loaded in this window.
  useEffect(() => {
    const q = quickQuery.trim();
    if (!quickOpen || !q) {
      setQuickSearch((prev) =>
        prev.query || prev.active.length || prev.archived.length || prev.loading || prev.failed
          ? { query: "", loading: false, failed: false, active: [], archived: [] }
          : prev,
      );
      return;
    }
    let cancelled = false;
    setQuickSearch({ query: q, loading: true, failed: false, active: [], archived: [] });
    const timer = window.setTimeout(() => {
      if (typeof sdk.threads?.search !== "function") {
        if (!cancelled) setQuickSearch({ query: q, loading: false, failed: true, active: [], archived: [] });
        return;
      }
      void sdk.threads
        .search({ query: q, limitPerGroup: 50 })
        .then((res) => {
          if (cancelled) return;
          const data = res as unknown as {
            active?: { results?: ServerSearchResult[] };
            archived?: { results?: ServerSearchResult[] };
          };
          setQuickSearch({
            query: q,
            loading: false,
            failed: false,
            active: Array.isArray(data?.active?.results) ? data.active.results : [],
            archived: Array.isArray(data?.archived?.results) ? data.archived.results : [],
          });
        })
        .catch(() => {
          if (cancelled) return;
          setQuickSearch({ query: q, loading: false, failed: true, active: [], archived: [] });
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [quickOpen, quickQuery, sdk]);

  const quickRows = useMemo<QuickRow[]>(() => {
    if (!quickOpen) return [];
    const query = quickQuery.trim().toLowerCase();
    const tokens = query.split(/\s+/).filter(Boolean);
    const matches = (haystack: string) => {
      const h = haystack.toLowerCase();
      return tokens.every((tok) => h.includes(tok));
    };
    const rows: QuickRow[] = [];
    const add = (header: string, items: QuickItem[]) => {
      if (items.length === 0) return;
      rows.push({ kind: "header", label: header });
      for (const item of items) rows.push({ kind: "item", item });
    };
    const wsItem = (env: EnvironmentRow): QuickItem => {
      const label = labelOf(env, threadsByEnv.get(env.id));
      return { key: `ws:${env.id}`, domId: `tabs-top-quick-ws-${env.id}`, kind: "workspace", envId: env.id, label, env };
    };
    const thItem = (t: SidebarThread): QuickItem => {
      const envId = envOfThread.get(t.id) ?? "";
      const envLabel = envId ? envLabels.get(envId) ?? "" : "";
      const title = t.title ?? t.titleFallback ?? t.id;
      return {
        key: `th:${t.id}`,
        domId: `tabs-top-quick-th-${t.id}`,
        kind: "thread",
        envId,
        envLabel,
        label: title,
        updatedAt: t.updatedAt,
        thread: t,
      };
    };
    const thItemFromSearch = (result: ServerSearchResult, archived: boolean): QuickItem => {
      const th = result.thread;
      const envId = th.environmentId ?? "";
      const envLabel = th.environmentName || (envId ? envLabels.get(envId) ?? "" : "") || th.environmentPath || "";
      const title = th.title ?? th.titleFallback ?? th.id;
      const matches = Array.isArray(result.matches) ? result.matches : [];
      const msgMatch = matches.find(
        (m) => typeof m?.text === "string" && m.sourceKind !== "title" && m.sourceKind !== "title_fallback",
      );
      const snippet = msgMatch?.text ? msgMatch.text.replace(/\s+/g, " ").trim().slice(0, 180) : undefined;
      const messageSeq = typeof msgMatch?.sourceSeq === "number" ? msgMatch.sourceSeq : undefined;
      return {
        key: `th:${th.id}`,
        domId: `tabs-top-quick-th-${th.id}`,
        kind: "thread",
        envId,
        envLabel,
        label: title,
        updatedAt: typeof th.updatedAt === "number" ? th.updatedAt : 0,
        archived,
        snippet,
        messageSeq,
        thread: { ...th, id: th.id },
      };
    };
    if (!query) {
      const pinOrder = new Map(pinnedIds.map((id, i) => [id, i]));
      const pinned = list
        .filter((env) => pinnedIds.includes(env.id))
        .sort((x, y) => (pinOrder.get(x.id) ?? 0) - (pinOrder.get(y.id) ?? 0))
        .map(wsItem);
      add(tr(lang, "quickPinned"), pinned);
      const historyThreads = quickHistory
        .map((id) => threadById.get(id))
        .filter((t): t is SidebarThread => !!t);
      add(tr(lang, "quickHistory"), historyThreads.map(thItem));
      const seen = new Set(historyThreads.map((t) => t.id));
      const all = [...visibleThreads]
        .filter((t) => !seen.has(t.id))
        .sort((x, y) => y.updatedAt - x.updatedAt)
        .slice(0, 30);
      add(tr(lang, "quickAllSessions"), all.map(thItem));
    } else {
      const rawQuery = quickQuery.trim();
      const ws = list
        .filter((env) => matches(`${labelOf(env, threadsByEnv.get(env.id))} ${env.path ?? ""} ${env.id}`))
        .map(wsItem);
      add(tr(lang, "quickWorkspaces"), ws);
      const localMatches = [...visibleThreads]
        .filter((t) => matches(`${t.title ?? t.titleFallback ?? ""} ${t.id} ${envLabels.get(envOfThread.get(t.id) ?? "") ?? ""}`))
        .sort((x, y) => y.updatedAt - x.updatedAt);
      const server = quickSearch.query === rawQuery ? quickSearch : null;
      if (server && !server.failed) {
        const seenActive = new Set<string>();
        const activeItems: QuickItem[] = [];
        for (const r of server.active) {
          const id = r?.thread?.id;
          if (!id || seenActive.has(id)) continue;
          seenActive.add(id);
          activeItems.push(thItemFromSearch(r, false));
        }
        // Keep sidebar sessions that the server page did not return.
        for (const t of localMatches) {
          if (seenActive.has(t.id)) continue;
          seenActive.add(t.id);
          activeItems.push(thItem(t));
        }
        add(tr(lang, "quickSessions"), activeItems);
        const seenArchived = new Set<string>();
        const archivedItems: QuickItem[] = [];
        for (const r of server.archived) {
          const id = r?.thread?.id;
          if (!id || seenArchived.has(id)) continue;
          seenArchived.add(id);
          archivedItems.push(thItemFromSearch(r, true));
        }
        add(tr(lang, "quickArchived"), archivedItems);
      } else {
        add(tr(lang, "quickSessions"), localMatches.slice(0, 100).map(thItem));
      }
    }
    return rows;
  }, [quickOpen, quickQuery, quickHistory, quickSearch, list, visibleThreads, threadById, envOfThread, envLabels, pinnedIds, lang, threadsByEnv]);

  const quickItems = useMemo(
    () => quickRows.filter((r): r is { kind: "item"; item: QuickItem } => r.kind === "item").map((r) => r.item),
    [quickRows],
  );
  const quickSelIdx = quickItems.length === 0 ? -1 : Math.min(Math.max(quickSel, 0), quickItems.length - 1);
  const quickSelected = quickSelIdx >= 0 ? quickItems[quickSelIdx] : null;
  const quickSelectedId = quickSelected?.domId;
  const quickClose = () => {
    setQuickOpen(false);
    setQuickQuery("");
    setQuickSel(0);
  };
  const selectQuickItem = (item: QuickItem) => {
    quickClose();
    if (item.kind === "workspace") {
      setActiveEnv(item.envId);
      openWorkspace(item.envId);
    } else if (item.thread) {
      // Open the thread at the matched message (BB scrolls to it and
      // highlights it) when the search hit came from the conversation.
      navigate.toThread(item.thread.id, item.messageSeq !== undefined ? { messageSeq: item.messageSeq } : undefined);
    }
  };
  useEffect(() => {
    if (!quickSelectedId) return;
    document.getElementById(quickSelectedId)?.scrollIntoView({ block: "nearest" });
  }, [quickSelectedId]);

  // Keep relative timestamps fresh while the session menu is open.
  useEffect(() => {
    if (!threadMenu && !quickOpen) return;
    const timer = window.setInterval(() => setClockTick((v) => v + 1), 60000);
    return () => window.clearInterval(timer);
  }, [threadMenu, quickOpen]);

  // Keep keyboard focus on a tab after activation: BB's router may move
  // focus into the opened thread a moment later, so retry a few times.
  const keepFocusTimersRef = useRef<number[]>([]);
  useEffect(() => () => {
    for (const id of keepFocusTimersRef.current) window.clearTimeout(id);
    keepFocusTimersRef.current = [];
  }, []);
  const keepTabFocus = (envId: string | null) => {
    const attempt = () => {
      const sc = document.querySelector<HTMLElement>('[data-tabs-scroller]');
      if (!sc) return;
      const el = envId
        ? sc.querySelector<HTMLElement>(`[role="tab"][data-env="${envId}"]`)
        : sc.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!el) return;
      const active = document.activeElement as HTMLElement | null;
      if (active === el) return;
      // Only recover focus when it was dropped to the page/body; never steal
      // it from an input/menu the user has already moved to.
      if (!active || active === document.body || active === document.documentElement) {
        el.focus({ preventScroll: true });
      }
    };
    for (const id of keepFocusTimersRef.current) window.clearTimeout(id);
    keepFocusTimersRef.current = [40, 120, 300, 600].map((ms) => window.setTimeout(attempt, ms));
  };

  // WAI-ARIA Tabs keyboard model for the workspace strip (roving tabindex:
  // only the active tab is in the tab sequence, arrows move focus+activate).
  const onTablistKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const tabs = Array.from(scrollerRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []);
    const currentEl = document.activeElement as HTMLElement | null;
    const idx = currentEl ? tabs.indexOf(currentEl) : -1;
    if (idx < 0) return;
    const focusTab = (nextIdx: number) => {
      const idx2 = (nextIdx + tabs.length) % tabs.length;
      const el = tabs[idx2];
      if (!el) return;
      el.focus({ preventScroll: true });
      const envId = el.dataset.env ?? "";
      if (envId === "") setActiveEnv("");
      else {
        setActiveEnv(envId);
        openWorkspace(envId);
      }
      // Navigating to a thread may move focus into the thread page — keep
      // keyboard focus on the tab we just activated (roving tabindex).
      keepTabFocus(envId || null);
    };
    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusTab(idx + 1);
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusTab(idx - 1);
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      focusTab(0);
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      focusTab(tabs.length - 1);
      return;
    }
    const envId = tabs[idx].dataset.env ?? "";
    if (e.key === "Delete" && envId) {
      e.preventDefault();
      const neighborEl = tabs[idx + 1] ?? tabs[idx - 1];
      const neighborEnv = neighborEl?.dataset.env ?? null;
      closeWorkspace(envId);
      keepTabFocus(neighborEnv);
      return;
    }
    if (e.shiftKey && (e.key === "F10" || e.key === "ContextMenu")) {
      if (!envId) return;
      e.preventDefault();
      const r = tabs[idx].getBoundingClientRect();
      setMenu({
        envId,
        x: Math.max(ds.sizes.edgeMargin, Math.min(r.left, window.innerWidth - ds.popup.clampWidths.menu)),
        y: clampPopupY(r.bottom + ds.popup.gap),
      });
    }
  };

  const pill = (opts: {
    key: string;
    active: boolean;
    onClick: () => void;
    title: string;
    label: string;
    colorIdx?: string;
    status?: WorkspaceState;
    badge?: ReactNode;
    dots?: boolean;
    pinned?: boolean;
    maxWidth?: number;
    draggable?: boolean;
    dragging?: boolean;
    dropSide?: "before" | "after" | null;
    onDragStart?: (e: DragEvent<HTMLDivElement>) => void;
    onDragOver?: (e: DragEvent<HTMLDivElement>) => void;
    onDrop?: (e: DragEvent<HTMLDivElement>) => void;
    onDragEnd?: () => void;
    onContextMenu?: (e: ReactMouseEvent<HTMLDivElement>) => void;
    onAuxClick?: (e: ReactMouseEvent<HTMLDivElement>) => void;
    onDoubleClick?: (e: ReactMouseEvent<HTMLDivElement>) => void;
  }) => {
    // Width follows the label, capped; the color is stable per workspace
    // (random from the standard web palette, persisted on the server).
    const hex = opts.colorIdx ? pickColor(opts.colorIdx, colorMapRef.current) : null;
    return (
      <div
        key={opts.key}
        data-env={opts.colorIdx}
        role="tab"
        aria-label={opts.label}
        aria-selected={opts.active}
        tabIndex={opts.active ? 0 : -1}
        onMouseDown={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (!opts.draggable || !opts.colorIdx) return;
          if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
          if ((e.target as Element | null)?.closest?.("button")) return;
          startTouchDrag(opts.colorIdx, e);
        }}
        className={opts.active ? "tabs-top-tab tabs-top-active-tab" : "tabs-top-tab"}
        onClick={(e) => {
          if (suppressClickUntilRef.current > Date.now()) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          opts.onClick();
        }}
        title={opts.title}
        draggable={opts.draggable || undefined}
        onDragStart={opts.onDragStart}
        onDragOver={opts.onDragOver}
        onDrop={opts.onDrop}
        onDragEnd={opts.onDragEnd}
        onContextMenu={(e) => {
          if (suppressContextUntilRef.current > Date.now()) {
            e.preventDefault();
            return;
          }
          opts.onContextMenu?.(e);
        }}
        onAuxClick={opts.onAuxClick}
        onDoubleClick={opts.onDoubleClick}
        style={{
          ...pillStyle({ active: opts.active, dots: opts.dots, color: hex, maxWidth: opts.maxWidth }),
          ...(opts.dragging ? { opacity: ds.opacity.dragging } : null),
          ...(opts.dropSide ? { boxShadow: dropLineShadow(opts.dropSide, opts.active) } : null),
        }}
        onMouseEnter={(e) => interactions.pillEnter(e, opts.active)}
        onMouseLeave={interactions.pillLeave}
      >
        {opts.status && <StatusDot state={opts.status} size={ds.sizes.statusDotSize} onDark={opts.active} title={tr(lang, "needsInput")} />}
        <span className="tabs-top-pill-label" style={style.pillLabel}>{opts.label}</span>
        {opts.pinned && (
          <span title={tr(lang, "pin")} style={style.pinWrap}>
            {/* Lucide pin (ISC license) */}
            <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 17v5" />
              <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
            </svg>
          </span>
        )}
        {opts.dots && opts.badge != null ? (
          // Fixed-width badge slot: count (idle) and chevron (active) have
          // different sizes and must not resize the pill.
          <span style={style.pillBadgeSlot}>{opts.badge}</span>
        ) : (
          opts.badge
        )}
        {opts.dots && (
          <span
            data-tabs-trigger=""
            onClick={(e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              const x = Math.max(ds.sizes.edgeMargin, Math.min(r.left, window.innerWidth - ds.popup.clampWidths.menu));
              const y = clampPopupY(r.bottom + ds.popup.gap);
              setThreadMenu(null);
              setBurger(null);
              setQuickOpen(false);
              setPlusMenu(null);
              setPaletteFor(null);
              setRenaming(null);
              setMenu((prev) => (prev && prev.envId === opts.key ? null : { envId: opts.key, x, y }));
            }}
            title={tr(lang, "dotsTitle")}
            style={style.pillDots}
            onMouseEnter={interactions.dotsEnter}
            onMouseLeave={interactions.dotsLeave}
          >
            {/* Lucide circle-ellipsis (ISC license, lucide-static v1.95.0) */}
            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M17 12h.01" />
              <path d="M12 12h.01" />
              <path d="M7 12h.01" />
            </svg>
          </span>
        )}
      </div>
    );
  };

  return createPortal(
    <>
      <ShellShift />
      <div style={style.bar} data-tabs-bar="" data-colors={colorTick}>
        <button
          type="button"
          data-tabs-plus=""
          onClick={openPlusMenu}
          title={tr(lang, "plusTitle")}
          className="tabs-top-icon-btn"
          style={style.iconButton}
          onMouseEnter={interactions.iconEnter}
          onMouseLeave={interactions.iconLeave}
        >
          {/* Lucide circle-plus (ISC license, lucide-static v1.95.0) */}
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M8 12h8" />
            <path d="M12 8v8" />
          </svg>
        </button>
        <div
          ref={scrollerRef}
          data-tabs-scroller=""
          role="tablist"
          aria-label={tr(lang, "tabsLabel")}
          onKeyDown={onTablistKeyDown}
          style={style.scroller}
        >
          {pill({
            key: "all",
            active: activeEnv === "",
            onClick: () => setActiveEnv(""),
            title: `${tr(lang, "all")} (Alt+0)`,
            label: tr(lang, "all"),
            maxWidth: ds.sizes.pillAllMaxWidth,
            badge: visibleThreads.length > 0 ? <span style={style.pillCount}>{visibleThreads.length}</span> : null,
          })}
          {list.map((env, idx) => {
            const envThreads = threadsByEnv.get(env.id) ?? [];
            const state = workspaceState(envThreads);
            const isActive = env.id === activeEnv;
            const envLabel = labelOf(env, envThreads);
            const envAct = envThreads.reduce(
              (acc, t) => {
                acc.workflows += t.activity?.workflows ?? 0;
                acc.backgroundAgents += t.activity?.backgroundAgents ?? 0;
                acc.backgroundCommands += t.activity?.backgroundCommands ?? 0;
                acc.planMode += t.activity?.planMode ?? 0;
                return acc;
              },
              { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
            );
            const envActText = activityText(envAct);
            return pill({
              key: env.id,
              active: isActive,
              onClick: () => {
                setActiveEnv(env.id);
                // switching tabs must also switch the open dialog to the
                // last session of this workspace
                openWorkspace(env.id);
              },
              title: `${envLabel}${env.path ? ` — ${env.path}` : ""}${idx < 9 ? ` (Alt+${idx + 1})` : ""}${envActText ? ` · ${envActText}` : ""}`,
              label: labelOf(env, envThreads),
              colorIdx: env.id,
              maxWidth: 190,
              dots: true,
              pinned: pinnedIds.includes(env.id),
              draggable: true,
              dragging: dragEnv === env.id,
              dropSide: dragTarget?.envId === env.id ? (dragTarget.after ? "after" : "before") : null,
              onDragStart: (e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", env.id);
                setDragEnv(env.id);
              },
              onDragOver: (e) => {
                if (dragEnv && dragEnv !== env.id && pinnedIds.includes(dragEnv) === pinnedIds.includes(env.id)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientX > r.left + r.width / 2;
                  if (dragTarget?.envId !== env.id || dragTarget.after !== after) setDragTarget({ envId: env.id, after });
                }
              },
              onDrop: (e) => {
                e.preventDefault();
                const dragged = dragEnv ?? e.dataTransfer.getData("text/plain");
                if (dragged && dragged !== env.id) {
                  const r = e.currentTarget.getBoundingClientRect();
                  reorderTabs(dragged, env.id, e.clientX > r.left + r.width / 2);
                }
                setDragEnv(null);
                setDragTarget(null);
              },
              onDragEnd: () => {
                setDragEnv(null);
                setDragTarget(null);
              },
              onContextMenu: (e) => {
                e.preventDefault();
                setMenu({
                  envId: env.id,
                  x: Math.max(ds.sizes.edgeMargin, Math.min(e.clientX, window.innerWidth - ds.popup.clampWidths.menu)),
                  y: clampPopupY(e.clientY),
                });
              },
              onAuxClick: (e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  closeWorkspace(env.id);
                }
              },
              onDoubleClick: (e) => {
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                startRename(env.id, r.left, r.bottom + ds.popup.gap);
              },
              status: state,
              badge:
                isActive && envThreads.length > 0 ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    data-tabs-trigger=""
                    title={tr(lang, "chevronTitle")}
                    aria-label={tr(lang, "chevronTitle")}
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      const x = Math.max(ds.sizes.edgeMargin, Math.min(r.left, window.innerWidth - ds.popup.clampWidths.thread));
                      const y = clampPopupY(r.bottom + ds.popup.gap);
                      setThreadQuery("");
                      setThreadSel(0);
                      setMenu(null);
                      setBurger(null);
                      setQuickOpen(false);
                      setPlusMenu(null);
                      setPaletteFor(null);
                      setRenaming(null);
                      setThreadMenu((prev) => (prev && prev.envId === env.id ? null : { envId: env.id, x, y }));
                    }}
                    style={style.chevronButton}
                  >
                    {/* Lucide chevron-down (ISC license, lucide-static v1.95.0) */}
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                ) : envThreads.length > 0 ? (
                  <span style={style.pillCount}>{envThreads.length}</span>
                ) : null,
            });
          })}
        </div>
        <div style={style.divider} />
        <button
          type="button"
          data-tabs-trigger=""
          onClick={() => {
            if (quickOpen) quickClose();
            else openQuick();
          }}
          title={`${tr(lang, "quickSwitcher")} (Ctrl+K)`}
          aria-label={tr(lang, "quickSwitcher")}
          className="tabs-top-icon-btn"
          style={style.iconButton}
          onMouseEnter={interactions.iconEnter}
          onMouseLeave={interactions.iconLeave}
        >
          {/* Lucide search (ISC license, lucide-static v1.95.0) */}
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        </button>
        <button
          type="button"
          data-tabs-trigger=""
          onClick={() => {
            if (burger) {
              setBurger(null);
              return;
            }
            setMenu(null);
            setThreadMenu(null);
            setQuickOpen(false);
            setPlusMenu(null);
            setPaletteFor(null);
            setRenaming(null);
            const sc = scrollerRef.current;
            if (!sc) return;
            // The hamburger always lists ALL open workspace tabs (same order as
            // the strip), not only the ones currently scrolled out of view.
            const ids = list.map((env) => env.id);
            const strip = (sc.parentElement as HTMLElement).getBoundingClientRect();
            setBurger({ x: Math.max(ds.sizes.edgeMargin, strip.right - ds.popup.clampWidths.burger), y: clampPopupY(strip.bottom + ds.popup.gap), ids, view: "main" });
          }}
          title={tr(lang, "burgerTitle")}
          className="tabs-top-icon-btn"
          style={style.iconButton}
          onMouseEnter={interactions.iconEnter}
          onMouseLeave={interactions.iconLeave}
        >
          {/* Lucide menu (ISC license, lucide-static v1.95.0) */}
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" x2="20" y1="6" y2="6" />
            <line x1="4" x2="20" y1="12" y2="12" />
            <line x1="4" x2="20" y1="18" y2="18" />
          </svg>
        </button>
      </div>
      {plusMenu &&
        createPortal(
          <div
            data-tabs-popup=""
            aria-label={tr(lang, "plusTitle")}
            style={{
              ...style.popup,
              left: plusMenu.x,
              top: plusMenu.y,
              minWidth: ds.sizes.plusMenuWidth,
              width: plusMenu.view === "main" ? ds.sizes.plusMenuWidth : undefined,
              maxHeight: `calc(100dvh - ${plusMenu.y}px - 8px)`,
              overflowY: "auto",
            }}
          >
            {plusMenu.view === "main" ? (
              <>
                <div
                  style={style.plusItem}
                  onMouseEnter={interactions.menuItemEnter}
                  onMouseLeave={interactions.menuItemLeave}
                  onClick={() => openNewChat(targetEnvId)}
                >
                  <span style={style.plusItemIcon}><Icon name="sparkles" size={15} /></span>
                  <span style={style.plusItemText}>
                    <span>{tr(lang, "newChat")}</span>
                    <span style={style.plusItemSub}>{targetEnvLabel || tr(lang, "newChatDefault")}</span>
                  </span>
                </div>
                <div
                  style={style.plusItem}
                  onMouseEnter={interactions.menuItemEnter}
                  onMouseLeave={interactions.menuItemLeave}
                  onClick={() => {
                    setPlusMenu(null);
                    createWorkspace();
                  }}
                >
                  <span style={style.plusItemIcon}><Icon name="circle-plus" size={16} /></span>
                  <span style={style.plusItemText}>
                    <span>{tr(lang, "newWorkspace")}</span>
                  </span>
                </div>
                <div style={style.plusSeparator} />
                <div
                  style={style.plusItem}
                  onMouseEnter={interactions.menuItemEnter}
                  onMouseLeave={interactions.menuItemLeave}
                  onClick={openProjectPicker}
                >
                  <span style={style.plusItemIcon}><Icon name="folder-open" size={15} /></span>
                  <span style={style.plusItemText}>
                    <span>{tr(lang, "chooseProject")}</span>
                  </span>
                  <span style={style.plusItemArrow}><Icon name="chevron-right" size={12} /></span>
                </div>
              </>
            ) : (
              <>
                <div
                  style={style.menuItem}
                  onClick={() => setPlusMenu((prev) => (prev ? { ...prev, view: "main" } : prev))}
                  onMouseEnter={interactions.menuItemEnter}
                  onMouseLeave={interactions.menuItemLeave}
                >
                  <span style={style.menuIcon}><Icon name="arrow-left" size={14} /></span> {tr(lang, "back")}
                </div>
                <div style={style.plusSeparator} />
                <div style={{ ...style.menuCount, padding: "4px 10px 2px" }}>{tr(lang, "projects")}</div>
                {plusMenu.loading ? (
                  <div style={style.paletteEmpty}>{tr(lang, "loading")}</div>
                ) : plusMenu.projects.length === 0 ? (
                  <div style={style.paletteEmpty}>{tr(lang, "noProjects")}</div>
                ) : (
                  plusMenu.projects.map((p) => (
                    <div
                      key={p.id}
                      style={{ ...style.menuItem, display: "block", overflow: "hidden", textOverflow: "ellipsis" }}
                      title={p.name}
                      onClick={() => {
                        setPlusMenu(null);
                        navigate.toCompose({ projectId: p.id });
                      }}
                      onMouseEnter={interactions.menuItemEnter}
                      onMouseLeave={interactions.menuItemLeave}
                    >
                      {p.name}
                    </div>
                  ))
                )}
              </>
            )}
          </div>,
          document.body,
        )}
      {quickOpen &&
        createPortal(
          <>
            <div style={style.quickBackdrop} onClick={quickClose} />
            <div
              data-tabs-popup=""
              role="dialog"
              aria-label={tr(lang, "quickSwitcher")}
              style={{ ...style.popup, ...style.quickPopup }}
            >
              <input
                autoFocus
                role="combobox"
                aria-expanded="true"
                aria-controls="tabs-top-quick-list"
                aria-autocomplete="list"
                aria-activedescendant={quickSelectedId}
                value={quickQuery}
                onChange={(e) => {
                  setQuickQuery(e.target.value);
                  setQuickSel(0);
                }}
                placeholder={tr(lang, "quickSearch")}
                style={style.searchInput}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  const len = quickItems.length;
                  if (e.key === "Escape") {
                    quickClose();
                    return;
                  }
                  if (e.key === "ArrowDown" && len > 0) {
                    e.preventDefault();
                    setQuickSel((quickSelIdx + 1 + len) % len);
                    return;
                  }
                  if (e.key === "ArrowUp" && len > 0) {
                    e.preventDefault();
                    setQuickSel((quickSelIdx - 1 + len) % len);
                    return;
                  }
                  if (e.key === "Home" && len > 0) {
                    e.preventDefault();
                    setQuickSel(0);
                    return;
                  }
                  if (e.key === "End" && len > 0) {
                    e.preventDefault();
                    setQuickSel(len - 1);
                    return;
                  }
                  if (e.key === "Enter") {
                    const target = quickItems[quickSelIdx] ?? quickItems[0];
                    if (target) {
                      e.preventDefault();
                      selectQuickItem(target);
                    }
                  }
                }}
              />
              {quickItems.length === 0 ? (
                <div style={style.paletteEmpty}>{tr(lang, "quickNoResults")}</div>
              ) : (
                <div role="listbox" id="tabs-top-quick-list" aria-label={tr(lang, "quickSwitcher")} style={style.quickList}>
                  {quickRows.map((row, rowIndex) => {
                    if (row.kind === "header") {
                      return (
                        <div key={`quick-h-${rowIndex}`} style={style.quickSection}>
                          {row.label}
                        </div>
                      );
                    }
                    const item = row.item;
                    const index = quickItems.findIndex((x) => x.key === item.key);
                    const isSelected = index === quickSelIdx;
                    if (item.kind === "workspace") {
                      const envThreads = threadsByEnv.get(item.envId) ?? [];
                      const state = workspaceState(envThreads);
                      const hex = pickColor(item.envId, colorMapRef.current);
                      return (
                        <div
                          key={item.key}
                          id={item.domId}
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => selectQuickItem(item)}
                          onMouseEnter={() => setQuickSel(index)}
                          style={{
                            ...style.threadCard,
                            ...(isSelected ? style.threadCardSelected : null),
                          }}
                        >
                          <div style={style.threadCardTop}>
                            <StatusDot state={state} size={ds.sizes.statusDotSmallSize} title={tr(lang, "needsInput")} />
                            <span style={{ ...style.quickWorkspaceDot, background: hex }} />
                            <span style={style.threadCardTitle}>
                              {highlightText(item.label, quickQuery, style.quickHighlight)}
                            </span>
                            <span style={style.threadCardTime}>{envThreads.length}</span>
                          </div>
                        </div>
                      );
                    }
                    const t = item.thread!;
                    const isCurrent = t.id === currentThreadId;
                    const isUnread = !isCurrent && !!t.isUnread;
                    const modelShort = shortModel(modelCacheRef.current.get(t.id)) || t.providerId || "";
                    const actText = activityText(t.activity);
                    const hex = item.envId ? pickColor(item.envId, colorMapRef.current) : ds.colors.textMuted;
                    const title = item.label;
                    const envLabel = item.envLabel || t.environmentName || "";
                    const updatedAt = item.updatedAt ?? t.updatedAt;
                    return (
                      <div
                        key={item.key}
                        id={item.domId}
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => selectQuickItem(item)}
                        onMouseEnter={() => setQuickSel(index)}
                        style={{
                          ...style.threadCard,
                          ...(isCurrent ? style.threadCardActive : null),
                          ...(isSelected ? style.threadCardSelected : null),
                        }}
                      >
                        <div style={style.threadCardTop}>
                          {t.hasPendingInteraction ? (
                            <span style={style.threadPending} title={tr(lang, "needsInput")}>?</span>
                          ) : (
                            <span style={{ ...style.threadDot, background: threadDotColor(t.runtimeStatus) }} />
                          )}
                          <span
                            style={{
                              ...style.threadCardTitle,
                              ...(isCurrent ? style.threadCardTitleActive : isUnread ? style.threadCardTitleUnread : null),
                            }}
                          >
                            {highlightText(title, quickQuery, style.quickHighlight)}
                          </span>
                          <span style={style.threadCardTime}>{updatedAt ? shortAgo(updatedAt) : ""}</span>
                        </div>
                        <div style={style.threadCardMeta}>
                          {envLabel ? (
                            <>
                              <span style={{ ...style.quickWorkspaceDot, width: 7, height: 7, background: hex }} />
                              <span style={style.threadCardModel}>{envLabel}</span>
                            </>
                          ) : null}
                          {providerIcon(t.providerId)}
                          {modelShort ? <span style={style.threadCardModel}>{modelShort}</span> : null}
                          {item.archived ? <span style={style.quickArchivedBadge}>{tr(lang, "quickArchived")}</span> : null}
                          {actText && <span style={style.threadCardActivity}>{actText}</span>}
                        </div>
                        {item.snippet ? (
                          <div style={style.quickSnippet}>{highlightText(item.snippet, quickQuery, style.quickHighlight)}</div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
              <div style={style.quickFooter}>
                {quickSearch.loading && quickQuery.trim() ? (
                  tr(lang, "quickSearching")
                ) : (
                  <span style={style.quickHintRow}>
                    <Icon name="arrow-up-down" size={11} />
                    {tr(lang, "quickHint")}
                  </span>
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
      {renaming &&
        (() => {
          const inputW = renameWidthFor(renaming.value);
          const popupW = inputW + ds.gaps.menu * 2 + 2;
          return createPortal(
            <div
              data-tabs-popup=""
              style={{
                ...style.renamePopup,
                left: Math.max(ds.sizes.edgeMargin, Math.min(renaming.x, window.innerWidth - popupW - ds.sizes.edgeMargin)),
                top: renaming.y,
              }}
            >
              <input
                autoFocus
                value={renaming.value}
                onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === "Enter") {
                    submitRename(renaming.envId, renaming.value);
                    setRenaming(null);
                  }
                  if (e.key === "Escape") setRenaming(null);
                }}
                style={{ ...style.renameInput, width: inputW }}
              />
            </div>,
            document.body,
          );
        })()}
      {burger &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              ...style.popup,
              right: Math.max(ds.sizes.edgeMargin, window.innerWidth - burger.x - ds.popup.clampWidths.burger),
              top: burger.y,
              minWidth: ds.sizes.burgerMinWidth,
              maxHeight: `min(${ds.popup.maxHeightBurger}, calc(100dvh - ${burger.y}px - 8px))`,
              overflowY: "auto",
            }}
          >
            {burger.view === "closed" ? (
              <>
                <div
                  style={style.menuItemLang}
                  onClick={() => setBurger((prev) => (prev ? { ...prev, view: "main" } : prev))}
                  onMouseEnter={interactions.menuItemEnter}
                  onMouseLeave={interactions.menuItemLeave}
                >
                  <span style={style.menuIcon}><Icon name="arrow-left" size={14} /></span> {tr(lang, "back")}
                </div>
                <div style={style.menuHeader}>
                  <Icon name="rotate-ccw" size={13} /> {tr(lang, "restore")} ({hiddenEnvs.length})
                </div>
                {hiddenEnvs.length === 0 ? (
                  <div style={style.paletteEmpty}>{tr(lang, "noClosedTabs")}</div>
                ) : (
                  hiddenEnvs.map((envId) => {
                    const env = (environments ?? []).find((e2) => e2.id === envId);
                    const envThreads = threadsByEnv.get(envId) ?? [];
                    const label = env ? labelOf(env, envThreads) : envId;
                    const hex = pickColor(envId, colorMapRef.current);
                    return (
                      <div
                        key={envId}
                        onClick={() => restoreOne(envId)}
                        title={`${tr(lang, "restore")}: ${label}`}
                        style={style.menuItem}
                        onMouseEnter={interactions.menuItemEnter}
                        onMouseLeave={interactions.menuItemLeave}
                      >
                        <span style={{ ...style.quickWorkspaceDot, background: hex }} />
                        <span style={style.threadTitle}>{label}</span>
                        {envThreads.length > 0 && <span style={style.menuCount}>{envThreads.length}</span>}
                      </div>
                    );
                  })
                )}
              </>
            ) : (
              <>
                <div style={style.langRow}>
                  <Icon name="globe" size={14} />
                  {(["auto", "en", "ru"] as const).map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      style={{ ...style.langBtn, ...(langPref === pref ? style.langBtnActive : null) }}
                      aria-pressed={langPref === pref}
                      onClick={() => {
                        mutationEpochRef.current++;
                        setLangPref(pref);
                        pendingRef.current.lang++;
                        void rpc.call("setLang", { lang: pref })
                          .catch(() => undefined)
                          .finally(() => {
                            pendingRef.current.lang--;
                          });
                      }}
                    >
                      {pref === "auto" ? tr(lang, "langAuto") : pref.toUpperCase()}
                    </button>
                  ))}
                </div>
                {hiddenEnvs.length > 0 && (
                  <div
                    onClick={() => setBurger((prev) => (prev ? { ...prev, view: "closed" } : prev))}
                    title={`${tr(lang, "restore")} (${hiddenEnvs.length})`}
                    style={style.menuItemLang}
                    onMouseEnter={interactions.menuItemEnter}
                    onMouseLeave={interactions.menuItemLeave}
                  >
                    <span style={style.menuIcon}><Icon name="rotate-ccw" size={14} /></span> {tr(lang, "restore")} ({hiddenEnvs.length})
                  </div>
                )}
                {burger.ids.map((envId) => {
                  const env = list.find((e2) => e2.id === envId);
                  if (!env) return null;
                  const envThreads = threadsByEnv.get(envId) ?? [];
                  const state = workspaceState(envThreads);
                  return (
                    <div
                      key={envId}
                      onClick={() => {
                        setActiveEnv(envId);
                        openWorkspace(envId);
                        setBurger(null);
                      }}
                      style={style.menuItem}
                      onMouseEnter={interactions.menuItemEnter}
                      onMouseLeave={interactions.menuItemLeave}
                    >
                      <StatusDot state={state} size={ds.sizes.statusDotSmallSize} title={tr(lang, "needsInput")} />
                      <span style={style.threadTitle}>{labelOf(env, envThreads)}</span>
                      {envThreads.length > 0 && <span style={style.menuCount}>{envThreads.length}</span>}
                    </div>
                  );
                })}
              </>
            )}
          </div>,
          document.body,
        )}
      {threadMenu &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              ...style.popup,
              left: threadMenu.x,
              top: threadMenu.y,
              minWidth: ds.sizes.threadMenuMinWidth,
              width: ds.sizes.threadMenuMinWidth,
              maxHeight: `min(${ds.popup.maxHeightThread}, calc(100dvh - ${threadMenu.y}px - 8px))`,
              overflowY: "auto",
            }}
          >
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="tabs-top-session-list"
              aria-autocomplete="list"
              aria-activedescendant={threadSelectedId}
              value={threadQuery}
              onChange={(e) => {
                setThreadQuery(e.target.value);
                setThreadSel(0);
              }}
              placeholder={tr(lang, "searchThreads")}
              style={style.searchInput}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                const len = threadMenuItems.length;
                if (e.key === "Escape") {
                  setThreadMenu(null);
                  setThreadQuery("");
                  return;
                }
                if (e.key === "ArrowDown" && len > 0) {
                  e.preventDefault();
                  setThreadSel((threadSelIdx + 1 + len) % len);
                  return;
                }
                if (e.key === "ArrowUp" && len > 0) {
                  e.preventDefault();
                  setThreadSel((threadSelIdx - 1 + len) % len);
                  return;
                }
                if (e.key === "Home" && len > 0) {
                  e.preventDefault();
                  setThreadSel(0);
                  return;
                }
                if (e.key === "End" && len > 0) {
                  e.preventDefault();
                  setThreadSel(len - 1);
                  return;
                }
                if (e.key === "Enter") {
                  const target = threadMenuItems[threadSelIdx] ?? threadMenuItems[0];
                  if (!target) return;
                  navigate.toThread(target.id);
                  setThreadMenu(null);
                  setThreadQuery("");
                }
              }}
            />
            {threadMenuItems.length === 0 ? (
              <div style={style.paletteEmpty}>{tr(lang, "noSessions")}</div>
            ) : (
              <div role="listbox" id="tabs-top-session-list" aria-label={tr(lang, "sessionsLabel")} style={style.threadList}>
                {threadMenuItems.map((t, index) => {
                  const isCurrent = t.id === currentThreadId;
                  const isSelected = index === threadSelIdx;
                  const isUnread = !isCurrent && !!t.isUnread;
                  const modelShort = shortModel(modelCacheRef.current.get(t.id)) || t.providerId || "";
                  const actText = activityText(t.activity);
                  return (
                    <div
                      key={t.id}
                      id={`tabs-top-thread-${t.id}`}
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        navigate.toThread(t.id);
                        setThreadMenu(null);
                        setThreadQuery("");
                      }}
                      style={{
                        ...style.threadCard,
                        ...(isCurrent ? style.threadCardActive : null),
                        ...(isSelected ? style.threadCardSelected : null),
                      }}
                      onMouseEnter={(e) => {
                        setThreadSel(index);
                        interactions.pillEnter(e, false);
                      }}
                      onMouseLeave={interactions.pillLeave}
                    >
                      <div style={style.threadCardTop}>
                        {t.hasPendingInteraction ? (
                          <span style={style.threadPending} title={tr(lang, "needsInput")}>?</span>
                        ) : (
                          <span style={{ ...style.threadDot, background: threadDotColor(t.runtimeStatus) }} />
                        )}
                        <span
                          style={{
                            ...style.threadCardTitle,
                            ...(isCurrent ? style.threadCardTitleActive : isUnread ? style.threadCardTitleUnread : null),
                          }}
                        >
                          {t.title ?? t.titleFallback ?? t.id}
                        </span>
                        <span style={style.threadCardTime}>{shortAgo(t.updatedAt)}</span>
                      </div>
                      <div style={style.threadCardMeta}>
                        {providerIcon(t.providerId)}
                        <span style={style.threadCardModel}>{modelShort}</span>
                        {actText && <span style={style.threadCardActivity}>{actText}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>,
          document.body,
        )}
      {paletteFor &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              ...style.popup,
              left: Math.max(ds.sizes.edgeMargin, Math.min(paletteFor.x, window.innerWidth - ds.sizes.palettePopupWidth - ds.sizes.edgeMargin)),
              top: paletteFor.y,
              width: ds.sizes.palettePopupWidth,
            }}
          >
            <div style={{ padding: "4px 6px 2px", fontSize: ds.typography.sizes.restore, color: ds.colors.textMuted }}>
              {tr(lang, "colorTitle")}
            </div>
            <div style={style.paletteGrid}>
              {palette.map((color) => {
                const selected = colorMapRef.current[paletteFor.envId] === color;
                return (
                  <button
                    key={color}
                    type="button"
                    title={color}
                    aria-label={color}
                    style={swatchStyle(color, selected)}
                    onClick={() => {
                      changeColor(paletteFor.envId, color);
                      setPaletteFor(null);
                    }}
                  />
                );
              })}
            </div>
            <div
              onClick={() => {
                changeColor(paletteFor.envId);
                setPaletteFor(null);
              }}
              style={style.menuItem}
              onMouseEnter={interactions.menuItemEnter}
              onMouseLeave={interactions.menuItemLeave}
            >
              <span style={style.menuIcon}><Icon name="dices" size={14} /></span> {tr(lang, "randomColor")}
            </div>
          </div>,
          document.body,
        )}
      {menu &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              ...style.popup,
              left: menu.x,
              top: menu.y,
              minWidth: ds.sizes.menuMinWidth,
              maxHeight: `calc(100dvh - ${menu.y}px - 8px)`,
              overflowY: "auto",
            }}
          >
            <div
              onClick={() => {
                setPaletteFor({ envId: menu.envId, x: menu.x, y: menu.y });
                setMenu(null);
              }}
              style={style.menuItem}
              onMouseEnter={interactions.menuItemEnter}
              onMouseLeave={interactions.menuItemLeave}
            >
              <span style={style.menuIcon}><Icon name="palette" size={14} /></span> {tr(lang, "changeColor")}
            </div>
            <div
              onClick={() => {
                startRename(menu.envId, menu.x, menu.y);
                setMenu(null);
              }}
              style={style.menuItem}
              onMouseEnter={interactions.menuItemEnter}
              onMouseLeave={interactions.menuItemLeave}
            >
              <span style={style.menuIcon}><Icon name="pencil" size={14} /></span> {tr(lang, "rename")}
            </div>
            <div
              onClick={() => {
                togglePin(menu.envId);
                setMenu(null);
              }}
              style={style.menuItem}
              onMouseEnter={interactions.menuItemEnter}
              onMouseLeave={interactions.menuItemLeave}
            >
              <span style={style.menuIcon}><Icon name={pinnedIds.includes(menu.envId) ? "pin-off" : "pin"} size={14} /></span> {tr(lang, pinnedIds.includes(menu.envId) ? "unpin" : "pin")}
            </div>
            <div
              onClick={() => {
                createWorkspace();
                setMenu(null);
              }}
              style={style.menuItem}
              onMouseEnter={interactions.menuItemEnter}
              onMouseLeave={interactions.menuItemLeave}
            >
              <span style={style.menuIcon}><Icon name="circle-plus" size={14} /></span> {tr(lang, "newWorkspace")}
            </div>
            <div
              onClick={() => {
                composeInEnv(menu.envId);
                setMenu(null);
              }}
              style={style.menuItem}
              onMouseEnter={interactions.menuItemEnter}
              onMouseLeave={interactions.menuItemLeave}
            >
              <span style={style.menuIcon}><Icon name="message-square-plus" size={14} /></span> {tr(lang, "newThread")}
            </div>
            <div
              onClick={() => {
                closeWorkspace(menu.envId);
                setMenu(null);
              }}
              style={style.menuItemDanger}
              onMouseEnter={interactions.dangerItemEnter}
              onMouseLeave={interactions.menuItemLeave}
            >
              <span style={style.menuIcon}><Icon name="x" size={14} /></span> {tr(lang, "closeWorkspace")}
            </div>
          </div>,
          document.body,
        )}
    </>,
    document.body,
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({
    id: "workspace-tabs",
    component: () => (
      <Boundary>
        <WorkspaceTabs />
      </Boundary>
    ),
  });
});
