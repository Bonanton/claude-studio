// Link reachability for the dossier's sources, run only when asked (`npm run dossier -- links <slug>`). Free: plain HTTP.
// A 200 means the page answers, nothing about what it says: it is recorded as «raggiungibile il …», never as verification.
// Public http(s) addresses only, checked on every hop: the name is resolved and refused if ANY address it gives is
// loopback, private, link-local, CGNAT, unspecified, multicast, IPv6 ULA or an IPv4 address mapped into IPv6; redirects are
// followed by hand (at most 5), each new address checked the same way. 8 s per link, at most 40 links per run.
// Left open (accepted, and why): the name is resolved again by fetch, so a hostile DNS server could answer differently
// the second time (rebinding). The check only ever records a status code, never the page, so that is not worth pinning.
import {isIP} from 'node:net';
import {lookup} from 'node:dns/promises';

export const MAX_LINKS = 40, TIMEOUT_MS = 8000, MAX_HOPS = 5;

/** True for an address that is not on the public internet. */
export function privateIp(ip) {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (v === 6) {
    const h = ip.toLowerCase();
    const mapped = /^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h) ?? /^::(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    if (mapped) return true;                                   // IPv4 inside IPv6: refuse rather than decode every form
    return h === '::' || h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^ff/.test(h) || /^::ffff:/.test(h) || /^64:ff9b:/.test(h);
  }
  return true;
}

/** Throws (with an Italian reason) unless the URL is http(s) on a name or address that is public right now. */
export async function checkPublic(raw, resolve = lookup) {
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol)) throw Error('indirizzo non pubblico: non controllato');
  const h = u.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!h || h === 'localhost' || /\.(localhost|local|internal|lan|home|arpa)$/.test(h) || !h.includes('.') && !isIP(h))
    throw Error('indirizzo non pubblico: non controllato');
  const addrs = isIP(h) ? [{address: h}] : await resolve(h, {all: true, verbatim: true}).catch(() => { throw Error('nome non trovato'); });
  if (!addrs.length || addrs.some(a => privateIp(a.address))) throw Error('indirizzo non pubblico: non controllato');
  return u;
}

async function get(url, method) {
  let current = url;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    await checkPublic(current);
    const r = await fetch(current, {method, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: {'user-agent': 'Mozilla/5.0 (link check)'}});
    r.body?.cancel?.();
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { current = new URL(loc, current).href; continue; }
    return r;
  }
  throw Error('troppi reindirizzamenti');
}

async function probe(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await get(url, method);
      if (method === 'HEAD' && (r.status === 405 || r.status === 403 || r.status === 404)) continue;   // some sites refuse HEAD only
      return {ok: r.ok, status: r.status};
    } catch (e) {
      if (/^(indirizzo non pubblico|nome non trovato|troppi)/.test(e.message)) return {ok: false, status: e.message};
      if (method === 'GET') return {ok: false, status: e.name === 'TimeoutError' ? 'timeout' : 'errore di rete'};
    }
  }
  return {ok: false, status: 'errore'};
}

/** Returns {id: {ok, status, at}} for up to MAX_LINKS sources. */
export async function reach(sources) {
  const out = {};
  for (const s of sources.slice(0, MAX_LINKS)) {
    let res;
    try { res = await probe(s.url); } catch { res = {ok: false, status: 'indirizzo non valido'}; }
    out[s.id] = {...res, at: new Date().toISOString()};
  }
  return out;
}
