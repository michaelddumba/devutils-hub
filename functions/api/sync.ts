interface Env {
  SYNC_KV?: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
    delete: (key: string) => Promise<void>;
  };
}

const memoryStore = new Map<string, { payload: string; expiresAt: number }>();
const SESSION_REGEX = /^[a-f0-9]{16,64}$/i;
const VALID_ROLES = new Set(['offer', 'answer', 'paired']);

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const body = (await context.request.json()) as {
      sessionId?: string;
      role?: string;
      seq?: number;
      iv?: string;
      ciphertext?: string;
    };

    const hasSeq = typeof body.seq === 'number' && Number.isInteger(body.seq) && body.seq >= 0;
    const hasRole = typeof body.role === 'string' && VALID_ROLES.has(body.role);

    if (
      !body.sessionId ||
      !SESSION_REGEX.test(body.sessionId) ||
      (!hasSeq && !hasRole) ||
      !body.iv ||
      !body.ciphertext
    ) {
      return new Response(JSON.stringify({ error: 'Invalid sync payload' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Cap single encrypted chunk to ~1.5 MB
    if (body.ciphertext.length > 2_000_000) {
      return new Response(JSON.stringify({ error: 'Chunk exceeds size limit' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const serialized = JSON.stringify({ iv: body.iv, ciphertext: body.ciphertext });
    const storageKey = hasSeq
      ? `airsync:${body.sessionId}:seq:${body.seq}`
      : `airsync:${body.sessionId}:${body.role}`;
    const ttlSeconds = body.role === 'offer' ? 300 : 120;

    if (context.env.SYNC_KV) {
      await context.env.SYNC_KV.put(storageKey, serialized, { expirationTtl: ttlSeconds });
    } else {
      memoryStore.set(storageKey, { payload: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Malformed request' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const url = new URL(context.request.url);
  const sessionId = url.searchParams.get('sessionId') || '';
  const role = url.searchParams.get('role') || '';
  const seqParam = url.searchParams.get('seq');

  const hasSeq = seqParam !== null && /^\d+$/.test(seqParam);
  const hasRole = VALID_ROLES.has(role);

  if (!SESSION_REGEX.test(sessionId) || (!hasSeq && !hasRole)) {
    return new Response(JSON.stringify({ error: 'Invalid query parameters' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const storageKey = hasSeq
    ? `airsync:${sessionId}:seq:${seqParam}`
    : `airsync:${sessionId}:${role}`;
  let raw: string | null = null;

  if (context.env.SYNC_KV) {
    raw = await context.env.SYNC_KV.get(storageKey);
    if (raw && (hasSeq || role === 'answer' || role === 'paired')) {
      await context.env.SYNC_KV.delete(storageKey);
    }
  } else {
    const entry = memoryStore.get(storageKey);
    if (entry) {
      if (hasSeq || role === 'answer' || role === 'paired') {
        memoryStore.delete(storageKey);
      }
      if (entry.expiresAt > Date.now()) {
        raw = entry.payload;
      } else {
        memoryStore.delete(storageKey);
      }
    }
  }

  if (!raw) {
    return new Response(JSON.stringify({ ready: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    });
  }

  return new Response(JSON.stringify({ ready: true, ...JSON.parse(raw) }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
};