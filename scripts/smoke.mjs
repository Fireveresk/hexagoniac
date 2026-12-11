#!/usr/bin/env node
// Post-deploy smoke: health → auth → world → move → inventory.
// Usage: node scripts/smoke.mjs [baseUrl] [email] [password]

const baseUrl = (process.argv[2] ?? 'http://localhost:8081').replace(/\/+$/, '');
const email = process.argv[3] ?? `smoke+${Date.now()}@example.com`;
const password = process.argv[4] ?? 'Smoke-Pass-12345!';
const api = `${baseUrl}/api`;

async function request(path, options = {}) {
  const response = await fetch(`${api}${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(`${path}: HTTP ${response.status} ${JSON.stringify(body)}`);
    error.status = response.status;
    throw error;
  }
  return body.data;
}

const health = await request('/health');
if (health.status !== 'ok') throw new Error('health is not ok');

let auth;
try {
  auth = await request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
} catch (error) {
  if (error.status !== 409) throw error;
  auth = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}
if (!auth.accessToken) throw new Error('no access token');

const headers = { authorization: `Bearer ${auth.accessToken}` };
const world = await request('/worlds', {
  method: 'POST',
  headers,
  body: JSON.stringify({ commandId: crypto.randomUUID() }),
});
const target = world.legalMoves?.[0];
if (!target) throw new Error('no legal moves');

const moved = await request(`/worlds/${world.worldId}/move`, {
  method: 'POST',
  headers,
  body: JSON.stringify({
    commandId: crypto.randomUUID(),
    expectedRevision: world.revision,
    to: { q: target.q, r: target.r },
  }),
});
const inventory = await request(`/worlds/${world.worldId}/inventory`, { headers });

console.log(
  `smoke ok: ${baseUrl} world=${moved.worldId} revision=${moved.revision} cells=${world.cells.length} gold=${inventory.gold}`,
);
