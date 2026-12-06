interface Env {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
  SYNC_KV?: {
    get: (key: string, options?: { type?: 'text' | 'arrayBuffer' }) => Promise<string | ArrayBuffer | null>;
    put: (
      key: string,
      value: string | ArrayBuffer,
      options?: { expirationTtl?: number }
    ) => Promise<void>;
    delete: (key: string) => Promise<void>;
  };
}

const memoryStore = new Map<string, { payload: string | ArrayBuffer; isBinary: boolean; expiresAt: number }>();
const SESSION_REGEX = /^[a-f0-9]{16,64}$/i;
const VALID_ROLES = new Set(['offer', 'answer', 'paired']);
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS
    }
  });
}

async function handleSyncPost(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const contentType = request.headers.get('Content-Type') || '';

  // Fast-path: Raw AES-GCM encrypted binary chunk (iv [12B] + ciphertext)
  if (contentType.includes('application/octet-stream')) {
    const sessionId = url.searchParams.get('sessionId') || '';
    const seqParam = url.searchParams.get('seq');

    if (!SESSION_REGEX.test(sessionId) || !seqParam || !/^\d+$/.test(seqParam)) {
      return jsonResponse({ error: 'Invalid binary chunk query' }, 400);
    }

    const buffer = await request.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > 4 * 1024 * 1024) {
      return jsonResponse({ error: 'Invalid chunk byte size' }, 413);
    }

    const storageKey = `airsync:${sessionId}:bin:${seqParam}`;
    if (env.SYNC_KV) {
      await env.SYNC_KV.put(storageKey, buffer, { expirationTtl: 120 });
    } else {
      memoryStore.set(storageKey, {
        payload: buffer,
        isBinary: true,
        expiresAt: Date.now() + 120_000
      });
    }

    return jsonResponse({ ok: true }, 200);
  }

  // Control / Signaling JSON packets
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
        isBinary: false,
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
  const isBin = url.searchParams.get('bin') === '1';

  const hasSeq = seqParam !== null && /^\d+$/.test(seqParam);
  const hasRole = VALID_ROLES.has(role);

  if (!SESSION_REGEX.test(sessionId) || (!hasSeq && !hasRole)) {
    return jsonResponse({ error: 'Invalid query parameters' }, 400);
  }

  // Fast-path: Binary chunk fetch
  if (hasSeq && isBin) {
    const storageKey = `airsync:${sessionId}:bin:${seqParam}`;
    let buf: ArrayBuffer | null = null;

    if (env.SYNC_KV) {
      buf = (await env.SYNC_KV.get(storageKey, { type: 'arrayBuffer' })) as ArrayBuffer | null;
      if (buf) await env.SYNC_KV.delete(storageKey);
    } else {
      const entry = memoryStore.get(storageKey);
      if (entry && entry.isBinary) {
        memoryStore.delete(storageKey);
        if (entry.expiresAt > Date.now()) {
          buf = entry.payload as ArrayBuffer;
        }
      }
    }

    if (!buf) {
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }

    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store'
      }
    });
  }

  const storageKey = hasSeq
    ? `airsync:${sessionId}:seq:${seqParam}`
    : `airsync:${sessionId}:${role}`;
  let raw: string | null = null;

  if (env.SYNC_KV) {
    raw = (await env.SYNC_KV.get(storageKey, { type: 'text' })) as string | null;
    if (raw && (hasSeq || role === 'answer' || role === 'paired')) {
      await env.SYNC_KV.delete(storageKey);
    }
  } else {
    const entry = memoryStore.get(storageKey);
    if (entry && !entry.isBinary) {
      if (hasSeq || role === 'answer' || role === 'paired') {
        memoryStore.delete(storageKey);
      }
      if (entry.expiresAt > Date.now()) {
        raw = entry.payload as string;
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
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (request.method === 'POST') return handleSyncPost(request, env);
      if (request.method === 'GET') return handleSyncGet(url, env);
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    return env.ASSETS.fetch(request);
  }
};