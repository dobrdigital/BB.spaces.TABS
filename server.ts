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
    }),
  },
  setHidden: {
    input: z.object({ ids: z.array(z.string()).max(500) }),
    output: z.object({ hidden: z.array(z.string()) }),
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
    if (!raw) return { hidden: [], colors: {}, createdIds: [], pinned: [], order: [], lang: "en" };
    const parsed = JSON.parse(raw) as Partial<TabState>;
    const colors: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.colors ?? {})) {
      if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) colors[k] = v;
    }
    return {
      hidden: [...new Set((parsed.hidden ?? []).filter((v): v is string => typeof v === "string"))].slice(0, 500),
      colors,
      createdIds: [...new Set((parsed.createdIds ?? []).filter((v): v is string => typeof v === "string"))].slice(0, 500),
      pinned: [...new Set((parsed.pinned ?? []).filter((v): v is string => typeof v === "string"))].slice(0, 500),
      order: [...new Set((parsed.order ?? []).filter((v): v is string => typeof v === "string"))].slice(0, 500),
      lang: parsed.lang === "ru" ? "ru" : parsed.lang === "auto" ? "auto" : "en",
    };
  };

  // run a mutation against the latest state, serialized through the queue
  const mutate = <T>(fn: (state: TabState) => T | Promise<T>): Promise<T> => {
    const run = queue.then(async () => {
      const state = await read();
      const result = await fn(state);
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
        state.hidden = ids;
        return { hidden: state.hidden };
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
        state.createdIds = ids;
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
  });

  return {
    async dispose() {
      // Let queued kv writes settle before the plugin unloads (bounded wait).
      await Promise.race([queue, new Promise<void>((resolve) => setTimeout(resolve, 1000))]);
    },
  };
}
