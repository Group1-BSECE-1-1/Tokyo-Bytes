// Shared setup-only REST helper. No secrets in source, output, or query strings.
export function createERPClient(env = process.env) {
  const { ERP_URL, ERP_ADMIN_KEY, ERP_ADMIN_SECRET } = env;
  if (!ERP_URL || !ERP_ADMIN_KEY || !ERP_ADMIN_SECRET)
    throw new Error('Set ERP_URL, ERP_ADMIN_KEY and ERP_ADMIN_SECRET privately first.');
  const url = new URL(ERP_URL);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error('Use a trusted HTTP(S) ERP site URL without credentials or query parameters.');
  const root = url.href.replace(/\/+$/, '');
  const enc = encodeURIComponent;
  async function request(path, method = 'GET', body, missingOK = false) {
    let res;
    try {
      res = await fetch(root + path, {
        method, redirect: 'error',
        headers: { Authorization: 'token ' + ERP_ADMIN_KEY + ':' + ERP_ADMIN_SECRET,
          'Content-Type': 'application/json', Accept: 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15000)
      });
    } catch { throw new Error(method + ' ' + path + ': network/redirect/timeout failure'); }
    if (missingOK && res.status === 404) return null;
    if (!res.ok) throw new Error(method + ' ' + path + ': HTTP ' + res.status + ' (inspect ERP privately)');
    const json = await res.json();
    if (!('data' in json)) throw new Error('Unexpected ERP response: ' + path);
    return json.data;
  }
  const path = type => '/api/resource/' + enc(type);
  return {
    get: (type, name) => request(path(type) + '/' + enc(name), 'GET', undefined, true),
    list: (type, filters, fields) => request(path(type) + '?' +
      new URLSearchParams({ filters: JSON.stringify(filters), fields: JSON.stringify(fields), limit_page_length: '500' })),
    create: (type, row) => request(path(type), 'POST', row)
  };
}
