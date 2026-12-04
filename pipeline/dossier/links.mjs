// Link reachability for the dossier's sources, run only when asked (`npm run dossier -- links <slug>`). Free: plain HTTP.
// A 200 means the page answers, nothing about what it says: it is recorded as «raggiungibile il …», never as verification.
// Public http(s) addresses only (no localhost or private networks), 8 s per link, at most 40 links per run.
import {isIP} from 'node:net';

export const MAX_LINKS = 40, TIMEOUT_MS = 8000;

function publicUrl(raw) {
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol)) return false;
  const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (isIP(h) === 4 && /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h + '.')) return false;
  if (isIP(h) === 6) return false;
  return true;
}

async function probe(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, {method, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), headers: {'user-agent': 'Mozilla/5.0 (link check)'}});
      r.body?.cancel?.();
      if (method === 'HEAD' && (r.status === 405 || r.status === 403 || r.status === 404)) continue;   // some sites refuse HEAD only
      return {ok: r.ok, status: r.status};
    } catch (e) { if (method === 'GET') return {ok: false, status: e.name === 'TimeoutError' ? 'timeout' : 'errore di rete'}; }
  }
  return {ok: false, status: 'errore'};
}

/** Returns {id: {ok, status, at}} for up to MAX_LINKS sources. */
export async function reach(sources) {
  const out = {};
  for (const s of sources.slice(0, MAX_LINKS)) {
    out[s.id] = publicUrl(s.url) ? {...await probe(s.url), at: new Date().toISOString()} : {ok: false, status: 'indirizzo non pubblico: non controllato', at: new Date().toISOString()};
  }
  return out;
}
