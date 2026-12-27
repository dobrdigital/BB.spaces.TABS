import test from "node:test";
import assert from "node:assert/strict";
import createPlugin from "../dist/server.js";

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(initial, opts = {}) {
  const store = new Map();
  if (initial !== undefined) store.set("tab-state", JSON.stringify(initial));
  const handlers = {};
  const bb = {
    storage: {
      kv: {
        async get(key) {
          if (opts.getDelay) await wait(opts.getDelay);
          return store.get(key);
        },
        async set(key, value) {
          if (opts.setDelay) await wait(opts.setDelay);
          store.set(key, value);
        },
      },
    },
    rpc: {
      register(_contract, registered) {
        Object.assign(handlers, registered);
      },
    },
  };
  const plugin = createPlugin(bb);
  return { store, handlers, plugin };
}

test("initial state has defaults and revision 0", async () => {
  const { handlers } = setup();
  const state = await handlers.getState();
  assert.deepEqual(state.hidden, []);
  assert.deepEqual(state.colors, {});
  assert.deepEqual(state.createdIds, []);
  assert.deepEqual(state.pinned, []);
  assert.deepEqual(state.order, []);
  assert.equal(state.lang, "en");
  assert.equal(state.revision, 0);
});

test("concurrent hideWorkspace calls do not lose each other", async () => {
  const { handlers } = setup(undefined, { getDelay: 2, setDelay: 2 });
  await Promise.all([
    handlers.hideWorkspace({ envId: "env_a" }),
    handlers.hideWorkspace({ envId: "env_b" }),
  ]);
  const state = await handlers.getState();
  assert.deepEqual([...state.hidden].sort(), ["env_a", "env_b"]);
  assert.equal(state.revision, 2);
});

test("concurrent setPinnedOne calls are atomic", async () => {
  const { handlers } = setup(undefined, { getDelay: 2, setDelay: 2 });
  await Promise.all([
    handlers.setPinnedOne({ envId: "env_a", pinned: true }),
    handlers.setPinnedOne({ envId: "env_b", pinned: true }),
  ]);
  const state = await handlers.getState();
  assert.deepEqual([...state.pinned].sort(), ["env_a", "env_b"]);
});

test("concurrent setColor calls keep both colors", async () => {
  const { handlers } = setup(undefined, { getDelay: 2, setDelay: 2 });
  await Promise.all([
    handlers.setColor({ envId: "env_a", color: "#ff6347" }),
    handlers.setColor({ envId: "env_b", color: "#7fffd4" }),
  ]);
  const state = await handlers.getState();
  assert.equal(state.colors.env_a, "#ff6347");
  assert.equal(state.colors.env_b, "#7fffd4");
});

test("pruneHidden and pruneCreated intersect with allowed ids", async () => {
  const { handlers } = setup({
    hidden: ["a", "b", "c"],
    createdIds: ["x", "y", "z"],
    colors: {},
    pinned: [],
    order: [],
    lang: "en",
    revision: 5,
  });
  await handlers.pruneHidden({ allowed: ["a", "c"] });
  await handlers.pruneCreated({ allowed: ["y"] });
  const state = await handlers.getState();
  assert.deepEqual(state.hidden, ["a", "c"]);
  assert.deepEqual(state.createdIds, ["y"]);
  assert.equal(state.revision, 7);
});

test("corrupted kv shapes do not crash and fall back safely", async () => {
  const { handlers } = setup({
    hidden: "bad",
    createdIds: 5,
    pinned: {},
    order: null,
    colors: ["x"],
    lang: "de",
    revision: "oops",
  });
  const state = await handlers.getState();
  assert.deepEqual(state.hidden, []);
  assert.deepEqual(state.createdIds, []);
  assert.deepEqual(state.pinned, []);
  assert.deepEqual(state.order, []);
  assert.deepEqual(state.colors, {});
  assert.equal(state.lang, "en");
  assert.equal(state.revision, 0);
});

test("getState waits for queued mutations", async () => {
  const { handlers } = setup(undefined, { setDelay: 20 });
  const pending = handlers.hideWorkspace({ envId: "slow" });
  const state = await handlers.getState();
  assert.deepEqual(state.hidden, ["slow"]);
  await pending;
});

test("setHidden deduplicates ids", async () => {
  const { handlers } = setup();
  await handlers.setHidden({ ids: ["a", "a", "b"] });
  const state = await handlers.getState();
  assert.deepEqual(state.hidden, ["a", "b"]);
});

test("concurrent addCreated calls keep both ids", async () => {
  const { handlers } = setup(undefined, { getDelay: 2, setDelay: 2 });
  await Promise.all([
    handlers.addCreated({ envId: "env_a" }),
    handlers.addCreated({ envId: "env_b" }),
  ]);
  const state = await handlers.getState();
  assert.deepEqual([...state.createdIds].sort(), ["env_a", "env_b"]);
});

test("dispose waits for queued write", async () => {
  const { plugin, handlers, store } = setup(undefined, { setDelay: 25 });
  const pending = handlers.setLang({ lang: "ru" });
  await plugin.dispose();
  const raw = JSON.parse(store.get("tab-state"));
  assert.equal(raw.lang, "ru");
  await pending;
});

test("movePinned preserves pins added by another window", async () => {
  const { handlers } = setup({
    hidden: [],
    colors: {},
    createdIds: [],
    pinned: ["a", "b", "c"],
    order: [],
    lang: "en",
    revision: 1,
  });
  await handlers.setPinnedOne({ envId: "d", pinned: true });
  await handlers.movePinned({ movedId: "c", targetId: "a", after: false });
  const state = await handlers.getState();
  assert.deepEqual(state.pinned, ["c", "a", "b", "d"]);
});

test("moveOrder does not drop pins from another window", async () => {
  const { handlers } = setup(undefined, { getDelay: 2, setDelay: 2 });
  await Promise.all([
    handlers.setPinnedOne({ envId: "pinned_later", pinned: true }),
    handlers.moveOrder({ movedId: "b", targetId: "a", after: false, base: ["a", "b", "c"] }),
  ]);
  const state = await handlers.getState();
  assert.ok(state.pinned.includes("pinned_later"));
  assert.ok(state.order.indexOf("b") < state.order.indexOf("a"));
});

test("unhideWorkspace restores only one tab and increments revision", async () => {
  const { handlers } = setup({
    hidden: ["a", "b"],
    colors: {},
    createdIds: [],
    pinned: [],
    order: [],
    lang: "en",
    revision: 5,
  });
  await handlers.unhideWorkspace({ envId: "a" });
  const state = await handlers.getState();
  assert.deepEqual(state.hidden, ["b"]);
  assert.equal(state.revision, 6);
});
