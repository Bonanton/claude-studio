#!/usr/bin/env node
// Content Radar v1. Finds and ranks topic candidates; never selects one on its own.
//   npm run radar -- list                              candidates with score and status
//   npm run radar -- show <id>                         one candidate: metrics (with kind/source/date), criteria and reasons
//   npm run radar -- add <url> [--title "…"] [--notes "…"]
//   npm run radar -- import <file.json> --from apify-tiktok|vidiq
//   npm run radar -- enrich                            fill YouTube candidates via the YouTube Data API (videos/channels only)
//   npm run radar -- judge <id> <tutorial|italia|monetizzazione|crescita_override> <0-100> "<reason>"
//   npm run radar -- edit <id> --status salvato|scartato|nuovo  [--title …] [--field <editorial field> "…"]
//   npm run radar -- difficulty <id> "<text>"            technical difficulty, descriptive only (not part of the score; "" clears it)
//   npm run radar -- target <id> fuori|dentro "<reason>"  flag a candidate outside Nora's audience (AI tools for non-technical people)
//   npm run radar -- score [<id>]                      recompute scores
//   npm run radar -- select <id> --slug <slug> --by antonio   create the Factory project (state idea -> research_pending)
//   npm run radar -- expire                            YouTube statistics older than 30 days back to null (API policy)
//   npm run radar -- budget                            vidIQ credits and Apify dollars used this month
//   npm run radar -- vidiq-log <credits> <tool> [note] log vidIQ credits after a call
//   npm run radar -- apify-plan --profiles a,b | --hashtags x | --search "q" | --urls u1,u2 [--count 20]
// Data: projects/content-factory/ (git-ignored). Shared by the dashboard (dashboard/serve.mjs, /api/factory/*).
import {readFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as store from './radar/store.mjs';
import {scoreCandidate, CRITERIA} from './radar/score.mjs';
import {manual, fromApifyTikTok, fromVidiq, parseUrl, youtubeOembed} from './radar/sources.mjs';
import * as youtube from './radar/youtube.mjs';
import * as budget from './radar/budget.mjs';
import {createProject, transition, SLUG} from './factory-states.js';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function rescore(id) {
  const ids = id ? [id] : store.readAll(root).candidates.map(c => c.id);
  return ids.map(i => store.saveScore(root, i, scoreCandidate(store.get(root, i))));
}

export async function addUrl(url, opts = {}, {fetcher = fetch} = {}) {
  const cand = manual(url, opts);
  if (cand.platform === 'youtube') {
    const o = await youtubeOembed(cand.url, fetcher);   // free, no key: title and channel name only, never numbers
    if (o) {
      cand.title ||= o.title ?? '';
      cand.creator = {...cand.creator, name: o.author, url: o.author_url};
      cand.sources.push({url: cand.url, label: 'Titolo e canale da YouTube oEmbed (fonte: YouTube; nessun numero)', via: 'youtube-oembed', collected_at: new Date().toISOString()});
    }
  }
  const c = store.upsert(root, cand);
  return rescore(c.id)[0];
}

export function importRows(rows, from) {
  const at = new Date().toISOString();
  const map = {'apify-tiktok': r => fromApifyTikTok(r, at), vidiq: r => fromVidiq(r, at)}[from];
  if (!map) throw Error('--from deve essere apify-tiktok o vidiq');
  const out = [], skipped = [];
  for (const r of rows) { try { out.push(store.upsert(root, map(r)).id); } catch (e) { skipped.push(e.message); } }
  for (const id of out) rescore(id);
  return {imported: out.length, skipped};
}

export async function enrichYoutube() {
  const all = store.readAll(root).candidates.filter(c => c.platform === 'youtube' && c.status !== 'scartato');
  const items = all.map(c => ({candidate: c, videoId: parseUrl(c.url).id}));
  const r = await youtube.enrich(root, items);
  for (const c of r.filled) { c.sources.push({url: c.url, label: 'YouTube Data API (fonte: YouTube)', via: 'youtube-api', collected_at: new Date().toISOString()}); store.upsert(root, {...c, via: 'youtube-api'}); }
  rescore();
  return {filled: r.filled.length, units: r.units, skipped: r.skipped ?? null};
}

/** YouTube API policy: statistics stored at most 30 days, then refreshed or removed. */
export function expire(now = Date.now()) {
  const data = store.readAll(root); let n = 0;
  for (const c of data.candidates) for (const [k, m] of Object.entries(c.metrics)) {
    if (m.source === 'YouTube Data API' && m.collected_at && now - Date.parse(m.collected_at) > youtube.MAX_AGE_DAYS * 864e5) {
      c.metrics[k] = store.metric(null, null, null, null); n++;
    }
  }
  store.writeAll(root, data); rescore();
  return n;
}

export function select(id, slug, by) {
  if (!by) throw Error('Serve chi seleziona (--by)');
  if (!SLUG.test(slug)) throw Error('Slug: minuscole, numeri e trattini');
  const c = store.get(root, id);
  if (c.status === 'scartato') throw Error('Candidato scartato: rimettilo a "nuovo" o "salvato" prima di selezionarlo');
  if (c.status === 'selezionato') throw Error(`Già selezionato (progetto ${c.project})`);
  const title = c.editorial.suggested_title || c.title || slug;
  createProject(root, {slug, title, topic: c.editorial.tool || c.title, by,
    sources: c.sources, candidate: {id: c.id, url: c.url, score: c.score?.total ?? null, coverage: c.score?.coverage ?? null}});
  transition(root, slug, 'research_pending', {by, note: `selezionato dal Radar (${c.id})`});
  return store.markSelected(root, id, slug, by);
}

// ---------------------------------------------------------------- CLI
const fmt = x => x == null ? 'null' : x;
function show(c) {
  console.log(`${c.id}  [${c.status}]  ${c.platform}  ${c.title || '(senza titolo)'}\n  ${c.url}`);
  console.log(`  creator: ${fmt(c.creator.handle)}  pubblicato: ${fmt(c.published_at)}`);
  if (c.difficulty?.text) console.log(`  Difficoltà tecnica: ${c.difficulty.text} (${c.difficulty.by}, ${c.difficulty.at?.slice(0, 10)})`);
  if (c.target?.fuori) console.log(`  ⚠ FUORI TARGET: ${c.target.reason} (${c.target.by}, ${c.target.at?.slice(0, 10)})`);
  for (const [k, m] of Object.entries(c.metrics)) if (m.value != null) console.log(`  ${k}: ${m.value}  (${m.kind}, ${m.source}, ${m.collected_at?.slice(0, 10)})`);
  const missing = Object.entries(c.metrics).filter(([, m]) => m.value == null).map(([k]) => k);
  if (missing.length) console.log(`  null: ${missing.join(', ')}`);
  if (c.score) {
    console.log(`  PUNTEGGIO ${fmt(c.score.total)}/100 (${c.score.label}) — ${c.score.note}`);
    for (const x of c.score.criteria) console.log(`   · ${x.label} (${x.weight}%): ${x.value ?? '—'}${x.kind ? ` [${x.kind}]` : ''} — ${x.reason}`);
  }
}
const flag = (args, name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

async function main([cmd, ...args]) {
  if (cmd === 'list' || !cmd) {
    const all = store.readAll(root).candidates.sort((a, b) => (b.score?.total ?? -1) - (a.score?.total ?? -1));
    if (!all.length) return console.log('Nessun candidato. Aggiungi un link: npm run radar -- add <url>');
    for (const c of all) console.log(`${String(c.score?.total ?? '—').padStart(3)} ${c.score?.complete ? 'completo' : 'PARZIALE'} cop.${String(c.score?.coverage ?? 0).padStart(3)}%  ${c.status.padEnd(11)} ${c.id}  ${c.platform.padEnd(9)} ${c.target?.fuori ? '[FUORI TARGET] ' : ''}${(c.title || c.url).slice(0, 60)}`);
    return;
  }
  if (cmd === 'show') return show(store.get(root, args[0]));
  if (cmd === 'add') { const c = await addUrl(args[0], {title: flag(args, 'title') ?? '', notes: flag(args, 'notes') ?? ''}); return show(c); }
  if (cmd === 'import') return console.log(importRows(JSON.parse(readFileSync(args[0], 'utf8')), flag(args, 'from')));
  if (cmd === 'enrich') return console.log(await enrichYoutube());
  if (cmd === 'judge') { store.edit(root, args[0], {qualitative: {[args[1]]: {score: Number(args[2]), reason: args[3]}}}, flag(args, 'by') ?? 'agente'); return show(rescore(args[0])[0]); }
  if (cmd === 'edit') {
    const patch = {}; if (flag(args, 'status')) patch.status = flag(args, 'status'); if (flag(args, 'title')) patch.title = flag(args, 'title');
    const fi = args.indexOf('--field'); if (fi >= 0) patch.editorial = {[args[fi + 1]]: args[fi + 2]};
    store.edit(root, args[0], patch, flag(args, 'by') ?? 'antonio'); return show(rescore(args[0])[0]);
  }
  if (cmd === 'difficulty') { store.edit(root, args[0], {difficulty: args[1] ?? ''}, flag(args, 'by') ?? 'agente'); return show(rescore(args[0])[0]); }
  if (cmd === 'target') { store.edit(root, args[0], {target: {fuori: args[1] === 'fuori', reason: args[2]}}, flag(args, 'by') ?? 'agente'); return show(rescore(args[0])[0]); }
  if (cmd === 'score') { rescore(args[0]); return main(['list']); }
  if (cmd === 'select') return show(select(args[0], flag(args, 'slug'), flag(args, 'by')));
  if (cmd === 'expire') return console.log(`Metriche YouTube oltre ${youtube.MAX_AGE_DAYS} giorni azzerate: ${expire()}`);
  if (cmd === 'budget') return console.log(JSON.stringify(budget.status(root), null, 1));
  if (cmd === 'vidiq-log') return console.log(budget.logVidiq(root, Number(args[0]), args[1], args[2] ?? ''));
  if (cmd === 'apify-plan') {
    const list = k => (flag(args, k) ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return console.log(JSON.stringify(budget.planTikTok(root, {profiles: list('profiles'), hashtags: list('hashtags'),
      searchQueries: flag(args, 'search') ? [flag(args, 'search')] : [], postURLs: list('urls'), resultsPerPage: Number(flag(args, 'count') ?? 20)}), null, 1));
  }
  console.error(`Comando sconosciuto: ${cmd}. Criteri: ${CRITERIA.map(c => `${c.label} ${c.weight}%`).join(', ')}`); process.exit(2);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
}
