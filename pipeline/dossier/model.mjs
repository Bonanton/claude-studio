// Research Dossier (SPECIFICA TECNICA §4, §10.3, §12): the verified research behind one Content Factory project.
// Lives in projects/content-factory/<slug>/research/ (git-ignored):
//   radar.json    frozen snapshot of the Radar candidate at selection (its judgements stay labelled as judgements)
//   sources.json  every source with URL, type and the date it was checked
//   dossier.json  the structured source of truth: sections of claims, each with a status and its sources
//   dossier.md    generated from dossier.json (render.mjs); never edited by hand
// Edits are allowed only while the research is open (research_pending / research_ready); an edit in research_ready
// sends the project back to research_pending. Waiting for G1 or later, the dossier is read-only.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {factoryDir, readProject, transition, SLUG} from '../factory-states.js';
import * as radar from '../radar/store.mjs';

// Sections of the dossier. `official`: claims here that are "verificato" must cite an official source, and the
// section needs at least one verified claim (or a reasoned "non applicabile").
export const SECTIONS = [
  {key: 'descrizione', label: 'Descrizione dello strumento'},
  {key: 'problema', label: 'Problema che risolve'},
  {key: 'pubblico', label: 'A chi è rivolto'},
  {key: 'accesso', label: 'Come accedervi', official: true},
  {key: 'disponibilita', label: 'Disponibilità geografica e lingua', official: true},
  {key: 'procedura', label: 'Procedura di utilizzo'},
  {key: 'funzionalita', label: 'Funzionalità principali (gratuite e a pagamento)'},
  {key: 'limiti', label: 'Limiti', official: true},
  {key: 'prezzi', label: 'Prezzi verificati', official: true},
  {key: 'alternative', label: 'Alternative'},
  {key: 'pro_contro', label: 'Pro e contro'},
  {key: 'esempi', label: 'Esempi pratici'},
  {key: 'affiliazione', label: 'Affiliazione (programma, commissione, condizioni, disclosure)', official: true},
  {key: 'valutazione', label: 'Valutazione commerciale (sintesi)'},
];
export const SECTION_KEYS = SECTIONS.map(s => s.key);
export const STATUSES = ['verificato', 'da_verificare', 'non_verificabile', 'contraddetto'];
// What a claim is: a fact checked on sources, what the maker says about its own product (a claim it makes, shown as
// such even when we read it on its site), or our own hypothesis (never "verificato").
export const NATURES = ['fatto', 'dichiarazione', 'ipotesi'];
// Official = published by the maker of the tool. Independent = anyone else (press, reviews, tutorials by third parties).
export const SOURCE_TYPES = ['ufficiale', 'documentazione', 'prezzi', 'changelog', 'indipendente', 'creator'];
export const OFFICIAL = ['ufficiale', 'documentazione', 'prezzi', 'changelog'];
export const EDITABLE = ['research_pending', 'research_ready'];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SID = /^s\d{1,4}$/, KID = /^k\d{1,4}$/;
const now = () => new Date().toISOString();

export const researchDir = (root, slug) => { if (!SLUG.test(slug)) throw Error(`Slug non valido: ${slug}`); return join(factoryDir(root), slug, 'research'); };
const file = (root, slug, name) => join(researchDir(root, slug), name);
const readJson = (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } };
export function writeAtomic(f, data) {
  mkdirSync(join(f, '..'), {recursive: true});
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, typeof data === 'string' ? data : JSON.stringify(data, null, 1) + '\n', 'utf8');
  renameSync(tmp, f);
}

export const exists = (root, slug) => existsSync(file(root, slug, 'dossier.json'));
export function read(root, slug) {
  if (!exists(root, slug)) throw Error(`Nessun dossier per ${slug}: prima "init"`);
  const dossier = readJson(file(root, slug, 'dossier.json'), null);
  // Dossiers written before a section existed get it empty, so old projects keep working.
  if (dossier?.sections) for (const k of SECTION_KEYS) dossier.sections[k] ??= {na: null, claims: []};
  return {dossier, sources: readJson(file(root, slug, 'sources.json'), {sources: []}).sources,
    radar: readJson(file(root, slug, 'radar.json'), null), reach: readJson(file(root, slug, 'reach.json'), {}), approval: readJson(file(root, slug, 'approval.json'), null)};
}

/** Fingerprint of what Antonio approves: the dossier and its sources, byte for byte. */
export function fingerprint(root, slug) {
  const h = createHash('sha256');
  for (const n of ['dossier.json', 'sources.json']) h.update(existsSync(file(root, slug, n)) ? readFileSync(file(root, slug, n)) : '');
  return h.digest('hex').slice(0, 16);
}

/** Text fields: plain text only, trimmed and capped; web content is never trusted as markup. */
const text = (s, max = 1200) => { const t = String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim(); return t.slice(0, max); };
function url(u) {
  let x; try { x = new URL(String(u).trim()); } catch { throw Error(`URL non valido: ${u}`); }
  if (!/^https?:$/.test(x.protocol)) throw Error(`Solo URL http(s): ${u}`);
  return x.href;
}

/** Open the research for a project in research_pending: Radar snapshot, empty sections, seed questions from the Radar. */
export function init(root, slug, {by = 'agente', tool = null} = {}) {
  const project = readProject(root, slug);
  if (project.state !== 'research_pending') throw Error(`Il dossier si apre solo in research_pending (stato: ${project.state})`);
  if (exists(root, slug)) throw Error(`Il dossier di ${slug} esiste già`);
  let cand = null;
  if (project.candidate?.id) { try { cand = radar.get(root, project.candidate.id); } catch { cand = null; } }
  const at = now();
  if (cand) writeAtomic(file(root, slug, 'radar.json'), {snapshot_at: at, note: 'Copia del candidato del Radar al momento dell\'apertura del dossier. I giudizi qualitativi sono valutazioni, non dati misurati.', candidate: cand});
  const dossier = {version: 1, slug, tool: {name: text(tool ?? cand?.editorial?.tool ?? '', 120) || null, official_url: null},
    created_at: at, updated_at: at, updated_by: by, revision: 1,
    sections: Object.fromEntries(SECTION_KEYS.map(k => [k, {na: null, claims: []}])), next_claim: 1};
  // Open questions the Radar already raised become claims to verify (never facts).
  const seed = (section, what, reason) => dossier.sections[section].claims.push({id: `k${dossier.next_claim++}`, text: text(`Dal Radar (${what}): ${reason}`), status: 'da_verificare', nature: 'ipotesi',
    sources: [], key: false, added_by: 'radar', added_at: at, checked_at: null, note: 'Domanda aperta ereditata dal Radar: da verificare con fonti.'});
  if (cand) {
    const map = {tutorial: 'procedura', italia: 'disponibilita', monetizzazione: 'affiliazione'};
    for (const [k, section] of Object.entries(map)) { const q = cand.qualitative?.[k]; if (q?.reason) seed(section, `giudizio ${q.by ?? '?'} del ${q.at?.slice(0, 10) ?? '?'}`, q.reason); }
    if (cand.difficulty?.text) seed('pubblico', `difficoltà tecnica, ${cand.difficulty.by} ${cand.difficulty.at?.slice(0, 10) ?? ''}`.trim(), cand.difficulty.text);
  }
  writeAtomic(file(root, slug, 'sources.json'), {sources: []});
  save(root, slug, dossier, by, {skipLock: true});
  return dossier;
}

/** Refuse edits outside the open research; an edit in research_ready reopens it (back to research_pending). */
function unlock(root, slug, by) {
  const p = readProject(root, slug);
  if (!EDITABLE.includes(p.state)) throw Error(`Dossier in sola lettura nello stato ${p.state}${p.state === 'awaiting_research_approval' ? ': Antonio può rimandarlo indietro con «chiedi modifiche»' : ''}`);
  if (p.state === 'research_ready') transition(root, slug, 'research_pending', {by, note: 'dossier modificato: torna in ricerca'});
}

function save(root, slug, dossier, by, {skipLock = false} = {}) {
  if (!skipLock) unlock(root, slug, by);
  dossier.updated_at = now(); dossier.updated_by = by; dossier.revision = (dossier.revision ?? 0) + (skipLock ? 0 : 1);
  writeAtomic(file(root, slug, 'dossier.json'), dossier);
}

function cleanSource(s, by, at, id) {
  if (!SOURCE_TYPES.includes(s.type)) throw Error(`Tipo di fonte non valido: ${s.type} (${SOURCE_TYPES.join(', ')})`);
  if (!DATE.test(String(s.verified_at ?? ''))) throw Error(`Fonte ${s.url}: serve la data di verifica AAAA-MM-GG`);
  return {id, url: url(s.url), title: text(s.title, 200) || null, publisher: text(s.publisher, 120) || null, type: s.type,
    verified_at: s.verified_at, note: text(s.note, 400) || null, added_by: by, added_at: at};
}

function cleanClaim(c, sourceIds, by, at, id) {
  const t = text(c.text);
  if (t.length < 5) throw Error('Affermazione vuota o troppo corta');
  const status = c.status ?? 'da_verificare';
  if (!STATUSES.includes(status)) throw Error(`Stato non valido: ${status} (${STATUSES.join(', ')})`);
  const sources = [...new Set((c.sources ?? []).map(String))];
  for (const s of sources) if (!SID.test(s) || !sourceIds.has(s)) throw Error(`Fonte inesistente: ${s}`);
  if (status === 'verificato' && !sources.length) throw Error(`«${t.slice(0, 60)}»: "verificato" richiede almeno una fonte`);
  const nature = c.nature ?? 'fatto';
  if (!NATURES.includes(nature)) throw Error(`Natura non valida: ${nature} (${NATURES.join(', ')})`);
  if (nature === 'ipotesi' && status === 'verificato') throw Error(`«${t.slice(0, 60)}»: un'ipotesi non può essere "verificata"`);
  return {id, text: t, status, nature, sources, key: c.key === true, added_by: by, added_at: at,
    checked_at: status === 'da_verificare' ? null : at, note: text(c.note, 400) || null};
}

/**
 * Import research written by the agent (or Antonio) as a JSON file — the safe way for accented text on Windows.
 * {tool?: {name, official_url}, sources: [{ref?, url, title, publisher, type, verified_at, note}],
 *  claims: [{section, text, status, sources: [ref or s-id], key, note}], na: {section: reason}}
 * `ref` lets claims point at sources added in the same file. Existing sources with the same URL are reused.
 */
export function importResearch(root, slug, data, by = 'agente') {
  unlock(root, slug, by);   // refuse before writing anything: sources.json must not change while the dossier is locked
  const {dossier, sources} = read(root, slug), at = now();
  if (data.tool) {
    if (data.tool.name !== undefined) dossier.tool.name = text(data.tool.name, 120) || null;
    if (data.tool.official_url !== undefined) dossier.tool.official_url = data.tool.official_url ? url(data.tool.official_url) : null;
  }
  const byUrl = new Map(sources.map(s => [s.url, s])), refs = new Map();
  let n = sources.reduce((m, s) => Math.max(m, Number(s.id.slice(1))), 0);
  for (const raw of data.sources ?? []) {
    const href = url(raw.url), old = byUrl.get(href);
    if (old) { if (DATE.test(raw.verified_at ?? '') && raw.verified_at > old.verified_at) old.verified_at = raw.verified_at; if (raw.ref) refs.set(String(raw.ref), old.id); continue; }
    const s = cleanSource(raw, by, at, `s${++n}`);
    sources.push(s); byUrl.set(s.url, s); if (raw.ref) refs.set(String(raw.ref), s.id);
  }
  const ids = new Set(sources.map(s => s.id)), added = [];
  for (const raw of data.claims ?? []) {
    if (!SECTION_KEYS.includes(raw.section)) throw Error(`Sezione sconosciuta: ${raw.section}`);
    const c = cleanClaim({...raw, sources: (raw.sources ?? []).map(r => refs.get(String(r)) ?? String(r))}, ids, by, at, `k${dossier.next_claim++}`);
    dossier.sections[raw.section].claims.push(c); added.push(c.id);
  }
  for (const [k, reason] of Object.entries(data.na ?? {})) setNa(dossier, k, reason, by, at);
  writeAtomic(file(root, slug, 'sources.json'), {sources});
  save(root, slug, dossier, by);
  return {sources: sources.length, claims_added: added.length};
}

function setNa(dossier, key, reason, by, at) {
  if (!SECTION_KEYS.includes(key)) throw Error(`Sezione sconosciuta: ${key}`);
  if (reason === null || reason === '') { dossier.sections[key].na = null; return; }
  if (text(reason).length < 5) throw Error(`${key}: "non applicabile" richiede una motivazione`);
  dossier.sections[key].na = {reason: text(reason, 400), by, at};
}

export function markNa(root, slug, key, reason, by = 'agente') {
  const {dossier} = read(root, slug);
  setNa(dossier, key, reason, by, now());
  save(root, slug, dossier, by);
  return dossier.sections[key];
}

/** Change one claim's status or note (the dashboard and the agent). Verifying needs a source on the claim. */
export function updateClaim(root, slug, id, patch, by = 'antonio') {
  if (!KID.test(id)) throw Error(`Affermazione non valida: ${id}`);
  const {dossier, sources} = read(root, slug);
  const claim = Object.values(dossier.sections).flatMap(s => s.claims).find(c => c.id === id);
  if (!claim) throw Error(`Nessuna affermazione ${id}`);
  if (patch.sources !== undefined) {
    const ids = new Set(sources.map(s => s.id)), list = [...new Set((Array.isArray(patch.sources) ? patch.sources : []).map(String))];
    for (const s of list) if (!ids.has(s)) throw Error(`Fonte inesistente: ${s}`);
    if (!list.length && claim.status === 'verificato' && (patch.status ?? 'verificato') === 'verificato')
      throw Error("Un'affermazione verificata non può restare senza fonti: cambia anche lo stato");
    claim.sources = list;
  }
  if (patch.status !== undefined) {
    if (!STATUSES.includes(patch.status)) throw Error(`Stato non valido: ${patch.status}`);
    if (patch.status === 'verificato' && !claim.sources.length) throw Error('"verificato" richiede almeno una fonte collegata');
    if (patch.status === 'verificato' && claim.nature === 'ipotesi') throw Error('Un\'ipotesi non può essere "verificata"');
    claim.status = patch.status; claim.checked_at = now(); claim.checked_by = by;
  }
  if (patch.nature !== undefined) {
    if (!NATURES.includes(patch.nature)) throw Error(`Natura non valida: ${patch.nature}`);
    if (patch.nature === 'ipotesi' && claim.status === 'verificato') throw Error("Un'ipotesi non può essere verificata");
    claim.nature = patch.nature;
  }
  if (patch.text !== undefined) {
    const t = text(patch.text);
    if (t.length < 8) throw Error('Testo troppo corto');
    claim.text = t; claim.checked_at = now(); claim.checked_by = by;
  }
  if (patch.note !== undefined) claim.note = text(patch.note, 400) || null;
  if (patch.key !== undefined) claim.key = patch.key === true;
  if (patch.status === undefined && patch.note === undefined && patch.key === undefined && patch.sources === undefined && patch.nature === undefined && patch.text === undefined) throw Error('Niente da cambiare');
  save(root, slug, dossier, by);
  return claim;
}

// Link reachability lives apart from sources.json: it is a technical note ("raggiungibile il …"), not verification,
// and it must not change what Antonio approved (the fingerprint).
export const readReach = (root, slug) => readJson(file(root, slug, 'reach.json'), {});
export const saveReach = (root, slug, reach) => writeAtomic(file(root, slug, 'reach.json'), reach);
export const paths = (root, slug) => ({dir: researchDir(root, slug), md: file(root, slug, 'dossier.md'), approval: file(root, slug, 'approval.json')});
