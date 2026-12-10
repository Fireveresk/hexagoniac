// Замер API: p50/p95 и размер снапшота (HR-405). Запуск после pnpm run build.
import { gzipSync } from 'node:zlib';

import { buildApp } from '../apps/api/dist/app.js';
import { loadConfig } from '../apps/api/dist/config.js';

const config = loadConfig({
  NODE_ENV: 'test',
  AUTH_MODE: 'local',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_MAX: '100000',
});

const app = await buildApp({ config, logger: false });

const login = await app.inject({
  method: 'POST',
  url: '/auth/dev-login',
  payload: { sub: 'perf-smoke' },
});
const token = login.json().data.token;
const headers = { authorization: `Bearer ${token}` };

const created = await app.inject({
  method: 'POST',
  url: '/worlds',
  headers,
  payload: { commandId: crypto.randomUUID() },
});
const world = created.json().data;
const worldId = world.worldId;
const snapshotBytes = Buffer.byteLength(created.body, 'utf8');
const snapshotGzip = gzipSync(created.body).length;

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

async function measure(url, count = 50) {
  const times = [];
  for (let index = 0; index < count; index += 1) {
    const start = performance.now();
    const response = await app.inject({ method: 'GET', url, headers });
    times.push(performance.now() - start);
    if (response.statusCode !== 200) throw new Error(`${url}: ${response.statusCode}`);
  }
  return {
    p50: Math.round(percentile(times, 50) * 10) / 10,
    p95: Math.round(percentile(times, 95) * 10) / 10,
    max: Math.round(Math.max(...times) * 10) / 10,
  };
}

const health = await measure('/health');
const worldLatency = await measure(`/worlds/${worldId}`);

console.log('API latency (ms):', { health, world: worldLatency });
console.log('World snapshot payload:', {
  rawBytes: snapshotBytes,
  gzipBytes: snapshotGzip,
  cells: world.cells.length,
});

await app.close();

if (worldLatency.p95 >= 250) {
  console.error('p95 снапшота мира выше 250 мс');
  process.exitCode = 1;
}
if (snapshotGzip > 64 * 1024) {
  console.error('gzip снапшота мира выше 64 КБ');
  process.exitCode = 1;
}
