// Drives the real app inside stage.html and records it with the CDP screencast.
// node record.mjs [rec|dry]   — dry saves a screenshot per scene instead of recording.
// APP_URL picks the running app (default http://localhost:3000).
import { chromium } from 'playwright';
import fs from 'node:fs';

const B = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
const MODE = process.argv[2] || 'rec';
const timing = JSON.parse(fs.readFileSync('vo/timing.json', 'utf8'));
const GAP = 0.28, TAIL = 0.45;
const SC = 1.15, BAR = 46;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const marks = [];
const mark = (name, extra = {}) => marks.push({ name, t: Date.now() / 1000, ...extra });
const created = new Proxy([], { set(a, k, v) { a[k] = v; if (k !== 'length') fs.writeFileSync('created.json', JSON.stringify(a)); return true; } });

async function api(method, path, body) {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${JSON.stringify(j)}`);
  return j;
}

// ---- older groups so "Your groups" has something to page through ----
const OLD = [
  ['Macroeconomics Policy Brief', 'ECO2002', 30], ['Mobile App Prototype', 'CSC3302', 26], ['Environmental Impact Report', 'ENV2105', 19],
  ['Data Visualisation Dashboard', 'DSA3003', 15], ['Business Law Case Study', 'LAW2010', 12], ['Engineering Design Portfolio', 'ENG2201', 9],
  ['Psychology Lab Report', 'PSY1001', 6], ['Database Design Project', 'CSC2104', 4],
];
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
const recents = [];
for (const [i, [title, course, due]] of OLD.entries()) {
  const r = await api('POST', '/api/groups', { title, course, creatorName: 'Aisha', teammates: ['Ben', 'Chen'], dueDate: day(due) });
  created.push(r.groupId);
  recents.unshift({ id: r.groupId, title, course, dueDate: day(due), at: Date.now() - (OLD.length - i) * 864e5 });
}

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await page.route(B + '/__stage', (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync('stage.html', 'utf8') }));
await page.goto(B + '/__stage');
await page.evaluate((rec) => {
  localStorage.clear();
  localStorage.setItem('wc:recent', rec);
  localStorage.setItem('wc:theme', 'light');
}, JSON.stringify(recents));
await page.evaluate(() => { S.card('intro', true); S.hideCursor(true); document.getElementById('app').src = '/'; });
const app = () => page.frame({ name: 'app' });
await page.waitForFunction(() => document.getElementById('app').contentDocument?.querySelector('.hero'));
await page.evaluate(() => document.fonts.ready);
await sleep(2000);

// ---- helpers ----
const L = (sel, n = 0) => app().locator(sel).nth(n);
const box = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const waitApp = (sel, timeout = 15000) => app().waitForSelector(sel, { timeout, state: 'attached' });
async function scrollToY(y, ms = 850) {
  await app().evaluate((y) => window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }), y);
  await sleep(ms);
}
async function scrollToEl(loc, topPad = 120, ms) {
  const b = await box(loc);
  const sy = await app().evaluate(() => window.scrollY);
  await scrollToY(sy + b.y - topPad, ms);
}
async function ensureVisible(loc) {
  const b = await box(loc);
  if (b.y >= 84 && b.y + b.h <= 700) return;
  await scrollToEl(loc, 220);
}
async function moveTo(loc, { ms = 600, fx = 0.5, fy = 0.5 } = {}) {
  await ensureVisible(loc);
  const b = await box(loc);
  const x = (b.x + b.w * fx) * SC, y = BAR + (b.y + b.h * fy) * SC;
  await page.evaluate(([x, y, ms]) => S.cursor(x, y, ms), [x, y, ms]);
  await sleep(ms + 60);
  return { x, y };
}
async function tap(loc, opts) {
  const p = await moveTo(loc, opts);
  await page.evaluate(([x, y]) => S.click(x, y), [p.x, p.y]);
  mark('click');
  await sleep(110);
  return p;
}
async function click(loc, opts) { await tap(loc, opts); await loc.evaluate((el) => el.click()); await sleep(260); }
async function type(loc, text, delay = 32) { await loc.focus(); await loc.pressSequentially(text, { delay }); }
const appPath = () => new URL(app().url()).pathname;
const poll = () => app().evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

// ---- recorder with pause (for the AI wait) ----
fs.rmSync('frames', { recursive: true, force: true }); fs.mkdirSync('frames');
const frames = [];
let fi = 0, pausedMs = 0, pauseStart = null;
const cdp = await ctx.newCDPSession(page);
if (MODE === 'rec') {
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const f = `frames/${String(fi++).padStart(6, '0')}.jpg`;
    fs.writeFileSync(f, Buffer.from(data, 'base64'));
    frames.push({ f, t: metadata.timestamp, wall: Date.now() / 1000 });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
}
async function pause() { await page.evaluate(() => S.pause()); pauseStart = Date.now(); mark('pause'); }
async function resume() { await page.evaluate(() => S.resume()); pausedMs += Date.now() - pauseStart; pauseStart = null; mark('resume'); }

let sceneT0 = 0, scenePaused0 = 0;
const sceneTime = () => (Date.now() - sceneT0 - (pausedMs - scenePaused0)) / 1000;
const at = async (t) => { while (sceneTime() < t) await sleep(15); };
async function scene(id, fn) {
  const sc = timing.find((s) => s.id === id);
  const speech = sc.sents.reduce((a, s) => a + s.dur, 0) + GAP * (sc.sents.length - 1);
  sceneT0 = Date.now(); scenePaused0 = pausedMs;
  mark('scene', { id });
  await page.evaluate((s) => S.play(s), { label: sc.label, sents: sc.sents.map(({ text, dur }) => ({ text, dur })), gap: GAP });
  await fn(sc);
  await at(speech + TAIL);
  if (MODE === 'dry') await page.screenshot({ path: `dry_${String(timing.indexOf(sc)).padStart(2, '0')}_${id}.png` });
  console.log(id, 'speech', speech.toFixed(1), 'took', sceneTime().toFixed(1));
}

mark('start');
await sleep(300);

// ================= scenes =================
await scene('intro', async () => {});

await scene('home', async () => {
  await page.evaluate(() => S.card('intro', false));
  await sleep(450);
  await page.evaluate(() => S.hideCursor(false));
  await moveTo(L('.sample-wrap'), { ms: 900, fx: 0.4, fy: 0.45 });
  await at(2.3);
  await moveTo(L('.hero-note'), { ms: 700, fx: 0.3 });
});

await scene('new', async () => {
  await click(L('.hero a[href="/new"]'));
  await waitApp('#newForm');
  await sleep(350);
  await tap(L('#n-title'), { ms: 450, fx: 0.2 }); await type(L('#n-title'), 'Marketing Strategy Report', 18);
  await tap(L('#n-course'), { ms: 380, fx: 0.2 }); await L('#n-course').fill('BUS2003');
  await tap(L('#n-name'), { ms: 380, fx: 0.2 }); await type(L('#n-name'), 'Aisha', 40);
  await tap(L('#n-due'), { ms: 380, fx: 0.3 }); await L('#n-due').fill(day(21));
  await tap(L('#n-team'), { ms: 380, fx: 0.2 }); await type(L('#n-team'), 'Ben, Chen, Dev', 20);
});

await scene('brief', async () => {
  await scrollToEl(L('#n-brief'), 150, 700);
  await moveTo(L('#n-brief'), { ms: 500, fx: 0.4, fy: 0.4 });
  await at(1.8);
  await tap(L('[data-pick-file]'));
  await L('[data-file-input]').setInputFiles('BUS2003_Group_Assignment_Brief.pdf');
  await app().waitForFunction(() => document.querySelector('#n-brief').value.length > 300, null, { timeout: 20000 });
  await sleep(300);
  await moveTo(L('[data-file-pill]'), { ms: 450 });
});

let gid;
await scene('ai', async () => {
  await click(L('#newForm button[type=submit]'));
  await app().waitForFunction(() => /^\/g\//.test(location.pathname) && document.querySelector('.thinking'), null, { timeout: 20000 });
  gid = appPath().split('/')[2]; created.push(gid);
  await moveTo(L('.thinking'), { ms: 500, fx: 0.35 });
  await sleep(900);
  await pause();
  const t = Date.now();
  // The AI occasionally returns an unreadable reply; retry off-camera while the recording is paused.
  for (let tries = 0; ; tries++) {
    const got = await app().waitForFunction(() => document.querySelector('.task-list') ? 'ok' : (!document.querySelector('.thinking') && document.querySelector('[data-action="run-ai"]')) ? 'err' : null, null, { timeout: 150000 }).then((h) => h.jsonValue());
    if (got === 'ok') break;
    console.log('AI attempt failed, retrying');
    if (tries >= 3) throw new Error('AI kept failing');
    await L('[data-action="run-ai"]').evaluate((el) => el.click());
    await sleep(500);
  }
  await sleep(1300);
  const secs = Math.round((Date.now() - t) / 1000);
  await resume();
  await page.evaluate((s) => S.skip(`⏩ ${s} seconds later`), secs);
  await scrollToEl(L('.board'), 110, 900);
  await moveTo(L('.task .pts', 0), { ms: 500 });
  await sleep(500);
  await moveTo(L('.task .pts', 1), { ms: 450 });
});

const state = async () => api('GET', `/api/groups/${gid}`);
await scene('share', async () => {
  await scrollToY(0, 700);
  await click(L('[data-action="share"]'));
});

await scene('fair', async () => {
  await scrollToEl(L('.toolbar'), 110, 700);
  await click(L('.task [data-action="claim"]', 0));
  await at(2.4);
  await click(L('.toolbar [data-action="fair"]'));
  await sleep(500);
  await click(L('#dialog [data-go]'), { ms: 450 });
  await sleep(400);
});

await scene('live', async () => {
  const s = await state();
  const by = (n) => s.members.find((m) => m.name === n);
  const ben = by('Ben'), chen = by('Chen');
  const bt = s.tasks.filter((t) => t.assigneeId === ben.id).sort((a, b) => b.points - a.points)[0];
  const ct = s.tasks.filter((t) => t.assigneeId === chen.id).sort((a, b) => b.points - a.points)[0];
  await click(L('[data-action="filter"][data-filter="all"]'));
  await moveTo(L('.log li', 0), { ms: 600, fx: 0.4 });
  await api('POST', `/api/groups/${gid}/tasks/${bt.id}/evidence`, { actorId: ben.id, kind: 'link', url: 'https://docs.google.com/document/d/bus2003-group-report', note: 'Shared report doc, section 4' });
  await api('PATCH', `/api/groups/${gid}/tasks/${bt.id}`, { actorId: ben.id, status: 'done' });
  await poll();
  await sleep(1100);
  await api('POST', `/api/groups/${gid}/tasks/${ct.id}/evidence`, { actorId: chen.id, kind: 'note', note: 'Finished and checked by Aisha. It is in section 6 of the shared doc.' });
  await api('PATCH', `/api/groups/${gid}/tasks/${ct.id}`, { actorId: chen.id, status: 'done' });
  await poll();
  await sleep(600);
  await moveTo(L('.members .member-row', 1), { ms: 600, fx: 0.5 });
});

await scene('handin', async () => {
  await click(L('[data-action="filter"][data-filter="mine"]'));
  await click(L('.task [data-action="done"]', 0));
  await sleep(300);
  await moveTo(L('#dialog [data-kind="file"]'), { ms: 450 });
  await moveTo(L('#dialog [data-kind="note"]'), { ms: 400 });
  await tap(L('#dialog #ev-url'), { ms: 450, fx: 0.3 });
  await type(L('#dialog #ev-url'), 'https://docs.google.com/document/d/kopi-lane-report', 14);
  await click(L('#dialog button[type=submit]'), { ms: 500 });
  await sleep(500);
});

await scene('fairness', async () => {
  const b = await box(L('.side'));
  const z = 1.3, px = (b.x + b.w / 2) * SC, py = BAR + 400 * SC;
  await page.evaluate(([z, tx, ty]) => S.zoom(z, tx, ty), [z, 736 - z * px, 437 - z * py]);
  await sleep(950);
  await moveTo(L('.member-row .load-bar', 0), { ms: 550 });
  await moveTo(L('.member-row .load-bar', 3), { ms: 550 });
  await at(2.7);
  await moveTo(L('.log li', 0), { ms: 600, fx: 0.3 });
  await at(4.7);
  await page.evaluate(() => S.zoom(1));
});

await scene('receipt', async () => {
  await sleep(300);
  await scrollToY(0, 650);
  await click(L('.head-actions a[href$="/receipt"]'));
  await waitApp('.receipt .r-table');
  await sleep(300);
  await moveTo(L('.r-table tbody tr', 0), { ms: 550, fx: 0.3 });
  await at(2.0);
  await scrollToEl(L('.r-person', 0), 110, 1300);
  await moveTo(L('.r-ev', 0), { ms: 500, fx: 0.3 });
  await at(4.6);
  await moveTo(L('[data-action="print"]'), { ms: 500 });
  await at(5.7);
  await click(L('[data-action="copy-lecturer"]'));
});

await scene('card', async () => {
  await app().waitForSelector('#cardPreview img', { timeout: 10000 });
  await scrollToY(99999, 900);
  const b = await box(L('#cardPreview img'));
  const px = (b.x + b.w / 2) * SC, py = BAR + (b.y + b.h / 2) * SC, z = 1.55;
  await moveTo(L('#cardPreview img'), { ms: 500, fy: 0.3 });
  await page.evaluate(() => S.hideCursor(true));
  await page.evaluate(([z, tx, ty]) => S.zoom(z, tx, ty), [z, 736 - z * px, 437 - z * py]);
  await sleep(2600);
  await page.evaluate(() => S.zoom(1));
  await sleep(700);
  await page.evaluate(() => S.hideCursor(false));
});

await scene('leave', async () => {
  await click(L('.crumbs a'));
  await waitApp('.whoami [data-action="leave"]');
  await click(L('.whoami [data-action="leave"]'));
  await sleep(400);
  await moveTo(L('#dialog .leave-list li', 1), { ms: 500, fx: 0.4 });
  await sleep(1300);
  await moveTo(L('#dialog [data-go]'), { ms: 450 });
  await sleep(800);
  await click(L('#dialog [data-close].btn'), { ms: 400 });
});

await scene('groups', async () => {
  await click(L('.crumbs a'));
  await waitApp('.recent');
  await click(L('.recent .section-head a'));
  await waitApp('.pager');
  await sleep(250);
  await click(L('a[rel=next]'));
  await sleep(300);
  await at(2.6);
  await click(L('#themeToggle'));
  await sleep(500);
});

await scene('sample', async () => {
  await click(L('.brand-label'));
  await waitApp('.hero [data-action="sample"]');
  await click(L('.hero [data-action="sample"]'));
  await waitApp('.sample-guide');
  created.push(appPath().split('/')[2]);
  await sleep(300);
  await moveTo(L('.sample-guide h2'), { ms: 500, fx: 0.3 });
  await moveTo(L('.sample-steps li', 1), { ms: 500, fx: 0.3 });
});

await scene('tutorial', async () => {
  await click(L('#settingsBtn'));
  await sleep(250);
  await click(L('#hideTutorial'), { ms: 450 });
  await sleep(500);
  await click(L('.brand-label'));
  await sleep(600);
  await moveTo(L('.hero h1'), { ms: 600 });
});

await scene('outro', async () => {
  await page.evaluate(() => { S.hideCursor(true); S.card('outro', true); });
});
await sleep(900);
mark('end');

if (MODE === 'rec') await cdp.send('Page.stopScreencast');
await sleep(300);
fs.writeFileSync('rec.json', JSON.stringify({ frames, marks, created, gap: GAP }, null, 1));
fs.writeFileSync('created.json', JSON.stringify(created));
console.log('frames', frames.length, 'created', created.length);
await browser.close();
