// Local mock practice ONLY. Stop before the final six-laptop integration.
// Run on the same laptop as the mock Node API (127.0.0.1:3000).
const http = require('node:http');
const origins = new Set(['http://localhost:5500', 'http://127.0.0.1:5500']);
const methods = new Set(['GET', 'POST', 'PATCH', 'OPTIONS']);
http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && !origins.has(origin)) { res.writeHead(403); return res.end('Local practice only'); }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Staff-Key');
  }
  if (!req.url.startsWith('/api/v1/') || !methods.has(req.method)) {
    res.writeHead(404); return res.end('Not a practice API route');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const headers = { ...req.headers, host: '127.0.0.1:3000' };
  const upstream = http.request({ hostname: '127.0.0.1', port: 3000, path: req.url, method: req.method, headers }, reply => {
    res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) { res.writeHead(502, {'Content-Type':'application/json'}); res.end(JSON.stringify({error:'Start your local mock backend first'})); }
    else res.destroy();
  });
  req.pipe(upstream);
}).listen(8000, '127.0.0.1', () => console.log('Local practice proxy: http://127.0.0.1:8000 (not Kong)'));
