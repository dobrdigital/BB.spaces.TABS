# Android touch interaction — deep verification report

Date: 2026-12-29
Plugin: `tabs-top` 1.5.12
Device: physical **Samsung SM-G973F (Galaxy S10)**, Android 12 (SDK 31, arm64-v8a)
Display: override 1080×2280 px, density 480 (360×760 dp, dp scale 3)
WebView: `com.google.android.webview 159.0.8154.107`
BB Android app: `app.getbb.mobile 0.52.2-nightly.52366733071.1`
Transport: ADB 37.0.3 over Wi-Fi (device `R38N101V76B`, Android TLS pairing)

## What changed for this pass

1. **Pure gesture FSM** — `touchGesture.ts` models `idle → pressing → dragging → idle`
   with pure transitions and an effect list (`start-drag`, `update-target`,
   `suppress`, `reorder`). It handles pointer-id isolation, movement slop
   (10 px) = native scroll, long-press threshold 380 ms, `pointercancel`
   (never reorders, still suppresses click/context menu), click suppression
   700 ms and context-menu suppression 1500 ms. Tested by
   `tests/touchGesture.test.mjs` (8 cases).
2. **React adapter** — pointer capture on drag start, `touchmove` preventDefault
   only while dragging, sticky drop target while the finger stays in the strip,
   rAF auto-scroll (8 px/frame within 18 px of an edge), release capture and
   cleanup of timer/rAF/listeners on unmount.
3. **Touch targets** — `@media (pointer: coarse)` raises the bar to 44 dp;
   search/burger/plus are 44×44 dp physical hit areas (negative margin −4 px
   keeps the 36 dp visual pitch so the strip keeps its width); tabs have a
   full-bar transparent hit slop and `aria-label`s (WCAG 2.2 AA 24 dp: tabs are
   65×26–32 dp). The bar height is a CSS variable also used to shift `#root`,
   preserving the Android safe-area alignment.
4. **Quick switcher geometry** — positioned below
   `env(safe-area-inset-top) + var(--tabs-bar-height) + 8px`; max-height uses
   the same expression so it stays above the Android IME.
5. **Quick switcher / IME** — resize/scroll while typing in a popup input does
   not close the popup (verified with the real Samsung keyboard).
6. **Global search** — server `threads.search` across all sessions/projects,
   active + archived, titles + message contents, with snippet and
   `messageSeq` jump.

## Harness

`tests/android/device-e2e.mjs` (Node, no npm deps) uses ADB InputManager
(`input tap`, `input draganddrop`, `input swipe`), `uiautomator dump`,
`screencap`, `dumpsys input_method`, `dumpsys gfxinfo` and the crash logcat
buffer. Android's built-in `draganddrop` and `swipe` send the whole gesture
from one process, avoiding the timing jitter of repeated `input motionevent`
process startups (~100–300 ms each).

Run:

```sh
node tests/android/device-e2e.mjs
```

Local artifacts (ignored by git because they contain device/session data):

- `tests/android/artifacts/results.json` — checks, target sizes, order, metrics
- `tests/android/artifacts/raw-device.txt` — props, gfxinfo, crash buffer
- `tests/android/artifacts/01-baseline.png` … `06-final.png` — real screenshots

## Latest run (two consecutive runs: 9/9 each)

1. **Bar controls ≥ 44×44 dp** — search 44×44, burger 44×44, plus 44×44.
2. **Accessible workspace tabs** — `All` 67×32 dp, workspaces 65×26 dp, labels
   present via `aria-label` (≥ 24 dp WCAG target).
3. **Quick switcher + Android IME** — opens, `mInputShown=true`, stays open
   after resize and while typing `tabs-top`; server results shown; survives
   keyboard hide (`BACK`), closes via backdrop.
4. **Long-press drag + restore** — `SPACE TABS` dragged before `ЖОПА`
   (`[All, SPACE TABS, ЖОПА, …]`), second drag restored the original order.
5. **Horizontal swipe** — strip scrolled 354 px → 0 px without reordering.
6. **Order persistence** — after `am force-stop` + relaunch, order matches
   baseline.
7. **Crash log** — `logcat -b crash` empty; no `FATAL EXCEPTION`.
8. **Frame stats** (dumpsys gfxinfo, last run): total frames 373, janky 24,
   p50 19 ms, p90 20 ms, p95 29 ms, p99 61 ms (60 Hz device; checks/screenshots
   included in the window). Earlier runs: 419/80 and 472/31, demonstrating
   input/screenshot noise rather than a regression gate; the metric is
   recorded for comparison, not asserted as a hard threshold.

## Known limits / next candidates

- Physical finger traces cannot be captured by `sendevent` without root; the
  harness uses OS-level InputManager injection (`input draganddrop/swipe`),
  and UIAutomator/accessibility bounds. Screenshots + crash/gfx logs are the
  raw evidence.
- TalkBack traversal is not automated yet; labels and bounds are asserted via
  UIAutomator, manual TalkBack pass still recommended.
- Tabs keep 26/32 dp visual height (44 dp physical hit slop); raising their
  accessible bounds to Material's 48 dp would change the bar's visual design.
- `scroll` edge auto-scroll can keep the sticky target while the finger rests
  near an edge — intentional; clear target by moving out of the bar.
