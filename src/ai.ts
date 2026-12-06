import Anthropic from '@anthropic-ai/sdk';

const BROKER = process.env.SANTAI_AI_BASE_URL;
const TOKEN = process.env.SANTAI_AI_TOKEN;   // identifies this app; not a provider key
const broker = new Anthropic({ baseURL: BROKER, apiKey: TOKEN });
// A real provider id, billed to the author: use the one they asked for.
const OWN_KEY_MODEL = 'claude-haiku-5-5';
const OWN_KEY_LABEL = 'Claude Haiku 5.5';   // what the app calls that model

export class AiUnavailable extends Error {}
export type Turn = { role: 'user' | 'assistant'; content: string };

let path: { provider: 'santai' | 'own_key'; at: number } = { provider: 'santai', at: 0 };
async function currentProvider() {
  if (Date.now() - path.at < 5_000) return path.provider;
  try {
    const res = await fetch(`${BROKER}/provider`, { headers: { 'x-api-key': TOKEN ?? '' } });
    if (res.ok) path = { provider: (await res.json()).provider, at: Date.now() };
  } catch { /* keep the last answer */ }
  return path.provider;
}

export async function complete(system: string, messages: Turn[], maxTokens = 1024): Promise<string> {
  // The broker caps max_tokens at 2048.
  const max_tokens = Math.min(maxTokens, 2048);
  let msg: Anthropic.Message;
  if ((await currentProvider()) === 'own_key') {
    const key = process.env.ANTHROPIC_API_KEY;
    // Never fall back to the broker here: that would bill the owner for a path they switched off.
    if (!key) throw new AiUnavailable("The app is set to your own API key, but ANTHROPIC_API_KEY isn't set (in the preview it also needs the secret's 'Use in the preview too' switch).");
    msg = await new Anthropic({ apiKey: key }).messages.create({ model: OWN_KEY_MODEL, max_tokens, system, messages });
  } else {
    if (!BROKER || !TOKEN) throw new AiUnavailable('Santai AI is not configured for this app (SANTAI_AI_BASE_URL / SANTAI_AI_TOKEN missing).');
    // Thinking would eat into the broker's 2048-token cap and cut the JSON reply short.
    msg = await broker.messages.create({ model: 'anthropic-claude-bedrock-haiku5.5', max_tokens, system, messages, thinking: { type: 'disabled' } });
  }
  return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
}

export type ModelName = { label: string; identity: string | null };
// The model the app runs on right now, or null if unknown. Own key never asks /model:
// that route applies Santai AI's off switch and budgets, which don't govern the author's key.
export async function currentModelName(): Promise<ModelName | null> {
  if ((await currentProvider()) === 'own_key') return { label: OWN_KEY_LABEL, identity: null };
  try {
    const res = await fetch(`${BROKER}/model`, { headers: { 'x-api-key': TOKEN ?? '' } });
    if (res.ok) { const { label, identity } = await res.json(); return { label, identity }; }
  } catch { /* unknown */ }
  return null;
}

/** True when the error means the author has to act (AI off, budget hit, key missing/rotated). */
export function isAiRefusal(err: unknown): err is Error {
  return err instanceof AiUnavailable ||
    (err instanceof Anthropic.APIError && (err.status === 401 || err.status === 402 || err.status === 403));
}
