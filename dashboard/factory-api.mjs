// Content Factory endpoints of the dashboard server (dashboard/serve.mjs hands every /api/factory/* request here).
//   GET    /api/factory/radar                     {candidates (sorted by score), budget, criteria}
//   POST   /api/factory/radar                     {url, title?, notes?} add a link by hand
//   POST   /api/factory/radar/score               recompute every score
//   PATCH  /api/factory/radar/<id>                {status?, title?, editorial?, qualitative?, target?, difficulty?} edit (never "selezionato")
//   POST   /api/factory/radar/<id>/select         {slug, by} create the Factory project (idea -> research_pending)
//   GET    /api/factory/projects                  every Factory project (project.json)
//   GET    /api/factory/projects/<slug>/dossier   Research Dossier with its check, fingerprint and G1 state
//   PATCH  /api/factory/projects/<slug>/dossier/claims/<k-id>   {status?, note?} Antonio checks a claim (only while research is open)
//   POST   /api/factory/projects/<slug>/research/ready|submit|decide   research-phase moves only; decide = gate G1
//          {decision: approva|modifiche|rifiuta, note}. Approving generates nothing: editorial production is a later phase.
// Security (same rules as the rest of serve.mjs, deliberately not widened):
// - the server listens on 127.0.0.1 only: nothing here is reachable from the network; do not change that;
// - a write that carries a browser Origin other than localhost/127.0.0.1 is refused (403), so other websites cannot
//   change the Radar through the user's browser;
// - a write with NO Origin header is accepted: browsers always send one on these requests, but local programs on this
//   computer (curl, scripts, the agent) do not. Anything that can already run programs here can also edit the files
//   directly, so this adds no new access; it is documented so nobody mistakes it for authentication.
// Writes from this page are always signed "antonio" here, never taken from the request body.
// - writes signed "antonio" (the G1 steps ready/submit/decide, dossier claim edits, Radar edits and selection) must ALSO come from a
//   dashboard page: a local Origin and the browser's Sec-Fetch-Site: same-origin are both required, so a script, curl or
//   an agent calling the API by mistake gets 403 instead of deciding in Antonio's name. A local program could still fake
//   those headers (it could also edit the files), so this is a guard against accidents, not authentication.
// No paid source is called from here: vidIQ and Apify run through the agent's connectors, with an estimate and the
// user's ok. Responses never contain keys (YOUTUBE_API_KEY is read only in pipeline/radar/youtube.mjs).
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import * as store from '../pipeline/radar/store.mjs';
import {CRITERIA} from '../pipeline/radar/score.mjs';
import {status as budgetStatus} from '../pipeline/radar/budget.mjs';
import {factoryDir, allowedNext} from '../pipeline/factory-states.js';
import {root, addUrl, rescore, select} from '../pipeline/radar.mjs';
import {status as dossierStatus, ready, submit, decide, writeMd} from '../pipeline/dossier.mjs';
import {updateClaim} from '../pipeline/dossier/model.mjs';

function projects() {
  const dir = factoryDir(root);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(n => !n.startsWith('_') && existsSync(join(dir, n, 'project.json'))).map(n => {
    const p = JSON.parse(readFileSync(join(dir, n, 'project.json'), 'utf8'));
    return {...p, next: allowedNext(p.state)};
  }).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
/** True only for a request made by a dashboard page in the browser (see the security notes above). */
export const fromPage = req => LOCAL_ORIGIN.test(req.headers.origin ?? '') && req.headers['sec-fetch-site'] === 'same-origin';

export function factoryApi(req, res, path, {sendJson, body, foreign}) {
  const write = req.method !== 'GET';
  if (write && foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
  const asAntonio = () => fromPage(req) ? false : (sendJson(res, 403, {error: 'Solo dalla pagina della dashboard: le decisioni e le modifiche firmate da Antonio non si fanno da script o agenti.'}), true);
  const fail = (code, e) => sendJson(res, code, {error: e.message ?? String(e)});
  try {
    if (path === '/api/factory/radar' && req.method === 'GET') {
      const candidates = store.readAll(root).candidates.sort((a, b) => (b.score?.total ?? -1) - (a.score?.total ?? -1));
      return sendJson(res, 200, {candidates, budget: budgetStatus(root), criteria: CRITERIA});
    }
    if (path === '/api/factory/radar' && req.method === 'POST')
      return body(req, res, 4000, async ({url, title = '', notes = ''}) => sendJson(res, 201, await addUrl(url, {title, notes})));
    if (path === '/api/factory/radar/score' && req.method === 'POST') { rescore(); return sendJson(res, 200, {ok: true}); }
    if (path === '/api/factory/projects' && req.method === 'GET') return sendJson(res, 200, {projects: projects()});
    const dos = /^\/api\/factory\/projects\/([a-z0-9][a-z0-9-]{1,60})\/(dossier|dossier\/claims\/(k\d{1,4})|research\/(ready|submit|decide))$/.exec(path);
    if (dos) {
      const [, slug, , claim, action] = dos;
      if (dos[2] === 'dossier' && req.method === 'GET') { try { return sendJson(res, 200, dossierStatus(slug)); } catch (e) { return fail(404, e); } }
      if ((claim && req.method === 'PATCH') || (action && req.method === 'POST')) { if (asAntonio()) return; }
      if (claim && req.method === 'PATCH')
        return body(req, res, 4000, ({status, note}) => { try { const c = updateClaim(root, slug, claim, {status, note}, 'antonio'); writeMd(slug); sendJson(res, 200, c); } catch (e) { fail(409, e); } });
      if (action && req.method === 'POST')
        return body(req, res, 4000, ({decision, note = ''} = {}) => { try {
          const p = action === 'ready' ? ready(slug, 'antonio') : action === 'submit' ? submit(slug, 'antonio') : decide(slug, decision, 'antonio', note);
          sendJson(res, 200, {state: p.state}); } catch (e) { fail(409, e); } });
      return sendJson(res, 404, {error: 'Not found'});
    }
    const one = /^\/api\/factory\/radar\/(c[0-9a-f]{10})(\/select)?$/.exec(path);
    if (one && !one[2] && req.method === 'PATCH') {
      if (asAntonio()) return;
      return body(req, res, 20000, patch => { store.edit(root, one[1], patch, 'antonio'); sendJson(res, 200, rescore(one[1])[0]); });
    }
    if (one && one[2] && req.method === 'POST') {
      if (asAntonio()) return;   // choosing a topic for production is Antonio's call, signed here, never taken from the body
      return body(req, res, 2000, ({slug}) => { try { sendJson(res, 201, select(one[1], slug, 'antonio')); } catch (e) { fail(409, e); } });
    }
    return sendJson(res, 404, {error: 'Not found'});
  } catch (e) { return fail(400, e); }
}
