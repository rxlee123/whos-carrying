import { db } from './src/db';
import { SAMPLE_GROUP } from './src/sample';
import { breakdownBrief, BreakdownParseError, snapPoints } from './src/breakdown';
import { isAiRefusal } from './src/ai';
import {
  BrokerError, MAX_FILE_BYTES, completeUpload, freshDownloadUrl, startUpload, uploadErrorResponse,
} from './src/files';

const publicDir = `${import.meta.dir}/public`;
const MAX_MEMBERS = 12;

// ---------- small helpers ----------

const now = () => Date.now();
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function newId(len: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

async function body(req: Request): Promise<any> {
  try { return await req.json(); } catch { throw new HttpError(400, 'Invalid request body.'); }
}

function str(v: unknown, max: number) {
  return typeof v === 'string' ? v.trim().replace(/\s+/g, (m) => (m.includes('\n') ? m : ' ')).slice(0, max) : '';
}
const oneLine = (v: unknown, max: number) => str(v, max).replace(/\s+/g, ' ');
const q = (title: string) => `“${title}”`;
const pts = (n: number) => `${n} pt${n === 1 ? '' : 's'}`;

function validDate(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

// ---------- data access ----------

type Group = {
  id: string; receipt_id: string; title: string; course: string; due_date: string | null; brief: string;
  brief_file_id: string | null; brief_file_name: string | null; summary: string; rev: number;
  is_sample: number; created_at: number; updated_at: number;
};
type Member = { id: number; group_id: string; name: string; color: number; created_at: number; left_at: number | null };
type Task = {
  id: number; group_id: string; title: string; description: string; phase: string; points: number;
  status: 'open' | 'done'; assignee_id: number | null; position: number; source: string;
  created_at: number; done_at: number | null;
};

const getGroup = (id: string) => db.query<Group, [string]>('SELECT * FROM groups WHERE id = ?').get(id);
const getMembers = (gid: string) =>
  db.query<Member, [string]>('SELECT * FROM members WHERE group_id = ? AND left_at IS NULL ORDER BY id').all(gid);
// Includes people who left, for naming them in logs and crediting their finished work.
const getAllMembers = (gid: string) => db.query<Member, [string]>('SELECT * FROM members WHERE group_id = ? ORDER BY id').all(gid);
const getTask = (gid: string, tid: number) =>
  db.query<Task, [number, string]>('SELECT * FROM tasks WHERE id = ? AND group_id = ?').get(tid, gid);

function requireGroup(gid: string) {
  const g = getGroup(gid);
  if (!g) throw new HttpError(404, "We couldn't find that group. Check the link with whoever shared it.");
  return g;
}

function requireMember(gid: string, mid: unknown, what = 'Pick who you are first.') {
  const m = db.query<Member, [number, string]>('SELECT * FROM members WHERE id = ? AND group_id = ? AND left_at IS NULL').get(Number(mid), gid);
  if (!m) throw new HttpError(400, what);
  return m;
}

function bump(gid: string) {
  db.run('UPDATE groups SET rev = rev + 1, updated_at = ? WHERE id = ?', [now(), gid]);
}

function log(gid: string, memberId: number | null, kind: string, text: string) {
  db.run('INSERT INTO activity (group_id, member_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)', [gid, memberId, kind, text, now()]);
}

function nextColor(gid: string) {
  const all = getAllMembers(gid);
  // Prefer a colour nobody has had, so a former member's work stays distinct on the receipt.
  for (const used of [new Set(all.map((m) => m.color)), new Set(all.filter((m) => !m.left_at).map((m) => m.color))]) {
    for (let i = 0; i < MAX_MEMBERS; i++) if (!used.has(i)) return i;
  }
  return 0;
}

function addMember(gid: string, name: string) {
  const members = getMembers(gid);
  if (members.length >= MAX_MEMBERS) throw new HttpError(400, `A group can have up to ${MAX_MEMBERS} members.`);
  if (members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `There's already a “${name}” in this group — pick that name, or add an initial.`);
  }
  // Someone rejoining under the same name gets their old label (and finished work) back.
  const former = getAllMembers(gid).find((m) => m.left_at && m.name.toLowerCase() === name.toLowerCase());
  if (former) {
    const color = members.some((m) => m.color === former.color) ? nextColor(gid) : former.color;
    db.run('UPDATE members SET left_at = NULL, color = ? WHERE id = ?', [color, former.id]);
    return former.id;
  }
  const res = db.run('INSERT INTO members (group_id, name, color, created_at) VALUES (?, ?, ?, ?)', [gid, name, nextColor(gid), now()]);
  return Number(res.lastInsertRowid);
}

function nextPosition(gid: string) {
  const row = db.query<{ p: number | null }, [string]>('SELECT MAX(position) AS p FROM tasks WHERE group_id = ?').get(gid);
  return (row?.p ?? 0) + 1;
}

function state(g: Group, { readOnly = false } = {}) {
  const all = getAllMembers(g.id);
  const members = all.filter((m) => !m.left_at);
  const tasks = db.query<Task, [string]>('SELECT * FROM tasks WHERE group_id = ? ORDER BY position, id').all(g.id);
  const holders = new Set(tasks.map((t) => t.assignee_id));
  const former = all.filter((m) => m.left_at && holders.has(m.id));
  const evidence = db.query<any, [string]>(
    `SELECT e.* FROM evidence e JOIN tasks t ON t.id = e.task_id WHERE t.group_id = ? ORDER BY e.id`,
  ).all(g.id);
  const activity = db.query<any, [string]>(
    'SELECT id, member_id, kind, text, created_at FROM activity WHERE group_id = ? ORDER BY id DESC LIMIT 300',
  ).all(g.id);

  const byTask = new Map<number, any[]>();
  for (const e of evidence) {
    const list = byTask.get(e.task_id) ?? [];
    list.push({
      id: e.id, kind: e.kind, memberId: e.member_id, url: e.url, note: e.note,
      fileId: e.file_id, fileName: e.file_name, createdAt: e.created_at,
    });
    byTask.set(e.task_id, list);
  }

  return {
    readOnly,
    group: {
      // The group id IS the edit link, so the lecturer's read-only receipt never sees it.
      id: readOnly ? null : g.id,
      receiptId: g.receipt_id,
      title: g.title, course: g.course, dueDate: g.due_date, summary: g.summary,
      brief: readOnly ? '' : g.brief,
      briefFile: g.brief_file_id ? { fileId: g.brief_file_id, name: g.brief_file_name } : null,
      rev: g.rev, isSample: Boolean(g.is_sample), createdAt: g.created_at, updatedAt: g.updated_at,
    },
    members: members.map((m) => ({ id: m.id, name: m.name, color: m.color, createdAt: m.created_at })),
    // People who left but still hold finished tasks, so the receipt keeps crediting them.
    formerMembers: former.map((m) => ({ id: m.id, name: m.name, color: m.color, createdAt: m.created_at, leftAt: m.left_at })),
    tasks: tasks.map((t) => ({
      id: t.id, title: t.title, description: t.description, phase: t.phase, points: t.points,
      status: t.status, assigneeId: t.assignee_id, position: t.position, source: t.source,
      createdAt: t.created_at, doneAt: t.done_at, evidence: byTask.get(t.id) ?? [],
    })),
    activity: activity.map((a) => ({ id: a.id, memberId: a.member_id, kind: a.kind, text: a.text, createdAt: a.created_at })),
  };
}

const groupState = (gid: string) => json(state(requireGroup(gid)));

// ---------- route handlers ----------

async function createGroup(req: Request) {
  const b = await body(req);
  const title = oneLine(b.title, 120) || 'Group assignment';
  const creator = oneLine(b.creatorName, 40);
  if (!creator) throw new HttpError(400, 'Add your name so the group knows who started it.');

  let briefFileId: string | null = null, briefFileName: string | null = null;
  if (b.briefFile?.fileId) {
    const f = db.query<any, [string]>('SELECT * FROM files WHERE file_id = ? AND completed = 1').get(String(b.briefFile.fileId));
    if (f) { briefFileId = f.file_id; briefFileName = f.name; }
  }

  const id = newId(10);
  const t = now();
  const teammates: string[] = (Array.isArray(b.teammates) ? b.teammates : [])
    .map((n: unknown) => oneLine(n, 40)).filter(Boolean);

  let memberId = 0;
  db.transaction(() => {
    db.run(
      `INSERT INTO groups (id, receipt_id, title, course, due_date, brief, brief_file_id, brief_file_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, newId(12), title, oneLine(b.course, 60), validDate(b.dueDate), str(b.brief, 40000), briefFileId, briefFileName, t, t],
    );
    memberId = addMember(id, creator);
    log(id, memberId, 'created', `${creator} started the group`);
    const seen = new Set([creator.toLowerCase()]);
    const added: string[] = [];
    for (const name of teammates) {
      if (seen.has(name.toLowerCase()) || seen.size >= MAX_MEMBERS) continue;
      seen.add(name.toLowerCase());
      addMember(id, name);
      added.push(name);
    }
    if (added.length) log(id, memberId, 'member', `${creator} added ${added.join(', ')}`);
  })();

  return json({ groupId: id, memberId }, 201);
}

const SAMPLE_TTL = 7 * 24 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

/** "Try a sample assignment": a ready-made group with some work already claimed and done. */
function createSample() {
  // Samples are throwaway; clear ones nobody has touched in a week.
  db.run('DELETE FROM groups WHERE is_sample = 1 AND updated_at < ?', [now() - SAMPLE_TTL]);
  const S = SAMPLE_GROUP;
  const id = newId(10);
  const t = now();
  const due = new Date(t + S.dueInDays * DAY).toISOString().slice(0, 10);
  // Back-date the history so the change log reads like a group that started two days ago.
  let clock = t - 2 * DAY;
  const tick = (mins: number) => (clock += mins * 60 * 1000);
  const at = (ms: number, mid: number | null, kind: string, text: string) =>
    db.run('INSERT INTO activity (group_id, member_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)', [id, mid, kind, text, ms]);

  let youId = 0;
  db.transaction(() => {
    db.run(
      `INSERT INTO groups (id, receipt_id, title, course, due_date, brief, summary, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, newId(12), S.title, S.course, due, S.brief, S.summary, clock, t],
    );
    const ids = new Map<string, number>();
    S.members.forEach((name, i) => {
      const r = db.run('INSERT INTO members (group_id, name, color, created_at) VALUES (?, ?, ?, ?)', [id, name, i, clock]);
      ids.set(name, Number(r.lastInsertRowid));
    });
    youId = ids.get(S.you)!;
    const [lead, ...rest] = S.members;
    const leadId = ids.get(lead)!;
    at(clock, leadId, 'created', `${lead} started the group`);
    at(tick(1), leadId, 'member', `${lead} added ${rest.join(', ')}`);
    const total = S.tasks.reduce((s, x) => s + x.points, 0);
    at(tick(3), null, 'task', `Sample tasks loaded — ${S.tasks.length} tasks, ${pts(total)}`);

    const insert = db.prepare(
      `INSERT INTO tasks (group_id, title, description, phase, points, status, assignee_id, position, source, created_at, done_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)`,
    );
    const created = clock;
    const taskIds = S.tasks.map((x, i) =>
      Number(insert.run(id, x.title, x.description, x.phase, x.points, 'open', null, i + 1, created, null).lastInsertRowid));
    // Claims first, then hand-ins, so the log tells the story in order.
    S.tasks.forEach((x, i) => {
      if (!x.by) return;
      db.run('UPDATE tasks SET assignee_id = ? WHERE id = ?', [ids.get(x.by)!, taskIds[i]]);
      at(tick(47), ids.get(x.by)!, 'claim', `${x.by} claimed ${q(x.title)} (${pts(x.points)})`);
    });
    S.tasks.forEach((x, i) => {
      if (!x.done || !x.by) return;
      const mid = ids.get(x.by)!;
      const doneAt = tick(9 * 60);
      db.run(`UPDATE tasks SET status = 'done', done_at = ? WHERE id = ?`, [doneAt, taskIds[i]]);
      db.run('INSERT INTO evidence (task_id, member_id, kind, note, created_at) VALUES (?, ?, ?, ?, ?)', [taskIds[i], mid, 'note', x.note ?? '', doneAt]);
      at(doneAt, mid, 'evidence', `${x.by} attached a note to ${q(x.title)}`);
      at(tick(1), mid, 'done', `${x.by} marked ${q(x.title)} done (+${pts(x.points)})`);
    });
  })();
  return json({ groupId: id, memberId: youId }, 201);
}

async function runBreakdown(gid: string, req: Request) {
  const g = requireGroup(gid);
  const b = await body(req);
  const actor = requireMember(gid, b.actorId);
  const brief = (str(b.brief, 40000) || g.brief).trim();
  if (brief.length < 40) throw new HttpError(400, 'The brief is too short to break down — paste the full assignment instructions.');

  let result;
  try {
    result = await breakdownBrief({
      title: g.title, course: g.course, brief, dueDate: g.due_date, memberCount: getMembers(gid).length,
    });
  } catch (err) {
    if (isAiRefusal(err)) {
      console.error('AI refused:', err.message);
      return json({ error: "The AI helper isn't available right now. You can still add tasks by hand." }, 503);
    }
    if (err instanceof BreakdownParseError) {
      console.error('Breakdown parse failed:', err.message);
      return json({ error: "The AI's answer came back garbled. Try again — it usually works on the second go." }, 502);
    }
    console.error('Breakdown failed:', err);
    return json({ error: "Couldn't reach the AI helper. Try again in a moment." }, 502);
  }

  db.transaction(() => {
    // "Redo" only clears work nobody has touched; claimed and finished tasks stay.
    if (b.replace) db.run(`DELETE FROM tasks WHERE group_id = ? AND status = 'open' AND assignee_id IS NULL`, [gid]);
    let pos = nextPosition(gid);
    const t = now();
    const insert = db.prepare(
      `INSERT INTO tasks (group_id, title, description, phase, points, position, source, created_at) VALUES (?, ?, ?, ?, ?, ?, 'ai', ?)`,
    );
    for (const task of result.tasks) insert.run(gid, task.title, task.description, task.phase, task.points, pos++, t);
    db.run('UPDATE groups SET brief = ?, summary = ? WHERE id = ?', [brief, result.summary || g.summary, gid]);
    // A brief uploaded from the board (rather than at creation) is kept so the group can open the original.
    const f = b.briefFile?.fileId &&
      db.query<any, [string]>('SELECT * FROM files WHERE file_id = ? AND completed = 1').get(String(b.briefFile.fileId));
    if (f) db.run('UPDATE groups SET brief_file_id = ?, brief_file_name = ? WHERE id = ?', [f.file_id, f.name, gid]);
    const total = result.tasks.reduce((s, x) => s + x.points, 0);
    log(gid, actor.id, 'ai', `${actor.name} had AI break down the brief — ${result.tasks.length} tasks, ${pts(total)}`);
    bump(gid);
  })();
  return groupState(gid);
}

async function updateGroup(gid: string, req: Request) {
  const g = requireGroup(gid);
  const b = await body(req);
  const actor = requireMember(gid, b.actorId);
  const title = b.title !== undefined ? oneLine(b.title, 120) || g.title : g.title;
  const course = b.course !== undefined ? oneLine(b.course, 60) : g.course;
  const due = b.dueDate !== undefined ? validDate(b.dueDate) : g.due_date;
  const brief = b.brief !== undefined ? str(b.brief, 40000) : g.brief;
  db.transaction(() => {
    db.run('UPDATE groups SET title = ?, course = ?, due_date = ?, brief = ? WHERE id = ?', [title, course, due, brief, gid]);
    const changes = [
      title !== g.title && 'title', course !== g.course && 'course', due !== g.due_date && 'due date', brief !== g.brief && 'brief',
    ].filter(Boolean);
    if (changes.length) log(gid, actor.id, 'group', `${actor.name} updated the ${changes.join(', ')}`);
    bump(gid);
  })();
  return groupState(gid);
}

async function joinGroup(gid: string, req: Request) {
  requireGroup(gid);
  const b = await body(req);
  const name = oneLine(b.name, 40);
  if (!name) throw new HttpError(400, 'Enter a name.');
  const actor = b.actorId ? requireMember(gid, b.actorId) : null;
  let memberId = 0;
  db.transaction(() => {
    memberId = addMember(gid, name);
    log(gid, actor?.id ?? memberId, 'member', actor ? `${actor.name} added ${name}` : `${name} joined the group`);
    bump(gid);
  })();
  return json({ memberId, state: state(requireGroup(gid)) }, 201);
}

async function updateMember(gid: string, mid: number, req: Request) {
  requireGroup(gid);
  const b = await body(req);
  const actor = requireMember(gid, b.actorId);
  const m = requireMember(gid, mid, 'That member is no longer in the group.');
  const name = oneLine(b.name, 40);
  if (!name) throw new HttpError(400, 'Enter a name.');
  if (getMembers(gid).some((x) => x.id !== m.id && x.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `There's already a “${name}” in this group.`);
  }
  if (name !== m.name) {
    db.transaction(() => {
      db.run('UPDATE members SET name = ? WHERE id = ?', [name, m.id]);
      log(gid, actor.id, 'member', actor.id === m.id ? `${m.name} now goes by ${name}` : `${actor.name} renamed ${m.name} to ${name}`);
      bump(gid);
    })();
  }
  return groupState(gid);
}

function removeMember(gid: string, mid: number, actorId: unknown) {
  requireGroup(gid);
  const actor = requireMember(gid, actorId);
  const m = requireMember(gid, mid, 'That member is no longer in the group.');
  if (actor.id === m.id) return leaveGroup(gid, m);
  const done = db.query<{ n: number }, [string, number]>(
    `SELECT COUNT(*) AS n FROM tasks WHERE group_id = ? AND assignee_id = ? AND status = 'done'`,
  ).get(gid, m.id)!.n;
  // Removing someone with finished work would erase it from the receipt.
  if (done > 0) throw new HttpError(409, `${m.name} has finished tasks on the receipt, so they can't be removed. Rename them instead if needed.`);
  db.transaction(() => {
    const released = db.run(`UPDATE tasks SET assignee_id = NULL WHERE group_id = ? AND assignee_id = ?`, [gid, m.id]).changes;
    db.run('DELETE FROM members WHERE id = ?', [m.id]);
    log(gid, actor.id, 'member', `${actor.name} removed ${m.name}` + (released ? ` — ${released} task${released === 1 ? '' : 's'} back up for grabs` : ''));
    bump(gid);
  })();
  return groupState(gid);
}

/** Leaving hands back unfinished tasks; finished ones stay credited to the leaver on the receipt. */
function leaveGroup(gid: string, m: Member) {
  db.transaction(() => {
    const released = db.run(`UPDATE tasks SET assignee_id = NULL WHERE group_id = ? AND assignee_id = ? AND status = 'open'`, [gid, m.id]).changes;
    const kept = db.query<{ n: number }, [string, number]>(
      `SELECT COUNT(*) AS n FROM tasks WHERE group_id = ? AND assignee_id = ? AND status = 'done'`,
    ).get(gid, m.id)!.n;
    db.run('UPDATE members SET left_at = ? WHERE id = ?', [now(), m.id]);
    const notes = [
      released && `${released} task${released === 1 ? '' : 's'} back up for grabs`,
      kept && `${kept} finished task${kept === 1 ? '' : 's'} stay${kept === 1 ? 's' : ''} on the receipt`,
    ].filter(Boolean);
    log(gid, m.id, 'member', `${m.name} left the group${notes.length ? ` — ${notes.join(', ')}` : ''}`);
    bump(gid);
  })();
  return groupState(gid);
}

async function createTask(gid: string, req: Request) {
  requireGroup(gid);
  const b = await body(req);
  const actor = requireMember(gid, b.actorId);
  const title = oneLine(b.title, 120);
  if (!title) throw new HttpError(400, 'Give the task a title.');
  const points = snapPoints(b.points);
  db.transaction(() => {
    db.run(
      `INSERT INTO tasks (group_id, title, description, phase, points, position, source, created_at) VALUES (?, ?, ?, ?, ?, ?, 'manual', ?)`,
      [gid, title, str(b.description, 600), oneLine(b.phase, 24), points, nextPosition(gid), now()],
    );
    log(gid, actor.id, 'task', `${actor.name} added ${q(title)} (${pts(points)})`);
    bump(gid);
  })();
  return groupState(gid);
}

async function updateTask(gid: string, tid: number, req: Request) {
  requireGroup(gid);
  const b = await body(req);
  const actor = requireMember(gid, b.actorId);
  const t = getTask(gid, tid);
  if (!t) throw new HttpError(404, 'That task was deleted by someone else.');

  const next = { ...t };
  if (b.title !== undefined) next.title = oneLine(b.title, 120) || t.title;
  if (b.description !== undefined) next.description = str(b.description, 600);
  if (b.phase !== undefined) next.phase = oneLine(b.phase, 24);
  if (b.points !== undefined) next.points = snapPoints(b.points);
  // Leaving the holder unchanged is fine even if they've since left the group.
  if (b.assigneeId !== undefined && !(b.assigneeId !== null && Number(b.assigneeId) === t.assignee_id)) {
    next.assignee_id = b.assigneeId === null ? null : requireMember(gid, b.assigneeId, 'That member is no longer in the group.').id;
  }
  if (b.status === 'done' || b.status === 'open') next.status = b.status;
  // Finishing an unclaimed task credits whoever finished it.
  if (next.status === 'done' && next.assignee_id === null) next.assignee_id = actor.id;
  next.done_at = next.status === 'done' ? (t.status === 'done' ? t.done_at : now()) : null;

  const names = new Map(getAllMembers(gid).map((m) => [m.id, m.name]));
  const lines: [string, string][] = [];
  const edits: string[] = [];
  if (next.title !== t.title) edits.push(`renamed it from ${q(t.title)}`);
  if (next.points !== t.points) edits.push(`points ${t.points} → ${next.points}`);
  if (next.description !== t.description) edits.push('description');
  if (next.phase !== t.phase) edits.push(`phase → ${next.phase || 'none'}`);
  if (edits.length) lines.push(['edit', `${actor.name} edited ${q(next.title)}: ${edits.join(', ')}`]);

  if (next.assignee_id !== t.assignee_id) {
    const to = next.assignee_id ? names.get(next.assignee_id)! : null;
    const from = t.assignee_id ? names.get(t.assignee_id) ?? 'someone' : null;
    if (to && next.assignee_id === actor.id) lines.push(['claim', `${actor.name} claimed ${q(next.title)} (${pts(next.points)})${from ? ` from ${from}` : ''}`]);
    else if (to) lines.push(['assign', `${actor.name} assigned ${q(next.title)} to ${to}${from ? ` (was ${from})` : ''}`]);
    else if (t.assignee_id === actor.id) lines.push(['release', `${actor.name} released ${q(next.title)}`]);
    else lines.push(['release', `${actor.name} unassigned ${from} from ${q(next.title)}`]);
  }
  if (next.status !== t.status) {
    if (next.status === 'done') {
      const owner = names.get(next.assignee_id!) ?? actor.name;
      lines.push(['done', `${actor.name} marked ${q(next.title)} done${owner !== actor.name ? ` for ${owner}` : ''} (+${pts(next.points)})`]);
    } else lines.push(['reopen', `${actor.name} reopened ${q(next.title)}`]);
  }

  if (lines.length) {
    db.transaction(() => {
      db.run(
        `UPDATE tasks SET title = ?, description = ?, phase = ?, points = ?, assignee_id = ?, status = ?, done_at = ? WHERE id = ?`,
        [next.title, next.description, next.phase, next.points, next.assignee_id, next.status, next.done_at, t.id],
      );
      for (const [kind, text] of lines) log(gid, actor.id, kind, text);
      bump(gid);
    })();
  }
  return groupState(gid);
}

function deleteTask(gid: string, tid: number, actorId: unknown) {
  requireGroup(gid);
  const actor = requireMember(gid, actorId);
  const t = getTask(gid, tid);
  if (!t) return groupState(gid);
  db.transaction(() => {
    db.run('DELETE FROM tasks WHERE id = ?', [t.id]);
    log(gid, actor.id, 'delete', `${actor.name} deleted ${q(t.title)} (${pts(t.points)})`);
    bump(gid);
  })();
  return groupState(gid);
}

async function fairSplit(gid: string, req: Request) {
  requireGroup(gid);
  const b = await body(req);
  const actor = requireMember(gid, b.actorId);
  const members = getMembers(gid);
  if (members.length < 2) throw new HttpError(400, 'Add your teammates first — Fair split needs at least two people.');
  const tasks = db.query<Task, [string]>('SELECT * FROM tasks WHERE group_id = ? ORDER BY position, id').all(gid);
  const open = tasks.filter((t) => t.status === 'open' && t.assignee_id === null);
  if (!open.length) throw new HttpError(400, 'Every task is already claimed.');

  // Greedy balancing: biggest task first, always to whoever currently has the lightest load.
  const load = new Map(members.map((m) => [m.id, { points: 0, count: 0 }]));
  for (const t of tasks) if (t.assignee_id && load.has(t.assignee_id)) {
    const l = load.get(t.assignee_id)!; l.points += t.points; l.count++;
  }
  const order = [...open].sort((a, z) => z.points - a.points || a.position - z.position);
  const plan: [number, number][] = [];
  for (const t of order) {
    const pick = members.reduce((best, m) => {
      const lm = load.get(m.id)!, lb = load.get(best.id)!;
      return lm.points < lb.points || (lm.points === lb.points && lm.count < lb.count) ? m : best;
    });
    const l = load.get(pick.id)!; l.points += t.points; l.count++;
    plan.push([t.id, pick.id]);
  }

  db.transaction(() => {
    const upd = db.prepare('UPDATE tasks SET assignee_id = ? WHERE id = ?');
    for (const [tid, mid] of plan) upd.run(mid, tid);
    const share = members.map((m) => `${m.name} ${load.get(m.id)!.points}`).join(' · ');
    log(gid, actor.id, 'split', `${actor.name} ran Fair split on ${plan.length} open task${plan.length === 1 ? '' : 's'} (loads now: ${share} pts)`);
    bump(gid);
  })();
  return groupState(gid);
}

function normaliseUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch { return null; }
}

async function addEvidence(gid: string, tid: number, req: Request) {
  requireGroup(gid);
  const b = await body(req);
  const actor = requireMember(gid, b.actorId);
  const t = getTask(gid, tid);
  if (!t) throw new HttpError(404, 'That task was deleted by someone else.');

  let row: { kind: string; url: string | null; fileId: string | null; fileName: string | null; note: string | null; label: string };
  if (b.kind === 'link') {
    const url = normaliseUrl(String(b.url ?? ''));
    if (!url) throw new HttpError(400, "That doesn't look like a web link. Paste the full address, e.g. https://docs.google.com/…");
    row = { kind: 'link', url, fileId: null, fileName: null, note: str(b.note, 200) || null, label: `a link (${new URL(url).hostname.replace(/^www\./, '')})` };
  } else if (b.kind === 'file') {
    const f = db.query<any, [string]>('SELECT * FROM files WHERE file_id = ? AND completed = 1').get(String(b.fileId ?? ''));
    if (!f) throw new HttpError(400, "That upload didn't finish. Try attaching the file again.");
    row = { kind: 'file', url: null, fileId: f.file_id, fileName: f.name, note: str(b.note, 200) || null, label: `the file ${f.name}` };
  } else if (b.kind === 'note') {
    const note = str(b.note, 1000);
    if (!note) throw new HttpError(400, 'Write a short note about what you did.');
    row = { kind: 'note', url: null, fileId: null, fileName: null, note, label: 'a note' };
  } else {
    throw new HttpError(400, 'Choose a link, a file or a note.');
  }

  db.transaction(() => {
    db.run(
      'INSERT INTO evidence (task_id, member_id, kind, url, file_id, file_name, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [t.id, actor.id, row.kind, row.url, row.fileId, row.fileName, row.note, now()],
    );
    log(gid, actor.id, 'evidence', `${actor.name} attached ${row.label} to ${q(t.title)}`);
    bump(gid);
  })();
  return groupState(gid);
}

function deleteEvidence(gid: string, tid: number, eid: number, actorId: unknown) {
  requireGroup(gid);
  const actor = requireMember(gid, actorId);
  const t = getTask(gid, tid);
  const e = t && db.query<any, [number, number]>('SELECT * FROM evidence WHERE id = ? AND task_id = ?').get(eid, t.id);
  if (!t || !e) return groupState(gid);
  db.transaction(() => {
    db.run('DELETE FROM evidence WHERE id = ?', [e.id]);
    const what = e.kind === 'file' ? `the file ${e.file_name}` : e.kind === 'link' ? 'a link' : 'a note';
    log(gid, actor.id, 'evidence', `${actor.name} removed ${what} from ${q(t.title)}`);
    bump(gid);
  })();
  return groupState(gid);
}

async function beginUpload(req: Request) {
  const b = await body(req);
  const filename = oneLine(b.filename, 200) || 'file';
  const contentType = oneLine(b.contentType, 120) || 'application/octet-stream';
  const sizeBytes = Number(b.sizeBytes);
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) throw new HttpError(400, 'That file is empty.');
  if (sizeBytes > MAX_FILE_BYTES) throw new HttpError(422, 'That file is too big — the limit is 35 MB.');
  try {
    const up = await startUpload(filename, contentType, sizeBytes);
    db.run('INSERT OR REPLACE INTO files (file_id, name, content_type, size_bytes, completed, created_at) VALUES (?, ?, ?, ?, 0, ?)',
      [up.fileId, filename, contentType, sizeBytes, now()]);
    return json({ fileId: up.fileId, uploadUrl: up.uploadUrl, headers: up.headers });
  } catch (err) {
    if (err instanceof BrokerError) return uploadErrorResponse(err);
    throw err;
  }
}

async function finishUpload(fileId: string) {
  const f = db.query<any, [string]>('SELECT * FROM files WHERE file_id = ?').get(fileId);
  if (!f) throw new HttpError(404, 'Unknown upload.');
  try {
    await completeUpload(fileId);
  } catch (err) {
    if (err instanceof BrokerError) return uploadErrorResponse(err);
    throw err;
  }
  db.run('UPDATE files SET completed = 1 WHERE file_id = ?', [fileId]);
  return json({ fileId, name: f.name });
}

async function serveFile(fileId: string) {
  const f = db.query<any, [string]>('SELECT * FROM files WHERE file_id = ? AND completed = 1').get(fileId);
  if (!f) return new Response('File not found', { status: 404 });
  try {
    return Response.redirect(await freshDownloadUrl(fileId), 302);
  } catch (err) {
    if (!(err instanceof BrokerError)) throw err;
    if (err.status === 401 || err.status === 403) console.error('File broker refused:', err.message);
    return new Response('File not available', { status: err.status === 404 ? 404 : 503 });
  }
}

// ---------- static files ----------

const indexHtml = () => new Response(Bun.file(`${publicDir}/index.html`), {
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
});

async function serveStatic(pathname: string) {
  if (pathname.includes('..')) return null;
  const file = Bun.file(`${publicDir}${pathname}`);
  if (pathname !== '/' && (await file.exists())) {
    return new Response(file, { headers: { 'Cache-Control': 'no-cache' } });
  }
  return null;
}

// ---------- router ----------

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;
  let r: RegExpMatchArray | null;

  if (p.startsWith('/api/')) {
    if (p === '/api/health') return json({ ok: true });
    if (p === '/api/groups' && m === 'POST') return createGroup(req);
    if (p === '/api/sample' && m === 'POST') return createSample();
    if (p === '/api/uploads' && m === 'POST') return beginUpload(req);
    if ((r = p.match(/^\/api\/uploads\/([^/]+)\/complete$/)) && m === 'POST') return finishUpload(decodeURIComponent(r[1]));

    if ((r = p.match(/^\/api\/receipts\/([a-z0-9]+)$/)) && m === 'GET') {
      const g = db.query<Group, [string]>('SELECT * FROM groups WHERE receipt_id = ?').get(r[1]);
      if (!g) throw new HttpError(404, "This receipt link doesn't exist (anymore).");
      return json(state(g, { readOnly: true }));
    }

    if ((r = p.match(/^\/api\/groups\/([a-z0-9]+)(\/.*)?$/))) {
      const gid = r[1];
      const rest = r[2] ?? '';
      const actor = url.searchParams.get('actor');
      let s: RegExpMatchArray | null;

      if (rest === '' && m === 'GET') {
        const g = requireGroup(gid);
        if (url.searchParams.get('rev') === String(g.rev)) return json({ unchanged: true, rev: g.rev });
        return json(state(g));
      }
      if (rest === '' && m === 'PATCH') return updateGroup(gid, req);
      if (rest === '/breakdown' && m === 'POST') return runBreakdown(gid, req);
      if (rest === '/fair-split' && m === 'POST') return fairSplit(gid, req);
      if (rest === '/members' && m === 'POST') return joinGroup(gid, req);
      if ((s = rest.match(/^\/members\/(\d+)$/))) {
        if (m === 'PATCH') return updateMember(gid, Number(s[1]), req);
        if (m === 'DELETE') return removeMember(gid, Number(s[1]), actor);
      }
      if (rest === '/tasks' && m === 'POST') return createTask(gid, req);
      if ((s = rest.match(/^\/tasks\/(\d+)$/))) {
        if (m === 'PATCH') return updateTask(gid, Number(s[1]), req);
        if (m === 'DELETE') return deleteTask(gid, Number(s[1]), actor);
      }
      if ((s = rest.match(/^\/tasks\/(\d+)\/evidence$/)) && m === 'POST') return addEvidence(gid, Number(s[1]), req);
      if ((s = rest.match(/^\/tasks\/(\d+)\/evidence\/(\d+)$/)) && m === 'DELETE') {
        return deleteEvidence(gid, Number(s[1]), Number(s[2]), actor);
      }
    }
    return json({ error: 'Not found' }, 404);
  }

  if ((r = p.match(/^\/files\/([^/]+)$/)) && m === 'GET') return serveFile(decodeURIComponent(r[1]));

  if (m === 'GET' || m === 'HEAD') {
    const asset = await serveStatic(p);
    if (asset) return asset;
    // App routes (/, /new, /groups, /g/:id, /g/:id/receipt, /r/:id) all boot the same page.
    if (p === '/' || p === '/new' || p === '/groups' || /^\/(g|r)\/[a-z0-9]+(\/receipt)?\/?$/.test(p)) return indexHtml();
  }
  return new Response('Not found', { status: 404 });
}

const port = Number(process.env.PORT) || 3000;

export default {
  port,
  hostname: '0.0.0.0',
  async fetch(req: Request) {
    try {
      return await route(req);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'Something went wrong on our side. Please try again.' }, 500);
    }
  },
};

console.log(`Who's Carrying? listening on :${port}`);
