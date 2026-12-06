interface Env {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
  SYNC_KV?: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
    delete: (key: string) => Promise<void>;
  };
}

const memoryStore = new Map<string, { payload: string; expiresAt: number }>();
const SESSION_REGEX = /^[a-f0-9]{16,64}$/i;
const VALID_ROLES = new Set(['offer', 'answer', 'paired']);

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });
}

async function handleSyncPost(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json()) as {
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
      return jsonResponse({ error: 'Invalid sync payload' }, 400);
    }

    if (body.ciphertext.length > 2_000_000) {
      return jsonResponse({ error: 'Chunk exceeds size limit' }, 413);
    }

    const serialized = JSON.stringify({ iv: body.iv, ciphertext: body.ciphertext });
    const storageKey = hasSeq
      ? `airsync:${body.sessionId}:seq:${body.seq}`
      : `airsync:${body.sessionId}:${body.role}`;
    const ttlSeconds = body.role === 'offer' ? 300 : 120;

    if (env.SYNC_KV) {
      await env.SYNC_KV.put(storageKey, serialized, { expirationTtl: ttlSeconds });
    } else {
      memoryStore.set(storageKey, {
        payload: serialized,
        expiresAt: Date.now() + ttlSeconds * 1000
      });
    }

    return jsonResponse({ ok: true }, 200);
  } catch {
    return jsonResponse({ error: 'Malformed request' }, 400);
  }
}

async function handleSyncGet(url: URL, env: Env): Promise<Response> {
  const sessionId = url.searchParams.get('sessionId') || '';
  const role = url.searchParams.get('role') || '';
  const seqParam = url.searchParams.get('seq');

  const hasSeq = seqParam !== null && /^\d+$/.test(seqParam);
  const hasRole = VALID_ROLES.has(role);

  if (!SESSION_REGEX.test(sessionId) || (!hasSeq && !hasRole)) {
    return jsonResponse({ error: 'Invalid query parameters' }, 400);
  }

  const storageKey = hasSeq
    ? `airsync:${sessionId}:seq:${seqParam}`
    : `airsync:${sessionId}:${role}`;
  let raw: string | null = null;

  if (env.SYNC_KV) {
    raw = await env.SYNC_KV.get(storageKey);
    if (raw && (hasSeq || role === 'answer' || role === 'paired')) {
      await env.SYNC_KV.delete(storageKey);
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
    return jsonResponse({ ready: false }, 200);
  }

  return jsonResponse({ ready: true, ...JSON.parse(raw) }, 200);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/sync') {
      if (request.method === 'POST') return handleSyncPost(request, env);
      if (request.method === 'GET') return handleSyncGet(url, env);
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    return env.ASSETS.fetch(request);
  }
};