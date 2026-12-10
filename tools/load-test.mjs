#!/usr/bin/env node
// Bounded synthetic load test for a local Aether instance. It only requests
// Aether's own shell and API; it never loads third-party games or upstream sites.
// Usage: node tools/load-test.mjs [base-url] [concurrency] [seconds]
const base = process.argv[2] || 'http://127.0.0.1:15100';
const concurrency = Math.max(1, Math.min(100, Number(process.argv[3]) || 20));
const seconds = Math.max(1, Math.min(120, Number(process.argv[4]) || 15));
// The API is account-gated. Only include it when the caller supplies a real
// session cookie; otherwise the "errors" are just expected 401 responses.
const cookie = String(process.env.AETHER_LOAD_COOKIE || '').trim();
const paths = ['/', '/styles/app.css', '/app.js', ...(cookie ? ['/api/games'] : [])];
const deadline = Date.now() + seconds * 1000;
const results = Object.fromEntries(paths.map(path => [path, { latencies: [], errors: 0 }]));
let requests = 0;

async function worker(index) {
  while (Date.now() < deadline) {
    const path = paths[(requests + index) % paths.length];
    const started = performance.now();
    try {
      const response = await fetch(base + path, {
        headers: {
          accept: path.startsWith('/api/') ? 'application/json' : '*/*',
          ...(cookie ? { cookie } : {}),
        },
      });
      await response.arrayBuffer();
      if (!response.ok) results[path].errors++;
    } catch { results[path].errors++; }
    results[path].latencies.push(performance.now() - started);
    requests++;
  }
}

const startedAt = Date.now();
await Promise.all(Array.from({ length: concurrency }, (_value, index) => worker(index)));
const elapsed = (Date.now() - startedAt) / 1000;
const percentile = (values, p) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};
console.log(`Target ${base}, concurrency ${concurrency}, ${seconds}s, synthetic users only`);
console.log(cookie ? 'Including authenticated /api/games' : 'Skipping /api/games (set AETHER_LOAD_COOKIE to include it)');
console.log(`Requests ${requests}, throughput ${(requests / elapsed).toFixed(1)} req/s`);
for (const [path, data] of Object.entries(results)) {
  console.log(`${path.padEnd(16)} n=${String(data.latencies.length).padEnd(6)} p50=${percentile(data.latencies, 50).toFixed(1)}ms p95=${percentile(data.latencies, 95).toFixed(1)}ms p99=${percentile(data.latencies, 99).toFixed(1)}ms errors=${data.errors}`);
}
