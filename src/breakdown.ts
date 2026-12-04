import { complete } from './ai';

export const POINT_SCALE = [1, 2, 3, 5, 8];
const PHASES = ['Planning', 'Research', 'Data', 'Writing', 'Build', 'Design', 'Presentation', 'Editing', 'Admin'];

export type DraftTask = { title: string; description: string; points: number; phase: string };
export type Breakdown = { summary: string; tasks: DraftTask[] };

export class BreakdownParseError extends Error {}

const SYSTEM = `You split university group assignment briefs into fair, claimable tasks for a student team.

Return ONLY a JSON object, no prose and no code fences, shaped exactly like:
{"summary": string, "tasks": [{"title": string, "description": string, "points": number, "phase": string}]}

Rules:
- "summary": one plain sentence (max 30 words) saying what the group must hand in.
- 6 to 16 tasks that together cover EVERY deliverable, required section and marking criterion in the brief.
- Each task is something ONE student can own end to end. Titles start with a verb, max 60 characters.
- "description": one sentence (max 25 words) saying what "done" looks like, naming the concrete output (word count, slides, file).
- "points" is relative effort on this scale only: 1 = under an hour, 2 = a couple of hours, 3 = about half a day, 5 = about a full day, 8 = several days. Never more than 8 — split bigger work.
- Include the unglamorous work groups forget: compiling and formatting the final document, referencing, proofreading, rehearsing, submitting.
- Spread the effort so the total can be shared roughly evenly by the group size given.
- "phase" is one of: ${PHASES.join(', ')}.
- Write in the same language as the brief. Do not invent requirements the brief doesn't imply.`;

export async function breakdownBrief(input: {
  title: string; course: string; brief: string; dueDate: string | null; memberCount: number;
}): Promise<Breakdown> {
  const brief = input.brief.trim().slice(0, 16000);
  const user = [
    `Assignment title: ${input.title || '(untitled)'}`,
    input.course ? `Course: ${input.course}` : '',
    input.dueDate ? `Due date: ${input.dueDate}` : '',
    `Group size: ${Math.max(2, input.memberCount)} students`,
    '',
    'Brief:',
    '"""',
    brief,
    '"""',
  ].filter((l) => l !== '').join('\n');

  // Models occasionally return a cut-off or chatty reply; one quiet retry fixes almost all of them.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await complete(SYSTEM, [{ role: 'user', content: user }], 2048);
    try {
      return normalise(parseJsonObject(text));
    } catch (err) {
      if (!(err instanceof BreakdownParseError)) throw err;
      console.warn(`Breakdown attempt ${attempt + 1} unreadable: ${err.message} — reply started ${JSON.stringify(text.slice(0, 120))}`);
      lastErr = err;
    }
  }
  throw lastErr;
}

export function parseJsonObject(text: string): any {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  if (start === -1) throw new BreakdownParseError('No JSON object in the model reply');
  const end = cleaned.lastIndexOf('}');
  if (end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* try salvaging below */ }
  }
  return salvage(cleaned.slice(start));
}

/** Recovers the complete task objects from a reply that was cut off mid-way. */
function salvage(text: string): any {
  const summary = text.match(/"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1] ?? '';
  const arr = text.indexOf('[', text.indexOf('"tasks"'));
  if (arr === -1) throw new BreakdownParseError('The model reply was not valid JSON');
  const tasks: any[] = [];
  let depth = 0, inStr = false, esc = false, objStart = -1;
  for (let i = arr + 1; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') { if (depth++ === 0) objStart = i; }
    else if (c === '}' && --depth === 0 && objStart !== -1) {
      try { tasks.push(JSON.parse(text.slice(objStart, i + 1))); } catch { /* skip a broken one */ }
      objStart = -1;
    } else if (c === ']' && depth === 0) break;
  }
  if (!tasks.length) throw new BreakdownParseError('The model reply was not valid JSON');
  let parsedSummary = '';
  try { parsedSummary = JSON.parse(`"${summary}"`); } catch { /* leave it empty */ }
  return { summary: parsedSummary, tasks };
}

export function snapPoints(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return 2;
  return POINT_SCALE.reduce((best, p) => (Math.abs(p - v) < Math.abs(best - v) ? p : best), POINT_SCALE[0]);
}

function normalisePhase(p: unknown): string {
  const s = String(p ?? '').trim().toLowerCase();
  return PHASES.find((x) => x.toLowerCase() === s) ?? (s ? s[0].toUpperCase() + s.slice(1, 20) : '');
}

function normalise(raw: any): Breakdown {
  const list = Array.isArray(raw?.tasks) ? raw.tasks : [];
  const tasks: DraftTask[] = list
    .map((t: any) => ({
      title: String(t?.title ?? '').trim().slice(0, 120),
      description: String(t?.description ?? '').trim().slice(0, 600),
      points: snapPoints(t?.points),
      phase: normalisePhase(t?.phase),
    }))
    .filter((t: DraftTask) => t.title)
    .slice(0, 24);
  if (!tasks.length) throw new BreakdownParseError('The model returned no tasks');
  return { summary: String(raw?.summary ?? '').trim().slice(0, 300), tasks };
}
