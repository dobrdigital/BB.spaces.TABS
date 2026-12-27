// tabs-top — plugin backend: shared tab state (hidden workspaces, colors,
// language, created space ids) in the plugin's server kv storage, so every
// window/browser sees the same tab set. Frontend reads/writes it over RPC.
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const rpcContract = defineRpcContract({
  getState: {
    input: z.null(),
    output: z.object({
      hidden: z.array(z.string()),
      colors: z.record(z.string(), z.string()),
      createdIds: z.array(z.string()),
      pinned: z.array(z.string()),
      order: z.array(z.string()),
      lang: z.enum(["auto", "en", "ru"]),
      revision: z.number(),
    }),
  },
  setHidden: {
    input: z.object({ ids: z.array(z.string()).max(500) }),
    output: z.object({ hidden: z.array(z.string()), revision: z.number() }),
  },
  hideWorkspace: {
    input: z.object({ envId: z.string().min(1).max(128) }),
    output: z.object({ hidden: z.array(z.string()), revision: z.number() }),
  },
  unhideWorkspace: {
    input: z.object({ envId: z.string().min(1).max(128) }),
    output: z.object({ hidden: z.array(z.string()), revision: z.number() }),
  },
  pruneHidden: {
    input: z.object({ allowed: z.array(z.string()).max(500) }),
    output: z.object({ hidden: z.array(z.string()), revision: z.number() }),
  },
  pruneCreated: {
    input: z.object({ allowed: z.array(z.string()).max(500) }),
    output: z.object({ createdIds: z.array(z.string()), revision: z.number() }),
  },
  setPinnedOne: {
    input: z.object({ envId: z.string().min(1).max(128), pinned: z.boolean() }),
    output: z.object({ pinned: z.array(z.string()), revision: z.number() }),
  },
  setColor: {
    input: z.object({ envId: z.string().min(1).max(128), color: z.string().regex(/^#[0-9a-f]{6}$/i) }),
    output: z.object({ colors: z.record(z.string(), z.string()) }),
  },
  setCreated: {
    input: z.object({ ids: z.array(z.string()).max(500) }),
    output: z.object({ createdIds: z.array(z.string()) }),
  },
  addCreated: {
    input: z.object({ envId: z.string().min(1).max(128) }),
    output: z.object({ createdIds: z.array(z.string()) }),
  },
  setPinned: {
    input: z.object({ ids: z.array(z.string()).max(500) }),
    output: z.object({ pinned: z.array(z.string()) }),
  },
  movePinned: {
    input: z.object({ movedId: z.string(), targetId: z.string(), after: z.boolean() }),
    output: z.object({ pinned: z.array(z.string()), revision: z.number() }),
  },
  moveOrder: {
    input: z.object({
      movedId: z.string(),
      targetId: z.string(),
      after: z.boolean(),
      base: z.array(z.string()).max(500),
    }),
    output: z.object({ order: z.array(z.string()), revision: z.number() }),
  },
  setOrder: {
    input: z.object({ ids: z.array(z.string()).max(500) }),
    output: z.object({ order: z.array(z.string()) }),
  },
  setLang: {
    input: z.object({ lang: z.enum(["auto", "en", "ru"]) }),
    output: z.object({ lang: z.enum(["auto", "en", "ru"]) }),
  },
});

type TabState = {
  hidden: string[];
  colors: Record<string, string>;
  createdIds: string[];
  pinned: string[];
  order: string[];
  lang: "auto" | "en" | "ru";
  revision: number;
};

export default function createPlugin(bb: BbPluginApi) {
  const KEY = "tab-state";
  // Serialize read-modify-write mutations: parallel setColor/setHidden from
  // two windows must not overwrite each other.
  let queue = Promise.resolve();

  const read = async (): Promise<TabState> => {
    // let read errors propagate: overwriting a good state with a default on a
    // transient kv failure would lose all hidden/colors
    const raw = await bb.storage.kv.get<string>(KEY);
    if (!raw) return { hidden: [], colors: {}, createdIds: [], pinned: [], order: [], lang: "en", revision: 0 };
    const parsed = JSON.parse(raw) as Partial<TabState>;
    const asIds = (v: unknown): string[] =>
      Array.isArray(v)
        ? [...new Set(v.filter((x): x is string => typeof x === "string"))].slice(0, 500)
        : [];
    const colors: Record<string, string> = {};
    if (parsed.colors && typeof parsed.colors === "object" && !Array.isArray(parsed.colors)) {
      for (const [k, v] of Object.entries(parsed.colors)) {
        if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) colors[k] = v;
      }
    }
    return {
      hidden: asIds(parsed.hidden),
      colors,
      createdIds: asIds(parsed.createdIds),
      pinned: asIds(parsed.pinned),
      order: asIds(parsed.order),
      lang: parsed.lang === "ru" ? "ru" : parsed.lang === "auto" ? "auto" : "en",
      revision: typeof parsed.revision === "number" && Number.isFinite(parsed.revision) ? parsed.revision : 0,
    };
  };

  // run a mutation against the latest state, serialized through the queue
  const mutate = <T>(fn: (state: TabState) => T | Promise<T>): Promise<T> => {
    const run = queue.then(async () => {
      const state = await read();
      const result = await fn(state);
      state.revision += 1;
      await write(state);
      return result;
    });
    queue = run.then(() => undefined, () => undefined);
    return run as Promise<T>;
  };

  const write = async (state: TabState) => {
    await bb.storage.kv.set(KEY, JSON.stringify(state));
  };

  bb.rpc.register(rpcContract, {
    async getState() {
      // Read after queued mutations settle, so a focus resync never returns a
      // snapshot older than a just-committed write.
      return queue.then(() => read());
    },
    async setHidden({ ids }) {
      return mutate((state) => {
        state.hidden = [...new Set(ids)].slice(0, 500);
        return { hidden: state.hidden, revision: state.revision + 1 };
      });
    },
    async hideWorkspace({ envId }) {
      return mutate((state) => {
        if (!state.hidden.includes(envId)) state.hidden = [...state.hidden, envId].slice(0, 500);
        return { hidden: state.hidden, revision: state.revision + 1 };
      });
    },
    async unhideWorkspace({ envId }) {
      return mutate((state) => {
        if (state.hidden.includes(envId)) state.hidden = state.hidden.filter((id) => id !== envId);
        return { hidden: state.hidden, revision: state.revision + 1 };
      });
    },
    async pruneHidden({ allowed }) {
      return mutate((state) => {
        const keep = new Set(allowed);
        state.hidden = state.hidden.filter((id) => keep.has(id));
        return { hidden: state.hidden, revision: state.revision + 1 };
      });
    },
    async pruneCreated({ allowed }) {
      return mutate((state) => {
        const keep = new Set(allowed);
        state.createdIds = state.createdIds.filter((id) => keep.has(id));
        return { createdIds: state.createdIds, revision: state.revision + 1 };
      });
    },
    async setPinnedOne({ envId, pinned }) {
      return mutate((state) => {
        const has = state.pinned.includes(envId);
        if (pinned && !has) state.pinned = [...state.pinned, envId].slice(0, 500);
        if (!pinned && has) state.pinned = state.pinned.filter((id) => id !== envId);
        return { pinned: state.pinned, revision: state.revision + 1 };
      });
    },
    async setColor({ envId, color }) {
      return mutate((state) => {
        state.colors[envId] = color;
        return { colors: state.colors };
      });
    },
    async setCreated({ ids }) {
      return mutate((state) => {
        state.createdIds = [...new Set(ids)].slice(0, 500);
        return { createdIds: state.createdIds };
      });
    },
    async addCreated({ envId }) {
      return mutate((state) => {
        if (!state.createdIds.includes(envId)) {
          state.createdIds = [...state.createdIds, envId].slice(-500);
        }
        return { createdIds: state.createdIds };
      });
    },
    async setLang({ lang }) {
      return mutate((state) => {
        state.lang = lang;
        return { lang: state.lang };
      });
    },
    async setPinned({ ids }) {
      return mutate((state) => {
        state.pinned = [...new Set(ids)].slice(0, 500);
        return { pinned: state.pinned };
      });
    },
    async setOrder({ ids }) {
      return mutate((state) => {
        state.order = [...new Set(ids)].slice(0, 500);
        return { order: state.order };
      });
    },
    async movePinned({ movedId, targetId, after }) {
      return mutate((state) => {
        if (!state.pinned.includes(movedId) || !state.pinned.includes(targetId) || movedId === targetId) {
          return { pinned: state.pinned, revision: state.revision + 1 };
        }
        const arr = state.pinned.filter((id) => id !== movedId);
        let idx = arr.indexOf(targetId);
        if (idx < 0) return { pinned: state.pinned, revision: state.revision + 1 };
        if (after) idx++;
        arr.splice(idx, 0, movedId);
        state.pinned = arr;
        return { pinned: state.pinned, revision: state.revision + 1 };
      });
    },
    async moveOrder({ movedId, targetId, after, base }) {
      return mutate((state) => {
        if (movedId === targetId || !base.includes(movedId) || !base.includes(targetId)) {
          return { order: state.order, revision: state.revision + 1 };
        }
        const arr = base.filter((id) => id !== movedId);
        let idx = arr.indexOf(targetId);
        if (idx < 0) return { order: state.order, revision: state.revision + 1 };
        if (after) idx++;
        arr.splice(idx, 0, movedId);
        const next = [
          ...arr,
          ...state.order.filter((id) => !arr.includes(id) && !state.pinned.includes(id)),
        ];
        state.order = [...new Set(next)].slice(0, 500);
        return { order: state.order, revision: state.revision + 1 };
      });
    },
  });

  return {
    async dispose() {
      // Let queued kv writes settle before the plugin unloads (bounded wait).
      await Promise.race([queue, new Promise<void>((resolve) => setTimeout(resolve, 1000))]);
    },
  };
}
