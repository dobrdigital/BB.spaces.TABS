// tabs-top — Duet-style workspace tabs pinned to the top of the BB window.
//
// Features: colored pills (one per workspace/environment), click switches the
// workspace (sidebar filters to its threads, last-opened thread reopens),
// status dot (black idle / green blinking working / red needs-attention),
// per-tab menu (change color / rename inline / new workspace / new thread /
// close), burger overflow menu, ⊕ create, ⟳ restore closed.
// State shared across windows via the plugin server kv (RPC).
// UI language: English default, Russian switchable (burger menu).
import { definePluginApp, experimental_showErrorToast, experimental_useSidebarThreads, useBbNavigate, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const BAR_HEIGHT = 38;
const STORAGE_KEY = "tabs-top.activeEnv";
const LAST_THREAD_KEY = "tabs-top.lastThread";
const MAX_ENVS = 50;

type Lang = "en" | "ru";

const T = {
  all: { en: "All", ru: "Все" },
  dotsTitle: { en: "Tab menu", ru: "Меню вкладки" },
  changeColor: { en: "Change color", ru: "Сменить цвет" },
  rename: { en: "Rename workspace", ru: "Переименовать воркспейс" },
  pin: { en: "Pin tab", ru: "Закрепить вкладку" },
  unpin: { en: "Unpin tab", ru: "Открепить вкладку" },
  newWorkspace: { en: "New workspace", ru: "Новый воркспейс" },
  newThread: { en: "New thread", ru: "Новый тред" },
  closeWorkspace: { en: "Close workspace", ru: "Закрыть воркспейс" },
  burgerTitle: { en: "All tabs", ru: "Все вкладки" },
  plusTitle: { en: "Add workspace", ru: "Добавить воркспейс" },
  chevronTitle: { en: "Workspace threads", ru: "Треды этого воркспейса" },
  restore: { en: "Restore closed", ru: "Вернуть закрытые" },
  newThreadIn: { en: "New thread in this workspace", ru: "Новый тред в этом воркспейсе" },
  createFail: { en: "Failed to create workspace", ru: "Не удалось создать воркспейс" },
  renameFail: { en: "Failed to rename workspace", ru: "Не удалось переименовать воркспейс" },
  saveFail: { en: "Failed to save tab state", ru: "Не удалось сохранить состояние вкладок" },
  renamePrompt: { en: "New workspace name", ru: "Новое имя воркспейса" },
  langItem: { en: "Русский", ru: "English" },
} as const;

const tr = (lang: Lang, key: keyof typeof T, n?: number): string => {
  const v = T[key][lang] ?? T[key].en;
  return n === undefined ? v : v.replace("$", String(n));
};

// Standard web palette (CSS named colors), assigned randomly per workspace.
const WEB_COLORS = [
  "#ff6347", "#ff7f50", "#ffa07a", "#e9967a", "#ffd700", "#f4a460",
  "#deb887", "#9acd32", "#20b2aa", "#40e0d0", "#7fffd4", "#87ceeb",
  "#6495ed", "#b0c4de", "#9370db", "#da70d6", "#f08080", "#66cdaa",
];

type ColorMap = Record<string, string>;

// Colors assigned locally but not yet persisted to the server kv.
const unpersistedColors = new Map<string, string>();

function pickColor(envId: string, map: ColorMap): string {
  if (map[envId]) return map[envId];
  const color = WEB_COLORS[Math.floor(Math.random() * WEB_COLORS.length)];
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
  title: string | null;
  titleFallback?: string | null;
  parentThreadId?: string | null;
  updatedAt: number;
  isHidden?: boolean;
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
  // ("thr_…"); show that thread's title instead of the raw id.
  if (/^thr_[a-z0-9]+$/i.test(base)) {
    const latest = envThreads?.[0];
    if (latest) return (latest.title ?? latest.id).slice(0, 40);
  }
  return base;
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
  return (
    <style>{`
#root {
  --tabs-safe: env(safe-area-inset-top, 0px);
  --bb-shell-height: calc(100dvh - ${BAR_HEIGHT}px - var(--tabs-safe)) !important;
  height: calc(100% - ${BAR_HEIGHT}px - var(--tabs-safe)) !important;
  /* transform keeps bb's fixed-position sidebar inside the shifted root,
     so the sidebar header (project picker / new thread) moves down too */
  transform: translateY(calc(${BAR_HEIGHT}px + var(--tabs-safe)));
}
[data-tabs-scroller] { scrollbar-width: none; -ms-overflow-style: none; }
[data-tabs-scroller]::-webkit-scrollbar { display: none; }
@keyframes tabsPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
`}</style>
  );
}

type WorkspaceState = "idle" | "working" | "error";

function workspaceState(envThreads: SidebarThread[]): WorkspaceState {
  let working = false;
  for (const t of envThreads) {
    if (t.hasPendingInteraction) return "error";
    const state = typeof t.runtimeStatus === "string" ? t.runtimeStatus : null;
    if (state === "error") return "error";
    if (state === "active" || state === "starting" || state === "stopping" || state === "provisioning" || state === "waiting-for-host") working = true;
  }
  return working ? "working" : "idle";
}

// Status dot: the black idle dot is the backing layer (bigger); green/red
// render on top of it at the regular size.
function StatusDot({ state, size = 12 }: { state: WorkspaceState; size?: number }) {
  const inner = size * (2 / 3);
  const styleFor = (s: WorkspaceState): React.CSSProperties | null => {
    if (s === "working")
      return { background: "#22c55e", boxShadow: "0 0 6px rgba(34,197,94,0.9)", animation: "tabsPulse 1.1s ease-in-out infinite" };
    if (s === "error") return { background: "#f87171", boxShadow: "0 0 6px rgba(248,113,113,0.9)" };
    return null;
  };
  const innerStyle = state === "idle" ? null : styleFor(state);
  return (
    <span
      style={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: 999,
        background: "#000000",
        flexShrink: 0,
        display: "inline-block",
      }}
    >
      {innerStyle && <span style={{ position: "absolute", inset: (size - inner) / 2, width: inner, height: inner, borderRadius: 999, ...innerStyle }} />}
    </span>
  );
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
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 8,
            zIndex: 2147483000,
            pointerEvents: "auto",
            marginTop: 4,
            borderRadius: 8,
            border: "1px solid rgba(239,68,68,0.6)",
            background: "rgba(239,68,68,0.15)",
            padding: "2px 8px",
            fontSize: 12,
            color: "#fca5a5",
          }}
        >
          tabs-top error: {this.state.error}
        </div>
      );
    }
    return this.props.children;
  }
}

function WorkspaceTabs() {
  const { threads } = experimental_useSidebarThreads();
  const navigate = useBbNavigate();
  const sdk = useSdk();
  const rpc = useRpc<typeof rpcContract>();
  const [environments, setEnvironments] = useState<EnvironmentRow[] | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const [stateLoaded, setStateLoaded] = useState(false);
  // Shared tab state (server kv): hidden workspaces + colors are the same in
  // every window/browser; activeEnv and lastThread stay per window.
  const [hiddenEnvs, setHiddenEnvs] = useState<string[]>([]);
  const [createdIds, setCreatedIds] = useState<string[]>([]);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const hiddenDirtyRef = useRef(false);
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
  const [burger, setBurger] = useState<{ x: number; y: number; ids: string[] } | null>(null);
  const [renaming, setRenaming] = useState<{ envId: string; value: string; x: number; y: number } | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const creatingRef = useRef(false);
  const reqSeqRef = useRef(0);

  const currentThreadId = useCurrentThreadId();
  const activeEnvRef = useRef(activeEnv);
  activeEnvRef.current = activeEnv;
  const langRef = useRef(lang);
  langRef.current = lang;

  // Load shared state once + resync on window focus (other windows may have
  // changed hidden tabs or colors meanwhile).
  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      rpc.call("getState", null).then((state) => {
        if (cancelled) return;
        setHiddenEnvs(state.hidden);
        setCreatedIds(state.createdIds);
        setPinnedIds(Array.isArray(state.pinned) ? state.pinned : []);
        // Replace local colors with the authoritative server map and drop any
        // random picks made before the state arrived (they must not be saved
        // over server colors).
        unpersistedColors.clear();
        colorMapRef.current = { ...state.colors };
        setColorTick((v) => v + 1);
        setLang(state.lang);
        setStateLoaded(true);
      }).catch(() => undefined);
    };
    sync();
    window.addEventListener("focus", sync);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", sync);
    };
  }, [rpc]);

  // Fetch environments with pagination (>MAX_ENVS workspaces supported).
  const envIdsKey = useMemo(
    () =>
      Array.from(
        new Set(
          (threads as readonly SidebarThread[]).map((t) => t.environment?.id).filter((x): x is string => typeof x === "string"),
        ),
      ).join(","),
    [threads],
  );
  useEffect(() => {
    let cancelled = false;
    const seq = ++reqSeqRef.current;
    const all: EnvironmentRow[] = [];
    const fetchPage = (offset: number): Promise<void> =>
      sdk.environments.list({ limit: MAX_ENVS, offset }).then((rows) => {
        all.push(...(rows as EnvironmentRow[]));
        if (!cancelled && seq === reqSeqRef.current && (rows as EnvironmentRow[]).length === MAX_ENVS) {
          return fetchPage(offset + MAX_ENVS);
        }
      }).catch(() => undefined);
    fetchPage(0).then(() => {
      if (!cancelled && seq === reqSeqRef.current) setEnvironments(all);
    });
    return () => {
      cancelled = true;
    };
  }, [envIdsKey, sdk]);

  // Tabs = workspaces that hold threads, plus ones created via the plugin
  // that have no thread yet (tracked by createdIds, shared across windows).
  const visibleThreads = useMemo(
    () => ((threads ?? []) as readonly SidebarThread[]).filter((t) => !t.isHidden),
    [threads],
  );
  const threadEnvIds = useMemo(
    () => new Set(visibleThreads.map((t) => t.environment?.id).filter((x): x is string => typeof x === "string")),
    [visibleThreads],
  );
  const list = useMemo(() => {
    const rows = (environments ?? []).filter(
      (env) => !(hiddenEnvs ?? []).includes(env.id) && (threadEnvIds.has(env.id) || (createdIds ?? []).includes(env.id)),
    );
    // Pinned tabs come first (in the order they were pinned); sorting is
    // stable, so the rest keep the server order.
    const pinIdx = new Map(pinnedIds.map((id, i) => [id, i]));
    return rows.sort((a, b) => {
      const pa = pinIdx.get(a.id) ?? Infinity;
      const pb = pinIdx.get(b.id) ?? Infinity;
      return pa === pb ? 0 : pa - pb;
    });
  }, [environments, hiddenEnvs, threadEnvIds, createdIds, pinnedIds]);

  // Subagents live in the sidebar nested under their parent session, so they
  // must be attributed to the workspace their ROOT ancestor is in — even if
  // the child thread's own environment differs (common when the parent moved
  // workspaces after the subagent was spawned).
  const resolveEnv = (t: SidebarThread, byId: Map<string, SidebarThread>): string | null => {
    let cur = t;
    const seen = new Set<string>();
    while (cur.parentThreadId && !seen.has(cur.id)) {
      seen.add(cur.id);
      const parent = byId.get(cur.parentThreadId);
      if (!parent) break;
      cur = parent;
    }
    return cur.environment?.id ?? t.environment?.id ?? null;
  };

  const threadsByEnv = useMemo(() => {
    const map = new Map<string, SidebarThread[]>();
    const byId = new Map(visibleThreads.map((t) => [t.id, t]));
    for (const t of visibleThreads) {
      const envId = resolveEnv(t, byId);
      if (!envId) continue;
      const arr = map.get(envId) ?? [];
      arr.push(t);
      map.set(envId, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => b.updatedAt - a.updatedAt);
    return map;
  }, [visibleThreads]);

  const envOfThread = useMemo(() => {
    const map = new Map<string, string>();
    const byId = new Map(visibleThreads.map((t) => [t.id, t]));
    for (const t of visibleThreads) {
      const envId = resolveEnv(t, byId);
      if (envId) map.set(t.id, envId);
    }
    return map;
  }, [visibleThreads]);

  // Labels for the sidebar header filter are built from ALL environments, so
  // headers of hidden/deleted workspaces still resolve and get hidden.
  const envLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const env of environments ?? []) map.set(env.id, labelOf(env, threadsByEnv.get(env.id)));
    return map;
  }, [environments, threadsByEnv]);

  // Reset a stored activeEnv that no longer exists server-side (needs both
  // sources loaded — otherwise a slow fetch would reset it spuriously).
  useEffect(() => {
    if (!stateLoaded || environments === null || visibleThreads.length === 0 || activeEnv === "") return;
    if (!(environments ?? []).some((e) => e.id === activeEnv) && !threadEnvIds.has(activeEnv)) {
      setActiveEnvState("");
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // session-only
      }
    }
  }, [stateLoaded, environments, visibleThreads.length, activeEnv, threadEnvIds]);

  const currentThread = visibleThreads.find((t) => t.id === currentThreadId);

  // Remember the last thread opened per workspace.
  useEffect(() => {
    if (!currentThreadId) return;
    const envId = envOfThread.get(currentThreadId) ?? null;
    if (!envId) return;
    setLastThread((prev) => {
      if (prev[envId] === currentThreadId) return prev;
      const next = { ...prev, [envId]: currentThreadId };
      try {
        window.sessionStorage.setItem(LAST_THREAD_KEY, JSON.stringify(next));
      } catch {
        // session-only
      }
      return next;
    });
  }, [currentThreadId, envOfThread]);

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
    const candidates = threadsByEnv.get(envId) ?? [];
    const remembered = lastThread[envId];
    const target = (remembered && candidates.some((t) => t.id === remembered) ? remembered : candidates[0]?.id) ?? null;
    // Seamless switch: if this workspace's thread is already open, only the
    // sidebar filter changes — zero navigation, zero redraw.
    if (target && target !== currentThreadId) navigate.toThread(target);
    if (target && target === currentThreadId) return;
    if (!target) composeInEnv(envId);
  };

  // A collapsed BB shelf ("Active (N)") does not even mount its rows, so
  // new sessions would be invisible under the active tab. Expand it when the
  // active workspace actually has threads. If the user collapses it again
  // while staying on the same tab, we don't fight them (deps unchanged).
  useEffect(() => {
    if (activeEnv === "") return;
    const envThreads = threadsByEnv.get(activeEnv);
    if (!envThreads || envThreads.length === 0) return;
    const btn = document.querySelector<HTMLButtonElement>('button[data-unparent-shelf="active"]');
    if (btn && btn.getAttribute("aria-expanded") === "false") btn.click();
  }, [activeEnv, threadsByEnv]);

  // Keyboard shortcuts: Alt+1..9 switches to the N-th workspace tab, Alt+0
  // selects \"All\" (no filter). Ignored while typing in inputs.
  const listRef = useRef(list);
  listRef.current = list;
  const actionsRef = useRef({ setActiveEnv, openWorkspace });
  actionsRef.current = { setActiveEnv, openWorkspace };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!/^[0-9]$/.test(e.key)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      if (e.key === "0") {
        actionsRef.current.setActiveEnv("");
        return;
      }
      const env = listRef.current[Number(e.key) - 1];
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
    const next = [...hiddenEnvs, envId];
    setHiddenEnvs(next);
    void rpc.call("setHidden", { ids: next }).catch((error) => {
      if (!aliveRef.current) return;
      setHiddenEnvs(prev);
      experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
    });
    if (activeEnv === envId) setActiveEnv("");
  };

  const togglePin = (envId: string) => {
    const prev = pinnedIds;
    const next = prev.includes(envId) ? prev.filter((x) => x !== envId) : [...prev, envId];
    setPinnedIds(next);
    void rpc.call("setPinned", { ids: next }).catch((error) => {
      if (!aliveRef.current) return;
      setPinnedIds(prev);
      experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
    });
  };

  const restoreClosed = () => {
    const prev = hiddenEnvs;
    setHiddenEnvs([]);
    void rpc.call("setHidden", { ids: [] }).catch((error) => {
      if (!aliveRef.current) return;
      setHiddenEnvs(prev);
      experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
    });
  };

  const changeColor = (envId: string) => {
    const map = colorMapRef.current;
    const current = map[envId];
    let color = current;
    do {
      color = WEB_COLORS[Math.floor(Math.random() * WEB_COLORS.length)];
    } while (WEB_COLORS.length > 1 && color === current);
    const prevColor = current;
    map[envId] = color;
    unpersistedColors.set(envId, color);
    setColorTick((v) => v + 1);
    void rpc.call("setColor", { envId, color }).catch((error) => {
      if (!aliveRef.current) return;
      if (prevColor) map[envId] = prevColor;
      else delete map[envId];
      unpersistedColors.delete(envId);
      setColorTick((v) => v + 1);
      experimental_showErrorToast({ error, fallbackMessage: T.saveFail[lang] });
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
      })
      .catch((error) => {
        if (!aliveRef.current) return;
        experimental_showErrorToast({ error, fallbackMessage: T.renameFail[lang] });
      });
  };

  const createWorkspace = (name?: string) => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    // The personal-workspace provider only serves its own project — create
    // in the project of an existing personal env (template).
    const template = (environments ?? []).find((e) => e.environmentProviderId === "personal-workspace");
    const pid = template?.projectId ?? null;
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
      .then((env) => {
        if (!aliveRef.current) return;
        const created = env as EnvironmentRow;
        pickColor(created.id, colorMapRef.current);
        setColorTick((v) => v + 1);
        setCreatedIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
        void rpc.call("addCreated", { envId: created.id }).then((res) => {
          if (aliveRef.current && Array.isArray(res?.createdIds)) setCreatedIds(res.createdIds);
        }).catch(() => undefined);
        setEnvironments((prev) => [...(prev ?? []).filter((e) => e.id !== created.id), created]);
        setActiveEnv(created.id);
        navigate.toCompose({ environmentId: created.id, projectId: pid });
        // authoritative refetch (seq-guarded) — merges the created env back
        // if the fetch raced past it
        const seq = ++reqSeqRef.current;
        return sdk.environments.list({ limit: MAX_ENVS }).then((rows) => {
          if (!aliveRef.current || seq !== reqSeqRef.current) return;
          const fetched = rows as EnvironmentRow[];
          setEnvironments((prev) =>
            fetched.some((e) => e.id === created.id) ? fetched : [...fetched.filter((e) => e.id !== created.id), created],
          );
        });
      })
      .catch((error) => {
        if (!aliveRef.current) return;
        experimental_showErrorToast({ error, fallbackMessage: T.createFail[lang] });
      })
      .finally(() => {
        creatingRef.current = false;
      });
  };

  // Snapshot for the observer callbacks (they read the freshest values
  // without re-subscribing on every render).
  const filterDeps = useRef({ activeEnv, envOfThread, envLabels });
  filterDeps.current = { activeEnv, envOfThread, envLabels };

  // Sidebar filter: hide rows of other workspaces + their group headers +
  // empty sections. Guarded writes prevent observer feedback loops.
  // Assign colors to workspaces missing one (side effect in an effect, not
  // render) and persist newly assigned ones to the server kv.
  useEffect(() => {
    if (!stateLoaded || list.length === 0) return;
    let changed = false;
    for (const env of list) {
      if (!colorMapRef.current[env.id]) {
        const color = WEB_COLORS[Math.floor(Math.random() * WEB_COLORS.length)];
        colorMapRef.current[env.id] = color;
        unpersistedColors.set(env.id, color);
        changed = true;
      }
    }
    if (changed) setColorTick((v) => v + 1);
    const batch = [...unpersistedColors.entries()];
    if (batch.length > 0) {
      unpersistedColors.clear();
      for (const [envId, color] of batch) {
        void rpc.call("setColor", { envId, color }).catch(() => undefined);
      }
    }
  }, [list, rpc, stateLoaded]);

  const applyFilter = () => {
    const { activeEnv, envOfThread, envLabels } = filterDeps.current;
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
        if (li.dataset.tabsTopFiltered !== "1" || li.dataset.tabsTopHidden !== (hide ? "1" : "0")) {
          li.dataset.tabsTopFiltered = "1";
          li.dataset.tabsTopHidden = hide ? "1" : "0";
          li.style.display = hide ? "none" : "";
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
            const color = colorMapRef.current[env] ?? "#c9c9cf";
            let badge = meta.querySelector<HTMLElement>(":scope > [data-tabs-top-badge]");
            if (!badge) {
              badge = document.createElement("span");
              badge.dataset.tabsTopBadge = "1";
              badge.style.cssText =
                "display:inline-block;flex-shrink:0;max-width:78px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 6px;border-radius:999px;font-size:9px;line-height:11px;font-weight:700;pointer-events:none;color:#16161a;";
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
      if (activeEnv !== "" && text.length > 0 && text.length <= 40) {
        let headerHide = false;
        for (const [envId, label] of envLabels) {
          if (envId !== activeEnv && label === text) {
            headerHide = true;
            break;
          }
        }
        if (headerHide) {
          if (li.dataset.tabsTopFiltered === "1" && li.dataset.tabsTopHidden === "1") continue;
          li.dataset.tabsTopFiltered = "1";
          li.dataset.tabsTopHidden = "1";
          li.style.display = "none";
        } else if (li.dataset.tabsTopFiltered === "1" && li.dataset.tabsTopHidden === "0") {
          li.dataset.tabsTopFiltered = "1";
          li.dataset.tabsTopHidden = "0";
          li.style.display = "";
        }
      }
    }
  };

  const applySections = () => {
    const { activeEnv } = filterDeps.current;
    for (const section of (sidebarRootRef.current || document).querySelectorAll<HTMLElement>("section")) {
      const label = section.querySelector("button")?.textContent ?? "";
      if (!/^(active|inactive|актив)/i.test(label.trim())) continue;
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
          if (/new (thread|chat)|новый (тред|диалог)/i.test(btn.textContent ?? "")) visible++;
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
        section.style.display = hide ? "none" : "";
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
      if (!/^(new (thread|dialog)|новый (тред|диалог))$/i.test((btn.textContent ?? "").trim())) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      composeRef.current(activeEnvRef.current);
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, []);

  const sidebarObserverRef = useRef<MutationObserver | null>(null);
  const sidebarRootRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let raf = 0;
    let scrollBox: HTMLElement | null = null;
    const run = () => {
      // preserve the sidebar's scroll position across hide/show batches
      const firstLink = document.querySelector('a[href*="/threads/"]');
      if (firstLink) {
        if (!scrollBox) {
          let e: HTMLElement | null = firstLink.closest("ul")?.parentElement ?? null;
          while (e && e.scrollHeight <= e.clientHeight + 2) e = e.parentElement;
          scrollBox = e;
        }
        const top = scrollBox?.scrollTop ?? 0;
        applyFilter();
        applySections();
        if (scrollBox) scrollBox.scrollTop = top;
      } else {
        applyFilter();
        applySections();
      }
      sidebarObserverRef.current?.takeRecords();
    };
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        run();
      });
    };
    run();
    const observer = new MutationObserver(schedule);
    sidebarObserverRef.current = observer;
    // scope to the sidebar root when possible: a fraction of the mutations
    // document.body would produce
    const rootEl = commonAncestor(Array.from(document.querySelectorAll('a[href*="/threads/"]'))) ?? document.body;
    sidebarRootRef.current = rootEl as HTMLElement;
    observer.observe(rootEl, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
      for (const el of (rootEl as HTMLElement).querySelectorAll<HTMLElement>('[data-tabs-top-filtered="1"]')) {
        el.style.display = "";
        delete el.dataset.tabsTopFiltered;
        delete el.dataset.tabsTopHidden;
      }
      for (const b of (rootEl as HTMLElement).querySelectorAll<HTMLElement>("[data-tabs-top-badge]")) b.remove();
    };
  }, [activeEnv, envOfThread, envLabels, currentThreadId, colorTick]);

  // Close popups on outside click / Escape / scroll of the tab scroller.
  useEffect(() => {
    if (!menu && !burger && !threadMenu && !renaming) return;
    const close = () => {
      setMenu(null);
      setBurger(null);
      setThreadMenu(null);
      setRenaming(null);
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-tabs-popup]")) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onScroll = () => close();
    // attach async: the same click that opened the popup must not close it
    const attachTimer = setTimeout(() => {
      document.addEventListener("click", onClick);
      document.addEventListener("pointerdown", onClick, true);
    }, 0);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    scrollerRef.current?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(attachTimer);
      document.removeEventListener("click", onClick);
      document.removeEventListener("pointerdown", onClick, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      scrollerRef.current?.removeEventListener("scroll", onScroll);
    };
  }, [menu, burger, threadMenu, renaming]);

  const activeThread = visibleThreads.find((t) => t.id === currentThreadId);
  const activeThreadEnv = activeThread?.environment?.id ?? null;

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
  }) => {
    // Width follows the label, capped; the color is stable per workspace
    // (random from the standard web palette, persisted on the server).
    const hex = opts.colorIdx ? pickColor(opts.colorIdx, colorMapRef.current) : null;
    return (
      <div
        key={opts.key}
        data-env={opts.colorIdx}
        onClick={opts.onClick}
        title={opts.title}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          flexShrink: 0,
          maxWidth: opts.maxWidth ?? 190,
          // Same padding/weight in active and idle state: switching tabs must
          // not change a pill's width (otherwise the whole strip jumps).
          padding: opts.dots ? "4px 4px 4px 8px" : "4px 12px",
          borderRadius: 999,
          cursor: "pointer",
          fontSize: 12,
          lineHeight: "16px",
          userSelect: "none",
          border: "1px solid transparent",
          background: opts.active ? "#000000" : hex ?? "rgba(255,255,255,0.08)",
          color: opts.active ? "#ffffff" : hex ? "#16161a" : "#c9c9cf",
          fontWeight: 600,
          boxShadow: opts.active ? "0 1px 6px rgba(0,0,0,0.4)" : "none",
        }}
        onMouseEnter={(e) => {
          if (!opts.active) e.currentTarget.style.filter = "brightness(1.25)";
        }}
        onMouseLeave={(e) => {
          if (!opts.active) e.currentTarget.style.filter = "none";
        }}
      >
        {opts.status && <StatusDot state={opts.status} size={12} />}
        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{opts.label}</span>
        {opts.pinned && (
          <span title={tr(lang, "pin")} style={{ display: "inline-flex", alignItems: "center", flexShrink: 0, opacity: 0.75 }}>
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
          <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 18, flexShrink: 0 }}>
            {opts.badge}
          </span>
        ) : (
          opts.badge
        )}
        {opts.dots && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              const x = Math.max(8, Math.min(r.left, window.innerWidth - 210));
              setMenu({ envId: opts.key, x, y: r.bottom + 6 });
            }}
            title={tr(lang, "dotsTitle")}
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 15, height: 15, opacity: 0.55, flexShrink: 0 }}
            onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
            onMouseLeave={(e) => (e.currentTarget.style.opacity = "0.55")}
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
      <div
        style={{
          position: "fixed",
          top: "env(safe-area-inset-top, 0px)",
          left: 0,
          right: 0,
          height: BAR_HEIGHT,
          zIndex: 2147483000,
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "0 10px",
          overflowY: "hidden",
          background: "var(--surface-recessed-solid, rgba(20,20,24,0.98))",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
        }}
        data-colors={colorTick}
      >
        <div
          ref={scrollerRef}
          data-tabs-scroller=""
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            minWidth: 0,
            flex: "1 1 auto",
            position: "relative",
            overflowX: "auto",
            overflowY: "hidden",
          }}
        >
          {pill({
            key: "all",
            active: activeEnv === "",
            onClick: () => setActiveEnv(""),
            title: `${tr(lang, "all")} (Alt+0)`,
            label: tr(lang, "all"),
            maxWidth: 84,
            badge:
              visibleThreads.length > 0 ? (
                <span style={{ fontSize: 12, lineHeight: "16px", fontWeight: 100, color: "#ffffff", flexShrink: 0 }}>{visibleThreads.length}</span>
              ) : null,
          })}
          {list.map((env, idx) => {
            const envThreads = threadsByEnv.get(env.id) ?? [];
            const state = workspaceState(envThreads);
            const isActive = env.id === activeEnv;
            const envLabel = labelOf(env, envThreads);
            return pill({
              key: env.id,
              active: isActive,
              onClick: () => {
                setActiveEnv(env.id);
                // switching tabs must also switch the open dialog to the
                // last session of this workspace
                openWorkspace(env.id);
              },
              title: `${envLabel}${env.path ? ` — ${env.path}` : ""}${idx < 9 ? ` (Alt+${idx + 1})` : ""}`,
              label: labelOf(env, envThreads),
              colorIdx: env.id,
              maxWidth: 190,
              dots: true,
              pinned: pinnedIds.includes(env.id),
              status: state,
              badge:
                isActive && envThreads.length > 0 ? (
                  <button
                    type="button"
                    title={tr(lang, "chevronTitle")}
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      setThreadMenu({ envId: env.id, x: Math.max(8, Math.min(r.left, window.innerWidth - 260)), y: r.bottom + 6 });
                    }}
                    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", border: "none", background: "transparent", color: "#ffffff", cursor: "pointer", padding: 0, flexShrink: 0 }}
                  >
                    {/* Lucide chevron-down (ISC license, lucide-static v1.95.0) */}
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                ) : envThreads.length > 0 ? (
                  <span style={{ fontSize: 12, lineHeight: "16px", fontWeight: 100, color: "#ffffff" }}>{envThreads.length}</span>
                ) : null,
            });
          })}
        </div>
        <div style={{ width: 1, alignSelf: "stretch", margin: "6px 2px", background: "rgba(255,255,255,0.14)", flexShrink: 0 }} />
        <button
          type="button"
          onClick={() => {
            const sc = scrollerRef.current;
            if (!sc) return;
            const visRight = sc.scrollLeft + sc.clientWidth;
            const cut: { id: string; left: number }[] = [];
            const all: { id: string; left: number }[] = [];
            for (const el of Array.from(sc.querySelectorAll<HTMLElement>("[data-env]"))) {
              const envId = el.dataset.env;
              if (!envId) continue;
              const left = el.offsetLeft;
              const right = left + el.offsetWidth;
              all.push({ id: envId, left });
              if (right > visRight + 2 || left < sc.scrollLeft - 2) cut.push({ id: envId, left });
            }
            const ids = (cut.length > 0 ? cut : all).sort((a, b) => a.left - b.left).map((c) => c.id);
            const strip = (sc.parentElement as HTMLElement).getBoundingClientRect();
            setBurger({ x: Math.max(8, strip.right - 200), y: strip.bottom + 6, ids });
          }}
          title={tr(lang, "burgerTitle")}
          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, color: "#9a9aa2", background: "transparent", border: "none", cursor: "pointer", flexShrink: 0, padding: 0 }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#e4e4e7")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "#9a9aa2")}
        >
          {/* Lucide menu (ISC license, lucide-static v1.95.0) */}
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" x2="20" y1="6" y2="6" />
            <line x1="4" x2="20" y1="12" y2="12" />
            <line x1="4" x2="20" y1="18" y2="18" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => createWorkspace()}
          title={tr(lang, "plusTitle")}
          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, color: "#9a9aa2", background: "transparent", border: "none", cursor: "pointer", flexShrink: 0, padding: 0 }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#e4e4e7")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "#9a9aa2")}
        >
          {/* Lucide circle-plus (ISC license, lucide-static v1.95.0) */}
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M8 12h8" />
            <path d="M12 8v8" />
          </svg>
        </button>
        {hiddenEnvs.length > 0 && (
          <button
            type="button"
            onClick={restoreClosed}
            title={`${tr(lang, "restore")} (${hiddenEnvs.length})`}
            style={{ border: "1px dashed rgba(255,255,255,0.18)", background: "transparent", color: "#8e8e93", fontSize: 11, lineHeight: 1, padding: "4px 9px", borderRadius: 999, cursor: "pointer", flexShrink: 0 }}
          >
            ⟳ {hiddenEnvs.length}
          </button>
        )}
      </div>
      {renaming &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              position: "fixed",
              left: Math.max(8, Math.min(renaming.x, window.innerWidth - 220)),
              top: renaming.y,
              zIndex: 2147483002,
              background: "#1c1c20",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: 10,
              padding: 8,
              boxShadow: "0 10px 28px rgba(0,0,0,0.55)",
            }}
          >
            <input
              autoFocus
              value={renaming.value}
              onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  submitRename(renaming.envId, renaming.value);
                  setRenaming(null);
                }
                if (e.key === "Escape") setRenaming(null);
              }}
              style={{ width: 200, fontSize: 13, padding: "6px 8px", borderRadius: 7, border: "1px solid rgba(255,255,255,0.2)", background: "#101013", color: "#f4f4f5", outline: "none" }}
            />
          </div>,
          document.body,
        )}
      {burger &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              position: "fixed",
              right: Math.max(8, window.innerWidth - burger.x - 200),
              top: burger.y,
              zIndex: 2147483002,
              minWidth: 190,
              maxHeight: "70vh",
              overflowY: "auto",
              background: "#1c1c20",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 10,
              padding: 4,
              boxShadow: "0 10px 28px rgba(0,0,0,0.55)",
            }}
          >
            <div
              onClick={() => {
                const next: Lang = lang === "en" ? "ru" : "en";
                setLang(next);
                void rpc.call("setLang", { lang: next }).catch(() => undefined);
                setBurger(null);
              }}
              style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#e4e4e7", cursor: "pointer", whiteSpace: "nowrap", borderBottom: "1px solid rgba(255,255,255,0.10)", marginBottom: 3 }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              🌐 {lang === "en" ? "Русский" : "English"}
            </div>
            {burger.ids.map((envId) => {
              const env = list.find((e2) => e2.id === envId);
              if (!env) return null;
              const envThreads = threadsByEnv.get(envId) ?? [];
              const state = workspaceState(envThreads);
              const hex = pickColor(envId, colorMapRef.current);
              return (
                <div
                  key={envId}
                  onClick={() => {
                    setActiveEnv(envId);
                    openWorkspace(envId);
                    setBurger(null);
                  }}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#e4e4e7", cursor: "pointer", whiteSpace: "nowrap" }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <StatusDot state={state} size={8} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{labelOf(env, envThreads)}</span>
                  {envThreads.length > 0 && <span style={{ fontSize: 10, color: "#8e8e93" }}>{envThreads.length}</span>}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
      {threadMenu &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              position: "fixed",
              left: threadMenu.x,
              top: threadMenu.y,
              zIndex: 2147483002,
              minWidth: 240,
              maxHeight: "60vh",
              overflowY: "auto",
              background: "#1c1c20",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 10,
              padding: 4,
              boxShadow: "0 10px 28px rgba(0,0,0,0.55)",
            }}
          >
            {(threadsByEnv.get(threadMenu.envId) ?? []).map((t) => (
              <div
                key={t.id}
                onClick={() => {
                  navigate.toThread(t.id);
                  setThreadMenu(null);
                }}
                style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: t.id === currentThreadId ? "#ffffff" : "#e4e4e7", fontWeight: t.id === currentThreadId ? 600 : 400, cursor: "pointer", whiteSpace: "nowrap", overflow: "hidden" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    flexShrink: 0,
                    background: t.hasPendingInteraction ? "#f87171" : t.runtimeStatus === "active" || t.runtimeStatus === "starting" ? "#fb923c" : "#4b5563",
                  }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{t.title ?? t.titleFallback ?? t.id}</span>
              </div>
            ))}
          </div>,
          document.body,
        )}
      {menu &&
        createPortal(
          <div
            data-tabs-popup=""
            style={{
              position: "fixed",
              left: menu.x,
              top: menu.y,
              zIndex: 2147483002,
              minWidth: 200,
              background: "#1c1c20",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 10,
              padding: 4,
              boxShadow: "0 10px 28px rgba(0,0,0,0.55)",
            }}
          >
            <div
              onClick={() => {
                changeColor(menu.envId);
                setMenu(null);
              }}
              style={{ padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#e4e4e7", cursor: "pointer", whiteSpace: "nowrap" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              🎨 {tr(lang, "changeColor")}
            </div>
            <div
              onClick={() => {
                const env = list.find((e2) => e2.id === menu.envId);
                if (env) setRenaming({ envId: env.id, value: labelOf(env, threadsByEnv.get(env.id)), x: menu.x, y: menu.y });
                setMenu(null);
              }}
              style={{ padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#e4e4e7", cursor: "pointer", whiteSpace: "nowrap" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              ✏️ {tr(lang, "rename")}
            </div>
            <div
              onClick={() => {
                togglePin(menu.envId);
                setMenu(null);
              }}
              style={{ padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#e4e4e7", cursor: "pointer", whiteSpace: "nowrap" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              📌 {tr(lang, pinnedIds.includes(menu.envId) ? "unpin" : "pin")}
            </div>
            <div
              onClick={() => {
                createWorkspace();
                setMenu(null);
              }}
              style={{ padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#e4e4e7", cursor: "pointer", whiteSpace: "nowrap" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              ⊕ {tr(lang, "newWorkspace")}
            </div>
            <div
              onClick={() => {
                composeInEnv(menu.envId);
                setMenu(null);
              }}
              style={{ padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#e4e4e7", cursor: "pointer", whiteSpace: "nowrap" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              🧵 {tr(lang, "newThread")}
            </div>
            <div
              onClick={() => {
                closeWorkspace(menu.envId);
                setMenu(null);
              }}
              style={{ padding: "7px 10px", borderRadius: 7, fontSize: 12.5, color: "#f87171", cursor: "pointer", whiteSpace: "nowrap" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(248,113,113,0.12)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              ✕ {tr(lang, "closeWorkspace")}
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
