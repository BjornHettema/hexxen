import fs from 'node:fs';
import path from 'node:path';
import {
  assert,
  assertNoPageErrors,
  launchBrowser,
  newMobilePage,
  REPO_ROOT,
  withServer,
} from '../e2e/helpers.mjs';

const VIEWPORT = { width: 361, height: 720 };
const SCREENSHOT_DIR =
  process.env.CHAOS_SCREENSHOT_DIR ??
  process.env.E2E_ARTIFACTS_DIR ??
  path.join(REPO_ROOT, 'tests', 'chaos', 'artifacts');

const GLASS_RADIUS = 0.43;
const GLASS_MIN_GAP = 1.05;
const GLASS_SEAT_GAP = 0.68;
const GLASS_RIM_MARGIN = 0.62;
const SEAT_MARKER_INSET = 0.9;
const COASTER_MAT_CLEARANCE = 0.62;

const COLORS = [
  '#d9a441',
  '#c94a3d',
  '#4f8fd6',
  '#4ea86d',
  '#8c5eb8',
  '#d97b38',
  '#3fa7a3',
  '#d66a9e',
  '#8fb846',
  '#e6dcc8',
  '#7c8a99',
  '#e0c446',
];

function wrap(t) {
  return ((t % 1) + 1) % 1;
}

function rimPoint(table, tRaw) {
  const t = wrap(tRaw);
  if (table.shape === 'round') {
    const r = table.diameter / 2;
    const a = Math.PI / 2 + t * Math.PI * 2;
    return { x: r * Math.cos(a), y: r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) };
  }
  const L = table.length;
  const W = table.width;
  let d = t * 2 * (L + W);
  if (d < L / 2) return { x: -d, y: W / 2, nx: 0, ny: 1 };
  d -= L / 2;
  if (d < W) return { x: -L / 2, y: W / 2 - d, nx: -1, ny: 0 };
  d -= W;
  if (d < L) return { x: -L / 2 + d, y: -W / 2, nx: 0, ny: -1 };
  d -= L;
  if (d < W) return { x: L / 2, y: -W / 2 + d, nx: 1, ny: 0 };
  d -= W;
  return { x: L / 2 - d, y: W / 2, nx: 0, ny: 1 };
}

function seatWorld(table, t) {
  const p = rimPoint(table, t);
  return { x: p.x / 10, z: p.y / 10, nx: p.nx, nz: p.ny };
}

function rectMatRadius(table) {
  if (table.shape === 'round') return 0;
  return Math.min(table.length / 10, table.width / 10) * 0.72 * 0.508;
}

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function perimeterWorld(table) {
  return table.shape === 'round'
    ? Math.PI * (table.diameter / 10)
    : 2 * (table.length / 10 + table.width / 10);
}

function clampInsideRim(table, x, z, margin) {
  if (table.shape === 'round') {
    const maxR = Math.max(0.2, table.diameter / 20 - margin);
    const r = Math.hypot(x, z);
    if (r > maxR && r > 1e-6) {
      return { x: (x * maxR) / r, z: (z * maxR) / r };
    }
    return { x, z };
  }
  const hx = Math.max(0.2, table.length / 20 - margin);
  const hz = Math.max(0.2, table.width / 20 - margin);
  return {
    x: Math.max(-hx, Math.min(hx, x)),
    z: Math.max(-hz, Math.min(hz, z)),
  };
}

const GLASS_SAFE_PAIR_DIST = 0.9;

function innerRectPoint(hx, hz, frac) {
  const perim = 4 * (hx + hz);
  let d = wrap(frac) * perim;
  if (d < 2 * hz) return { x: -hx, z: hz - d };
  d -= 2 * hz;
  if (d < 2 * hx) return { x: -hx + d, z: -hz };
  d -= 2 * hx;
  if (d < 2 * hz) return { x: hx, z: -hz + d };
  d -= 2 * hz;
  return { x: hx - d, z: hz };
}

function perimeterGlassFallback(table, ordered) {
  const count = ordered.length;
  const result = [];
  if (table.shape === 'round') {
    const maxR = Math.max(0.2, table.diameter / 20 - GLASS_RIM_MARGIN);
    const baseAngle = Math.PI / 2 + ordered[0].t * Math.PI * 2 - (count > 1 ? Math.PI / count : 0);
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (i / count) * Math.PI * 2;
      result.push({ seatId: ordered[i].id, x: maxR * Math.cos(a), z: maxR * Math.sin(a) });
    }
    return result;
  }
  const hx = Math.max(0.2, table.length / 20 - GLASS_RIM_MARGIN);
  const hz = Math.max(0.2, table.width / 20 - GLASS_RIM_MARGIN);
  for (let i = 0; i < count; i++) {
    const pt = innerRectPoint(hx, hz, i / count);
    result.push({ seatId: ordered[i].id, x: pt.x, z: pt.z });
  }
  return result;
}

function analyzeGlassLayout(table, seats) {
  const ordered = [...seats].sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  const markers = ordered.map((s) => {
    const w = seatWorld(table, s.t);
    return { id: s.id, x: w.x - w.nx * SEAT_MARKER_INSET, z: w.z - w.nz * SEAT_MARKER_INSET };
  });
  const perim = perimeterWorld(table);
  const minHalf = table.shape === 'round' ? table.diameter / 20 : Math.min(table.length, table.width) / 20;
  const preferredMargin = Math.min(1.0, Math.max(GLASS_RIM_MARGIN, minHalf * 0.25));
  const maxInset = Math.max(GLASS_RIM_MARGIN, minHalf - Math.min(1.35, minHalf * 0.52));
  const matR = rectMatRadius(table);
  const fallbackOffsets = [-1.04, -0.86, -1.24, -1.44, 1.04, 0.86, 1.24, -0.68, 0.68, -1.64, 1.44, 1.64, -1.84, 1.84];
  const fallbackInsets = [1.14, 0.94, 1.38, 0.76, 1.58, 0.64, 1.76];
  let placed = [];

  for (const seat of ordered) {
    const rng = mulberry32(
      hashSeed(`${table.shape}:${table.diameter}:${table.length}:${table.width}:${seat.id}:${Math.round(seat.t * 10000)}`),
    );
    const jitterInset1 = 1.15 + rng() * 0.45;
    const jitterInset2 = 1.0 + rng() * 0.42;
    const jitterOffset1 = -(0.85 + rng() * 0.55);
    const jitterOffset2 = -(0.9 + rng() * 0.62);
    rng();
    rng();
    rng();
    const attempts = [
      { inset: Math.min(jitterInset1, maxInset), offset: jitterOffset1, margin: preferredMargin },
      { inset: Math.min(jitterInset2, maxInset), offset: jitterOffset2, margin: preferredMargin },
    ];
    for (const rawInset of fallbackInsets) {
      const inset = Math.min(rawInset, maxInset);
      for (const offset of fallbackOffsets) {
        attempts.push({ inset, offset, margin: inset >= 0.88 ? preferredMargin : GLASS_RIM_MARGIN });
      }
    }
    let best = null;
    let bestScore = -Infinity;
    for (const att of attempts) {
      const tCand = wrap(seat.t + att.offset / perim);
      const w = seatWorld(table, tCand);
      const clamped = clampInsideRim(table, w.x - w.nx * att.inset, w.z - w.nz * att.inset, att.margin);
      let minSeat = Infinity;
      for (const m of markers) {
        const d = Math.hypot(clamped.x - m.x, clamped.z - m.z);
        if (d < minSeat) minSeat = d;
      }
      let minGlass = Infinity;
      for (const g of placed) {
        const d = Math.hypot(clamped.x - g.x, clamped.z - g.z);
        if (d < minGlass) minGlass = d;
      }
      const straddlesMat = matR > 0 && Math.abs(Math.hypot(clamped.x, clamped.z) - matR) < COASTER_MAT_CLEARANCE;
      const cand = { seatId: seat.id, x: clamped.x, z: clamped.z };
      if (minSeat >= GLASS_SEAT_GAP && minGlass >= GLASS_MIN_GAP && !straddlesMat) {
        best = cand;
        break;
      }
      const overlapPenalty = minGlass < GLASS_SAFE_PAIR_DIST ? (GLASS_SAFE_PAIR_DIST - minGlass) * 4 : 0;
      const score = Math.min(minSeat / GLASS_SEAT_GAP, minGlass / GLASS_MIN_GAP) - overlapPenalty - (straddlesMat ? 0.35 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    if (best) placed.push(best);
  }

  let initialMinPair = Infinity;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const d = Math.hypot(placed[i].x - placed[j].x, placed[i].z - placed[j].z);
      if (d < initialMinPair) initialMinPair = d;
    }
  }
  let initialMinCenter = Infinity;
  for (const g of placed) {
    const r = Math.hypot(g.x, g.z);
    if (r < initialMinCenter) initialMinCenter = r;
  }
  const minRequiredCenter = Math.min(1.4, minHalf * 0.6);
  if ((placed.length >= 2 && initialMinPair < GLASS_SAFE_PAIR_DIST) || initialMinCenter < minRequiredCenter) {
    placed = perimeterGlassFallback(table, ordered);
  }

  let minPairDist = Infinity;
  let physicalOverlaps = 0;
  let gapViolations = 0;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const d = Math.hypot(placed[i].x - placed[j].x, placed[i].z - placed[j].z);
      if (d < minPairDist) minPairDist = d;
      if (d < GLASS_RADIUS * 2) physicalOverlaps += 1;
      if (d < GLASS_MIN_GAP) gapViolations += 1;
    }
  }
  let minCenterDist = Infinity;
  for (const g of placed) {
    const r = Math.hypot(g.x, g.z);
    if (r < minCenterDist) minCenterDist = r;
  }
  return {
    count: placed.length,
    minPairDist: Number(minPairDist.toFixed(3)),
    physicalOverlaps,
    gapViolations,
    minCenterClearRadius: Number(Math.max(0, minCenterDist - GLASS_RADIUS).toFixed(3)),
  };
}

function makeScenario(count, tableSpec, extraActions = []) {
  const now = Date.now();
  const styles = ['standard', 'casino', 'stone'];
  const profiles = Array.from({ length: count }, (_, i) => ({
    id: `p-${i}`,
    name: `P${i + 1}`,
    color: COLORS[i % COLORS.length],
    diceStyle: styles[i % styles.length],
    pipStyle: 'pips',
    createdAt: now + i,
  }));
  const seats = {};
  const seatList = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    seats[`p-${i}`] = t;
    seatList.push({ id: `p-${i}`, t });
  }
  const table = {
    id: `t-${tableSpec.label}`,
    name: tableSpec.label,
    shape: tableSpec.shape,
    diameter: tableSpec.diameter,
    length: tableSpec.length,
    width: tableSpec.width,
    seats,
    direction: 'cw',
    updatedAt: now,
  };
  const actions = [
    ...profiles.map((p) => ({ type: 'addPlayer', id: p.id, name: p.name })),
    { type: 'setSeatOrder', seatOrder: profiles.map((p) => p.id) },
    { type: 'startRound', starterId: 'p-0' },
    ...extraActions,
  ];
  return {
    profiles,
    seatList,
    record: {
      id: `chaos-${tableSpec.label}-${now}`,
      startedAt: now,
      profileIds: profiles.map((p) => p.id),
      table,
      actions,
    },
  };
}

async function installWebglProfiler(page) {
  await page.addInitScript(() => {
    const state = {
      renderer: 'unknown',
      vendor: 'unknown',
      version: 'unknown',
      contexts: 0,
      renderFrames: 0,
      totalDrawCalls: 0,
      totalTris: 0,
      lastFrameCalls: 0,
      lastFrameTris: 0,
      maxFrameCalls: 0,
      maxFrameTris: 0,
      activeTextures: 0,
      createdTextures: 0,
      deletedTextures: 0,
      activeBuffers: 0,
      createdBuffers: 0,
      deletedBuffers: 0,
      windowFrames: 0,
      windowCalls: 0,
      windowTris: 0,
      windowMaxCalls: 0,
      windowMaxTris: 0,
    };

    let currentFrameId = 0;
    let lastDrawFrameId = -1;
    let frameCalls = 0;
    let frameTris = 0;
    let frameScheduled = false;

    const finalizeFrame = () => {
      if (frameCalls > 0) {
        state.lastFrameCalls = frameCalls;
        state.lastFrameTris = frameTris;
        if (frameCalls > state.maxFrameCalls) state.maxFrameCalls = frameCalls;
        if (frameTris > state.maxFrameTris) state.maxFrameTris = frameTris;
        if (frameCalls > state.windowMaxCalls) state.windowMaxCalls = frameCalls;
        if (frameTris > state.windowMaxTris) state.windowMaxTris = frameTris;
      }
      frameCalls = 0;
      frameTris = 0;
      currentFrameId += 1;
      frameScheduled = false;
    };

    const recordDraw = (tris) => {
      if (!frameScheduled) {
        frameScheduled = true;
        Promise.resolve().then(() => {
          setTimeout(finalizeFrame, 0);
        });
      }
      if (lastDrawFrameId !== currentFrameId) {
        lastDrawFrameId = currentFrameId;
        state.renderFrames += 1;
        state.windowFrames += 1;
      }
      frameCalls += 1;
      frameTris += tris;
      state.totalDrawCalls += 1;
      state.totalTris += tris;
      state.windowCalls += 1;
      state.windowTris += tris;
    };

    const triCount = (mode, count, instances) => {
      const n = Math.max(0, Number(count) || 0);
      const inst = Math.max(1, Number(instances) || 1);
      if (mode === 4) return Math.floor(n / 3) * inst;
      if (mode === 5 || mode === 6) return Math.max(0, n - 2) * inst;
      return 0;
    };

    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      const ctx = origGetContext.call(this, type, attrs);
      if (!ctx || (type !== 'webgl' && type !== 'webgl2' && type !== 'experimental-webgl')) {
        return ctx;
      }
      if (ctx.__hexxenWrapped) return ctx;
      ctx.__hexxenWrapped = true;
      state.contexts += 1;
      try {
        const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          state.renderer = String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
          state.vendor = String(ctx.getParameter(dbg.UNMASKED_VENDOR_WEBGL));
        } else {
          state.renderer = String(ctx.getParameter(ctx.RENDERER));
          state.vendor = String(ctx.getParameter(ctx.VENDOR));
        }
        state.version = String(ctx.getParameter(ctx.VERSION));
      } catch {
        state.renderer = 'unavailable';
      }

      const wrapFn = (name, fn) => {
        const orig = ctx[name];
        if (typeof orig !== 'function') return;
        ctx[name] = function (...args) {
          fn(args);
          return orig.apply(this, args);
        };
      };

      wrapFn('drawElements', (a) => recordDraw(triCount(a[0], a[1], 1)));
      wrapFn('drawArrays', (a) => recordDraw(triCount(a[0], a[2], 1)));
      wrapFn('drawElementsInstanced', (a) => recordDraw(triCount(a[0], a[1], a[4])));
      wrapFn('drawArraysInstanced', (a) => recordDraw(triCount(a[0], a[2], a[3])));
      wrapFn('createTexture', () => {
        state.activeTextures += 1;
        state.createdTextures += 1;
      });
      wrapFn('deleteTexture', () => {
        state.activeTextures = Math.max(0, state.activeTextures - 1);
        state.deletedTextures += 1;
      });
      wrapFn('createBuffer', () => {
        state.activeBuffers += 1;
        state.createdBuffers += 1;
      });
      wrapFn('deleteBuffer', () => {
        state.activeBuffers = Math.max(0, state.activeBuffers - 1);
        state.deletedBuffers += 1;
      });
      return ctx;
    };

    window.__HEXXEN_GPU_PROF__ = {
      snapshot() {
        return { ...state };
      },
      resetWindow() {
        state.windowFrames = 0;
        state.windowCalls = 0;
        state.windowTris = 0;
        state.windowMaxCalls = 0;
        state.windowMaxTris = 0;
      },
    };
  });
}

async function seedAndEnterGame(page, baseUrl, scenario, quality = 'high') {
  await page.goto(baseUrl);
  await page.locator('.home-backdrop').waitFor({ state: 'attached', timeout: 10000 });
  await page.evaluate(
    async ({ profiles, record, qualityMode }) => {
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('keyval-store');
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('keyval')) {
            req.result.createObjectStore('keyval');
          }
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('keyval', 'readwrite');
          const store = tx.objectStore('keyval');
          store.put(profiles, 'profiles');
          store.delete('pausedGames');
          store.put(record, 'currentGame');
          store.put(
            {
              quality: qualityMode,
              sound: false,
              haptics: false,
              wakeLock: false,
              selectMode: 'reroll',
              sipCounter: true,
              waterEvery: 0,
              lang: 'nl',
              scoreboard: { visible: true, scores: true, witch: true, sips: true, throws: true },
            },
            'settings',
          );
          tx.oncomplete = () => {
            db.close();
            resolve(undefined);
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    },
    { profiles: scenario.profiles, record: scenario.record, qualityMode: quality },
  );
  await page.reload();
  const continueBtn = page.getByRole('button', { name: 'Verder spelen', exact: true });
  await continueBtn.waitFor({ state: 'visible', timeout: 10000 });
  const whatsNewDialog = page.locator('dialog.sheet-dialog[open]');
  const hasDialog = await whatsNewDialog
    .waitFor({ state: 'visible', timeout: 800 })
    .then(() => true)
    .catch(() => false);
  if (hasDialog) {
    await whatsNewDialog.locator('button').last().click();
    await whatsNewDialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }
  await continueBtn.click();
  const passBtn = page.locator('.pass-screen button.primary');
  await passBtn.waitFor({ state: 'visible', timeout: 10000 });
  await passBtn.click();
  if (quality !== 'off') {
    await page.locator('canvas').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(700);
  }
}

async function inspectViewportPixels(page, outPath = null) {
  const buf = await page.screenshot(outPath ? { path: outPath } : {});
  const b64 = buf.toString('base64');
  return await page.evaluate(async (pngBase64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${pngBase64}`;
    await img.decode();
    const w = img.width;
    const h = img.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, w, h).data;
    let sum = 0;
    let sumSq = 0;
    let nonDark = 0;
    let count = 0;
    const buckets = new Set();
    let hash = 2166136261;
    for (let y = 80; y < h - 140; y += 4) {
      for (let x = 20; x < w - 20; x += 4) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const gr = data[idx + 1];
        const b = data[idx + 2];
        const luma = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
        sum += luma;
        sumSq += luma * luma;
        if (luma > 18) nonDark += 1;
        count += 1;
        const bucket = ((r >> 5) << 6) | ((gr >> 5) << 3) | (b >> 5);
        buckets.add(bucket);
        hash ^= bucket;
        hash = Math.imul(hash, 16777619);
      }
    }
    const meanLuma = sum / Math.max(1, count);
    const variance = Math.max(0, sumSq / Math.max(1, count) - meanLuma * meanLuma);
    return {
      width: w,
      height: h,
      meanLuma: Number(meanLuma.toFixed(2)),
      stdLuma: Number(Math.sqrt(variance).toFixed(2)),
      nonDarkRatio: Number((nonDark / Math.max(1, count)).toFixed(3)),
      colorBuckets: buckets.size,
      hash: (hash >>> 0).toString(16),
    };
  }, b64);
}

async function dismissAnyBigMoment(page) {
  let dismissed = false;
  for (let i = 0; i < 3; i++) {
    const bigBtn = page.locator('.big-moment .big-actions button').first();
    const visible = await bigBtn.isVisible().catch(() => false);
    if (!visible) break;
    await bigBtn.click();
    await page.waitForTimeout(250);
    dismissed = true;
  }
  return dismissed;
}

async function clickGooiSafe(page) {
  await page.waitForTimeout(500);
  await dismissAnyBigMoment(page);
  const gooiBtn = page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
  if (!(await gooiBtn.isVisible().catch(() => false))) return false;
  try {
    await gooiBtn.click({ timeout: 3000 });
    return true;
  } catch {
    await dismissAnyBigMoment(page);
    if (await gooiBtn.isVisible().catch(() => false)) {
      await gooiBtn.click({ timeout: 5000 });
      return true;
    }
    return false;
  }
}

async function waitForRollResolution(page, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await dismissAnyBigMoment(page);
    const settled = await page.locator('.hud-bottom .result').isVisible().catch(() => false);
    if (settled) return 'settled';
    const turnDone = await page.locator('.turn-done-pop').isVisible().catch(() => false);
    if (turnDone) return 'turnDone';
    const inHand = await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).isVisible().catch(() => false);
    if (inHand) return 'hand';
    await page.waitForTimeout(150);
  }
  return 'timeout';
}

async function dispatchTouchSequence(cdp, steps) {
  const active = new Map();
  for (const step of steps) {
    if (step.delayMs > 0) {
      await new Promise((r) => setTimeout(r, step.delayMs));
    }
    const id = step.id ?? 1;
    if (step.type === 'start') {
      active.set(id, { x: step.x, y: step.y, id });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [...active.values()],
      });
    } else if (step.type === 'move') {
      active.set(id, { x: step.x, y: step.y, id });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [...active.values()],
      });
    } else if (step.type === 'end') {
      active.delete(id);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [...active.values()],
      });
    } else if (step.type === 'cancel') {
      active.clear();
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchCancel',
        touchPoints: [],
      });
    }
  }
}

async function runPhysics3dChaos(baseUrl) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const browser = await launchBrowser();
  const report = {
    viewport: VIEWPORT,
    renderer: 'unknown',
    swipes: {},
    demandAudit: {},
    tables: {},
    recovery: {},
    screenshots: [],
    defects: [],
  };

  try {
    const context = await browser.newContext({
      locale: 'nl-NL',
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      hasTouch: true,
      isMobile: true,
    });
    const page = await newMobilePage(context);
    const cdp = await context.newCDPSession(page);
    await installWebglProfiler(page);

    const roundStd = makeScenario(2, {
      label: 'round-120',
      shape: 'round',
      diameter: 120,
      length: 140,
      width: 80,
    });
    await seedAndEnterGame(page, baseUrl, roundStd, 'high');

    const initSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    report.renderer = initSnap.renderer;

    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.waitForTimeout(1000);
    const handSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    report.demandAudit.handActive = {
      fps: handSnap.windowFrames,
      avgCallsPerFrame: handSnap.windowFrames > 0 ? Number((handSnap.windowCalls / handSnap.windowFrames).toFixed(1)) : 0,
      maxCallsPerFrame: handSnap.windowMaxCalls,
      maxTrisPerFrame: handSnap.windowMaxTris,
      activeTextures: handSnap.activeTextures,
      activeBuffers: handSnap.activeBuffers,
    };
    assert(handSnap.windowFrames > 0, `Expected active WebGL frames in hand phase, got ${handSnap.windowFrames}`);

    const highRoundShot = path.join(SCREENSHOT_DIR, 'high-round-361x720.png');
    const highRoundPx = await inspectViewportPixels(page, highRoundShot);
    assert(highRoundPx.meanLuma > 5 && highRoundPx.stdLuma > 3, `Blank high-round canvas: ${JSON.stringify(highRoundPx)}`);
    report.screenshots.push({ path: highRoundShot, caption: 'High quality round 120cm table at 361x720', pixels: highRoundPx });

    await dispatchTouchSequence(cdp, [
      { type: 'start', id: 1, x: 180, y: 420, delayMs: 0 },
      { type: 'end', id: 1, x: 180, y: 420, delayMs: 20 },
    ]);
    await page.waitForTimeout(250);
    const stillHandAfterTap = await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).isVisible();
    assert(stillHandAfterTap, 'Zero-length tap should not trigger a throw');
    report.swipes.zeroLengthTap = 'blocked';

    await dispatchTouchSequence(cdp, [
      { type: 'start', id: 1, x: 180, y: 460, delayMs: 0 },
      { type: 'move', id: 1, x: 182, y: 454, delayMs: 20 },
      { type: 'move', id: 1, x: 183, y: 448, delayMs: 20 },
      { type: 'end', id: 1, x: 183, y: 448, delayMs: 20 },
    ]);
    await page.waitForTimeout(250);
    const stillHandAfterMicro = await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).isVisible();
    assert(stillHandAfterMicro, 'Micro-drag below -40px should not trigger a throw');
    report.swipes.microDrag = 'blocked';

    await dispatchTouchSequence(cdp, [
      { type: 'start', id: 1, x: 110, y: 520, delayMs: 0 },
      { type: 'move', id: 1, x: 112, y: 518, delayMs: 16 },
      { type: 'start', id: 2, x: 250, y: 240, delayMs: 16 },
      { type: 'move', id: 2, x: 248, y: 235, delayMs: 16 },
      { type: 'end', id: 2, x: 248, y: 180, delayMs: 16 },
      { type: 'end', id: 1, x: 112, y: 518, delayMs: 16 },
    ]);
    await page.waitForTimeout(250);
    const handAfterMultiTouch = await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).isVisible();
    if (!handAfterMultiTouch) {
      report.swipes.multiTouchHand = 'spurious-throw-triggered';
      report.defects.push('S2: useSwipe lacks activePointerId tracking; second finger pointerdown overwrites start/samples and triggers spurious throw');
      const res = await waitForRollResolution(page, 8000);
      assert(res !== 'timeout', 'Spurious multi-touch throw timed out without settling');
      if (res === 'settled') {
        await page.locator('button.die-chip').first().click();
        await page.getByRole('button', { name: 'Gooi 1 opnieuw' }).click();
        await page.waitForTimeout(200);
      } else if (res === 'turnDone') {
        await page.locator('.turn-done-pop').click();
        await page.locator('.pass-screen button.primary').click();
        await page.waitForTimeout(300);
      }
    } else {
      report.swipes.multiTouchHand = 'contained';
    }

    await dispatchTouchSequence(cdp, [
      { type: 'start', id: 3, x: 20, y: 690, delayMs: 0 },
      { type: 'move', id: 3, x: 190, y: 340, delayMs: 12 },
      { type: 'move', id: 3, x: 345, y: 25, delayMs: 12 },
      { type: 'end', id: 3, x: 345, y: 25, delayMs: 8 },
    ]);
    const superRes = await waitForRollResolution(page, 8000);
    assert(superRes !== 'timeout', 'Supersonic diagonal swipe failed to resolve within 8s');
    report.swipes.supersonicDiagonal = superRes;

    if (superRes === 'settled') {
      await page.locator('button.die-chip').first().click();
      await page.locator('button.die-chip').nth(1).click();
      const rerollBtn = page.locator('.hud-bottom button.primary');
      await rerollBtn.click();
      await page.waitForTimeout(250);
    } else if (superRes === 'turnDone') {
      await page.locator('.turn-done-pop').click();
      await page.locator('.pass-screen button.primary').click();
      await page.waitForTimeout(300);
    }

    let settledReady = false;
    for (let attempt = 0; attempt < 5 && !settledReady; attempt++) {
      const gooiBtn = page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
      if (await gooiBtn.isVisible().catch(() => false)) {
        await gooiBtn.click();
        await dispatchTouchSequence(cdp, [
          { type: 'start', id: 4, x: 90, y: 400, delayMs: 30 },
          { type: 'start', id: 5, x: 270, y: 300, delayMs: 15 },
          { type: 'move', id: 4, x: 130, y: 260, delayMs: 15 },
          { type: 'cancel', id: 4, x: 130, y: 260, delayMs: 15 },
        ]);
      }
      const res = await waitForRollResolution(page, 8000);
      assert(res !== 'timeout', 'Throw during multi-touch flying torture timed out');
      if (res === 'settled') settledReady = true;
      else if (res === 'turnDone') {
        await page.locator('.turn-done-pop').click();
        await page.locator('.pass-screen button.primary').click();
        await page.waitForTimeout(300);
      }
    }
    assert(settledReady, 'Could not reach settled state for frameloop demand audit');
    report.swipes.multiTouchFlying = 'survived';

    await dispatchTouchSequence(cdp, [
      { type: 'start', id: 6, x: 100, y: 350, delayMs: 0 },
      { type: 'start', id: 7, x: 260, y: 360, delayMs: 15 },
      { type: 'end', id: 6, x: 100, y: 350, delayMs: 15 },
      { type: 'end', id: 7, x: 260, y: 360, delayMs: 15 },
    ]);
    report.swipes.multiTouchRest = 'survived';

    let convergeSec = 0;
    for (let sec = 1; sec <= 25; sec++) {
      await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
      await page.waitForTimeout(1000);
      const probe = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
      convergeSec = sec;
      if (probe.windowFrames === 0) break;
    }
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.waitForTimeout(5000);
    const idleSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    report.demandAudit.idleSettled5s = {
      convergeSec,
      framesIn5s: idleSnap.windowFrames,
      fps: Number((idleSnap.windowFrames / 5).toFixed(2)),
    };
    assert(
      idleSnap.windowFrames === 0,
      `Expected 0 WebGL frames over 5s settled idle (after ${convergeSec}s settle), got ${idleSnap.windowFrames}`,
    );

    await dismissAnyBigMoment(page);
    const firstChip = page.locator('button.die-chip').first();
    await firstChip.click();
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.waitForTimeout(1500);
    const glowSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    report.demandAudit.dieSelectedGlow1_5s = {
      frames: glowSnap.windowFrames,
      fps: Number((glowSnap.windowFrames / 1.5).toFixed(1)),
    };
    if (glowSnap.windowFrames > 5) {
      report.defects.push(
        `S3: DieGlow continuously invalidates frameloop="demand" at ~${report.demandAudit.dieSelectedGlow1_5s.fps} FPS while a die is selected in settled phase`,
      );
    }
    await firstChip.click();
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.waitForTimeout(1500);
    const postGlowSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    assert(
      postGlowSnap.windowFrames === 0,
      `Expected 0 WebGL frames after deselecting die, got ${postGlowSnap.windowFrames}`,
    );

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.waitForTimeout(800);
    const pausedSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    assert(pausedSnap.windowFrames === 0, `Expected 0 WebGL frames while Menu sheet paused, got ${pausedSnap.windowFrames}`);
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.getByRole('button', { name: 'Sluiten' }).click();
    await page.waitForTimeout(600);
    const afterSheetSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    const afterSheetPx = await inspectViewportPixels(page);
    assert(afterSheetSnap.windowFrames > 0, 'Canvas did not wake after closing Menu sheet');
    assert(afterSheetPx.meanLuma > 5 && afterSheetPx.stdLuma > 3, 'Blank canvas after closing Menu sheet');
    report.demandAudit.wakeAfterSheetClose = { frames: afterSheetSnap.windowFrames, pixels: afterSheetPx };

    const beforeCamPx = await inspectViewportPixels(page);
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.getByRole('button', { name: 'Boven' }).click();
    await page.waitForTimeout(900);
    const camTopSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    const camTopPx = await inspectViewportPixels(page);
    assert(camTopSnap.windowFrames > 0, 'Canvas did not wake on camera toggle to top');
    assert(camTopPx.meanLuma > 5 && camTopPx.stdLuma > 3, 'Blank canvas after camera toggle to top');
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.getByRole('button', { name: 'Stoel' }).click();
    await page.waitForTimeout(900);
    const camSeatSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    const camSeatPx = await inspectViewportPixels(page);
    assert(camSeatSnap.windowFrames > 0, 'Canvas did not wake on camera toggle back to seat');
    assert(camSeatPx.meanLuma > 5 && camSeatPx.stdLuma > 3, 'Blank canvas after camera toggle back to seat');
    report.demandAudit.wakeAfterCameraToggle = {
      topFrames: camTopSnap.windowFrames,
      seatFrames: camSeatSnap.windowFrames,
      hashChanged: beforeCamPx.hash !== camTopPx.hash,
    };

    const preQualitySnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Instellingen' }).click();
    await page.getByRole('button', { name: 'Laag' }).click();
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.getByRole('button', { name: 'Sluiten' }).click();
    await page.waitForTimeout(900);
    const lowSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    const lowRoundShot = path.join(SCREENSHOT_DIR, 'low-round-361x720.png');
    const lowPx = await inspectViewportPixels(page, lowRoundShot);
    assert(lowSnap.windowFrames > 0, 'Canvas did not wake after switching quality high -> low');
    assert(lowPx.meanLuma > 5 && lowPx.stdLuma > 3, 'Blank canvas in low quality');
    report.screenshots.push({ path: lowRoundShot, caption: 'Low quality round 120cm table at 361x720', pixels: lowPx });

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Instellingen' }).click();
    await page.getByRole('button', { name: '3D uit' }).click();
    await page.getByRole('button', { name: 'Sluiten' }).click();
    await page.waitForTimeout(300);
    assert((await page.locator('canvas').count()) === 0, 'Canvas remained mounted in quality=off');

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Instellingen' }).click();
    await page.getByRole('button', { name: 'Hoog' }).click();
    await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
    await page.getByRole('button', { name: 'Sluiten' }).click();
    await page.locator('canvas').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(1000);
    const backHighSnap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
    const backHighPx = await inspectViewportPixels(page);
    assert(backHighSnap.windowFrames > 0, 'Canvas did not wake after switching quality off -> high');
    assert(backHighPx.meanLuma > 5 && backHighPx.stdLuma > 3, 'Blank canvas after switching quality off -> high');
    report.demandAudit.qualitySwitch = {
      lowFrames: lowSnap.windowFrames,
      lowMaxCalls: lowSnap.windowMaxCalls,
      lowMaxTris: lowSnap.windowMaxTris,
      backHighFrames: backHighSnap.windowFrames,
      textureDeltaAfterCycle: backHighSnap.activeTextures - preQualitySnap.activeTextures,
      bufferDeltaAfterCycle: backHighSnap.activeBuffers - preQualitySnap.activeBuffers,
    };

    assertNoPageErrors(page);

    const tableSpecs = [
      { label: 'round-50-12g', shape: 'round', diameter: 50, length: 140, width: 80 },
      { label: 'round-220-12g', shape: 'round', diameter: 220, length: 140, width: 80 },
      { label: 'rect-50-12g', shape: 'rect', diameter: 120, length: 50, width: 50 },
      { label: 'rect-220-12g', shape: 'rect', diameter: 120, length: 220, width: 160 },
    ];

    for (const spec of tableSpecs) {
      const scenario = makeScenario(12, spec);
      const geomAudit = analyzeGlassLayout(scenario.record.table, scenario.seatList);
      await seedAndEnterGame(page, baseUrl, scenario, 'high');
      await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
      await page.waitForTimeout(800);
      const snap = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
      let shotPath = null;
      if (spec.label === 'rect-220-12g') {
        shotPath = path.join(SCREENSHOT_DIR, 'high-rect-361x720.png');
      } else if (spec.label === 'round-50-12g') {
        shotPath = path.join(SCREENSHOT_DIR, 'high-round-50cm-12g-361x720.png');
      }
      const px = await inspectViewportPixels(page, shotPath);
      assert(px.meanLuma > 5 && px.stdLuma > 3, `Blank canvas on ${spec.label}`);
      if (shotPath) {
        const cap =
          spec.label === 'rect-220-12g'
            ? 'High quality rect 220x160cm table with 12 glasses'
            : 'High quality round 50cm table with 12 glasses';
        report.screenshots.push({ path: shotPath, caption: cap, pixels: px });
      }
      await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
      const throwRes = await waitForRollResolution(page, 20000);
      assert(throwRes !== 'timeout', `3D throw timed out on ${spec.label}`);
      report.tables[spec.label] = {
        glassGeometry: geomAudit,
        gpu: {
          maxCallsPerFrame: snap.windowMaxCalls,
          maxTrisPerFrame: snap.windowMaxTris,
          activeTextures: snap.activeTextures,
        },
        throwOutcome: throwRes,
      };
      if (geomAudit.physicalOverlaps > 0) {
        report.defects.push(
          `S2: ${spec.label} has ${geomAudit.physicalOverlaps} physically overlapping beer glasses (minPairDist=${geomAudit.minPairDist} < 0.86, minCenterClearRadius=${geomAudit.minCenterClearRadius})`,
        );
      }
    }

    const cockedScenario = makeScenario(
      2,
      { label: 'cocked-t7', shape: 'round', diameter: 120, length: 140, width: 80 },
      [{ type: 'cockedThrow', cocked: [false, true] }],
    );
    await seedAndEnterGame(page, baseUrl, cockedScenario, 'high');
    let cockedRecovered = false;
    for (let attempt = 0; attempt < 5 && !cockedRecovered; attempt++) {
      await clickGooiSafe(page);
      const res = await waitForRollResolution(page, 15000);
      assert(res !== 'timeout', 'T7 cockedThrow recovery throw timed out');
      await dismissAnyBigMoment(page);
      if (res === 'settled') {
        const hint = (await page.locator('.hud-bottom .hint.small').textContent()) ?? '';
        assert(!hint.includes('Vasthouden al gebruikt'), `Expected holdUsed=false after T7 cockedThrow, got: ${hint}`);
        cockedRecovered = true;
      } else if (res === 'turnDone') {
        cockedRecovered = true;
      }
    }
    assert(cockedRecovered, 'Failed to recover from T7 cockedThrow in 3D');
    report.recovery.t7Cocked = 'recovered-hold-preserved';

    const splashScenario = makeScenario(
      12,
      { label: 'splash-recovery', shape: 'round', diameter: 100, length: 140, width: 80 },
      [{ type: 'invalidThrow' }],
    );
    await seedAndEnterGame(page, baseUrl, splashScenario, 'high');
    let splashSettled = false;
    for (let attempt = 0; attempt < 5 && !splashSettled; attempt++) {
      await clickGooiSafe(page);
      const res = await waitForRollResolution(page, 20000);
      assert(res !== 'timeout', 'Plons/invalidThrow recovery throw timed out');
      await dismissAnyBigMoment(page);
      if (res === 'settled') {
        for (let sec = 1; sec <= 20; sec++) {
          await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
          await page.waitForTimeout(1000);
          const probe = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
          if (probe.windowFrames === 0) break;
        }
        await page.evaluate(() => window.__HEXXEN_GPU_PROF__.resetWindow());
        await page.waitForTimeout(2000);
        const postSplashIdle = await page.evaluate(() => window.__HEXXEN_GPU_PROF__.snapshot());
        assert(
          postSplashIdle.windowFrames === 0,
          `Expected 0 WebGL frames after splash/invalid recovery settle, got ${postSplashIdle.windowFrames}`,
        );
        splashSettled = true;
      } else if (res === 'turnDone') {
        splashSettled = true;
      }
    }
    assert(splashSettled, 'Failed to recover and settle after invalidThrow/Plons scenario');
    report.recovery.plonsAndInvalid = 'recovered-0fps-idle';

    assertNoPageErrors(page);
    console.log('[physics-3d] REPORT ' + JSON.stringify(report, null, 2));
    console.log('[physics-3d] PASS');
    await context.close();
  } catch (err) {
    console.log('[physics-3d] PARTIAL_REPORT ' + JSON.stringify(report, null, 2));
    throw err;
  } finally {
    await browser.close();
  }
}

withServer(runPhysics3dChaos).catch((err) => {
  console.error(err);
  process.exit(1);
});
