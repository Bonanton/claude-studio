// Content Factory endpoints of the dashboard server (dashboard/serve.mjs hands every /api/factory/* request here).
//   GET    /api/factory/radar                     {candidates (sorted by score), budget, criteria}
//   POST   /api/factory/radar                     {url, title?, notes?} add a link by hand
//   POST   /api/factory/radar/score               recompute every score
//   PATCH  /api/factory/radar/<id>                {status?, title?, editorial?, qualitative?, target?, difficulty?} edit (never "selezionato")
//   POST   /api/factory/radar/<id>/select         {slug, by} create the Factory project (idea -> research_pending)
//   GET    /api/factory/projects                  every Factory project (project.json)
// Security (same rules as the rest of serve.mjs, deliberately not widened):
// - the server listens on 127.0.0.1 only: nothing here is reachable from the network; do not change that;
// - a write that carries a browser Origin other than localhost/127.0.0.1 is refused (403), so other websites cannot
//   change the Radar through the user's browser;
// - a write with NO Origin header is accepted: browsers always send one on these requests, but local programs on this
//   computer (curl, scripts, the agent) do not. Anything that can already run programs here can also edit the files
//   directly, so this adds no new access; it is documented so nobody mistakes it for authentication.
// No paid source is called from here: vidIQ and Apify run through the agent's connectors, with an estimate and the
// user's ok. Responses never contain keys (YOUTUBE_API_KEY is read only in pipeline/radar/youtube.mjs).
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import * as store from '../pipeline/radar/store.mjs';
import {CRITERIA} from '../pipeline/radar/score.mjs';
import {status as budgetStatus} from '../pipeline/radar/budget.mjs';
import {factoryDir, allowedNext} from '../pipeline/factory-states.js';
import {root, addUrl, rescore, select} from '../pipeline/radar.mjs';

function projects() {
  const dir = factoryDir(root);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(n => !n.startsWith('_') && existsSync(join(dir, n, 'project.json'))).map(n => {
    const p = JSON.parse(readFileSync(join(dir, n, 'project.json'), 'utf8'));
    return {...p, next: allowedNext(p.state)};
  }).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function factoryApi(req, res, path, {sendJson, body, foreign}) {
  const write = req.method !== 'GET';
  if (write && foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
  const fail = (code, e) => sendJson(res, code, {error: e.message ?? String(e)});
  try {
    if (path === '/api/factory/radar' && req.method === 'GET') {
      const candidates = store.readAll(root).candidates.sort((a, b) => (b.score?.total ?? -1) - (a.score?.total ?? -1));
      return sendJson(res, 200, {candidates, budget: budgetStatus(root), criteria: CRITERIA});
    }
    if (path === '/api/factory/radar' && req.method === 'POST')
      return body(req, res, 4000, ({url, title = '', notes = ''}) => sendJson(res, 201, addUrl(url, {title, notes})));
    if (path === '/api/factory/radar/score' && req.method === 'POST') { rescore(); return sendJson(res, 200, {ok: true}); }
    if (path === '/api/factory/projects' && req.method === 'GET') return sendJson(res, 200, {projects: projects()});
    const one = /^\/api\/factory\/radar\/(c[0-9a-f]{10})(\/select)?$/.exec(path);
    if (one && !one[2] && req.method === 'PATCH')
      return body(req, res, 20000, patch => { store.edit(root, one[1], patch, 'antonio'); sendJson(res, 200, rescore(one[1])[0]); });
    if (one && one[2] && req.method === 'POST')
      return body(req, res, 2000, ({slug, by}) => { try { sendJson(res, 201, select(one[1], slug, by)); } catch (e) { fail(409, e); } });
    return sendJson(res, 404, {error: 'Not found'});
  } catch (e) { return fail(400, e); }
}
