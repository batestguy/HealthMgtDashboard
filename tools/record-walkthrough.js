#!/usr/bin/env node
/**
 * Records the Dandali walkthrough (long cut, ~3 min).
 *
 *   python -m http.server 8000            # in the repo root
 *   node tools/record-walkthrough.js      # writes output/walkthrough/raw.webm
 *   (then mux the music with ffmpeg — see WORKFLOW.md)
 *
 * What it does beyond a tab tour:
 *   - a title card and an end card, rendered from the same 1280x720 viewport
 *   - a synthetic cursor + click ripple, because Playwright's video recorder
 *     does not capture the pointer
 *   - a caption strip above the tab bar, naming each action
 *   - real interaction: status filter, chart tooltips, map hover, click-to-zoom,
 *     cluster expansion, facility popup, indicator toggles, PNG export
 *
 * Dev-only tooling. Nothing here ships with the app.
 */
'use strict';

const path = require('path');
const fs = require('fs');

function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core']) {
    try { return require(name); } catch (e) { /* next */ }
  }
  const roots = [
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules'),
    (() => { try { return require('child_process').execSync('npm root -g').toString().trim(); } catch (e) { return ''; } })(),
  ].filter(Boolean);
  for (const root of roots) {
    for (const sub of ['@playwright/mcp/node_modules/playwright-core', 'playwright-core', 'playwright']) {
      try { return require(path.join(root, sub)); } catch (e) { /* next */ }
    }
  }
  throw new Error('playwright not found — set NODE_PATH to a node_modules containing it');
}

const { chromium } = loadPlaywright();

const BASE = process.env.DANDALI_URL || 'http://127.0.0.1:8000/';
const OUT_DIR = path.resolve(__dirname, '..', 'output', 'walkthrough');

/** Playwright page, assigned once the context exists (helpers below use it). */
let page;

let T0 = 0;
const mark = (label) => console.log(label, ((Date.now() - T0) / 1000).toFixed(2) + 's');

/* ------------------------------------------------------------------ cards */

const CARD_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body {
    font-family: "Space Grotesk", system-ui, sans-serif;
    background: #f6f1e4; color: #123729;
    display: flex; align-items: center; justify-content: center;
    overflow: hidden;
  }
  body::before {
    content: ""; position: fixed; top: 0; left: 0; right: 0; height: 10px;
    background: repeating-linear-gradient(90deg,#0a4d36 0 28px,#d9a521 28px 44px);
  }
  body::after {
    content: ""; position: fixed; inset: 0; pointer-events: none; opacity: .5;
    background-image: repeating-linear-gradient(135deg, rgba(10,77,54,.05) 0 2px, transparent 2px 26px);
  }
  .card { position: relative; z-index: 1; max-width: 1000px; padding: 0 64px; }
  .eyebrow {
    font-size: 13px; letter-spacing: .16em; text-transform: uppercase;
    color: #8a6a12; font-weight: 600; margin: 0 0 22px;
  }
  h1 {
    font-family: Fraunces, Georgia, serif; font-weight: 600;
    font-size: 86px; line-height: 1.02; margin: 0 0 20px; letter-spacing: -.02em;
  }
  h1 span { color: #b07d10; }
  p.lede { font-size: 23px; line-height: 1.45; margin: 0 0 30px; max-width: 800px; color: #20493a; }
  p.foot { font-size: 14px; color: #6b7f74; margin: 0; letter-spacing: .01em; }
  .rule { height: 1px; background: #d8d0b8; margin: 26px 0 22px; max-width: 560px; }
  .url { font-family: "IBM Plex Mono", monospace; font-size: 20px; color: #0a4d36; }
  .stats { display: flex; gap: 40px; margin: 30px 0 0; }
  .stats b { display: block; font-family: Fraunces, Georgia, serif; font-size: 40px; font-weight: 600; }
  .stats span { font-size: 13px; letter-spacing: .04em; color: #6b7f74; }
  .reveal { opacity: 0; transform: translateY(14px); animation: rise .9s cubic-bezier(.22,.61,.36,1) forwards; }
  .d1 { animation-delay: .25s } .d2 { animation-delay: .6s } .d3 { animation-delay: 1s } .d4 { animation-delay: 1.4s }
  @keyframes rise { to { opacity: 1; transform: none; } }
`;

function cardHtml(kind) {
  const head = `<!doctype html><html><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Space+Grotesk:wght@400;500;600&family=IBM+Plex+Mono:wght@400&display=swap" rel="stylesheet">
<style>${CARD_CSS}</style></head><body>`;

  if (kind === 'intro') {
    return head + `<div class="card">
  <p class="eyebrow reveal d1">Walkthrough — recorded live in Chrome</p>
  <h1 class="reveal d1">Dandali<span>.</span></h1>
  <p class="lede reveal d2">A Nigeria health and project-management dashboard:
    51,022 real facilities from a live government feed, Excel files turned into
    charts, and a plain-English query box — with no frameworks and no build step.</p>
  <div class="stats reveal d3">
    <div><b>51,022</b><span>FACILITIES, LIVE</span></div>
    <div><b>5</b><span>SECTIONS</span></div>
    <div><b>0</b><span>FRAMEWORKS</span></div>
  </div>
  <div class="rule reveal d4"></div>
  <p class="foot reveal d4">Every click below is a real interaction · Music: “Drives Me Crazy (Instrumental)”, Styl-Plus</p>
</div></body></html>`;
  }

  return head + `<div class="card">
  <p class="eyebrow reveal d1">Try it</p>
  <h1 class="reveal d1">It runs in the browser<span>.</span></h1>
  <p class="lede reveal d2">One folder of hand-written files, served as-is by GitHub Pages.
    No install, no build, no server-side code.</p>
  <p class="url reveal d3">batestguy.github.io/HealthMgtDashboard</p>
  <p class="foot reveal d4" style="margin-top:26px">Built by batestguy · GRID3 data CC BY 4.0 · OpenStreetMap tiles</p>
</div></body></html>`;
}

/* --------------------------------------------------------------- overlays */

const OVERLAY_CSS = `
#demo-caption {
  position: fixed; left: 50%; bottom: 78px; transform: translateX(-50%) translateY(6px);
  z-index: 99998; max-width: min(88vw, 780px); padding: 11px 20px 12px;
  background: rgba(9,40,30,.93); color: #f4efe2; border: 1px solid rgba(217,165,33,.45);
  border-radius: 999px; box-shadow: 0 10px 34px rgba(0,0,0,.26);
  font: 500 15px/1.35 "Space Grotesk", system-ui, sans-serif; letter-spacing: .005em;
  text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  opacity: 0; transition: opacity .3s ease, transform .3s ease; pointer-events: none;
}
#demo-caption.on { opacity: 1; transform: translateX(-50%) translateY(0); }
#demo-cursor {
  position: fixed; left: 0; top: 0; z-index: 99999; width: 24px; height: 24px;
  pointer-events: none; filter: drop-shadow(0 2px 4px rgba(0,0,0,.35));
  transition: transform .42s cubic-bezier(.22,.61,.36,1);
  transform: translate3d(-80px,-80px,0);
}
.demo-ripple {
  position: fixed; z-index: 99997; width: 16px; height: 16px; margin: -8px 0 0 -8px;
  border: 2px solid rgba(10,77,54,.75); border-radius: 50%; pointer-events: none;
  animation: demo-rip .62s ease-out forwards;
}
@keyframes demo-rip {
  from { transform: scale(.4); opacity: .95; }
  to   { transform: scale(3.4); opacity: 0; }
}
`;

async function installOverlays(page) {
  await page.evaluate((css) => {
    if (document.getElementById('demo-cursor')) return;
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);

    const cur = document.createElement('div');
    cur.id = 'demo-cursor';
    cur.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24">' +
      '<path d="M4.5 2.2 L19.6 11.8 L12.7 13.3 L16.9 20.7 L14.2 22.2 L10 14.8 L4.5 19.4 Z" ' +
      'fill="#ffffff" stroke="#0a2f22" stroke-width="1.5" stroke-linejoin="round"/></svg>';

    const cap = document.createElement('div');
    cap.id = 'demo-caption';

    document.body.appendChild(cur);
    document.body.appendChild(cap);

    window.__demoCursor = (x, y) => { cur.style.transform = 'translate3d(' + (x - 3) + 'px,' + (y - 2) + 'px,0)'; };
    window.__demoRipple = (x, y) => {
      const r = document.createElement('div');
      r.className = 'demo-ripple';
      r.style.left = x + 'px';
      r.style.top = y + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 800);
    };
    window.__demoCap = (text) => {
      if (!text) { cap.classList.remove('on'); return; }
      cap.textContent = text;
      cap.classList.add('on');
    };
  }, OVERLAY_CSS);
}

/* ---------------------------------------------------------------- helpers */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function moveTo(x, y, pause = 420) {
  await page.evaluate(([x, y]) => window.__demoCursor(x, y), [x, y]);
  await page.mouse.move(x, y);
  await sleep(pause);
}

async function clickAt(x, y, pause = 800) {
  await moveTo(x, y, 380);
  await page.evaluate(([x, y]) => window.__demoRipple(x, y), [x, y]);
  await page.mouse.down();
  await sleep(80);
  await page.mouse.up();
  await sleep(pause);
}

async function boxOf(sel) {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error('no bounding box for ' + sel);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function clickSel(sel, pause) {
  const c = await boxOf(sel);
  await clickAt(c.x, c.y, pause);
}

async function hoverSel(sel, pause = 1200) {
  const c = await boxOf(sel);
  await moveTo(c.x, c.y, 320);
  await page.mouse.move(c.x + 1, c.y + 1);
  await page.mouse.move(c.x, c.y);
  await sleep(pause);
}

async function caption(text) {
  await page.evaluate((t) => window.__demoCap(t), text);
}

async function scrollTo(y, ms = 900) {
  const from = await page.evaluate(() => window.scrollY);
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    const v = Math.round(from + ((y - from) * i) / steps);
    await page.evaluate((v) => window.scrollTo(0, v), v);
    await page.mouse.move(640, 500);
    await sleep(ms / steps);
  }
}

/** Bring an element into view and let layout settle. */
async function focus(sel, block = 'center') {
  await page.locator(sel).first().evaluate((el, block) => el.scrollIntoView({ block, behavior: 'instant' }), block);
  await sleep(650);
}

/** A box inside the map, clear of the caption strip and the tab bar. */
async function pickInMap(sel) {
  const map = await page.locator('#health-map').boundingBox();
  const all = await page.locator(sel).all();
  for (const el of all) {
    const b = await el.boundingBox().catch(() => null);
    if (!b) continue;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (cx < map.x + 30 || cx > map.x + map.width - 30) continue;
    if (cy < map.y + 40 || cy > map.y + map.height - 70) continue;
    return { x: cx, y: cy };
  }
  return null;
}

const tab = (name) => clickSel('[data-tab="' + name + '"]', 1000);

/** Approach a chart point from nearby, then settle on it — mirrors a real pointer
 *  and reliably triggers Chart.js 'nearest' + intersect tooltips. */
async function hoverPoint(p, pause = 2200) {
  if (!p) return;
  await moveTo(p.x - 26, p.y - 18, 160);
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 2, p.y + 1);
  await page.mouse.move(p.x, p.y);
  await sleep(pause);
}

/** Chart.js point in page coordinates, for tooltips. */
async function chartPoint(id, index = 0) {
  return page.evaluate(([id, index]) => {
    const c = window.PMCharts && PMCharts.get(id);
    if (!c) return null;
    const meta = c.getDatasetMeta(0).data[index];
    if (!meta) return null;
    const p = meta.getCenterPoint ? meta.getCenterPoint() : meta.tooltipPosition();
    const r = c.canvas.getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  }, [id, index]);
}

/** Center of a tooltip-bound state circle on the Leaflet map. */
async function stateCircle(name) {
  return page.evaluate((name) => {
    const m = window.PMMap && PMMap.getMap();
    if (!m) return null;
    let hit = null;
    m.eachLayer((l) => {
      if (hit) return;
      const tip = l.getTooltip && l.getTooltip();
      if (!tip) return;
      const html = String(tip.getContent());
      if (html.indexOf('>' + name + '<') === -1) return;
      const pt = m.latLngToContainerPoint(l.getLatLng());
      const r = m.getContainer().getBoundingClientRect();
      hit = { x: r.left + pt.x, y: r.top + pt.y };
    });
    return hit;
  }, name);
}

/* ------------------------------------------------------------------- main */

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const titlePath = path.join(OUT_DIR, 'title.html');
  const endPath = path.join(OUT_DIR, 'end.html');
  fs.writeFileSync(titlePath, cardHtml('intro'));
  fs.writeFileSync(endPath, cardHtml('end'));

  const browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    recordVideo: { dir: OUT_DIR, size: { width: 1280, height: 720 } },
  });

  T0 = Date.now();
  page = await context.newPage();

  // ---------- title card ----------
  await page.goto('file:///' + titlePath.replace(/\\/g, '/'), { waitUntil: 'networkidle' });
  await sleep(8200);

  // ---------- the app ----------
  await page.goto(BASE + '#showcase', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !!window.PMApp, null, { timeout: 30000 });
  await installOverlays(page);

  // 1. This Project
  await caption('This Project — the pitch, an evidence-based radar, skill cards');
  await sleep(4200);
  await scrollTo(520);
  await sleep(2600);
  await scrollTo(0);
  await sleep(1200);

  // 2. Projects
  mark('projects');
  await tab('projects');
  await caption('Projects — an Excel workbook becomes KPIs, cards and six charts');
  await clickSel('#btn-load-sample', 1400);
  await sleep(3600);

  await focus('#health-bar');
  await caption('Portfolio health — 2 on track, 2 at risk, 1 on hold, 1 completed');
  await hoverSel('#health-legend', 700);
  await sleep(2400);

  await focus('#status-chips');
  await caption('Filter to At Risk');
  await clickSel('#status-chips .chip[data-status="At Risk"]', 1400);
  await caption('Two projects left — every KPI and chart recomputed');
  await sleep(2800);

  await focus('#project-list', 'start');
  await hoverSel('#project-list > *', 600);
  await sleep(2200);

  await focus('#status-chips');
  await clickSel('#status-chips .chip[data-status="all"]', 1100);

  await focus('#chart-progress');
  await caption('Hover any bar for the exact completion figure');
  await hoverPoint(await chartPoint('chart-progress', 2), 2400);

  await focus('#chart-finance');
  await caption('Spend vs plan, month by month');
  await hoverPoint(await chartPoint('chart-finance', 6), 2200);

  await focus('#task-tracker', 'start');
  await caption('Task tracker — every task from the workbook, filtered and dated');
  await sleep(2400);
  await scrollTo(0);
  await sleep(800);

  // 3. Health
  mark('health');
  await tab('health');
  await caption('Health — 51,022 facilities streamed live from GRID3');
  await page.waitForFunction(
    () => (document.querySelector('#kpi-facilities') || {}).textContent.trim() !== '–',
    null, { timeout: 60000 }
  );
  mark('health-ready');
  await sleep(2800);

  await focus('#health-map');
  const kano = await stateCircle('Kano');
  if (!kano) throw new Error('Kano circle not found');
  if (kano.y < 140 || kano.y > 600) throw new Error('Kano circle off-screen: ' + JSON.stringify(kano));
  await moveTo(kano.x, kano.y, 900);
  await caption('Hover a state for its live facility count');
  await sleep(2400);
  await caption('Click Kano — the map zooms to 9 and fetches its facilities');
  await clickAt(kano.x, kano.y, 1800);
  await page.waitForFunction(() => window.PMMap.getMap().getZoom() >= 8, null, { timeout: 20000 });
  mark('zoomed');
  await page.waitForSelector('.marker-cluster', { timeout: 40000 });
  await sleep(2600);
  await caption('Zoomed in — individual facilities arrive as clusters');
  await sleep(2200);

  const cluster = await pickInMap('.marker-cluster');
  if (cluster) {
    await caption('Click a cluster to break it apart');
    await clickAt(cluster.x, cluster.y, 2000);
    await sleep(1400);
  }

  const marker = await pickInMap('.leaflet-marker-icon');
  if (marker) {
    await caption('A facility: its name, level and ownership');
    await clickAt(marker.x, marker.y, 2600);
  }

  await focus('#chart-facility-types');
  await caption('Facility levels — the aggregate over all 51,022, not a sample');
  await hoverPoint(await chartPoint('chart-facility-types', 0), 2400);

  await focus('#chart-indicator-trends');
  await caption('Indicator trends over time — and every point is a live value');
  await hoverPoint(await chartPoint('chart-indicator-trends', 3), 2400);

  await scrollTo(0);
  await sleep(800);

  // 4. Ask
  mark('ask');
  await tab('ask');
  await caption('Ask — plain English in, real numbers out');
  await clickSel('#nlq-input', 400);
  await page.type('#nlq-input', 'show top 3 tasks in lagos', { delay: 52 });
  await sleep(500);
  await page.keyboard.press('Enter');
  await sleep(4200);
  await caption('Three real tasks, ranked, with due dates — and a deep link');
  await sleep(2000);
  await clickSel('.nlq-open', 2600);

  await tab('ask');
  await caption('A second question, this time about the live health feed');
  await clickSel('#nlq-input', 300);
  await page.keyboard.press('Control+A');
  await page.type('#nlq-input', 'how many facilities are in Kano', { delay: 45 });
  await sleep(400);
  await page.keyboard.press('Enter');
  await sleep(4400);
  await caption('The same engine answers from the live facility feed');
  await sleep(2400);

  // 5. Export
  mark('export');
  await tab('export');
  await sleep(900);
  await caption('Export — a themed PNG, a multi-section PDF, and a share link');
  await clickSel('#btn-export-png', 3400);
  await caption('The PNG is themed to whatever you were looking at');
  await sleep(2600);
  await caption('');

  // 6. Dark theme
  mark('dark');
  await tab('health');
  await caption('Same app, same data — dark theme');
  await sleep(1000);
  await focus('#health-map');
  await clickSel('#theme-toggle', 2000);
  await caption('One toggle, and every chart is restyled from CSS tokens');
  await sleep(2200);
  await focus('#chart-facility-types');
  await sleep(2600);

  // ---------- end card ----------
  mark('end');
  await page.goto('file:///' + endPath.replace(/\\/g, '/'), { waitUntil: 'networkidle' });
  await sleep(5200);

  mark('stop');
  const video = page.video();
  await context.close();
  await browser.close();

  const src = await video.path();
  const dest = path.join(OUT_DIR, 'raw.webm');
  fs.copyFileSync(src, dest);
  console.log('recorded:', dest);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
