// Who's Carrying? — client
// One page, three views: home (/), group board (/g/:id) and receipt (/g/:id/receipt, /r/:receiptId).

/* ==========================================================================
   Constants
   ========================================================================== */

// Paul Tol's colour-blind-safe "light" scheme first, then softer extras. Colour is never the
// only signal: every member also gets a distinct shape and their name is always written out.
const HIGHLIGHTERS = [
  { name: 'Sky', hex: '#77AADD' }, { name: 'Tangerine', hex: '#EE8866' }, { name: 'Mint', hex: '#44BB99' },
  { name: 'Bubblegum', hex: '#FFAABB' }, { name: 'Lemon', hex: '#EEDD88' }, { name: 'Ice', hex: '#99DDFF' },
  { name: 'Pear', hex: '#BBCC33' }, { name: 'Lavender', hex: '#C9A7EB' }, { name: 'Olive', hex: '#AAAA00' },
  { name: 'Pencil', hex: '#C8C8C8' }, { name: 'Toffee', hex: '#D8B48A' }, { name: 'Sage', hex: '#8FB8B0' },
];
// 24×24 paths, shared by the inline SVG glyphs and the canvas summary card.
const SHAPES = [
  'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16Z',
  'M12 3.5 21 19.5H3Z',
  'M5 5h14v14H5Z',
  'M12 2.5 21.5 12 12 21.5 2.5 12Z',
  'M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  'M12 20.5S3 15 3 9a4.5 4.5 0 0 1 9-1.2A4.5 4.5 0 0 1 21 9c0 6-9 11.5-9 11.5Z',
  'M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5Z',
  'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Zm0 4.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9Z',
  'M5.6 3.5 12 9.9l6.4-6.4 2.1 2.1-6.4 6.4 6.4 6.4-2.1 2.1-6.4-6.4-6.4 6.4-2.1-2.1 6.4-6.4-6.4-6.4Z',
  'M15.5 3A9 9 0 1 0 21 15.5 7 7 0 0 1 15.5 3Z',
  'M13.5 2 5 13.5h6L10 22l9-12h-6.2Z',
];
const POINTS = [1, 2, 3, 5, 8];
const POINT_HINT = { 1: 'under an hour', 2: 'a couple of hours', 3: 'about half a day', 5: 'about a full day', 8: 'several days' };
const PHASES = ['Planning', 'Research', 'Data', 'Writing', 'Build', 'Design', 'Presentation', 'Editing', 'Admin'];
const MAX_MEMBERS = 12;
const MAX_FILE = 35 * 1024 * 1024;
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
const MAMMOTH = 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js';

/* ==========================================================================
   Small utilities
   ========================================================================== */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const main = $('#main');
const dialog = $('#dialog');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pts = (n) => `${n} pt${n === 1 ? '' : 's'}`;

// JSON values in localStorage; theme + tutorial flags are raw strings so the <head> script can read them.
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
  raw(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } },
};

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error("Couldn't reach the server. Check your connection and try again."), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Something went wrong (${res.status}).`), { status: res.status });
  return data;
}

let toastTimer;
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, kind === 'error' ? 6500 : 3800);
}

async function withBusy(btn, fn) {
  if (btn) { btn.classList.add('is-busy'); btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  try { return await fn(); } finally {
    if (btn?.isConnected) { btn.classList.remove('is-busy'); btn.disabled = false; btn.removeAttribute('aria-busy'); }
  }
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if ($(`script[src="${src}"]`)) return resolve();
    const s = Object.assign(document.createElement('script'), { src, async: true });
    s.onload = resolve; s.onerror = () => reject(new Error('Could not load the file reader. Check your connection.'));
    document.head.append(s);
  });
}

/* ---------- dates ---------- */

const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDayYear = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const fmtStamp = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtFull = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const parseDay = (d) => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day); };
function dueInfo(due) {
  if (!due) return null;
  const d = parseDay(due);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((d - today) / 86400000);
  const when = fmtDay.format(d);
  const text = days < 0 ? `Was due ${plural(-days, 'day')} ago (${when})`
    : days === 0 ? `Due today (${when})`
    : days === 1 ? `Due tomorrow (${when})`
    : `Due in ${days} days · ${when}`;
  return { text, soon: days <= 3, days };
}
function logTime(ms) {
  const d = new Date(ms);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? fmtTime.format(d) : fmtStamp.format(d);
}

/* ==========================================================================
   Members: highlighters, glyphs and name labels
   ========================================================================== */

const hl = (color) => HIGHLIGHTERS[color % HIGHLIGHTERS.length];
const glyph = (color) =>
  `<span class="glyph" style="--hl:${hl(color).hex}" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="${SHAPES[color % SHAPES.length]}"/></svg></span>`;

function nameLabel(m, { you = false, lg = false, tag = 'span', attrs = '' } = {}) {
  if (!m) return '<span class="name-label"><span class="nm">Someone</span></span>';
  const tag2 = you ? 'you' : m.leftAt ? 'left' : '';
  return `<${tag} class="name-label${lg ? ' is-lg' : ''}" style="--hl:${hl(m.color).hex}" ${attrs}>${glyph(m.color)}<span class="nm">${esc(m.name)}</span>${tag2 ? `<span class="you">${tag2}</span>` : ''}</${tag}>`;
}

/* ==========================================================================
   Stats shared by the board, receipt and card
   ========================================================================== */

function computeStats(data) {
  const { members, tasks } = data;
  const total = sum(tasks, (t) => t.points);
  const done = sum(tasks.filter((t) => t.status === 'done'), (t) => t.points);
  // People who left keep a row for the work they finished; fair share is only split among current members.
  const everyone = [...members, ...(data.formerMembers ?? [])];
  const per = new Map(everyone.map((m) => [m.id, { m, done: 0, claimed: 0, tasksDone: 0, tasksOpen: 0, evidence: 0, missing: 0 }]));
  for (const t of tasks) {
    const p = t.assigneeId && per.get(t.assigneeId);
    if (!p) continue;
    if (t.status === 'done') {
      p.done += t.points; p.tasksDone++;
      if (t.evidence.length) p.evidence += t.evidence.length; else p.missing++;
    } else { p.claimed += t.points; p.tasksOpen++; }
  }
  const fair = members.length ? total / members.length : 0;
  const rows = [...per.values()].map((p) => ({
    ...p,
    assigned: p.done + p.claimed,
    share: done ? p.done / done : 0,
  }));
  const unclaimed = tasks.filter((t) => t.status === 'open' && !t.assigneeId);
  return {
    total, done, fair, rows, unclaimed,
    tasksDone: tasks.filter((t) => t.status === 'done').length,
    tasksTotal: tasks.length,
    unclaimedPts: sum(unclaimed, (t) => t.points),
  };
}

function verdict(row, fair) {
  if (!fair) return { text: '', cls: '' };
  if (!row.assigned) return { text: 'Nothing claimed yet', cls: '' };
  const r = row.assigned / fair;
  if (r >= 1.25) return { text: 'Carrying', cls: 'over' };
  if (r >= 0.75) return { text: 'Fair share', cls: 'ok' };
  return { text: 'Light load', cls: '' };
}

const receiptNo = (g) => `WC-${g.receiptId.slice(0, 4).toUpperCase()}-${String(g.rev).padStart(4, '0')}`;

/* ==========================================================================
   Theme + settings
   ========================================================================== */

const root = document.documentElement;
const themeBtn = $('#themeToggle');
function syncThemeButton() {
  const dark = root.dataset.theme === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  themeBtn.setAttribute('aria-label', label);
  themeBtn.title = label;
}
themeBtn.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  store.raw('wc:theme', root.dataset.theme);
  syncThemeButton();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (store.raw('wc:theme')) return; // the user picked one explicitly
  root.dataset.theme = e.matches ? 'dark' : 'light';
  syncThemeButton();
});
syncThemeButton();

const settingsBtn = $('#settingsBtn');
const settingsMenu = $('#settingsMenu');
const hideTutorial = $('#hideTutorial');
hideTutorial.checked = 'hideTutorial' in root.dataset;
function setMenu(open) {
  settingsMenu.hidden = !open;
  settingsBtn.setAttribute('aria-expanded', String(open));
}
settingsBtn.addEventListener('click', () => setMenu(settingsMenu.hidden));
document.addEventListener('click', (e) => {
  if (!settingsMenu.hidden && !e.target.closest('.settings')) setMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !settingsMenu.hidden) { setMenu(false); settingsBtn.focus(); }
});
hideTutorial.addEventListener('change', () => {
  if (hideTutorial.checked) { root.dataset.hideTutorial = ''; store.raw('wc:hideTutorial', '1'); }
  else { delete root.dataset.hideTutorial; store.raw('wc:hideTutorial', null); }
  toast(hideTutorial.checked ? 'Tutorial hidden on the home page.' : 'Tutorial is back on the home page.');
});

/* ==========================================================================
   Dialog
   ========================================================================== */

let dialogReturn = null;
function openDialog(html, onMount) {
  const active = document.activeElement;
  dialogReturn = { el: active, key: active?.dataset?.key };
  dialog.innerHTML = `<div class="sheet-inner">${html}</div>`;
  if (!dialog.open) dialog.showModal();
  onMount?.(dialog);
  const first = $('[autofocus]', dialog) || $('input:not([type=hidden]):not(.sr-only), textarea, select', dialog);
  (first || $('.sheet-close', dialog))?.focus();
}
function closeDialog() { if (dialog.open) dialog.close(); }
dialog.addEventListener('close', () => {
  dialog.innerHTML = '';
  const back = dialogReturn?.el?.isConnected ? dialogReturn.el : dialogReturn?.key && $(`[data-key="${CSS.escape(dialogReturn.key)}"]`);
  back?.focus?.();
  dialogReturn = null;
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog || e.target.closest('[data-close]')) closeDialog();
});
const sheetHead = (title, sub = '') => `
  <div class="sheet-head">
    <div><h2 id="dialogTitle">${title}</h2>${sub ? `<p class="muted" style="margin:.35rem 0 0">${sub}</p>` : ''}</div>
    <button type="button" class="btn-ghost sheet-close" data-close aria-label="Close">${icon('x')}</button>
  </div>`;
const formError = () => '<p class="form-error" role="alert" hidden></p>';
function showFormError(form, msg) {
  const el = $('.form-error', form);
  if (!el) return toast(msg, 'error');
  el.textContent = msg; el.hidden = !msg;
}

/* ==========================================================================
   Files: reading briefs and uploading evidence
   ========================================================================== */

async function extractText(file) {
  const name = file.name.toLowerCase();
  if (/\.(txt|md|markdown|csv)$/.test(name) || file.type.startsWith('text/')) return file.text();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    const pdfjs = await import(PDFJS);
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      pages.push(content.items.map((it) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+\n/g, '\n'));
    }
    return pages.join('\n\n');
  }
  if (name.endsWith('.docx')) {
    await loadScript(MAMMOTH);
    const r = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return r.value;
  }
  throw new Error('We can read PDF, Word (.docx) and text files. For anything else, copy and paste the brief.');
}

async function uploadFile(file) {
  if (file.size > MAX_FILE) throw new Error(`${file.name} is ${(file.size / 1048576).toFixed(1)} MB — the limit is 35 MB. Share a link to it instead.`);
  if (!file.size) throw new Error(`${file.name} is empty.`);
  const start = await api('POST', '/api/uploads', { filename: file.name, contentType: file.type || 'application/octet-stream', sizeBytes: file.size });
  let put;
  try { put = await fetch(start.uploadUrl, { method: 'PUT', headers: start.headers, body: file }); } catch { put = null; }
  if (!put?.ok) throw new Error('The upload failed part-way. Please try again.');
  return api('POST', `/api/uploads/${encodeURIComponent(start.fileId)}/complete`);
}

function briefField(prefix, value = '') {
  return `
  <div class="field">
    <label for="${prefix}-brief">Assignment brief</label>
    <p class="hint" id="${prefix}-brief-hint">Paste the instructions, deliverables and marking rubric — more detail means a fairer split.</p>
    <textarea id="${prefix}-brief" name="brief" rows="9" aria-describedby="${prefix}-brief-hint" placeholder="e.g. In groups of 4, write a 3,000-word report on…">${esc(value)}</textarea>
    <div class="dropzone" data-dropzone>
      <button type="button" class="btn btn-sm" data-pick-file>${icon('upload')}Upload brief</button>
      <input type="file" class="sr-only" tabindex="-1" aria-hidden="true" data-file-input accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown">
      <p class="tiny muted" data-drop-hint>or drop a PDF, Word (.docx) or text file here — we'll pull the text out.</p>
      <span class="file-pill" data-file-pill hidden>${icon('file')}<span data-file-name></span><button type="button" data-file-clear aria-label="Remove attached brief file">${icon('x')}</button></span>
    </div>
  </div>`;
}

/** Wires up a briefField(): file picking, drag & drop, text extraction and background upload.
 *  Pass the previous state object back in to survive a re-render. */
function wireBrief(scope, st = { file: null, pending: null }) {
  const ta = $('textarea[name=brief]', scope);
  const input = $('[data-file-input]', scope);
  const zone = $('[data-dropzone]', scope);
  const pill = $('[data-file-pill]', scope);
  const hint = $('[data-drop-hint]', scope);
  const setPill = (text) => { pill.hidden = !text; hint.hidden = !!text; $('[data-file-name]', pill).textContent = text || ''; };

  async function take(file) {
    if (!file) return;
    setPill(`Reading ${file.name}…`);
    let text;
    try { text = (await extractText(file)).trim(); } catch (e) {
      setPill(''); toast(e.message || "Couldn't read that file. Paste the brief instead.", 'error'); return;
    }
    if (text.length < 40) {
      setPill(''); toast("We couldn't find text in that file (it may be a scan). Paste the brief instead.", 'error'); return;
    }
    ta.value = text.slice(0, 40000);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    setPill(file.name);
    toast(`Pulled the text out of ${file.name}.`);
    // Keep the original on file too, so the group can open it later. Failure here is non-fatal.
    st.file = null;
    st.pending = uploadFile(file)
      .then((r) => { st.file = { fileId: r.fileId, name: r.name }; })
      .catch((e) => { toast(`Kept the text, but couldn't store the original file: ${e.message}`, 'error'); })
      .finally(() => { st.pending = null; });
  }

  $('[data-pick-file]', scope).addEventListener('click', () => input.click());
  input.addEventListener('change', () => { take(input.files[0]); input.value = ''; });
  $('[data-file-clear]', scope).addEventListener('click', () => { st.file = null; setPill(''); $('[data-pick-file]', scope).focus(); });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('is-over'); take(e.dataTransfer.files[0]); });
  // Dropping onto the textarea itself should behave the same.
  ta.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) { e.preventDefault(); take(e.dataTransfer.files[0]); } });
  if (st.file) setPill(st.file.name);
  return st;
}

/* ==========================================================================
   Router
   ========================================================================== */

let viewToken = 0;
let cleanup = null;

function route() {
  cleanup?.(); cleanup = null;
  closeDialog();
  const p = location.pathname.replace(/\/+$/, '') || '/';
  let m;
  if ((m = p.match(/^\/g\/([a-z0-9]+)\/receipt$/))) return showReceipt({ gid: m[1] });
  if ((m = p.match(/^\/g\/([a-z0-9]+)$/))) return showGroup(m[1]);
  if ((m = p.match(/^\/r\/([a-z0-9]+)$/))) return showReceipt({ rid: m[1] });
  if (p === '/new') return showNew();
  if (p === '/groups') return showMyGroups();
  return showHome();
}
function navigate(path) {
  history.pushState({}, '', path);
  route();
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(a.getAttribute('href'));
});
window.addEventListener('popstate', route);

function resetHandlers() { main.onclick = null; main.onsubmit = null; main.oninput = null; }

/* ==========================================================================
   Home
   ========================================================================== */

const MAX_RECENT = 60;
const GROUPS_PER_PAGE = 6;

function recentItem(r) {
  const due = dueInfo(r.dueDate);
  return `<li><a class="paper" href="/g/${esc(r.id)}" data-link>
    <span><span class="recent-title">${esc(r.title)}</span>${r.sample ? ' <span class="sample-pill">Sample</span>' : ''}<br><span class="recent-meta">${esc(r.course || 'No course code')}${due ? ` · ${esc(due.text)}` : ''}</span></span>
    ${icon('back', 'flip')}</a></li>`;
}

function forgetRecent(gid) {
  store.set('wc:recent', store.get('wc:recent', []).filter((r) => r.id !== gid));
}

function rememberRecent(g) {
  if (!g?.id) return;
  // Only the latest sample is kept, so trying the demo a few times doesn't bury real groups.
  const list = store.get('wc:recent', []).filter((r) => r.id !== g.id && !(g.isSample && r.sample));
  list.unshift({ id: g.id, title: g.title, course: g.course, dueDate: g.dueDate, sample: g.isSample || undefined, at: Date.now() });
  store.set('wc:recent', list.slice(0, MAX_RECENT));
}

function sampleReceipt() {
  const people = [
    { name: 'Aisha', color: 0, pts: 14, tasks: 4 }, { name: 'Ben', color: 1, pts: 11, tasks: 3 },
    { name: 'Chen', color: 2, pts: 10, tasks: 4 }, { name: 'Dev', color: 3, pts: 5, tasks: 2 },
  ];
  const total = sum(people, (p) => p.pts);
  return `
  <div class="receipt mini" role="img" aria-label="Sample receipt: Aisha 14 points (35%), Ben 11 (28%), Chen 10 (25%), Dev 5 (12%).">
    <div class="r-center" aria-hidden="true">
      <div class="r-brand">Who's Carrying?</div>
      <div class="r-heading" style="margin:.2rem 0 0">Contribution receipt</div>
      <div class="r-title">BUS2003 · Marketing Strategy Report</div>
    </div>
    <hr class="r-sep">
    <table class="r-table" aria-hidden="true">
      <thead><tr><th>Member</th><th class="num">Pts</th><th class="num">Share</th></tr></thead>
      <tbody>${people.map((p) => `
        <tr><td>${nameLabel(p)}<span class="share-bar" style="--hl:${hl(p.color).hex};width:${Math.round((p.pts / 14) * 100)}%"></span></td>
        <td class="num">${p.pts}</td><td class="num">${Math.round((p.pts / total) * 100)}%</td></tr>`).join('')}
      </tbody>
      <tfoot><tr><td>Total · 13 tasks</td><td class="num">${total}</td><td class="num">100%</td></tr></tfoot>
    </table>
    <div class="r-barcode" aria-hidden="true"></div>
    <div class="r-center r-foot" aria-hidden="true">WC-7F3K-0042 · every claim timestamped</div>
  </div>`;
}

async function startSample(btn) {
  await withBusy(btn, async () => {
    try {
      const r = await api('POST', '/api/sample');
      store.set(`wc:me:${r.groupId}`, r.memberId);
      navigate(`/g/${r.groupId}`);
    } catch (err) { toast(err.message, 'error'); }
  });
}

function showHome() {
  viewToken++;
  resetHandlers();
  document.title = "Who's Carrying? — split group assignments fairly";
  const recents = store.get('wc:recent', []);
  const step = (n, title, text) => `
    <article class="paper step"><h3><span class="step-num" aria-hidden="true">${n}</span><span><span class="sr-only">Step ${n}: </span>${title}</span></h3><p>${text}</p></article>`;

  main.innerHTML = `
  <section class="hero" aria-labelledby="heroTitle">
    <div>
      <h1 id="heroTitle">Who's <span class="hl">Carrying?</span></h1>
      <p class="lede">Drop in your group assignment brief. AI splits it into tasks with effort points, everyone claims their share from one link, and you get a receipt of who actually did what.</p>
      <div class="btn-row">
        <a href="/new" class="btn btn-primary btn-lg" data-link>${icon('sparkle')}Start a group</a>
        <button type="button" class="btn btn-lg tutorial" data-action="sample">Try a sample assignment</button>
      </div>
      <p class="hero-note">${icon('check')}No sign-up. One link for the whole group.</p>
    </div>
    <div class="sample-wrap tutorial">
      <span class="sample-tag" aria-hidden="true">Sample</span>
      ${sampleReceipt()}
    </div>
  </section>

  ${recents.length ? `
  <section class="recent" aria-labelledby="recentTitle">
    <div class="section-head">
      <h2 class="section-title" id="recentTitle">${icon('history')}Your groups</h2>
      ${recents.length > 1 ? `<a class="btn btn-sm" href="/groups" data-link>See all ${recents.length}</a>` : ''}
    </div>
    <ul class="recent-list">${recentItem(recents[0])}</ul>
  </section>` : ''}

  <section class="steps tutorial" aria-label="How it works">
    ${step(1, 'Drop in the brief', 'Paste it or upload the PDF or Word file. AI breaks it into tasks worth 1–8 effort points.')}
    ${step(2, 'Share &amp; claim', 'Send one link to the group chat. Everyone claims tasks — or hit Fair split to balance the points.')}
    ${step(3, 'Hand in the receipt', 'Attach links, files or notes as you finish. Print the receipt for peer evaluation and share the summary card.')}
  </section>`;

  main.onclick = (e) => {
    const a = e.target.closest('[data-action="sample"]');
    if (a) startSample(a);
  };
}

/* ==========================================================================
   New group
   ========================================================================== */

function showNew() {
  viewToken++;
  resetHandlers();
  document.title = "Start a group — Who's Carrying?";

  main.innerHTML = `
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/" data-link class="btn-ghost">${icon('back')}Home</a></nav>
  <section class="new-group" aria-labelledby="newTitle">
    <div class="new-head">
      <h1 id="newTitle">Start a group</h1>
      <p class="muted">Takes a minute. Everything can be changed later.
        <span class="tutorial">Just looking? <button type="button" class="btn-ghost inline-link" data-action="sample">Try a sample assignment</button></span></p>
    </div>
    <div class="paper">
      <form id="newForm" class="form-stack" novalidate>
        <div class="grid-2">
          <div class="field"><label for="n-title">Assignment title</label>
            <input class="input" id="n-title" name="title" maxlength="120" required autocomplete="off" placeholder="e.g. Marketing Strategy Report"></div>
          <div class="field"><label for="n-course">Course or unit code <span class="muted">(optional)</span></label>
            <input class="input" id="n-course" name="course" maxlength="60" autocomplete="off" placeholder="e.g. BUS2003"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label for="n-name">Your name</label>
            <input class="input" id="n-name" name="creatorName" maxlength="40" required autocomplete="given-name" placeholder="What your group calls you"></div>
          <div class="field"><label for="n-due">Due date <span class="muted">(optional)</span></label>
            <input class="input" id="n-due" name="dueDate" type="date"></div>
        </div>
        <div class="field"><label for="n-team">Teammates <span class="muted">(optional)</span></label>
          <input class="input" id="n-team" name="teammates" autocomplete="off" aria-describedby="n-team-hint" placeholder="e.g. Ben, Chen, Dev">
          <p class="hint" id="n-team-hint">Separate names with commas. They can also add themselves from the link. Up to ${MAX_MEMBERS} people.</p></div>
        ${briefField('n')}
        ${formError()}
        <div class="form-actions">
          <p class="tiny muted" style="margin:0;max-width:44ch">The brief is sent to an AI model to suggest tasks. Leave out personal details.</p>
          <button class="btn btn-primary btn-lg" type="submit">${icon('sparkle')}Break it down</button>
        </div>
      </form>
    </div>
  </section>`;

  const form = $('#newForm');
  const brief = wireBrief(form);

  main.onclick = (e) => {
    const a = e.target.closest('[data-action="sample"]');
    if (a) startSample(a);
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showFormError(form, '');
    const title = form.elements.title.value.trim();
    const creatorName = form.elements.creatorName.value.trim();
    const text = form.elements.brief.value.trim();
    if (!title) { showFormError(form, 'Give the assignment a title.'); form.elements.title.focus(); return; }
    if (!creatorName) { showFormError(form, 'Add your name so your group knows who started it.'); form.elements.creatorName.focus(); return; }
    if (text && text.length < 40) { showFormError(form, 'That brief is very short — paste the full instructions so the AI can split it properly.'); form.elements.brief.focus(); return; }
    const btn = e.submitter || $('button[type=submit]', form);
    await withBusy(btn, async () => {
      try {
        if (brief.pending) await brief.pending;
        const teammates = form.elements.teammates.value.split(/[,\n;]/).map((s) => s.trim()).filter(Boolean);
        const r = await api('POST', '/api/groups', {
          title, creatorName, teammates, course: form.elements.course.value, dueDate: form.elements.dueDate.value || null,
          brief: text, briefFile: brief.file,
        });
        store.set(`wc:me:${r.groupId}`, r.memberId);
        if (text) sessionStorage.setItem(`wc:auto:${r.groupId}`, '1');
        navigate(`/g/${r.groupId}`);
      } catch (err) { showFormError(form, err.message); }
    });
  });
}

/* ==========================================================================
   Your groups (every group opened on this device, paged)
   ========================================================================== */

function showMyGroups() {
  viewToken++;
  resetHandlers();
  document.title = "Your groups — Who's Carrying?";
  const all = store.get('wc:recent', []);
  const pages = Math.max(1, Math.ceil(all.length / GROUPS_PER_PAGE));
  const want = Number(new URLSearchParams(location.search).get('page')) || 1;
  const page = Math.min(Math.max(1, Math.floor(want)), pages);
  const slice = all.slice((page - 1) * GROUPS_PER_PAGE, page * GROUPS_PER_PAGE);
  const pageLink = (n, label, rel) => n < 1 || n > pages
    ? `<span class="btn btn-sm" aria-disabled="true">${label}</span>`
    : `<a class="btn btn-sm" href="/groups${n > 1 ? `?page=${n}` : ''}" data-link rel="${rel}">${label}</a>`;

  main.innerHTML = `
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/" data-link class="btn-ghost">${icon('back')}Home</a></nav>
  <section class="recent my-groups" aria-labelledby="groupsTitle">
    <div class="section-head">
      <h1 class="section-title" id="groupsTitle">${icon('history')}Your groups</h1>
      <a class="btn btn-sm btn-primary" href="/new" data-link>${icon('plus')}Start a group</a>
    </div>
    <p class="muted tiny">Groups you've opened on this device, newest first. Leaving a group removes it from this list.</p>
    ${all.length ? `<ul class="recent-list">${slice.map(recentItem).join('')}</ul>
    ${pages > 1 ? `<nav class="pager" aria-label="Pages">
      ${pageLink(page - 1, `${icon('back')}Newer`, 'prev')}
      <span class="pager-pos" aria-current="page">Page ${page} of ${pages}</span>
      ${pageLink(page + 1, `Older${icon('back', 'flip')}`, 'next')}
    </nav>` : ''}`
    : `<div class="paper empty"><h3>No groups here yet</h3><p>Open a group link or start a new one and it'll show up here.</p></div>`}
  </section>`;
}

/* ==========================================================================
   Group board
   ========================================================================== */

const G = {
  id: null, data: null, me: null, filter: 'all', breaking: false, breakError: '', inflight: false,
  active: false, stale: false, briefDraft: '', briefState: null,
};
const meMember = () => G.data?.members.find((m) => m.id === G.me) || null;
const memberById = (id) => G.data?.members.find((m) => m.id === id) || G.data?.formerMembers?.find((m) => m.id === id) || null;

function setMe(id) {
  G.me = id;
  if (id) store.set(`wc:me:${G.id}`, id); else store.del(`wc:me:${G.id}`);
}

function notFound(msg) {
  return `<section class="paper empty"><h3>Hmm, that page is blank</h3><p>${esc(msg)}</p><div class="btn-row"><a class="btn btn-primary" href="/new" data-link>Start a new group</a></div></section>`;
}
const skeleton = () => `<div class="skeleton" aria-busy="true" aria-label="Loading">${'<div class="paper skel-card"></div>'.repeat(3)}</div>`;

async function showGroup(gid) {
  const token = ++viewToken;
  resetHandlers();
  Object.assign(G, {
    id: gid, data: null, me: store.get(`wc:me:${gid}`), filter: 'all', breaking: false, breakError: '', inflight: false,
    active: true, stale: false, briefDraft: '', briefState: { file: null, pending: null },
  });
  main.innerHTML = skeleton();
  let data;
  try { data = await api('GET', `/api/groups/${gid}`); } catch (e) {
    if (token === viewToken) main.innerHTML = notFound(e.message);
    return;
  }
  if (token !== viewToken) return;
  G.data = data;
  if (G.me && !meMember()) setMe(null);
  rememberRecent(data.group);
  main.onclick = onBoardClick;
  renderBoard();

  const timer = setInterval(poll, 5000);
  const onVis = () => { if (document.visibilityState === 'visible') poll(); };
  document.addEventListener('visibilitychange', onVis);
  cleanup = () => { G.active = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };

  const auto = sessionStorage.getItem(`wc:auto:${gid}`);
  sessionStorage.removeItem(`wc:auto:${gid}`);
  if (!G.me) askWhoAmI();
  else if (auto && !data.tasks.length) runBreakdown();
}

async function poll() {
  if (!G.data || G.inflight || G.breaking || document.visibilityState !== 'visible') return;
  try {
    const r = await api('GET', `/api/groups/${G.id}?rev=${G.data.group.rev}`);
    if (!r.unchanged) applyState(r);
  } catch { /* try again next tick */ }
}

function applyState(s) {
  if (!s?.group || (G.data && s.group.rev < G.data.group.rev)) return;
  G.data = s;
  if (G.me && !meMember()) { setMe(null); toast("You were removed from this group's list. Pick your name again."); }
  rememberRecent(s.group);
  // Don't yank the page out from under someone mid-typing; catch up when they leave the field.
  if (isTyping()) { G.stale = true; return; }
  renderBoard();
}

const isTyping = () => main.contains(document.activeElement) && document.activeElement.matches('textarea, input, select');
main.addEventListener('focusout', () => setTimeout(() => {
  if (G.active && G.stale && !isTyping() && !G.breaking) { G.stale = false; renderBoard(); }
}, 0));

function requireMe() {
  if (meMember()) return true;
  askWhoAmI();
  return false;
}

async function mutate(btn, method, path, body = {}) {
  G.inflight = true;
  try {
    const url = method === 'DELETE' ? `${path}${path.includes('?') ? '&' : '?'}actor=${G.me}` : path;
    const r = await withBusy(btn, () => api(method, url, method === 'DELETE' ? undefined : { ...body, actorId: G.me }));
    applyState(r.state ?? r);
    return r;
  } catch (e) {
    if (!dialog.open) toast(e.message, 'error'); // dialogs show the error inline instead
    if (e.status === 404 || e.status === 409) { G.inflight = false; poll(); }
    throw e;
  } finally { G.inflight = false; }
}

function renderBoard() {
  const { group, members, tasks, activity } = G.data;
  document.title = `${group.title} — Who's Carrying?`;
  const S = computeStats(G.data);
  const me = meMember();
  const due = dueInfo(group.dueDate);
  const focusKey = document.activeElement?.dataset?.key;
  const logScroll = $('.log', main)?.scrollTop ?? 0;
  const draft = $('form[data-form=brief] textarea', main);
  if (draft) G.briefDraft = draft.value;
  G.stale = false;

  const counts = {
    all: tasks.length,
    open: S.unclaimed.length,
    mine: me ? tasks.filter((t) => t.assigneeId === me.id).length : 0,
    done: S.tasksDone,
  };
  const ordered = [...tasks].sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.position - b.position);
  const visible = ordered.filter((t) =>
    G.filter === 'open' ? t.status === 'open' && !t.assigneeId
      : G.filter === 'mine' ? me && t.assigneeId === me.id
        : G.filter === 'done' ? t.status === 'done' : true);
  const filterBtn = (k, label) =>
    `<button type="button" data-action="filter" data-filter="${k}" data-key="filter-${k}" aria-pressed="${G.filter === k}">${label} <span class="count">${counts[k]}</span></button>`;
  const pct = S.total ? Math.round((S.done / S.total) * 100) : 0;
  const scaleMax = Math.max(S.fair * 1.6, ...S.rows.map((r) => r.assigned), 1);

  main.innerHTML = `
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/" data-link class="btn-ghost">${icon('back')}Home</a></nav>

  <section class="paper group-head" aria-labelledby="groupTitle">
    <div>
      ${group.course ? `<div class="course">${esc(group.course)}</div>` : ''}
      <h1 id="groupTitle">${esc(group.title)}${group.isSample ? ' <span class="sample-pill">Sample</span>' : ''}</h1>
    </div>
    <div class="group-meta">
      ${due ? `<span class="${due.soon ? 'due-soon' : ''}">${icon('clock')}${esc(due.text)}</span>` : ''}
      <span>${icon('users')}${plural(members.length, 'member')}</span>
      ${group.briefFile ? `<span>${icon('file')}<a href="/files/${encodeURIComponent(group.briefFile.fileId)}" target="_blank" rel="noopener">${esc(group.briefFile.name)}</a></span>` : ''}
    </div>
    ${group.summary ? `<p class="summary-line"><strong>The job:</strong> ${esc(group.summary)}</p>` : ''}
    ${me
      ? `<div class="whoami"><span>You're</span>${nameLabel(me)}<button type="button" class="btn-ghost" data-action="whoami" data-key="whoami">Not you?</button><button type="button" class="btn-ghost leave-link" data-action="leave" data-key="leave">Leave group</button></div>`
      : `<div class="whoami"><span>Pick your name to claim tasks.</span><button type="button" class="btn btn-sm btn-primary" data-action="whoami" data-key="whoami">Who are you?</button></div>`}
    <div class="progress">
      <div class="progress-top">
        <span class="progress-big">${S.done} / ${S.total} pts done</span>
        <span class="muted tiny">${S.tasksDone} of ${plural(S.tasksTotal, 'task')} finished${S.unclaimed.length ? ` · ${plural(S.unclaimed.length, 'task')} up for grabs` : ''}</span>
      </div>
      <div class="bar" role="progressbar" aria-label="Effort points done" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
    </div>
    <div class="head-actions">
      <button type="button" class="btn btn-primary" data-action="share" data-key="share">${icon('share')}Share group link</button>
      <a class="btn" href="/g/${group.id}/receipt" data-link>${icon('receipt')}Receipt</a>
      <button type="button" class="btn" data-action="edit-group" data-key="edit-group">${icon('edit')}Edit details</button>
    </div>
  </section>

  ${group.isSample ? sampleGuide(group, me) : ''}

  <div class="board">
    <section aria-labelledby="tasksTitle">
      <h2 id="tasksTitle" class="sr-only">Tasks</h2>
      <div class="toolbar">
        <div class="segmented" role="group" aria-label="Show tasks">
          ${filterBtn('all', 'All')}${filterBtn('open', 'Up for grabs')}${filterBtn('mine', 'Mine')}${filterBtn('done', 'Done')}
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" data-action="fair" data-key="fair" ${S.unclaimed.length ? '' : 'aria-disabled="true"'}>${icon('scale')}Fair split</button>
          <button type="button" class="btn btn-sm" data-action="add-task" data-key="add-task">${icon('plus')}Add task</button>
        </div>
      </div>
      ${tasksSection(visible, me)}
    </section>

    <aside class="side">
      <section class="paper" aria-labelledby="membersTitle">
        <div class="section-head">
          <h2 class="section-title" id="membersTitle">${icon('users')}The group</h2>
          ${members.length < MAX_MEMBERS ? `<button type="button" class="btn-ghost" data-action="add-member" data-key="add-member">${icon('plus')}Add</button>` : ''}
        </div>
        <ul class="members">
          ${S.rows.filter((r) => !r.m.leftAt).map((r) => {
            const v = verdict(r, S.fair);
            return `<li class="member-row" style="--hl:${hl(r.m.color).hex}">
              <div class="member-top">
                ${nameLabel(r.m, { you: me?.id === r.m.id })}
                <button type="button" class="btn-ghost" data-action="member" data-id="${r.m.id}" data-key="member-${r.m.id}" aria-label="Edit ${esc(r.m.name)}">${icon('edit')}</button>
              </div>
              <div class="load-bar" aria-hidden="true">
                <span class="fill claimed" style="width:${(r.assigned / scaleMax) * 100}%"></span>
                <span class="fill done" style="width:${(r.done / scaleMax) * 100}%"></span>
                ${S.fair ? `<span class="fair" style="left:${(S.fair / scaleMax) * 100}%"></span>` : ''}
              </div>
              <div class="member-stats">
                <span>${r.done} done · ${r.claimed} in progress (${plural(r.tasksDone + r.tasksOpen, 'task')})</span>
                ${v.text ? `<span class="verdict ${v.cls}">${v.text}</span>` : ''}
              </div>
            </li>`;
          }).join('')}
        </ul>
        ${S.total ? `<div class="legend"><span><i class="done"></i>Done</span><span><i class="claimed"></i>Claimed</span><span><i class="fair"></i>Fair share (${Math.round(S.fair * 10) / 10} pts each)</span></div>` : ''}
      </section>

      <section class="paper" aria-labelledby="logTitle">
        <div class="section-head"><h2 class="section-title" id="logTitle">${icon('history')}Change log</h2></div>
        <p class="tiny muted" style="margin-top:-.4rem">Every claim, edit and hand-in, timestamped automatically.</p>
        <ol class="log" tabindex="0" aria-label="Change log, newest first">
          ${activity.map((a) => {
            const m = memberById(a.memberId);
            return `<li><time datetime="${new Date(a.createdAt).toISOString()}">${logTime(a.createdAt)}</time><span>${m ? `${glyph(m.color)} ` : ''}${esc(a.text)}</span></li>`;
          }).join('') || '<li><span></span><span class="muted">Nothing yet.</span></li>'}
        </ol>
      </section>
    </aside>
  </div>`;

  // Re-rendering replaces the DOM, so put focus and the log's scroll back where they were.
  if (focusKey && !dialog.open) $(`[data-key="${CSS.escape(focusKey)}"]`, main)?.focus({ preventScroll: true });
  const log = $('.log', main);
  if (log) log.scrollTop = logScroll;
  const briefForm = $('form[data-form=brief]', main);
  if (briefForm) {
    $('textarea', briefForm).value = G.briefDraft;
    wireBrief(briefForm, G.briefState);
  }
}

// Shown only on demo groups from "Try a sample assignment".
function sampleGuide(group, me) {
  const firstMate = G.data.members.find((m) => m.id !== me?.id);
  return `
  <section class="paper sample-guide" aria-labelledby="guideTitle">
    <h2 class="section-title" id="guideTitle">${icon('sparkle')}Try it out</h2>
    <p class="muted">This is a demo group${me ? `, and you're playing ${nameLabel(me)}` : ''}. Nothing here is real, and it's cleared after a week.</p>
    <ol class="sample-steps">
      <li>Press <button type="button" class="btn-ghost inline-link" data-action="fair" data-key="guide-fair">Fair split</button> to share the open tasks out evenly.</li>
      <li>Claim a task, then <strong>Hand in</strong> with a note.${firstMate ? ` Use <button type="button" class="btn-ghost inline-link" data-action="whoami" data-key="guide-whoami">Not you?</button> to see the board as ${esc(firstMate.name)}.` : ''}</li>
      <li>Open the <a href="/g/${group.id}/receipt" data-link>Receipt</a> to see who did what.</li>
    </ol>
    <a class="btn btn-sm btn-primary" href="/new" data-link>${icon('plus')}Start your own group</a>
  </section>`;
}

function tasksSection(visible, me) {
  const { group, tasks } = G.data;
  if (G.breaking) {
    return `<div class="paper" aria-live="polite" aria-busy="true">
      <p class="thinking"><svg class="pencil" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-note"/></svg>Reading the brief and splitting it up…</p>
      <p class="muted" style="margin:0">Usually 10–30 seconds. We're looking for every deliverable and marking criterion.</p>
    </div>
    <div class="skeleton" style="margin-top:1rem" aria-hidden="true">${'<div class="paper skel-card"></div>'.repeat(3)}</div>`;
  }
  if (!tasks.length) {
    const hasBrief = group.brief.trim().length >= 40;
    return `<div class="paper empty">
      <h3>${hasBrief ? 'No tasks yet' : 'Start with the brief'}</h3>
      ${G.breakError ? `<p class="form-error" role="alert" style="justify-content:center">${esc(G.breakError)}</p>` : ''}
      <p>${hasBrief ? 'Let AI turn the brief into claimable tasks with effort points, or add your own.' : 'Paste the assignment brief or upload it, and AI will turn it into claimable tasks with effort points.'}</p>
      ${hasBrief ? '' : `<form class="form-stack" data-form="brief" style="text-align:left">${briefField('b')}</form>`}
      <div class="btn-row">
        <button type="button" class="btn btn-primary" data-action="run-ai" data-key="run-ai">${icon('sparkle')}${G.breakError ? 'Try again' : 'Break it down with AI'}</button>
        <button type="button" class="btn" data-action="add-task" data-key="add-task-empty">${icon('plus')}Add a task yourself</button>
      </div>
    </div>`;
  }
  if (!visible.length) {
    const msg = { open: ['Nothing up for grabs', 'Every task has an owner. Nice.'], mine: ['Nothing on your plate', me ? 'Claim something from Up for grabs.' : 'Pick your name first to see your tasks.'], done: ['Nothing finished yet', 'Mark a task done when you hand in your part.'] }[G.filter] || ['No tasks', ''];
    return `<div class="paper empty"><h3>${msg[0]}</h3><p>${msg[1]}</p></div>`;
  }
  const canRedo = tasks.some((t) => t.source === 'ai') && group.brief.trim().length >= 40;
  return `<ul class="task-list">${visible.map((t) => taskCard(t, me)).join('')}</ul>
    ${canRedo ? `<p style="margin:1rem 0 0;text-align:right"><button type="button" class="btn-ghost" data-action="redo-ai" data-key="redo-ai">${icon('sparkle')}Redo AI breakdown</button></p>` : ''}`;
}

function evidenceChip(ev, t, removable) {
  const del = removable ? `<button type="button" class="ev-del" data-action="del-ev" data-task="${t.id}" data-id="${ev.id}" aria-label="Remove this evidence">${icon('x')}</button>` : '';
  if (ev.kind === 'link') {
    const host = (() => { try { return new URL(ev.url).hostname.replace(/^www\./, ''); } catch { return ev.url; } })();
    return `<li class="ev">${icon('link')}<a href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer" title="${esc(ev.url)}">${esc(ev.note || host)}</a>${del}</li>`;
  }
  if (ev.kind === 'file') {
    return `<li class="ev">${icon('file')}<a href="/files/${encodeURIComponent(ev.fileId)}" target="_blank" rel="noopener">${esc(ev.fileName)}</a>${del}</li>`;
  }
  return `<li class="ev">${icon('note')}<span class="ev-text ev-note">${esc(ev.note)}</span>${del}</li>`;
}

function taskCard(t, me) {
  const owner = memberById(t.assigneeId);
  const mine = me && owner?.id === me.id;
  const done = t.status === 'done';
  const actions = [];
  if (!done && !owner) actions.push(`<button type="button" class="btn btn-sm btn-primary" data-action="claim" data-id="${t.id}" data-key="claim-${t.id}">Claim</button>`);
  if (!done && mine) {
    actions.push(`<button type="button" class="btn btn-sm btn-teal" data-action="done" data-id="${t.id}" data-key="done-${t.id}">${icon('check')}Hand in</button>`);
    actions.push(`<button type="button" class="btn btn-sm" data-action="release" data-id="${t.id}" data-key="release-${t.id}">Release</button>`);
  }
  if (done && (mine || !me)) actions.push(`<button type="button" class="btn btn-sm" data-action="evidence" data-id="${t.id}" data-key="ev-${t.id}">${icon('plus')}Evidence</button>`);
  actions.push(`<button type="button" class="btn-ghost" data-action="edit-task" data-id="${t.id}" data-key="edit-${t.id}" aria-label="Edit task: ${esc(t.title)}">${icon('edit')}<span class="sr-only">Edit</span></button>`);

  return `<li class="paper task${owner ? ' is-claimed' : ''}${done ? ' is-done' : ''}" style="${owner ? `--hl:${hl(owner.color).hex}` : ''}">
    <div class="task-top">
      ${t.phase ? `<span class="phase">${esc(t.phase)}</span>` : ''}
      ${t.source === 'ai' ? `<span class="ai-tag" title="Suggested by AI">${icon('sparkle')}AI</span>` : ''}
      ${done ? `<span class="stamp">${icon('check')}Done</span>` : ''}
      <span class="pts" aria-label="${t.points} effort points">${t.points} pt${t.points === 1 ? '' : 's'}</span>
    </div>
    <h3 class="task-title">${esc(t.title)}</h3>
    ${t.description ? `<p class="task-desc">${esc(t.description)}</p>` : ''}
    ${t.evidence.length ? `<ul class="evidence-list" aria-label="Evidence">${t.evidence.map((ev) => evidenceChip(ev, t, !!me)).join('')}</ul>` : ''}
    ${done && !t.evidence.length ? `<p class="no-evidence">${icon('note')}No evidence attached yet</p>` : ''}
    <div class="task-foot">
      <div>${owner ? `${done ? '<span class="sr-only">Done by</span>' : '<span class="sr-only">Claimed by</span>'}${nameLabel(owner, { you: mine })}` : `<span class="up-for-grabs">Up for grabs</span>`}</div>
      <div class="task-actions">${actions.join('')}</div>
    </div>
  </li>`;
}

/* ---------- board actions ---------- */

async function onBoardClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el || !G.data) return;
  const a = el.dataset.action;
  const id = Number(el.dataset.id);
  const gp = `/api/groups/${G.id}`;
  const task = () => G.data.tasks.find((t) => t.id === id);

  if (a === 'filter') { G.filter = el.dataset.filter; renderBoard(); return; }
  if (a === 'share') return shareGroup();
  if (a === 'whoami') return askWhoAmI();
  if (a === 'leave') return requireMe() && leaveDialog();
  if (a === 'edit-group') return requireMe() && editGroupDialog();
  if (a === 'add-member') return addMemberDialog();
  if (a === 'member') return requireMe() && memberDialog(memberById(id));
  if (a === 'add-task') return requireMe() && taskDialog(null);
  if (a === 'edit-task') return requireMe() && taskDialog(task());
  if (a === 'fair') {
    if (el.getAttribute('aria-disabled') === 'true') return toast('Every task already has an owner.');
    return requireMe() && fairSplitDialog();
  }
  if (a === 'run-ai') {
    if (!requireMe()) return;
    const ta = $('form[data-form=brief] textarea', main);
    return runBreakdown({ brief: ta?.value, briefState: G.briefState });
  }
  if (a === 'redo-ai') return requireMe() && redoDialog();
  if (!requireMe()) return;

  try {
    if (a === 'claim') {
      await mutate(el, 'PATCH', `${gp}/tasks/${id}`, { assigneeId: G.me });
      toast(`Claimed — it's yours. Hit Hand in when it's finished.`);
    }
    if (a === 'release') await mutate(el, 'PATCH', `${gp}/tasks/${id}`, { assigneeId: null });
    if (a === 'done') handInDialog(task(), true);
    if (a === 'evidence') handInDialog(task(), false);
    if (a === 'del-ev') await mutate(el, 'DELETE', `${gp}/tasks/${Number(el.dataset.task)}/evidence/${id}`);
  } catch { /* toast already shown */ }
}

async function shareGroup() {
  const url = `${location.origin}/g/${G.id}`;
  const text = `Our group space for ${G.data.group.title}: claim your tasks here 👉`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: G.data.group.title, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (await copyText(url)) toast('Group link copied — paste it in your group chat.');
  else toast(url);
}

async function runBreakdown({ brief, briefState, replace = false } = {}) {
  if (G.breaking) return;
  if (brief !== undefined && brief.trim().length < 40) {
    toast('Paste the full brief first — it needs a bit more detail.', 'error');
    $('form[data-form=brief] textarea', main)?.focus();
    return;
  }
  G.breaking = true; G.breakError = ''; G.inflight = true;
  renderBoard();
  try {
    if (briefState?.pending) await briefState.pending;
    const s = await api('POST', `/api/groups/${G.id}/breakdown`, { actorId: G.me, brief, replace, briefFile: briefState?.file || null });
    G.breaking = false;
    applyState(s);
    const n = s.tasks.filter((t) => t.source === 'ai' && t.status === 'open' && !t.assigneeId).length;
    toast(`${plural(n, 'task')} ready — claim yours or hit Fair split.`);
    $('[data-action=claim]', main)?.focus();
  } catch (e) {
    G.breaking = false;
    G.breakError = e.message;
    renderBoard();
    if (G.data.tasks.length) toast(e.message, 'error');
  } finally { G.inflight = false; }
}

/* ---------- dialogs ---------- */

function askWhoAmI() {
  const { members } = G.data;
  const full = members.length >= MAX_MEMBERS;
  openDialog(`
    ${sheetHead('Who are you?', 'Pick your name so claims and hand-ins are credited to you. This device will remember it.')}
    ${members.length ? `<ul class="pick-list">${members.map((m) => `<li>${nameLabel(m, { tag: 'button', attrs: `type="button" data-pick="${m.id}" ${m.id === G.me ? 'aria-current="true"' : ''}` })}</li>`).join('')}</ul>` : ''}
    ${full ? '<p class="muted">This group is full (12 people). Ask someone to remove an extra name.</p>' : `
    <form class="form-stack" data-join novalidate>
      <div class="field"><label for="join-name">${members.length ? 'Not on the list? Add yourself' : 'Your name'}</label>
        <input class="input" id="join-name" name="name" maxlength="40" autocomplete="given-name" placeholder="Your name" ${members.length ? '' : 'autofocus'}></div>
      ${formError()}
      <div class="btn-row"><button type="submit" class="btn btn-primary">${icon('plus')}Add me</button></div>
    </form>`}
  `, (d) => {
    $$('[data-pick]', d).forEach((b) => b.addEventListener('click', () => {
      setMe(Number(b.dataset.pick));
      closeDialog();
      renderBoard();
      toast(`Hi ${meMember().name}! Claim a task to get started.`);
    }));
    $('[data-join]', d)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const name = f.elements.name.value.trim();
      if (!name) return showFormError(f, 'Enter your name.');
      await withBusy($('button[type=submit]', f), async () => {
        try {
          const r = await api('POST', `/api/groups/${G.id}/members`, { name });
          setMe(r.memberId);
          applyState(r.state);
          closeDialog();
          toast(`Welcome, ${name}! You're in.`);
        } catch (err) { showFormError(f, err.message); }
      });
    });
    const first = $('[data-pick]', d);
    if (first) first.focus();
  });
}

function addMemberDialog() {
  openDialog(`
    ${sheetHead('Add a teammate', 'They can also add themselves when they open the group link.')}
    <form class="form-stack" novalidate>
      <div class="field"><label for="am-name">Name</label><input class="input" id="am-name" name="name" maxlength="40" autocomplete="off"></div>
      ${formError()}
      <div class="sheet-actions"><div class="right"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn btn-primary">${icon('plus')}Add</button></div></div>
    </form>`, (d) => {
    $('form', d).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const name = f.elements.name.value.trim();
      if (!name) return showFormError(f, 'Enter a name.');
      await withBusy($('button[type=submit]', f), async () => {
        try {
          const r = await api('POST', `/api/groups/${G.id}/members`, { name, actorId: meMember() ? G.me : undefined });
          if (!meMember()) setMe(r.memberId);
          applyState(r.state);
          closeDialog();
          toast(`${name} added.`);
        } catch (err) { showFormError(f, err.message); }
      });
    });
  });
}

function memberDialog(m) {
  if (!m) return;
  const S = computeStats(G.data);
  const row = S.rows.find((r) => r.m.id === m.id);
  const isMe = m.id === G.me;
  openDialog(`
    ${sheetHead(`${esc(m.name)}${isMe ? ' (you)' : ''}`, `${hl(m.color).name} highlighter · ${row.done} pts done · ${row.claimed} pts in progress`)}
    <form class="form-stack" novalidate>
      <div class="field"><label for="md-name">Name</label><input class="input" id="md-name" name="name" maxlength="40" value="${esc(m.name)}" autocomplete="off"></div>
      ${formError()}
      <div class="sheet-actions">
        <button type="button" class="btn btn-sm btn-danger" data-remove>${icon('trash')}${isMe ? 'Leave group' : 'Remove'}</button>
        <div class="right">${isMe ? '' : `<button type="button" class="btn" data-thisisme>This is me</button>`}<button type="submit" class="btn btn-primary">Save</button></div>
      </div>
    </form>`, (d) => {
    const f = $('form', d);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = f.elements.name.value.trim();
      if (!name) return showFormError(f, 'Enter a name.');
      try { await mutate($('button[type=submit]', f), 'PATCH', `/api/groups/${G.id}/members/${m.id}`, { name }); closeDialog(); } catch (err) { showFormError(f, err.message); }
    });
    $('[data-thisisme]', d)?.addEventListener('click', () => { setMe(m.id); closeDialog(); renderBoard(); toast(`You're now ${m.name} on this device.`); });
    $('[data-remove]', d).addEventListener('click', async (e) => {
      if (isMe) return leaveDialog();
      const btn = e.currentTarget;
      if (btn.dataset.confirm !== '1') {
        btn.dataset.confirm = '1';
        btn.innerHTML = `${icon('trash')}Tap again to confirm`;
        return;
      }
      try {
        await mutate(btn, 'DELETE', `/api/groups/${G.id}/members/${m.id}`);
        closeDialog();
        toast(`${m.name} was removed. Their unfinished tasks are up for grabs.`);
      } catch (err) { showFormError(f, err.message); }
    });
  });
}

function leaveDialog() {
  const me = meMember();
  if (!me) return;
  const mine = G.data.tasks.filter((t) => t.assigneeId === me.id);
  const open = mine.filter((t) => t.status !== 'done'), done = mine.filter((t) => t.status === 'done');
  openDialog(`
    ${sheetHead('Leave this group?')}
    <ul class="leave-list">
      <li>${open.length ? `Your ${plural(open.length, 'unfinished task')} (${pts(sum(open, (t) => t.points))}) will go back up for grabs.` : 'You have no unfinished tasks to hand back.'}</li>
      ${done.length ? `<li>Your ${plural(done.length, 'finished task')} (${pts(sum(done, (t) => t.points))}) ${done.length === 1 ? 'stays' : 'stay'} credited to you on the receipt.</li>` : ''}
      <li>The change log records that you left. To come back, open the group link again and add yourself with the same name.</li>
    </ul>
    ${formError()}
    <div class="sheet-actions"><div class="right"><button type="button" class="btn" data-close autofocus>Stay</button><button type="button" class="btn btn-danger" data-go>Leave group</button></div></div>`, (d) => {
    $('[data-go]', d).addEventListener('click', async (e) => {
      try {
        await mutate(e.currentTarget, 'DELETE', `/api/groups/${G.id}/members/${me.id}`);
      } catch (err) { return showFormError(d, err.message); }
      setMe(null);
      forgetRecent(G.id);
      navigate('/');
      toast(`You left “${G.data?.group.title ?? 'the group'}”.`);
    });
  });
}

function pointsPicker(name, value) {
  return `<fieldset class="field" style="border:0;padding:0;margin:0">
    <legend class="field-label" style="padding:0;margin-bottom:.35rem">Effort points</legend>
    <div class="points-pick">${POINTS.map((p) => `<label><input type="radio" name="${name}" value="${p}" ${p === value ? 'checked' : ''}><span aria-label="${p} points — ${POINT_HINT[p]}">${p}</span></label>`).join('')}</div>
    <p class="scale-hint" data-scale-hint>${value} = ${POINT_HINT[value]}</p>
  </fieldset>`;
}

function taskDialog(t) {
  const isNew = !t;
  const v = t || { title: '', description: '', phase: '', points: 2, assigneeId: isNew ? null : null, status: 'open' };
  const { members } = G.data;
  openDialog(`
    ${sheetHead(isNew ? 'Add a task' : 'Edit task')}
    <form class="form-stack" novalidate>
      <div class="field"><label for="td-title">What needs doing?</label>
        <input class="input" id="td-title" name="title" maxlength="120" value="${esc(v.title)}" placeholder="e.g. Write the competitor analysis" autocomplete="off"></div>
      <div class="field"><label for="td-desc">What does “done” look like? <span class="muted">(optional)</span></label>
        <textarea id="td-desc" name="description" rows="3" maxlength="600" style="min-height:90px">${esc(v.description)}</textarea></div>
      ${pointsPicker('points', v.points)}
      <div class="grid-2">
        <div class="field"><label for="td-phase">Phase <span class="muted">(optional)</span></label>
          <input class="input" id="td-phase" name="phase" maxlength="24" value="${esc(v.phase)}" list="phase-list" autocomplete="off">
          <datalist id="phase-list">${PHASES.map((p) => `<option value="${p}">`).join('')}</datalist></div>
        <div class="field"><label for="td-who">Who's on it?</label>
          <select id="td-who" name="assignee">
            <option value="">Up for grabs</option>
            ${(() => { const f = v.assigneeId && G.data.formerMembers?.find((m) => m.id === v.assigneeId); return f ? `<option value="${f.id}" selected>${esc(f.name)} (left)</option>` : ''; })()}
            ${members.map((m) => `<option value="${m.id}" ${v.assigneeId === m.id ? 'selected' : ''}>${esc(m.name)}${m.id === G.me ? ' (you)' : ''}</option>`).join('')}
          </select></div>
      </div>
      ${isNew ? '' : `<label class="switch-row" for="td-done"><span><strong>Finished</strong><small>Marks it done on the receipt.</small></span><input type="checkbox" role="switch" id="td-done" name="done" ${v.status === 'done' ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label>`}
      ${formError()}
      <div class="sheet-actions">
        ${isNew ? '' : `<button type="button" class="btn btn-sm btn-danger" data-delete>${icon('trash')}Delete</button>`}
        <div class="right"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn btn-primary">${isNew ? 'Add task' : 'Save'}</button></div>
      </div>
    </form>`, (d) => {
    const f = $('form', d);
    f.addEventListener('change', (e) => {
      if (e.target.name === 'points') $('[data-scale-hint]', d).textContent = `${e.target.value} = ${POINT_HINT[e.target.value]}`;
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = f.elements.title.value.trim();
      if (!title) { showFormError(f, 'Give the task a title.'); f.elements.title.focus(); return; }
      const body = {
        title, description: f.elements.description.value, phase: f.elements.phase.value, points: Number(f.elements.points.value),
      };
      const assigneeId = f.elements.assignee.value ? Number(f.elements.assignee.value) : null;
      const btn = $('button[type=submit]', f);
      try {
        if (isNew) {
          const s = await mutate(btn, 'POST', `/api/groups/${G.id}/tasks`, body);
          if (assigneeId) {
            const created = [...s.tasks].sort((a, b) => b.id - a.id)[0];
            await mutate(btn, 'PATCH', `/api/groups/${G.id}/tasks/${created.id}`, { assigneeId });
          }
          toast('Task added.');
        } else {
          await mutate(btn, 'PATCH', `/api/groups/${G.id}/tasks/${t.id}`, { ...body, assigneeId, status: f.elements.done.checked ? 'done' : 'open' });
        }
        closeDialog();
      } catch (err) { showFormError(f, err.message); }
    });
    $('[data-delete]', d)?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.innerHTML = `${icon('trash')}Tap again to delete`; return; }
      try { await mutate(btn, 'DELETE', `/api/groups/${G.id}/tasks/${t.id}`); closeDialog(); toast('Task deleted.'); } catch (err) { showFormError(f, err.message); }
    });
  });
}

function handInDialog(t, markDone) {
  if (!t) return;
  let kind = 'link';
  openDialog(`
    ${sheetHead(markDone ? `Hand in: ${esc(t.title)}` : 'Add evidence', 'Show what you did. It appears on the receipt your lecturer may see.')}
    <form class="form-stack" novalidate>
      <div class="segmented" role="group" aria-label="Evidence type">
        <button type="button" data-kind="link" aria-pressed="true">${icon('link')}Link</button>
        <button type="button" data-kind="file" aria-pressed="false">${icon('file')}File</button>
        <button type="button" data-kind="note" aria-pressed="false">${icon('note')}Note</button>
      </div>
      <div data-panel="link" class="form-stack" style="margin:0">
        <div class="field"><label for="ev-url">Link to your work</label>
          <input class="input" id="ev-url" name="url" type="url" inputmode="url" placeholder="https://docs.google.com/…" autocomplete="off"></div>
        <div class="field"><label for="ev-label">Label <span class="muted">(optional)</span></label>
          <input class="input" id="ev-label" name="label" maxlength="80" placeholder="e.g. Competitor analysis draft v2" autocomplete="off"></div>
      </div>
      <div data-panel="file" hidden>
        <div class="field"><span class="field-label">File</span>
          <div class="dropzone" data-ev-zone>
            <button type="button" class="btn btn-sm" data-ev-pick>${icon('upload')}Choose file</button>
            <input type="file" class="sr-only" tabindex="-1" aria-hidden="true" data-ev-file>
            <p class="tiny muted" data-ev-hint>or drop it here · up to 35 MB</p>
            <span class="file-pill" data-ev-pill hidden>${icon('file')}<span data-ev-name></span></span>
          </div></div>
      </div>
      <div data-panel="note" hidden>
        <div class="field"><label for="ev-note">What did you do?</label>
          <textarea id="ev-note" name="note" rows="4" maxlength="1000" style="min-height:110px" placeholder="e.g. Ran the survey (34 responses), cleaned the data and made both charts."></textarea></div>
      </div>
      ${formError()}
      <div class="sheet-actions">
        ${markDone ? '<button type="button" class="btn-ghost" data-skip>Mark done without evidence</button>' : ''}
        <div class="right"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn btn-primary">${icon('check')}${markDone ? 'Attach &amp; mark done' : 'Attach'}</button></div>
      </div>
    </form>`, (d) => {
    const f = $('form', d);
    let file = null;
    const pick = (k) => {
      kind = k;
      $$('[data-kind]', d).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === k)));
      $$('[data-panel]', d).forEach((p) => { p.hidden = p.dataset.panel !== k; });
      showFormError(f, '');
    };
    $$('[data-kind]', d).forEach((b) => b.addEventListener('click', () => pick(b.dataset.kind)));
    const fileInput = $('[data-ev-file]', d);
    const setFile = (fl) => {
      if (!fl) return;
      if (fl.size > MAX_FILE) { showFormError(f, `${fl.name} is over 35 MB. Upload it to Drive/OneDrive and attach the link instead.`); return; }
      file = fl;
      $('[data-ev-pill]', d).hidden = false; $('[data-ev-hint]', d).hidden = true;
      $('[data-ev-name]', d).textContent = `${fl.name} · ${(fl.size / 1048576).toFixed(fl.size > 1048576 ? 1 : 2)} MB`;
      showFormError(f, '');
    };
    $('[data-ev-pick]', d).addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => setFile(fileInput.files[0]));
    const zone = $('[data-ev-zone]', d);
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('is-over'); setFile(e.dataTransfer.files[0]); });

    const finish = async (btn) => {
      if (markDone) await mutate(btn, 'PATCH', `/api/groups/${G.id}/tasks/${t.id}`, { status: 'done' });
    };
    $('[data-skip]', d)?.addEventListener('click', async (e) => {
      try { await finish(e.currentTarget); closeDialog(); toast(`Nice — ${pts(t.points)} on the board. Add evidence any time.`); } catch (err) { showFormError(f, err.message); }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', f);
      const path = `/api/groups/${G.id}/tasks/${t.id}/evidence`;
      try {
        if (kind === 'link') {
          if (!f.elements.url.value.trim()) { showFormError(f, 'Paste a link to your work.'); f.elements.url.focus(); return; }
          await mutate(btn, 'POST', path, { kind, url: f.elements.url.value, note: f.elements.label.value });
        } else if (kind === 'file') {
          if (!file) { showFormError(f, 'Choose a file to attach.'); $('[data-ev-pick]', d).focus(); return; }
          const up = await withBusy(btn, () => uploadFile(file));
          await mutate(btn, 'POST', path, { kind, fileId: up.fileId });
        } else {
          if (!f.elements.note.value.trim()) { showFormError(f, 'Write a line about what you did.'); f.elements.note.focus(); return; }
          await mutate(btn, 'POST', path, { kind, note: f.elements.note.value });
        }
        await finish(btn);
        closeDialog();
        toast(markDone ? `Handed in — ${pts(t.points)} added to your column.` : 'Evidence attached.');
      } catch (err) { showFormError(f, err.message); }
    });
  });
}

function fairSplitDialog() {
  const S = computeStats(G.data);
  openDialog(`
    ${sheetHead('Fair split', `Share out ${plural(S.unclaimed.length, 'open task')} (${pts(S.unclaimedPts)}) so everyone ends up as close to ${Math.round(((S.total) / G.data.members.length) * 10) / 10} pts as possible.`)}
    <p>Biggest tasks go first, each to whoever has the lightest load right now. Tasks people already claimed stay put, and anyone can swap afterwards.</p>
    ${formError()}
    <div class="sheet-actions"><div class="right"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn btn-primary" data-go autofocus>${icon('scale')}Split it</button></div></div>`, (d) => {
    $('[data-go]', d).addEventListener('click', async (e) => {
      try {
        await mutate(e.currentTarget, 'POST', `/api/groups/${G.id}/fair-split`, {});
        closeDialog();
        G.filter = 'mine'; renderBoard();
        toast('Split done — here are your tasks.');
      } catch (err) { showFormError(d, err.message); }
    });
  });
}

function redoDialog() {
  const S = computeStats(G.data);
  openDialog(`
    ${sheetHead('Redo the AI breakdown?')}
    <p>The ${plural(S.unclaimed.length, 'unclaimed task')} will be replaced with a fresh set from the brief. Claimed and finished tasks stay exactly as they are.</p>
    <div class="sheet-actions"><div class="right"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn btn-primary" data-go autofocus>${icon('sparkle')}Redo it</button></div></div>`, (d) => {
    $('[data-go]', d).addEventListener('click', () => { closeDialog(); runBreakdown({ replace: true }); });
  });
}

function editGroupDialog() {
  const g = G.data.group;
  openDialog(`
    ${sheetHead('Assignment details')}
    <form class="form-stack" novalidate>
      <div class="field"><label for="eg-title">Title</label><input class="input" id="eg-title" name="title" maxlength="120" value="${esc(g.title)}"></div>
      <div class="grid-2">
        <div class="field"><label for="eg-course">Course or unit code</label><input class="input" id="eg-course" name="course" maxlength="60" value="${esc(g.course)}"></div>
        <div class="field"><label for="eg-due">Due date</label><input class="input" id="eg-due" name="dueDate" type="date" value="${esc(g.dueDate || '')}"></div>
      </div>
      <div class="field"><label for="eg-brief">Brief</label><textarea id="eg-brief" name="brief" rows="7">${esc(g.brief)}</textarea>
        <p class="hint">Changing the brief doesn't touch existing tasks. Use “Redo AI breakdown” to refresh unclaimed ones.</p></div>
      ${formError()}
      <div class="sheet-actions"><div class="right"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn btn-primary">Save</button></div></div>
    </form>`, (d) => {
    const f = $('form', d);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await mutate($('button[type=submit]', f), 'PATCH', `/api/groups/${G.id}`, {
          title: f.elements.title.value, course: f.elements.course.value, dueDate: f.elements.dueDate.value || null, brief: f.elements.brief.value,
        });
        closeDialog(); toast('Saved.');
      } catch (err) { showFormError(f, err.message); }
    });
  });
}

/* ==========================================================================
   Receipt
   ========================================================================== */

const R = { data: null, gid: null, cardUrl: null, cardBlob: null };

async function showReceipt({ gid, rid }) {
  const token = ++viewToken;
  resetHandlers();
  main.innerHTML = skeleton();
  let data;
  try { data = await api('GET', gid ? `/api/groups/${gid}` : `/api/receipts/${rid}`); } catch (e) {
    if (token === viewToken) main.innerHTML = notFound(e.message);
    return;
  }
  if (token !== viewToken) return;
  if (gid) rememberRecent(data.group);
  Object.assign(R, { data, gid });
  document.title = `Receipt — ${data.group.title} — Who's Carrying?`;
  renderReceipt();
  main.onclick = onReceiptClick;
  makeCard(data).catch(() => {
    const p = $('#cardPreview'); if (p) p.innerHTML = '<p class="muted tiny" style="padding:1rem">Couldn\'t draw the card in this browser.</p>';
  });
}

function renderReceipt() {
  const { group, members, tasks, activity, readOnly } = R.data;
  const S = computeStats(R.data);
  const me = !readOnly && store.get(`wc:me:${R.gid}`);
  const issued = new Date();
  const due = group.dueDate ? fmtDayYear.format(parseDay(group.dueDate)) : '—';
  const row = (k, v) => `<div class="r-row"><span class="r-k">${k}</span><span class="lead" aria-hidden="true"></span><span class="r-v">${v}</span></div>`;
  const maxShare = Math.max(...S.rows.map((r) => r.share), 0.0001);
  const lecturerUrl = `${location.origin}/r/${group.receiptId}`;

  const perPerson = S.rows.map((r) => {
    const mine = tasks.filter((t) => t.assigneeId === r.m.id).sort((a, b) => (b.status === 'done') - (a.status === 'done') || a.position - b.position);
    return `<div class="r-person">
      <div class="r-person-head">${nameLabel(r.m, { you: me === r.m.id })}<strong>${r.done} pts done</strong></div>
      ${mine.length ? `<ul class="r-items">${mine.map((t) => `
        <li>${row(`${t.status === 'done' ? '✓' : '○'} ${esc(t.title)}${t.status === 'done' ? '' : ' <em>(in progress)</em>'}`, t.points)}
        ${t.status === 'done' ? (t.evidence.length ? t.evidence.map((ev) => `<div class="r-ev">↳ ${ev.kind === 'link' ? `link: <a href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer">${esc(ev.note || ev.url)}</a>`
          : ev.kind === 'file' ? `file: <a href="/files/${encodeURIComponent(ev.fileId)}" target="_blank" rel="noopener">${esc(ev.fileName)}</a>`
          : `note: “${esc(ev.note)}”`}</div>`).join('') : '<div class="r-ev r-flag">↳ no evidence attached</div>') : ''}
        </li>`).join('')}</ul>` : '<p class="r-ev" style="padding-left:0">No tasks claimed.</p>'}
    </div>`;
  }).join('');

  const log = activity.slice(0, 40);
  main.innerHTML = `
  <nav class="crumbs" aria-label="Breadcrumb">${readOnly ? '' : `<a href="/g/${group.id}" data-link class="btn-ghost">${icon('back')}Back to the group</a>`}</nav>
  <div class="receipt-page">
    <article class="receipt" aria-labelledby="receiptTitle">
      <div class="r-center">
        <div class="r-brand">Who's Carrying?</div>
        <div class="r-heading" id="receiptTitle" style="margin:.2rem 0 0">Contribution receipt</div>
        <div class="r-title">${group.course ? `${esc(group.course)} · ` : ''}${esc(group.title)}</div>
      </div>
      <hr class="r-sep">
      ${row('Receipt no.', receiptNo(group))}
      ${row('Issued', fmtFull.format(issued))}
      ${row('Due', due)}
      ${row('Group', plural(members.length, 'member'))}
      ${row('Tasks finished', `${S.tasksDone} / ${S.tasksTotal}`)}
      ${row('Effort done', `${S.done} / ${S.total} pts`)}
      ${row('Fair share', members.length ? `${Math.round(S.fair * 10) / 10} pts each` : '—')}
      <hr class="r-sep">
      <div class="r-heading">Contribution summary</div>
      <table class="r-table">
        <caption class="sr-only">Points of finished work per member</caption>
        <thead><tr><th scope="col">Member</th><th scope="col" class="num">Tasks</th><th scope="col" class="num">Pts</th><th scope="col" class="num">Share</th></tr></thead>
        <tbody>${S.rows.map((r) => `<tr>
          <td>${nameLabel(r.m)}<span class="share-bar" style="--hl:${hl(r.m.color).hex};width:${Math.round((r.share / maxShare) * 100)}%" aria-hidden="true"></span></td>
          <td class="num">${r.tasksDone}</td><td class="num">${r.done}</td><td class="num">${Math.round(r.share * 100)}%</td></tr>`).join('')}
        </tbody>
        <tfoot><tr><td>Total</td><td class="num">${S.tasksDone}</td><td class="num">${S.done}</td><td class="num">${S.done ? '100%' : '—'}</td></tr></tfoot>
      </table>
      <p class="r-foot" style="margin:.6rem 0 0">Share = each member's finished points ÷ all finished points.</p>
      <hr class="r-sep">
      <div class="r-heading">Itemised</div>
      ${perPerson}
      ${S.unclaimed.length ? `<div class="r-person"><div class="r-person-head"><strong>Up for grabs</strong><span>${S.unclaimedPts} pts</span></div>
        <ul class="r-items">${S.unclaimed.map((t) => `<li>${row(`○ ${esc(t.title)}`, t.points)}</li>`).join('')}</ul></div>` : ''}
      <hr class="r-sep">
      <div class="r-heading">Change log ${activity.length > log.length ? `<span style="font-weight:400;letter-spacing:0;text-transform:none">(latest ${log.length} of ${activity.length})</span>` : ''}</div>
      <ol class="r-items r-log">${log.map((a) => `<li><span class="muted">${fmtStamp.format(new Date(a.createdAt))}</span> — ${esc(a.text)}</li>`).join('')}</ol>
      <hr class="r-sep">
      <p class="r-foot">Effort points are the group's own estimates (1 ≈ under an hour, 8 ≈ several days). Every change above was recorded automatically with a timestamp when it happened.</p>
      <div class="r-barcode" aria-hidden="true"></div>
      <p class="r-center r-foot" style="margin:0;overflow-wrap:anywhere">Live copy: ${esc(lecturerUrl)}</p>
    </article>

    <aside class="receipt-side no-print">
      ${readOnly ? `<section class="paper readonly-banner">${icon('check')}<div><strong>Read-only receipt</strong><p class="muted tiny" style="margin:.2rem 0 0">Shared by the group. It stays up to date as they work — reload for the latest.</p></div></section>` : ''}
      <section class="paper" aria-labelledby="handTitle">
        <h2 class="section-title" id="handTitle">${icon('receipt')}${readOnly ? 'Keep a copy' : 'Hand it in'}</h2>
        <p class="muted tiny" style="margin:.4rem 0 1rem">${readOnly ? 'Print it or save it as a PDF.' : 'Print it or save as PDF for peer evaluation, or send your lecturer the read-only link — it can\'t be used to edit the group.'}</p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary" data-action="print">${icon('print')}Print / save PDF</button>
          ${readOnly ? '' : `<button type="button" class="btn" data-action="copy-lecturer">${icon('link')}Copy lecturer link</button>`}
          <button type="button" class="btn" data-action="copy-text">${icon('copy')}Copy as text</button>
        </div>
      </section>
      <section class="paper" aria-labelledby="cardTitle">
        <h2 class="section-title" id="cardTitle">${icon('image')}Summary card</h2>
        <p class="muted tiny" style="margin:.4rem 0 1rem">A shareable image for the group chat.</p>
        <div class="card-preview" id="cardPreview"><p class="muted tiny">Drawing…</p></div>
        <div class="btn-row" style="margin-top:1rem">
          <button type="button" class="btn btn-primary" data-action="download-card">${icon('download')}Download PNG</button>
          ${navigator.share ? `<button type="button" class="btn" data-action="share-card">${icon('share')}Share</button>` : ''}
        </div>
      </section>
    </aside>
  </div>`;
}

function receiptText() {
  const { group, tasks, activity } = R.data;
  const S = computeStats(R.data);
  const line = '-'.repeat(40);
  const out = [
    "WHO'S CARRYING? — CONTRIBUTION RECEIPT",
    `${group.course ? `${group.course} · ` : ''}${group.title}`,
    `Receipt ${receiptNo(group)} · issued ${fmtFull.format(new Date())}`,
    group.dueDate ? `Due ${fmtDayYear.format(parseDay(group.dueDate))}` : '',
    line,
    `Effort done: ${S.done}/${S.total} pts · Tasks: ${S.tasksDone}/${S.tasksTotal}`,
    line,
  ];
  for (const r of S.rows) {
    out.push(`${r.m.name}: ${r.done} pts done (${Math.round(r.share * 100)}%), ${r.tasksDone} tasks${r.claimed ? `, ${pts(r.claimed)} in progress` : ''}`);
    for (const t of tasks.filter((x) => x.assigneeId === r.m.id)) {
      out.push(`  ${t.status === 'done' ? '[x]' : '[ ]'} ${t.title} (${pts(t.points)})`);
      for (const ev of t.evidence) out.push(`      ${ev.kind}: ${ev.kind === 'link' ? ev.url : ev.kind === 'file' ? `${location.origin}/files/${ev.fileId}` : ev.note}`);
    }
  }
  if (S.unclaimed.length) { out.push('Up for grabs:'); for (const t of S.unclaimed) out.push(`  [ ] ${t.title} (${pts(t.points)})`); }
  out.push(line, 'Change log (newest first):', ...activity.slice(0, 40).map((a) => `  ${fmtStamp.format(new Date(a.createdAt))} — ${a.text}`));
  out.push(line, `Live copy: ${location.origin}/r/${group.receiptId}`);
  return out.filter((l) => l !== '').join('\n');
}

async function onReceiptClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  if (a === 'print') window.print();
  if (a === 'copy-lecturer') {
    const ok = await copyText(`${location.origin}/r/${R.data.group.receiptId}`);
    toast(ok ? 'Read-only receipt link copied.' : "Couldn't copy — select the link at the bottom of the receipt.");
  }
  if (a === 'copy-text') toast((await copyText(receiptText())) ? 'Receipt copied as plain text.' : "Couldn't copy to the clipboard.", '');
  if (a === 'download-card' || a === 'share-card') {
    if (!R.cardBlob) return toast('The card is still drawing — try again in a second.');
    const fname = `whos-carrying-${R.data.group.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.png`;
    if (a === 'share-card') {
      const file = new File([R.cardBlob], fname, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: R.data.group.title, text: `Who's carrying ${R.data.group.title}?` }); return; }
        catch (err) { if (err.name === 'AbortError') return; }
      }
      toast("Your browser can't share images directly, so we downloaded it instead.");
    }
    const link = Object.assign(document.createElement('a'), { href: R.cardUrl, download: fname });
    document.body.append(link); link.click(); link.remove();
  }
}

/* ---------- summary card (canvas) ---------- */

async function makeCard(data) {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const HAND = 'Kalam, "Segoe Print", cursive';
  const BODY = '"Atkinson Hyperlegible", system-ui, sans-serif';
  const MONO = '"Atkinson Hyperlegible Mono", ui-monospace, monospace';
  await Promise.allSettled([
    document.fonts.load(`700 60px ${HAND}`), document.fonts.load(`700 30px ${BODY}`),
    document.fonts.load(`400 30px ${BODY}`), document.fonts.load(`400 22px ${MONO}`),
  ]);
  const S = computeStats(data);
  const g = data.group;
  const INK = '#1f2b2e', SOFT = '#4e5c5c', TEAL = '#0e4a4c', CREAM = '#f4f0e2', PEN = '#c62f3a';

  const rr = (X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };
  const wrap = (text, maxW, maxLines) => {
    const words = text.split(/\s+/); const lines = []; let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (x.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      let last = lines[maxLines - 1];
      while (x.measureText(`${last}…`).width > maxW && last.length) last = last.slice(0, -1);
      lines[maxLines - 1] = `${last.trimEnd()}…`;
    }
    return lines;
  };
  const shape = (i, cx, cy, size, fill) => {
    x.save(); x.translate(cx - size / 2, cy - size / 2); x.scale(size / 24, size / 24);
    x.fillStyle = fill; x.fill(new Path2D(SHAPES[i % SHAPES.length]), 'evenodd'); x.restore();
  };
  const fit = (text, font, maxW) => {
    x.font = font; let t = text;
    while (x.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -1);
    return t === text ? t : `${t.trimEnd()}…`;
  };

  // Desk + paper
  x.fillStyle = '#ebe5d4'; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(60,50,20,.07)';
  for (let yy = 9; yy < H; yy += 18) for (let xx = 9; xx < W; xx += 18) x.fillRect(xx, yy, 2, 2);
  const P = { x: 56, y: 56, w: W - 112, h: H - 112 };
  x.save(); x.shadowColor = 'rgba(20,30,30,.28)'; x.shadowBlur = 40; x.shadowOffsetY = 14;
  rr(P.x, P.y, P.w, P.h, 26); x.fillStyle = '#fffdf6'; x.fill(); x.restore();

  x.save(); rr(P.x, P.y, P.w, P.h, 26); x.clip();
  const band = 360;
  x.strokeStyle = '#d3e3ef'; x.lineWidth = 2;
  for (let yy = P.y + band + 64; yy < P.y + P.h; yy += 46) { x.beginPath(); x.moveTo(P.x, yy); x.lineTo(P.x + P.w, yy); x.stroke(); }
  x.strokeStyle = '#e4626a'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(P.x + 92, P.y + band); x.lineTo(P.x + 92, P.y + P.h); x.stroke();
  // Book cover band with cloth texture
  x.fillStyle = TEAL; x.fillRect(P.x, P.y, P.w, band);
  x.save(); x.beginPath(); x.rect(P.x, P.y, P.w, band); x.clip();
  x.strokeStyle = 'rgba(255,255,255,.045)'; x.lineWidth = 3;
  for (let i = -band; i < P.w + band; i += 11) { x.beginPath(); x.moveTo(P.x + i, P.y); x.lineTo(P.x + i + band, P.y + band); x.stroke(); }
  x.restore();
  x.fillStyle = '#093638'; x.fillRect(P.x, P.y + band, P.w, 10);
  x.restore();

  // Stuck-on name label
  x.save(); x.translate(P.x + 60, P.y + 44); x.rotate(-0.03);
  x.fillStyle = 'rgba(0,0,0,.25)'; rr(4, 6, 330, 72, 12); x.fill();
  x.fillStyle = '#fffdf6'; rr(0, 0, 330, 72, 12); x.fill();
  x.strokeStyle = TEAL; x.lineWidth = 3; rr(5, 5, 320, 62, 9); x.stroke();
  x.fillStyle = INK; x.font = `700 38px ${HAND}`; x.textBaseline = 'middle'; x.fillText("Who's Carrying?", 24, 40);
  x.restore();

  // Title + meta on the cover
  x.fillStyle = CREAM; x.textBaseline = 'alphabetic';
  x.font = `700 60px ${HAND}`;
  const titleLines = wrap(g.title, P.w - 120, 2);
  // Centre the title between the name label (ends ~y+120) and the meta line (~y+band-60).
  const LH = 66, firstBase = P.y + 120 + (band - 180 - titleLines.length * LH) / 2 + 50;
  titleLines.forEach((l, i) => x.fillText(l, P.x + 60, firstBase + i * LH));
  x.font = `400 28px ${BODY}`; x.fillStyle = 'rgba(244,240,226,.85)';
  const meta = [g.course, g.dueDate && `Due ${fmtDayYear.format(parseDay(g.dueDate))}`, plural(data.members.length, 'member')].filter(Boolean).join('  ·  ');
  x.fillText(fit(meta, `400 28px ${BODY}`, P.w - 120), P.x + 60, P.y + band - 34);

  // Headline numbers
  const left = P.x + 122, right = P.x + P.w - 60, span = right - left;
  let y = P.y + band + 96;
  x.fillStyle = INK; x.font = `700 46px ${HAND}`;
  x.fillText(`${S.done} of ${S.total} effort points done`, left, y);
  y += 44;
  x.fillStyle = SOFT; x.font = `400 27px ${BODY}`;
  x.fillText(`${S.tasksDone} of ${plural(S.tasksTotal, 'task')} finished${S.total ? `  ·  fair share ${Math.round(S.fair * 10) / 10} pts each` : ''}`, left, y);

  // 100% stacked bar of finished work
  y += 34;
  x.save(); rr(left, y, span, 34, 10); x.clip();
  x.fillStyle = '#e8e1cf'; x.fillRect(left, y, span, 34);
  let bx = left;
  for (const r of S.rows) {
    if (!r.done || !S.done) continue;
    const w = (r.done / S.done) * span;
    x.fillStyle = hl(r.m.color).hex; x.fillRect(bx, y, w, 34);
    bx += w;
  }
  x.restore();
  x.strokeStyle = INK; x.lineWidth = 3; rr(left, y, span, 34, 10); x.stroke();

  // One row per member
  const rows = [...S.rows].sort((a, b) => b.done - a.done || b.claimed - a.claimed);
  const top = y + 74, bottom = P.y + P.h - 205;
  const rowH = Math.min(100, (bottom - top) / Math.max(rows.length, 1));
  const nameSize = Math.round(Math.max(18, Math.min(34, rowH * 0.36)));
  const gsz = Math.round(Math.max(22, Math.min(46, rowH * 0.5)));
  const maxDone = Math.max(...rows.map((r) => r.done), 1);
  rows.forEach((r, i) => {
    const ry = top + i * rowH;
    const col = hl(r.m.color).hex;
    const cy = ry + nameSize * 0.7;
    rr(left, cy - gsz / 2, gsz, gsz, 8); x.fillStyle = col; x.fill();
    shape(r.m.color, left + gsz / 2, cy, gsz * 0.62, '#1a1a1a');
    const nx = left + gsz + 18;
    const stat = `${pts(r.done)} · ${Math.round(r.share * 100)}%`;
    x.font = `700 ${nameSize}px ${BODY}`;
    const statW = x.measureText(stat).width;
    x.fillStyle = INK; x.textBaseline = 'middle';
    x.fillText(fit(r.m.leftAt ? `${r.m.name} (left)` : r.m.name, `700 ${nameSize}px ${BODY}`, right - nx - statW - 30), nx, cy);
    x.font = `700 ${nameSize}px ${BODY}`; x.textAlign = 'right'; x.fillText(stat, right, cy); x.textAlign = 'left';
    const barY = cy + nameSize * 0.75, barH = Math.max(5, rowH * 0.16);
    rr(nx, barY, right - nx, barH, barH / 2); x.fillStyle = '#ece6d6'; x.fill();
    if (r.done) { rr(nx, barY, Math.max(barH, ((right - nx) * r.done) / maxDone), barH, barH / 2); x.fillStyle = col; x.fill(); }
    x.textBaseline = 'alphabetic';
  });

  // Teacher's-pen stamp
  const lead = rows.filter((r) => r.done && r.done === rows[0]?.done);
  const stampText = !S.done ? 'Just getting started' : lead.length > 1 ? `Shared carry: ${lead.map((r) => r.m.name).slice(0, 3).join(' & ')}` : `Top carrier: ${lead[0].m.name}`;
  x.save(); x.translate(left + 6, P.y + P.h - 132); x.rotate(-0.045);
  x.font = `700 40px ${HAND}`;
  const sw = Math.min(x.measureText(stampText).width + 48, span - 20);
  x.strokeStyle = PEN; x.lineWidth = 4; rr(0, -44, sw, 66, 14); x.stroke();
  x.fillStyle = PEN; x.fillText(fit(stampText, `700 40px ${HAND}`, sw - 48), 24, 2);
  x.restore();

  // Footer
  x.fillStyle = SOFT; x.font = `400 22px ${MONO}`;
  x.fillText(`${receiptNo(g)}  ·  ${fmtDayYear.format(new Date())}`, left, P.y + P.h - 42);
  x.textAlign = 'right'; x.font = `700 28px ${HAND}`; x.fillStyle = TEAL;
  x.fillText("who's carrying?", right, P.y + P.h - 40); x.textAlign = 'left';

  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  if (!blob) throw new Error('Canvas export failed');
  if (R.cardUrl) URL.revokeObjectURL(R.cardUrl);
  R.cardBlob = blob;
  R.cardUrl = URL.createObjectURL(blob);
  const preview = $('#cardPreview');
  if (preview) {
    const alt = `Summary card for ${g.title}: ${S.done} of ${S.total} points done. ` +
      rows.map((r) => `${r.m.name} ${r.done} points (${Math.round(r.share * 100)}%)`).join(', ') + '.';
    preview.innerHTML = `<img src="${R.cardUrl}" alt="${esc(alt)}" width="1080" height="1350">`;
  }
}

/* ==========================================================================
   Boot
   ========================================================================== */

route();
