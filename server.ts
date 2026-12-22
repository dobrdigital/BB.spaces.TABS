// tabs-top — plugin backend: shared tab state (hidden workspaces + colors)
// in the plugin's server kv storage, so every window/browser sees the same
// tab set. Frontend reads/writes it over RPC.
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const rpcContract = defineRpcContract({
  getState: {
    input: z.null(),
    output: z.object({
      hidden: z.array(z.string()),
      colors: z.record(z.string(), z.string()),
      lang: z.enum(["en", "ru"]),
      createdIds: z.array(z.string()),
    }),
  },
  setHidden: {
    input: z.object({ ids: z.array(z.string()) }),
    output: z.object({ hidden: z.array(z.string()) }),
  },
  setColor: {
    input: z.object({ envId: z.string(), color: z.string() }),
    output: z.object({ colors: z.record(z.string(), z.string()) }),
  },
  setLang: {
    input: z.object({ lang: z.enum(["en", "ru"]) }),
    output: z.object({ lang: z.enum(["en", "ru"]) }),
  },
  addCreated: {
    input: z.object({ envId: z.string() }),
    output: z.object({ createdIds: z.array(z.string()) }),
  },
});

export default function createPlugin(bb: BbPluginApi) {
  const KEY = "tab-state";
  type State = { hidden: string[]; colors: Record<string, string>; lang: "en" | "ru"; createdIds: string[] };
  const read = async (): Promise<State> => {
    try {
      const raw = await bb.storage.kv.get<string>(KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        hidden: Array.isArray(parsed?.hidden) ? parsed.hidden.filter((v: unknown) => typeof v === "string") : [],
        colors: parsed?.colors && typeof parsed.colors === "object" ? parsed.colors : {},
        lang: parsed?.lang === "ru" ? "ru" : "en",
        createdIds: Array.isArray(parsed?.createdIds) ? parsed.createdIds.filter((v: unknown) => typeof v === "string") : [],
      };
    } catch {
      return { hidden: [], colors: {}, lang: "en", createdIds: [] };
    }
  };
  const write = async (state: State) => {
    await bb.storage.kv.set(KEY, JSON.stringify(state));
  };

  bb.rpc.register(rpcContract, {
    async getState() {
      return read();
    },
    async setHidden({ ids }) {
      const state = await read();
      state.hidden = ids;
      await write(state);
      return { hidden: state.hidden };
    },
    async setColor({ envId, color }) {
      const state = await read();
      state.colors[envId] = color;
      await write(state);
      return { colors: state.colors };
    },
    async setLang({ lang }) {
      const state = await read();
      state.lang = lang;
      await write(state);
      return { lang: state.lang };
    },
    async addCreated({ envId }) {
      const state = await read();
      if (!state.createdIds.includes(envId)) state.createdIds.push(envId);
      await write(state);
      return { createdIds: state.createdIds };
    },
  });

  return {
    dispose() {
      // nothing to dispose
    },
  };
}
