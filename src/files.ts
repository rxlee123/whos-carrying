// Hub's file broker: the browser uploads straight to storage with a presigned URL,
// we only ever keep the fileId. Never write uploads to disk — they'd vanish on redeploy.
const FILES = process.env.SANTAI_FILES_BASE_URL;
const auth = { Authorization: `Bearer ${process.env.SANTAI_FILES_TOKEN}` };

export const MAX_FILE_BYTES = 35 * 1024 * 1024;

export class BrokerError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function broker(path: string, init: RequestInit = {}) {
  if (!FILES || !process.env.SANTAI_FILES_TOKEN) throw new BrokerError('File storage is not configured for this app.', 403);
  const res = await fetch(`${FILES}${path}`, { ...init, headers: { ...auth, ...init.headers } });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = body.error ?? body.message ?? `File storage error ${res.status}`;
    throw new BrokerError(message, res.status);
  }
  return body;
}

export async function startUpload(filename: string, contentType: string, sizeBytes: number) {
  return broker('/v1/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, contentType: contentType || 'application/octet-stream', sizeBytes }),
  }) as Promise<{ fileId: string; uploadUrl: string; headers: Record<string, string> }>;
}

export async function completeUpload(fileId: string) {
  return broker(`/v1/uploads/${encodeURIComponent(fileId)}/complete`, { method: 'POST' });
}

export async function freshDownloadUrl(fileId: string): Promise<string> {
  const { downloadUrl } = await broker(`/v1/files/${encodeURIComponent(fileId)}`);
  return downloadUrl;
}

/** Turns a broker failure into what the visitor should see; logs the author-facing ones. */
export function uploadErrorResponse(err: BrokerError) {
  if (err.status === 401 || err.status === 403) {
    console.error('File broker refused:', err.message);
    return Response.json({ error: "Uploads aren't available right now." }, { status: 503 });
  }
  if (err.status === 413) return Response.json({ error: "This group's file storage is full or busy right now. Try a link instead, or try again later." }, { status: 413 });
  if (err.status === 422) return Response.json({ error: 'That file is too big — the limit is 35 MB.' }, { status: 422 });
  console.error('File broker error:', err.status, err.message);
  return Response.json({ error: 'The upload failed. Please try again.' }, { status: 502 });
}
