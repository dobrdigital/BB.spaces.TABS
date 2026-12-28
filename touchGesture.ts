// Pure touch-reorder gesture state machine shared by the React touch layer and
// unit tests. DOM/timer side effects are emitted as effects so the state
// transitions stay deterministic and testable.

export type TouchPhase = "idle" | "pressing" | "dragging";

export type TouchTarget = { id: string; after: boolean } | null;

export type TouchState = {
  phase: TouchPhase;
  envId: string | null;
  pointerId: number | null;
  startX: number;
  startY: number;
  target: TouchTarget;
};

export type TouchEvent =
  | { type: "down"; envId: string; pointerId: number; x: number; y: number }
  | { type: "long-press"; pointerId: number }
  | { type: "move"; pointerId: number; x: number; y: number; target: TouchTarget }
  | { type: "up" | "cancel"; pointerId: number };

export type TouchEffect =
  | { type: "start-drag"; envId: string }
  | { type: "update-target"; target: TouchTarget }
  | { type: "suppress"; clickMs: number; contextMs: number }
  | { type: "reorder"; movedId: string; targetId: string; after: boolean };

export type TouchConfig = {
  longPressMs: number;
  moveCancelPx: number;
  suppressClickMs: number;
  suppressContextMs: number;
};

export const TOUCH_CONFIG: TouchConfig = {
  longPressMs: 380,
  moveCancelPx: 10,
  suppressClickMs: 700,
  suppressContextMs: 1500,
};

export const idleTouchState: TouchState = {
  phase: "idle",
  envId: null,
  pointerId: null,
  startX: 0,
  startY: 0,
  target: null,
};

const NO_EFFECTS: TouchEffect[] = [];

export function reduceTouch(
  state: TouchState,
  event: TouchEvent,
  config: TouchConfig = TOUCH_CONFIG,
): { state: TouchState; effects: TouchEffect[] } {
  switch (event.type) {
    case "down": {
      if (state.phase !== "idle") return { state, effects: NO_EFFECTS };
      return {
        state: {
          phase: "pressing",
          envId: event.envId,
          pointerId: event.pointerId,
          startX: event.x,
          startY: event.y,
          target: null,
        },
        effects: NO_EFFECTS,
      };
    }
    case "long-press": {
      if (state.phase !== "pressing" || state.pointerId !== event.pointerId || !state.envId) {
        return { state, effects: NO_EFFECTS };
      }
      return {
        state: { ...state, phase: "dragging", target: null },
        effects: [
          { type: "start-drag", envId: state.envId },
          {
            type: "suppress",
            clickMs: config.suppressClickMs,
            contextMs: config.suppressContextMs,
          },
        ],
      };
    }
    case "move": {
      if (state.phase === "idle" || state.pointerId !== event.pointerId) {
        return { state, effects: NO_EFFECTS };
      }
      if (state.phase === "pressing") {
        const dist = Math.hypot(event.x - state.startX, event.y - state.startY);
        if (dist > config.moveCancelPx) {
          // Finger moved before the long-press threshold: this is a scroll/tap
          // gesture, let the native scroller take over.
          return { state: idleTouchState, effects: NO_EFFECTS };
        }
        return { state, effects: NO_EFFECTS };
      }
      const sameTarget =
        (state.target?.id ?? null) === (event.target?.id ?? null) &&
        (state.target?.after ?? false) === (event.target?.after ?? false);
      if (sameTarget) return { state, effects: NO_EFFECTS };
      return {
        state: { ...state, target: event.target },
        effects: [{ type: "update-target", target: event.target }],
      };
    }
    case "up": {
      if (state.phase === "idle" || state.pointerId !== event.pointerId) {
        return { state, effects: NO_EFFECTS };
      }
      if (state.phase === "pressing") {
        // Normal tap: let the click pass through.
        return { state: idleTouchState, effects: NO_EFFECTS };
      }
      const effects: TouchEffect[] = [
        {
          type: "suppress",
          clickMs: config.suppressClickMs,
          contextMs: config.suppressContextMs,
        },
      ];
      if (state.target && state.envId) {
        effects.push({
          type: "reorder",
          movedId: state.envId,
          targetId: state.target.id,
          after: state.target.after,
        });
      }
      return { state: idleTouchState, effects };
    }
    case "cancel": {
      if (state.phase === "idle" || state.pointerId !== event.pointerId) {
        return { state, effects: NO_EFFECTS };
      }
      if (state.phase === "pressing") {
        return { state: idleTouchState, effects: NO_EFFECTS };
      }
      return {
        state: idleTouchState,
        effects: [
          {
            type: "suppress",
            clickMs: config.suppressClickMs,
            contextMs: config.suppressContextMs,
          },
        ],
      };
    }
    default:
      return { state, effects: NO_EFFECTS };
  }
}
