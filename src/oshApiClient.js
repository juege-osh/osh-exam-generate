import { getConfig } from './env.js';

export function createOshClient(options = {}) {
  const config = getConfig();
  const baseUrl = normalizeBaseUrl(options.baseUrl || config.oshApiBase);
  const appid = options.appid || config.oshAppId;
  const token = options.token || config.oshToken;
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  if (!baseUrl) throw new Error('OSH_API_BASE is required');
  if (!fetchImpl) throw new Error('fetch is not available');

  async function request(path, { method = 'GET', body, query } = {}) {
    const url = new URL(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value != null && value !== '') url.searchParams.set(key, String(value));
      }
    }
    const headers = {
      appid,
      'content-type': 'application/json',
    };
    if (token) {
      headers.token = token;
      headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    }
    const res = await fetchImpl(url.toString(), {
      method,
      headers,
      body: body == null ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`Invalid JSON from ${url}: ${text.slice(0, 200)}`);
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${text}`);
    }
    if (data && data.code !== 200) {
      throw new Error(data.msg || `API error: ${text}`);
    }
    return data?.data;
  }

  return {
    baseUrl,
    get: (path, query) => request(path, { method: 'GET', query }),
    post: (path, body) => request(path, { method: 'POST', body }),
  };
}

function normalizeBaseUrl(baseUrl) {
  return String(baseUrl || '').trim().replace(/\/+$/, '');
}
