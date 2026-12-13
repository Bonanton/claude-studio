#!/usr/bin/env node
// Content Radar for Nora Studio's dashboard (phase G4). Nora Studio never reads the keys: it runs this command and reads
// the last line, "@@ESITO <json>". The archive and the scores stay the ones of pipeline/radar.mjs (store.mjs, score.mjs).
//   node pipeline/nora-radar.mjs lista                       candidates (best first), criteria, budget
//   node pipeline/nora-radar.mjs aggiungi        < {url, title?, notes?}        add a link by hand (free: YouTube oEmbed only)
//   node pipeline/nora-radar.mjs modifica <id>   < {status?, title?, editorial?, qualitative?, target?, difficulty?, questions?}
//   node pipeline/nora-radar.mjs seleziona <id>  < {progetto, by}               mark it selected for a Nora Studio project
//   node pipeline/nora-radar.mjs punteggi                    recompute every score
//   node pipeline/nora-radar.mjs scadenza                    YouTube statistics older than 30 days back to null (API policy)
// The JSON input comes on stdin. Edits are signed with `by` from the input when given, else "antonio": Nora Studio
// only sends them from its own page. "seleziona" creates NO Factory project: the project lives in Nora Studio.
// Nothing here spends money: vidIQ and Apify stay with the agent, after Antonio's ok.
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as store from './radar/store.mjs';
import {scoreCandidate, CRITERIA} from './radar/score.mjs';
import {manual, youtubeOembed} from './radar/sources.mjs';
import {MAX_AGE_DAYS} from './radar/youtube.mjs';
import * as budget from './radar/budget.mjs';

const SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;
const ID = /^c[0-9a-f]{10}$/;

export function rescore(root, id) {
  const ids = id ? [id] : store.readAll(root).candidates.map(c => c.id);
  return ids.map(i => store.saveScore(root, i, scoreCandidate(store.get(root, i))));
}

function sorted(root) {
  return store.readAll(root).candidates.sort((a, b) => (b.score?.total ?? -1) - (a.score?.total ?? -1));
}

export async function run(root, cmd, id, input = {}, {fetcher = fetch, now = Date.now()} = {}) {
  if (id !== undefined && !ID.test(id)) throw Error(`Candidato non valido: ${id}`);
  if (cmd === 'lista') {
    let spese = null;
    try { spese = budget.status(root); } catch { /* budget file missing or unreadable: the list still works */ }
    return {ok: true, candidates: sorted(root), criteria: CRITERIA, statuses: store.STATUSES, editorial: store.EDITORIAL, budget: spese};
  }
  if (cmd === 'aggiungi') {
    const cand = manual(input.url, {title: String(input.title ?? '').slice(0, 200), notes: String(input.notes ?? '').slice(0, 2000)});
    if (cand.platform === 'youtube') {
      const o = await youtubeOembed(cand.url, fetcher);   // free, no key: title and channel only, never numbers
      if (o) {
        cand.title ||= o.title ?? '';
        cand.creator = {...cand.creator, name: o.author, url: o.author_url};
        cand.sources.push({url: cand.url, label: 'Titolo e canale da YouTube oEmbed (fonte: YouTube; nessun numero)', via: 'youtube-oembed', collected_at: new Date(now).toISOString()});
      }
    }
    const c = store.upsert(root, cand);
    return {ok: true, candidate: rescore(root, c.id)[0]};
  }
  if (cmd === 'modifica') {
    if (!id) throw Error('Manca il candidato');
    if (input.status === 'selezionato') throw Error('Per selezionare usa «Seleziona per la produzione»');
    store.edit(root, id, input, typeof input.by === 'string' && input.by ? input.by : 'antonio');
    return {ok: true, candidate: rescore(root, id)[0]};
  }
  if (cmd === 'seleziona') {
    if (!id) throw Error('Manca il candidato');
    if (!input.by) throw Error('Serve chi seleziona');
    if (!SLUG.test(input.progetto ?? '')) throw Error('Progetto non valido');
    const c = store.get(root, id);
    if (c.status === 'scartato') throw Error('Argomento scartato: rimettilo a «nuovo» o «salvato» prima di selezionarlo');
    if (c.status === 'selezionato') throw Error(`Già selezionato (progetto ${c.project})`);
    return {ok: true, candidate: store.markSelected(root, id, input.progetto, input.by)};
  }
  if (cmd === 'punteggi') return {ok: true, rescored: rescore(root).length};
  if (cmd === 'scadenza') {
    const data = store.readAll(root); let n = 0;
    for (const c of data.candidates) for (const [k, m] of Object.entries(c.metrics)) {
      if (m.source === 'YouTube Data API' && m.collected_at && now - Date.parse(m.collected_at) > MAX_AGE_DAYS * 864e5) {
        c.metrics[k] = store.metric(null, null, null, null); n++;
      }
    }
    if (n) { store.writeAll(root, data); rescore(root); }
    return {ok: true, expired: n};
  }
  throw Error(`Comando sconosciuto: ${cmd}`);
}

async function stdinJson() {
  if (process.stdin.isTTY) return {};
  let raw = '';
  for await (const chunk of process.stdin) { raw += chunk; if (raw.length > 100000) throw Error('Input troppo lungo'); }
  if (!raw.trim()) return {};
  const v = JSON.parse(raw);
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('L\'input deve essere un oggetto JSON');
  return v;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const [cmd, id] = process.argv.slice(2);
  try {
    const out = await run(root, cmd, id, ['aggiungi', 'modifica', 'seleziona'].includes(cmd) ? await stdinJson() : {});
    console.log('@@ESITO ' + JSON.stringify(out));
  } catch (e) {
    console.log('@@ESITO ' + JSON.stringify({ok: false, errore: e.message}));
    process.exitCode = 1;
  }
}
