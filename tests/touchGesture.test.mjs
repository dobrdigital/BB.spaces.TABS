import test from "node:test";
import assert from "node:assert/strict";
import { idleTouchState, reduceTouch } from "../.test-dist/touchGesture.js";

const down = (pointerId = 1, envId = "env_a", x = 100, y = 50) => ({
  type: "down",
  envId,
  pointerId,
  x,
  y,
});

test("quick tap returns to idle without effects (click passes through)", () => {
  const a = reduceTouch(idleTouchState, down());
  assert.equal(a.state.phase, "pressing");
  const b = reduceTouch(a.state, { type: "up", pointerId: 1 });
  assert.equal(b.state.phase, "idle");
  assert.deepEqual(b.effects, []);
});

test("moving beyond slop before long-press cancels the press for native scroll", () => {
  const a = reduceTouch(idleTouchState, down());
  const b = reduceTouch(a.state, { type: "move", pointerId: 1, x: 130, y: 55, target: null });
  assert.equal(b.state.phase, "idle");
  assert.deepEqual(b.effects, []);
  const c = reduceTouch(b.state, { type: "long-press", pointerId: 1 });
  assert.equal(c.state.phase, "idle");
  assert.deepEqual(c.effects, []);
});

test("tiny jitter while pressing does not cancel long-press", () => {
  const a = reduceTouch(idleTouchState, down());
  const b = reduceTouch(a.state, { type: "move", pointerId: 1, x: 104, y: 53, target: null });
  assert.equal(b.state.phase, "pressing");
});

test("long-press starts drag and emits start-drag + suppression", () => {
  const a = reduceTouch(idleTouchState, down());
  const b = reduceTouch(a.state, { type: "long-press", pointerId: 1 });
  assert.equal(b.state.phase, "dragging");
  assert.deepEqual(b.effects.map((e) => e.type), ["start-drag", "suppress"]);
  assert.equal(b.effects[0].envId, "env_a");
});

test("dragging updates target only on change and commits one reorder on up", () => {
  let { state } = reduceTouch(idleTouchState, down());
  ({ state } = reduceTouch(state, { type: "long-press", pointerId: 1 }));
  const m1 = reduceTouch(state, {
    type: "move",
    pointerId: 1,
    x: 300,
    y: 50,
    target: { id: "env_b", after: true },
  });
  assert.equal(m1.state.target.id, "env_b");
  assert.deepEqual(m1.effects, [{ type: "update-target", target: { id: "env_b", after: true } }]);
  const m2 = reduceTouch(m1.state, {
    type: "move",
    pointerId: 1,
    x: 301,
    y: 50,
    target: { id: "env_b", after: true },
  });
  assert.deepEqual(m2.effects, []);
  const up = reduceTouch(m2.state, { type: "up", pointerId: 1 });
  assert.equal(up.state.phase, "idle");
  assert.equal(up.effects.length, 2);
  assert.deepEqual(up.effects[1], {
    type: "reorder",
    movedId: "env_a",
    targetId: "env_b",
    after: true,
  });
});

test("pointercancel during drag suppresses click but never reorders", () => {
  let { state } = reduceTouch(idleTouchState, down());
  ({ state } = reduceTouch(state, { type: "long-press", pointerId: 1 }));
  ({ state } = reduceTouch(state, {
    type: "move",
    pointerId: 1,
    x: 300,
    y: 50,
    target: { id: "env_b", after: false },
  }));
  const cancel = reduceTouch(state, { type: "cancel", pointerId: 1 });
  assert.equal(cancel.state.phase, "idle");
  assert.deepEqual(cancel.effects.map((e) => e.type), ["suppress"]);
});

test("events for a different pointer are ignored", () => {
  const a = reduceTouch(idleTouchState, down(1));
  const b = reduceTouch(a.state, { type: "long-press", pointerId: 2 });
  assert.equal(b.state.phase, "pressing");
  const c = reduceTouch(b.state, { type: "up", pointerId: 2 });
  assert.equal(c.state.phase, "pressing");
});

test("second pointerdown while pressing is ignored", () => {
  const a = reduceTouch(idleTouchState, down(1, "env_a"));
  const b = reduceTouch(a.state, down(2, "env_b", 300, 50));
  assert.equal(b.state.phase, "pressing");
  assert.equal(b.state.envId, "env_a");
  assert.equal(b.state.pointerId, 1);
});
