// Real-device Android e2e harness for tabs-top (BB Android app + WebView).
// Uses ADB InputManager touch injection, UIAutomator dumps, screenshots and
// gfxinfo. No WebView debugging required. Run:
//   node tests/android/device-e2e.mjs
// Env: ADB_BIN, ADB_SERIAL, ANDROID_PACKAGE (default app.getbb.mobile)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const artifactsDir = join(here, "artifacts");
mkdirSync(artifactsDir, { recursive: true });

const isWin = process.platform === "win32";
const adbFallback = isWin ? join(repo, ".tools/platform-tools/adb.exe") : "adb";
const ADB = process.env.ADB_BIN || (existsSync(adbFallback) ? adbFallback : "adb");
const SERIAL = process.env.ADB_SERIAL || "";
const PKG = process.env.ANDROID_PACKAGE || "app.getbb.mobile";

function adb(args, { allowFail = false } = {}) {
  const full = SERIAL ? ["-s", SERIAL, ...args] : args;
  const r = spawnSync(ADB, full, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0 && !allowFail) {
    throw new Error(`adb ${args.join(" ")} failed (${r.status}): ${(r.stderr || r.stdout || "").slice(0, 400)}`);
  }
  return r.stdout || "";
}
const shell = (cmd, opts) => adb(["shell", cmd], opts);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const decodeXml = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#10;/g, "\n");

function uiDump() {
  shell("uiautomator dump /sdcard/ui.xml >/dev/null 2>&1");
  const xml = shell("cat /sdcard/ui.xml", { allowFail: true });
  const nodes = [];
  for (const m of xml.matchAll(/<node\b[^>]*>/g)) {
    const tag = m[0];
    const attr = (name) => {
      const mm = tag.match(new RegExp(`${name}="([^"]*)"`));
      return mm ? decodeXml(mm[1]) : "";
    };
    const bm = tag.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    const bounds = bm ? { l: +bm[1], t: +bm[2], r: +bm[3], b: +bm[4] } : null;
    nodes.push({
      text: attr("text"),
      desc: attr("content-desc"),
      cls: attr("class"),
      clickable: attr("clickable") === "true",
      bounds,
    });
  }
  return { xml, nodes };
}

const center = (n) => ({ x: Math.round((n.bounds.l + n.bounds.r) / 2), y: Math.round((n.bounds.t + n.bounds.b) / 2) });
const findControl = (nodes, label) =>
  nodes.find((n) => n.desc === label || n.text === label) || null;

function barTabs(nodes) {
  return nodes
    .filter((n) => n.bounds && n.desc && n.desc !== "Quick switcher" && n.bounds.t >= 90 && n.bounds.b <= 270 && n.bounds.b - n.bounds.t < 120)
    .sort((a, b) => a.bounds.l - b.bounds.l);
}
const tabOrder = (nodes) => barTabs(nodes).map((n) => n.desc);

async function waitForControl(label, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const d = uiDump();
    const c = findControl(d.nodes, label);
    if (c) return { control: c, dump: d };
    await sleep(350);
  }
  throw new Error(`timeout waiting for UI control: ${label}`);
}

async function tap(x, y, waitMs = 450) {
  shell(`input tap ${Math.round(x)} ${Math.round(y)}`);
  await sleep(waitMs);
}

function touchDrag(x1, y1, x2, y2, { duration = 900 } = {}) {
  // Android's built-in draganddrop sends DOWN, long-press hold, MOVE steps and
  // UP inside one InputManager process (no per-event process startup jitter).
  shell(`input draganddrop ${Math.round(x1)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y2)} ${duration}`);
}

function quickSwipe(x1, y1, x2, y2) {
  shell(`input swipe ${Math.round(x1)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y2)} 300`);
}

function screenshot(name) {
  const buf = spawnSync(ADB, SERIAL ? ["-s", SERIAL, "exec-out", "screencap", "-p"] : ["exec-out", "screencap", "-p"], {
    maxBuffer: 32 * 1024 * 1024,
  });
  if (buf.status !== 0) throw new Error("screencap failed");
  writeFileSync(join(artifactsDir, name), buf.stdout);
}

function deviceInfo() {
  const prop = (p) => shell(`getprop ${p}`).trim();
  const densityLine = shell("wm density").trim();
  const sizeLine = shell("wm size").trim();
  const density = Number((densityLine.match(/Override density:\s*(\d+)/) || densityLine.match(/Physical density:\s*(\d+)/) || [])[1] || 0);
  const webview = shell("dumpsys webviewupdate | grep 'Current WebView package'").trim();
  return {
    adb: adb(["version"]).split("\n")[0].trim(),
    model: prop("ro.product.model"),
    manufacturer: prop("ro.product.manufacturer"),
    android: prop("ro.build.version.release"),
    sdk: prop("ro.build.version.sdk"),
    abi: prop("ro.product.cpu.abi"),
    size: sizeLine,
    density,
    dpScale: density / 160,
    webview,
    package: PKG,
    packageVersion: shell(`dumpsys package ${PKG} | grep -m1 versionName=`).trim(),
  };
}

function gfx() {
  const text = shell(`dumpsys gfxinfo ${PKG}`, { allowFail: true });
  const grab = (re) => (text.match(re) || [])[1]?.trim() ?? null;
  return {
    totalFrames: grab(/Total frames rendered:\s*(\d+)/),
    jankyFrames: grab(/Janky frames:\s*(\d+)/),
    jankyPercent: grab(/Janky frames \([\d.]+%\)/),
    p50: grab(/50th percentile:\s*(\d+ms)/),
    p90: grab(/90th percentile:\s*(\d+ms)/),
    p95: grab(/95th percentile:\s*(\d+ms)/),
    p99: grab(/99th percentile:\s*(\d+ms)/),
  };
}

const results = [];
function check(name, ok, details) {
  results.push({ name, ok: !!ok, details });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${details ? `  ${JSON.stringify(details)}` : ""}`);
}

const run = async () => {
  const info = deviceInfo();
  const scale = info.dpScale || 3;
  const toDp = (bbox) => ({
    w: Math.round(((bbox.r - bbox.l) / scale) * 10) / 10,
    h: Math.round(((bbox.b - bbox.t) / scale) * 10) / 10,
  });
  console.log("DEVICE", JSON.stringify(info));

  // Ensure app is running in foreground.
  shell(`am force-stop ${PKG}`);
  await sleep(700);
  shell(`am start -n ${PKG}/.MainActivity`);
  await waitForControl("Quick switcher", 45000);
  await sleep(800);
  screenshot("01-baseline.png");
  let dump = uiDump();
  const baselineOrder = tabOrder(dump.nodes);
  console.log("BASELINE ORDER", JSON.stringify(baselineOrder));

  // 1. Touch target sizes & accessible names.
  const searchBtn = findControl(dump.nodes, "Quick switcher");
  const burgerBtn = findControl(dump.nodes, "All tabs");
  const plusBtn = findControl(dump.nodes, "New…");
  const targets = {
    search: searchBtn && toDp(searchBtn.bounds),
    burger: burgerBtn && toDp(burgerBtn.bounds),
    plus: plusBtn && toDp(plusBtn.bounds),
    tabs: barTabs(dump.nodes).map((n) => ({ label: n.desc, ...toDp(n.bounds) })),
  };
  const controlsOk = [searchBtn, burgerBtn, plusBtn].every((n) => {
    if (!n) return false;
    const d = toDp(n.bounds);
    return d.w >= 44 && d.h >= 44;
  });
  check("bar controls are >= 44x44 dp touch targets", controlsOk, targets);
  check(
    "workspace tabs have accessible names and >= 24dp targets",
    targets.tabs.length >= 2 && targets.tabs.every((t) => t.label && t.w >= 24 && t.h >= 24),
    targets.tabs.map((t) => ({ label: t.label, w: t.w, h: t.h })),
  );

  // 2. Quick switcher + real IME resize.
  let foundSearch = false;
  for (let i = 0; i < 8; i++) {
    const cur = uiDump();
    const s = findControl(cur.nodes, "Quick switcher");
    if (s) {
      const p = center(s);
      await tap(p.x, p.y, 900);
      const after = uiDump();
      if (after.nodes.some((n) => /All sessions|Recent|Search sessions/.test(n.text + " " + n.desc))) {
        foundSearch = true;
        break;
      }
    }
    await sleep(600);
  }
  const imeShown = /mInputShown=true/.test(shell("dumpsys input_method"));
  await sleep(1200);
  const quickDump = uiDump();
  const quickOpen = quickDump.nodes.some((n) => /All sessions|Recent/.test(n.text + " " + n.desc));
  check("quick switcher opens and stays open with Android IME", foundSearch && imeShown && quickOpen, {
    foundSearch,
    imeShown,
    quickOpen,
  });
  screenshot("02-quick-switcher-ime.png");
  shell("input text tabs-top");
  await sleep(1400);
  const searchDump = uiDump();
  const allText = searchDump.nodes.map((n) => `${n.text} ${n.desc}`).join(" ");
  const hasResult = /tabs-top/i.test(allText) && /Sessions|Workspaces|Архив|Archive/.test(allText);
  check("global search returns server results while typing", hasResult, {});
  screenshot("03-search-results.png");
  // Hide IME with BACK; the popup must survive; then close via backdrop edge.
  shell("input keyevent 4");
  await sleep(800);
  const afterBack = uiDump();
  const popupSurvivesBack = afterBack.nodes.some((n) => /Sessions|Workspaces|All sessions/.test(n.text));
  const backdropX = Math.max(4, Math.round((quickDump.nodes.find((n) => /Search sessions/.test(n.text + n.desc))?.bounds.l ?? 48) / 2));
  await tap(backdropX, 700, 500);
  const afterClose = uiDump();
  const popupClosed = !afterClose.nodes.some((n) => /All sessions|Search sessions/.test(n.text + " " + n.desc));
  check("quick switcher survives keyboard hide and closes via backdrop", popupSurvivesBack && popupClosed, {
    popupSurvivesBack,
    popupClosed,
  });

  // 3. Long-press drag reorder + restore.
  shell(`dumpsys gfxinfo ${PKG} reset`);
  let beforeDrag = uiDump();
  let tabs = barTabs(beforeDrag.nodes);
  if (tabs.length >= 3) {
    const a = tabs[1];
    const b = tabs[2];
    const aC = center(a);
    const bC = center(b);
    screenshot("04-before-drag.png");
    touchDrag(bC.x, bC.y, a.bounds.l + 12, aC.y);
    await sleep(900);
    const midDump = uiDump();
    const midOrder = tabOrder(midDump.nodes);
    const swapped = midOrder[1] === b.desc && midOrder[2] === a.desc;
    screenshot("05-after-drag.png");
    // Restore: drag b (now at index 1) after a (now at index 2).
    const midTabs = barTabs(midDump.nodes);
    const b2 = midTabs[1];
    const a2 = midTabs[2];
    if (swapped && b2 && a2 && b2.desc === b.desc && a2.desc === a.desc) {
      const b2C = center(b2);
      touchDrag(b2C.x, b2C.y, a2.bounds.r - 12, center(a2).y);
      await sleep(900);
    }
    const restoredDump = uiDump();
    const restoredOrder = tabOrder(restoredDump.nodes);
    const restored = JSON.stringify(restoredOrder) === JSON.stringify(baselineOrder);
    check("long-press drag swaps two tabs and can restore order", swapped && restored, {
      before: baselineOrder,
      afterDrag: midOrder,
      restored: restoredOrder,
    });
  } else {
    check("long-press drag swaps two tabs and can restore order", false, { reason: "need >= 3 tabs visible" });
  }

  // 4. Horizontal scroll must move tabs without reordering.
  const preScroll = barTabs(uiDump().nodes);
  if (preScroll.length >= 2) {
    const y = center(preScroll[0]).y;
    // Normalize strip to scrollLeft=0 first (the drag test may have edge-scrolled).
    quickSwipe(340, y, 900, y);
    await sleep(500);
    const atStart = barTabs(uiDump().nodes).filter((n) => n.desc !== "All");
    const beforeOrder = atStart.map((n) => n.desc);
    const beforeLeft = atStart[0].bounds.l;
    const x1 = Math.min(700, barTabs(uiDump().nodes).at(-1).bounds.r - 10);
    quickSwipe(x1, y, 340, y);
    await sleep(600);
    const postScroll = barTabs(uiDump().nodes).filter((n) => n.desc !== "All");
    const afterOrder = postScroll.map((n) => n.desc);
    const orderSame = JSON.stringify(afterOrder) === JSON.stringify(beforeOrder);
    const moved = Math.abs(postScroll[0].bounds.l - beforeLeft) > 20;
    // Scroll back to baseline view.
    quickSwipe(340, y, x1, y);
    await sleep(500);
    check("horizontal swipe scrolls tab strip without reordering", orderSame && moved, {
      beforeLeft,
      afterLeft: postScroll[0].bounds.l,
      beforeOrder,
      afterOrder,
      orderSame,
    });
  }

  // 5. Persistence across app restart.
  shell(`am force-stop ${PKG}`);
  await sleep(700);
  shell(`am start -n ${PKG}/.MainActivity`);
  await waitForControl("Quick switcher", 45000);
  await sleep(1200);
  const finalDump = uiDump();
  const finalOrder = tabOrder(finalDump.nodes);
  check("tab order persists after app restart", JSON.stringify(finalOrder) === JSON.stringify(baselineOrder), {
    baselineOrder,
    finalOrder,
  });
  screenshot("06-final.png");

  // 6. Perf + crash log.
  const perf = gfx();
  const crash = shell("logcat -b crash -d -t 200", { allowFail: true }).trim();
  const fatal = shell("logcat -d -t 400 | grep -E 'FATAL EXCEPTION|E AndroidRuntime'", { allowFail: true }).trim();
  const crashLines = [crash, fatal]
    .join("\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^-----/.test(l));
  check("no fatal/crash logcat entries during run", crashLines.length === 0, { lines: crashLines.slice(0, 8) });
  console.log("GFX", JSON.stringify(perf));

  const rawDevice = [
    "== getprop ==",
    "ro.product.model=" + info.model,
    "ro.build.version.release=" + info.android,
    "ro.build.version.sdk=" + info.sdk,
    "ro.product.cpu.abi=" + info.abi,
    "== wm size ==",
    info.size,
    "== wm density ==",
    "density=" + info.density,
    "== webviewupdate ==",
    info.webview,
    "== package ==",
    info.packageVersion,
    "== gfxinfo ==",
    shell("dumpsys gfxinfo " + PKG, { allowFail: true }),
    "== crash logcat ==",
    crash || "(empty)",
  ].join("\n");
  writeFileSync(join(artifactsDir, "raw-device.txt"), rawDevice);
  writeFileSync(join(artifactsDir, "device-info.json"), JSON.stringify(info, null, 2));
  writeFileSync(
    join(artifactsDir, "results.json"),
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        device: info,
        baselineOrder,
        targets,
        perf,
        results,
        passed: results.filter((r) => r.ok).length,
        failed: results.filter((r) => !r.ok).length,
      },
      null,
      2,
    ),
  );
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
};

run().catch((err) => {
  console.error("HARNESS ERROR:", err.stack || err.message);
  process.exitCode = 1;
});
