/*
 * CORS proxy for the government map services – /api/proxy?url=<encoded target URL>
 *
 * Deployed as a Vercel serverless function (Web-standard GET/POST/OPTIONS exports), and reused
 * by the Vite dev server (see vite.config.js) so `npm run dev` behaves the same way.
 *
 * Why: the services send CORS headers on normal answers, but not on many error answers
 * (404s, "server down" pages), which the browser then reports as a CORS block, hiding the error.
 *
 * Rules: https only, default port, hosts in ALLOWED_HOSTS only, GET or POST only,
 * redirects are not followed, only the Content-Type header is forwarded (no cookies/auth).
 */

export const ALLOWED_HOSTS = new Set([
  'servicescarto.mern.gouv.qc.ca',
  'geo.environnement.gouv.qc.ca',
  'www.servicesgeo.enviroweb.gouv.qc.ca',
  'www.agr.gc.ca',
  'agriculture.canada.ca',
]);

const UPSTREAM_TIMEOUT_MS = 20000;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // lot outlines in POST bodies are well under this

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function errorResponse(status, message) {
  // ArcGIS-style error body, so the app's existing `data.error.message` handling applies
  return new Response(JSON.stringify({ error: { code: status, message: `Proxy: ${message}` } }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Returns the parsed target URL, or a string explaining why it is refused. */
export function checkTarget(raw) {
  if (!raw) return 'missing ?url= parameter';
  let target;
  try {
    target = new URL(raw);
  } catch {
    return 'url is not a valid absolute URL';
  }
  if (target.protocol !== 'https:') return 'only https targets are allowed';
  if (target.username || target.password) return 'credentials in the URL are not allowed';
  if (target.port) return 'non-default ports are not allowed';
  if (!ALLOWED_HOSTS.has(target.hostname)) return `host not allowed: ${target.hostname}`;
  return target;
}

/** Proxy one Web-standard Request; always resolves to a Response carrying CORS headers. */
export async function handleProxy(request) {
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (method !== 'GET' && method !== 'POST') return errorResponse(405, `method ${method} not allowed`);

  const target = checkTarget(new URL(request.url).searchParams.get('url'));
  if (typeof target === 'string') return errorResponse(target.startsWith('host') ? 403 : 400, target);

  const init = { method, redirect: 'manual', signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), headers: {} };
  if (method === 'POST') {
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) return errorResponse(413, 'request body too large');
    init.body = body;
    init.headers['Content-Type'] = request.headers.get('content-type') ?? 'application/x-www-form-urlencoded';
  }

  let upstream;
  try {
    upstream = await fetch(target, init);
  } catch (err) {
    if (err.name === 'TimeoutError') return errorResponse(504, `${target.hostname} did not answer within ${UPSTREAM_TIMEOUT_MS / 1000} s`);
    return errorResponse(502, `could not reach ${target.hostname} (${err.message})`);
  }
  if (upstream.status >= 300 && upstream.status < 400) {
    return errorResponse(502, `${target.hostname} answered with a redirect (HTTP ${upstream.status}), not followed`);
  }

  const headers = { ...CORS_HEADERS, 'Cache-Control': 'no-store' };
  const type = upstream.headers.get('content-type');
  if (type) headers['Content-Type'] = type;
  return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
}

// Vercel: Web-standard handlers per HTTP method
export const GET = handleProxy;
export const POST = handleProxy;
export const OPTIONS = handleProxy;

/**
 * Node/Connect middleware wrapper (used by the Vite dev server).
 * Mount at /api/proxy; converts Node's req/res to a Web Request/Response around handleProxy.
 */
export function proxyMiddleware() {
  return async (req, res) => {
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES + 1) break;
        chunks.push(chunk);
      }
      const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      const method = req.method.toUpperCase();
      const request = new Request(`http://localhost/api/proxy${query}`, {
        method,
        headers: req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : {},
        body: method === 'POST' ? Buffer.concat(chunks) : undefined,
      });
      const response = await handleProxy(request);
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: { code: 500, message: `Proxy: ${err.message}` } }));
    }
  };
}
