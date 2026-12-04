// Content Radar: the candidates archive, projects/content-factory/_radar/candidates.json (git-ignored with /projects/).
// A candidate is one piece of content found by a source (a link added by hand, a vidIQ outlier, an Apify TikTok row).
// Every metric is {value, kind, source, collected_at}: kind is "misurato" (read from a platform/API), "stimato"
// (computed from measured values) or "qualitativo" (a judgement by the agent or Antonio). Missing data stays null.
import {existsSync, mkdirSync, readFileSync, writeFileSync, renameSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {factoryDir} from '../factory-states.js';

export const radarDir = root => join(factoryDir(root), '_radar');
const file = root => join(radarDir(root), 'candidates.json');
export const STATUSES = ['nuovo', 'salvato', 'scartato', 'selezionato'];
export const KINDS = ['misurato', 'stimato', 'qualitativo'];
export const METRICS = ['views', 'likes', 'comments', 'shares', 'saves', 'duration_s', 'followers', 'channel_median_views', 'outlier_score'];
export const QUALITATIVE = ['tutorial', 'italia', 'monetizzazione', 'crescita_override'];
export const EDITORIAL = ['suggested_title', 'description', 'problem', 'audience', 'tool', 'tutorial_idea', 'lead_magnet', 'affiliate', 'notes'];

export function readAll(root) {
  try { return JSON.parse(readFileSync(file(root), 'utf8')); } catch { return {version: 1, candidates: []}; }
}
export function writeAll(root, data) {
  mkdirSync(radarDir(root), {recursive: true});
  const tmp = `${file(root)}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 1) + '\n', 'utf8');
  renameSync(tmp, file(root));
}

export const idFor = url => 'c' + createHash('sha1').update(String(url).trim().toLowerCase()).digest('hex').slice(0, 10);
export const metric = (value, kind, source, collected_at = new Date().toISOString()) =>
  ({value: value === undefined || value === null || Number.isNaN(value) ? null : value, kind: value == null ? null : kind, source, collected_at});

/** Blank candidate: every metric null, every judgement null. */
export function blank(url, {platform = null, title = '', via = 'manuale'} = {}) {
  const now = new Date().toISOString();
  return {
    id: idFor(url), url, platform, title, status: 'nuovo', added_at: now, updated_at: now, via,
    creator: {handle: null, name: null, url: null},
    published_at: null,
    metrics: Object.fromEntries(METRICS.map(k => [k, metric(null, null, null, null)])),
    qualitative: Object.fromEntries(QUALITATIVE.map(k => [k, {score: null, reason: null, by: null, at: null}])),
    editorial: Object.fromEntries(EDITORIAL.map(k => [k, null])),
    questions: [],          // recurring questions seen in comments, aggregated (never commenters' names)
    target: {fuori: null, reason: null, by: null, at: null},   // outside Nora's audience (AI tools for non-technical people)?
    difficulty: {text: null, by: null, at: null},             // technical difficulty, descriptive only: never part of the score
    sources: [{url, label: 'contenuto originale', via, collected_at: now}],
    score: null, project: null, history: [{at: now, action: 'aggiunto', via}],
  };
}

/** Insert or merge a candidate. Existing measured values are replaced only by newer measured values, never by nulls. */
export function upsert(root, cand) {
  const data = readAll(root), at = data.candidates.findIndex(c => c.id === cand.id);
  if (at < 0) { data.candidates.push(cand); writeAll(root, data); return cand; }
  const old = data.candidates[at];
  for (const k of METRICS) if (cand.metrics?.[k]?.value != null) old.metrics[k] = cand.metrics[k];
  for (const k of ['platform', 'title', 'published_at']) if (cand[k] && !old[k]) old[k] = cand[k];
  for (const k of ['handle', 'name', 'url']) if (cand.creator?.[k] && !old.creator[k]) old.creator[k] = cand.creator[k];
  for (const s of cand.sources ?? []) if (!old.sources.some(x => x.url === s.url && x.via === s.via)) old.sources.push(s);
  for (const q of cand.questions ?? []) if (!old.questions.includes(q)) old.questions.push(q);
  old.updated_at = new Date().toISOString();
  old.history.push({at: old.updated_at, action: 'aggiornato', via: cand.via});
  data.candidates[at] = old;
  writeAll(root, data);
  return old;
}

export function get(root, id) {
  const c = readAll(root).candidates.find(x => x.id === id);
  if (!c) throw Error(`Nessun candidato ${id}`);
  return c;
}

/** Apply an edit from Antonio or the agent: status, title, editorial fields, qualitative scores (0-100 + reason). */
export function edit(root, id, patch, by = 'antonio') {
  const data = readAll(root), c = data.candidates.find(x => x.id === id);
  if (!c) throw Error(`Nessun candidato ${id}`);
  const now = new Date().toISOString(), changed = [];
  if (patch.status !== undefined) {
    if (!STATUSES.includes(patch.status) || patch.status === 'selezionato') throw Error(`Stato non permesso qui: ${patch.status} (per selezionare usa select)`);
    if (c.status === 'selezionato') throw Error('Candidato già selezionato: il progetto esiste, non si cambia stato da qui');
    c.status = patch.status; changed.push(`stato ${patch.status}`);
  }
  if (typeof patch.title === 'string') { c.title = patch.title.slice(0, 200); changed.push('titolo'); }
  for (const k of EDITORIAL) if (typeof patch.editorial?.[k] === 'string') { c.editorial[k] = patch.editorial[k].slice(0, 2000) || null; changed.push(k); }
  for (const k of QUALITATIVE) {
    const q = patch.qualitative?.[k];
    if (q === undefined) continue;
    if (q === null || q.score === null) { c.qualitative[k] = {score: null, reason: null, by: null, at: null}; changed.push(`${k} azzerato`); continue; }
    const score = Number(q.score);
    if (!Number.isFinite(score) || score < 0 || score > 100) throw Error(`${k}: il punteggio va da 0 a 100`);
    if (!q.reason || String(q.reason).trim().length < 5) throw Error(`${k}: serve una motivazione`);
    c.qualitative[k] = {score: Math.round(score), reason: String(q.reason).slice(0, 600), by, at: now}; changed.push(k);
  }
  if (patch.difficulty !== undefined) {
    const text = patch.difficulty === null ? '' : String(patch.difficulty).trim().slice(0, 400);
    c.difficulty = text ? {text, by, at: now} : {text: null, by: null, at: null};
    changed.push(text ? 'difficoltà tecnica' : 'difficoltà tecnica azzerata');
  }
  if (patch.target !== undefined) {
    const t = patch.target;
    if (t === null || t.fuori === null) c.target = {fuori: null, reason: null, by: null, at: null};
    else {
      if (typeof t.fuori !== 'boolean') throw Error('target.fuori deve essere true o false');
      if (!t.reason || String(t.reason).trim().length < 5) throw Error('target: serve una motivazione');
      c.target = {fuori: t.fuori, reason: String(t.reason).slice(0, 400), by, at: now};
    }
    changed.push(c.target.fuori ? 'fuori target' : 'target');
  }
  if (Array.isArray(patch.questions)) { c.questions = patch.questions.map(String).map(s => s.slice(0, 200)).slice(0, 20); changed.push('domande'); }
  if (!changed.length) throw Error('Niente da cambiare');
  c.updated_at = now; c.history.push({at: now, action: changed.join(', '), by});
  writeAll(root, data);
  return c;
}

export function saveScore(root, id, score) {
  const data = readAll(root), c = data.candidates.find(x => x.id === id);
  if (!c) throw Error(`Nessun candidato ${id}`);
  c.score = score; writeAll(root, data); return c;
}

export function markSelected(root, id, slug, by) {
  const data = readAll(root), c = data.candidates.find(x => x.id === id);
  if (!c) throw Error(`Nessun candidato ${id}`);
  const now = new Date().toISOString();
  c.status = 'selezionato'; c.project = slug; c.updated_at = now; c.history.push({at: now, action: `selezionato → progetto ${slug}`, by});
  writeAll(root, data); return c;
}
