import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@astrojs/tailwind';

function airSyncDevRelay() {
  const store = new Map();
  const SESSION_REGEX = /^[a-f0-9]{16,64}$/i;
  const VALID_ROLES = new Set(['offer', 'answer', 'paired']);

  return {
    name: 'airsync-dev-relay',
    configureServer(server) {
      server.middlewares.use('/api/sync', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method === 'POST') {
          let rawBody = '';
          for await (const chunk of req) rawBody += chunk;

          try {
            const body = JSON.parse(rawBody);
            const hasSeq = typeof body.seq === 'number' && Number.isInteger(body.seq) && body.seq >= 0;
            const hasRole = typeof body.role === 'string' && VALID_ROLES.has(body.role);

            if (
              !body.sessionId ||
              !SESSION_REGEX.test(body.sessionId) ||
              (!hasSeq && !hasRole) ||
              !body.iv ||
              !body.ciphertext
            ) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Invalid sync payload' }));
              return;
            }

            const storageKey = hasSeq
              ? `airsync:${body.sessionId}:seq:${body.seq}`
              : `airsync:${body.sessionId}:${body.role}`;
            const ttlMs = body.role === 'offer' ? 300_000 : 120_000;

            store.set(storageKey, {
              payload: JSON.stringify({ iv: body.iv, ciphertext: body.ciphertext }),
              expiresAt: Date.now() + ttlMs
            });

            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true }));
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Malformed request' }));
          }
          return;
        }

        if (req.method === 'GET') {
          const url = new URL(req.url || '', 'http://localhost');
          const sessionId = url.searchParams.get('sessionId') || '';
          const role = url.searchParams.get('role') || '';
          const seqParam = url.searchParams.get('seq');

          const hasSeq = seqParam !== null && /^\d+$/.test(seqParam);
          const hasRole = VALID_ROLES.has(role);

          if (!SESSION_REGEX.test(sessionId) || (!hasSeq && !hasRole)) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Invalid query parameters' }));
            return;
          }

          const storageKey = hasSeq
            ? `airsync:${sessionId}:seq:${seqParam}`
            : `airsync:${sessionId}:${role}`;
          const entry = store.get(storageKey);

          if (!entry || entry.expiresAt <= Date.now()) {
            store.delete(storageKey);
            res.statusCode = 200;
            res.end(JSON.stringify({ ready: false }));
            return;
          }

          // Burn single-use messages immediately upon read
          if (hasSeq || role === 'answer' || role === 'paired') {
            store.delete(storageKey);
          }

          res.statusCode = 200;
          res.end(JSON.stringify({ ready: true, ...JSON.parse(entry.payload) }));
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });
    }
  };
}

export default defineConfig({
  output: 'static',
  integrations: [react(), tailwind()],
  vite: {
    plugins: [airSyncDevRelay()],
    server: {
      allowedHosts: ['.trycloudflare.com']
    }
  }
});

// import { defineConfig } from 'astro/config';
// import react from '@astrojs/react';
// import tailwind from '@astrojs/tailwind';

// export default defineConfig({
//   output: 'static',
//   integrations: [
//     react(),
//     tailwind({
//       applyBaseStyles: false
//     })
//   ]
// });

