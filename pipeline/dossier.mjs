#!/usr/bin/env node
// Research Dossier v1: the verified research for one Content Factory project, up to gate G1 (SPECIFICA TECNICA §4).
//   npm run dossier -- list                                   projects and the state of their dossier
//   npm run dossier -- init <slug> [--tool "<name>"]          open the dossier (project in research_pending): Radar snapshot + open questions
//   npm run dossier -- import <slug> <file.json> [--by agente] add sources and claims from a JSON file (see model.mjs)
//   npm run dossier -- claim <slug> <k-id> [--status verificato|da_verificare|non_verificabile|contraddetto] [--sources s1,s2] [--nature fatto|dichiarazione|ipotesi] [--note "…"] [--text "…"] [--by …]
//   npm run dossier -- na <slug> <section> "<reason>"        mark a section "non applicabile" ("" clears it)
//   npm run dossier -- check <slug>                           the rules (errors block research_ready)
//   npm run dossier -- render <slug>                          write research/dossier.md
//   npm run dossier -- links <slug>                           check that source links answer (free; not verification)
//   npm run dossier -- ready <slug>                           research_pending -> research_ready, only with no errors
//   npm run dossier -- submit <slug>                          research_ready -> awaiting_research_approval (G1)
//   npm run dossier -- show <slug>
// The G1 decision (approve / ask for changes / reject) is Antonio's: only the dashboard page takes it, never this CLI.
// Approving moves the project to editorial_draft and generates nothing: editorial production is a later phase.
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as model from './dossier/model.mjs';
import {check} from './dossier/check.mjs';
import {render} from './dossier/render.mjs';
import {reach} from './dossier/links.mjs';
import {readProject, transition, factoryDir, allowedNext} from './factory-states.js';

export const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const DECISIONS = {approva: 'editorial_draft', modifiche: 'research_pending', rifiuta: 'rejected'};

export function writeMd(slug, r = root) {
  const data = model.read(r, slug), hash = model.fingerprint(r, slug);
  model.writeAtomic(model.paths(r, slug).md, render(data, {hash}));
  return hash;
}

/** Everything the dashboard page needs about one project's research. */
export function status(slug, r = root) {
  const project = readProject(r, slug);
  if (!model.exists(r, slug)) return {project, next: allowedNext(project.state), dossier: null};
  const data = model.read(r, slug), hash = model.fingerprint(r, slug), submission = readSubmission(r, slug);
  return {project, next: allowedNext(project.state), ...data, check: check(data), hash, submission,
    changed_since_submission: submission ? submission.hash !== hash : null,
    changed_since_approval: data.approval ? data.approval.hash !== hash : null,
    sections: model.SECTIONS, source_types: model.SOURCE_TYPES, statuses: model.STATUSES};
}

const readSubmission = (r, slug) => { try { return JSON.parse(readFileSync(join(model.researchDir(r, slug), 'submission.json'), 'utf8')); } catch { return null; } };

export function ready(slug, by, r = root) {
  const p = readProject(r, slug);
  if (p.state !== 'research_pending') throw Error(`ready solo da research_pending (stato: ${p.state})`);
  const res = check(model.read(r, slug));
  if (!res.ok) throw Error(`Il dossier ha ${res.errors.length} errori bloccanti:\n` + res.errors.map(e => `  - ${e.where}: ${e.msg}`).join('\n'));
  writeMd(slug, r);
  return transition(r, slug, 'research_ready', {by, note: `controllo superato (${res.warnings.length} avvisi)`});
}

export function submit(slug, by, r = root) {
  const p = readProject(r, slug);
  if (p.state !== 'research_ready') throw Error(`submit solo da research_ready (stato: ${p.state})`);
  const res = check(model.read(r, slug));
  if (!res.ok) throw Error('Il dossier non passa più il controllo: torna in research_pending e correggi');
  const hash = writeMd(slug, r);
  model.writeAtomic(join(model.researchDir(r, slug), 'submission.json'), {hash, by, at: new Date().toISOString(), stats: res.stats, warnings: res.warnings.length});
  return transition(r, slug, 'awaiting_research_approval', {by, note: `dossier inviato per G1 (impronta ${hash})`});
}

/** Gate G1, Antonio's decision only. The fingerprint of what he saw is stored with the decision. */
export function decide(slug, decision, by, note = '', r = root) {
  if (!by || by === 'agente' || by === 'radar') throw Error('La decisione del gate G1 spetta ad Antonio');
  const to = DECISIONS[decision];
  if (!to) throw Error(`Decisione sconosciuta: ${decision} (approva, modifiche, rifiuta)`);
  const p = readProject(r, slug);
  if (p.state !== 'awaiting_research_approval') throw Error(`Nessun dossier in attesa di approvazione (stato: ${p.state})`);
  if (decision !== 'approva' && String(note).trim().length < 3) throw Error('Per chiedere modifiche o rifiutare scrivi il motivo');
  const hash = model.fingerprint(r, slug), sub = readSubmission(r, slug);
  if (decision === 'approva' && sub && sub.hash !== hash) throw Error('Il dossier è cambiato dopo l\'invio: va ricontrollato e reinviato');
  const at = new Date().toISOString();
  model.writeAtomic(model.paths(r, slug).approval, {gate: 'G1', decision, to, by, at, hash, note: String(note).slice(0, 600),
    scope: decision === 'approva' ? 'Approvati argomento e dossier. Nessun contenuto editoriale è stato generato: la produzione è una fase successiva.' : null});
  const project = transition(r, slug, to, {by, note: `G1 ${decision}${note ? ': ' + String(note).slice(0, 300) : ''} (impronta ${hash})`});
  writeMd(slug, r);
  return project;
}

// ---------------------------------------------------------------- CLI
const flag = (args, name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
function show(slug) {
  const s = status(slug);
  console.log(`${slug}  stato ${s.project.state}  →  ${s.next.join(', ') || 'nessuno'}`);
  if (!s.dossier) return console.log('  dossier non ancora aperto (init)');
  console.log(`  strumento: ${s.dossier.tool.name ?? '—'}  ${s.dossier.tool.official_url ?? ''}`);
  console.log(`  revisione ${s.dossier.revision}, aggiornato ${s.dossier.updated_at.slice(0, 16)} da ${s.dossier.updated_by}, impronta ${s.hash}`);
  const st = s.check.stats;
  console.log(`  fonti ${st.sources} (ufficiali ${st.official}, indipendenti ${st.independent}) · affermazioni ${st.claims}: ${st.verificato} verificate, ${st.da_verificare} da verificare, ${st.non_verificabile} non verificabili, ${st.contraddetto} contraddette`);
  for (const sec of s.sections) {
    const x = s.dossier.sections[sec.key];
    console.log(`  · ${sec.label}: ${x.na ? `non applicabile (${x.na.reason})` : `${x.claims.length} affermazioni`}`);
    for (const c of x.claims) console.log(`      ${c.id} [${c.status}]${c.key ? ' ★' : ''} ${c.text.slice(0, 100)}${c.sources.length ? ` {${c.sources.join(',')}}` : ''}`);
  }
  for (const src of s.sources) console.log(`  ${src.id} ${src.type.padEnd(13)} ${src.verified_at}  ${src.url}`);
  report(s.check);
}
function report(res) {
  console.log(res.ok ? '\nCONTROLLO: nessun errore bloccante' : `\nCONTROLLO: ${res.errors.length} errori bloccanti`);
  for (const e of res.errors) console.log(`  ⛔ ${e.where}: ${e.msg}`);
  for (const w of res.warnings) console.log(`  ⚠ ${w.where}: ${w.msg}`);
}

async function main(argv) {
  const [cmd, slug, ...args] = argv, by = flag(argv, 'by') ?? 'agente';
  if (cmd === 'list' || !cmd) {
    const dir = factoryDir(root);
    const slugs = existsSync(dir) ? readdirSync(dir).filter(n => !n.startsWith('_') && existsSync(join(dir, n, 'project.json'))) : [];
    if (!slugs.length) return console.log('Nessun progetto nella Content Factory: si crea selezionando un candidato nel Radar.');
    for (const s of slugs) { const p = readProject(root, s); console.log(`${p.state.padEnd(28)} ${s}  ${model.exists(root, s) ? `dossier rev. ${model.read(root, s).dossier.revision}` : 'nessun dossier'}`); }
    return;
  }
  if (cmd === 'init') { model.init(root, slug, {by, tool: flag(args, 'tool')}); writeMd(slug); return show(slug); }
  if (cmd === 'import') { console.log(model.importResearch(root, slug, JSON.parse(readFileSync(args[0], 'utf8')), by)); writeMd(slug); return show(slug); }
  if (cmd === 'claim') {
    const patch = {}; if (flag(args, 'status')) patch.status = flag(args, 'status'); if (flag(args, 'sources')) patch.sources = flag(args, 'sources').split(',');
    if (args.includes('--key')) patch.key = true; if (flag(args, 'note') !== undefined) patch.note = flag(args, 'note'); if (flag(args, 'nature')) patch.nature = flag(args, 'nature'); if (flag(args, 'text') !== undefined) patch.text = flag(args, 'text');
    console.log(model.updateClaim(root, slug, args[0], patch, by)); writeMd(slug); return;
  }
  if (cmd === 'na') { console.log(model.markNa(root, slug, args[0], args[1] ?? '', by)); writeMd(slug); return; }
  if (cmd === 'check') { const res = check(model.read(root, slug)); report(res); process.exitCode = res.ok ? 0 : 1; return; }
  if (cmd === 'render') { console.log(`${model.paths(root, slug).md} (impronta ${writeMd(slug)})`); return; }
  if (cmd === 'links') {
    const p = readProject(root, slug);
    if (!model.EDITABLE.includes(p.state)) throw Error(`Controllo link solo durante la ricerca (stato: ${p.state})`);
    const r = await reach(model.read(root, slug).sources);
    model.saveReach(root, slug, {...model.readReach(root, slug), ...r}); writeMd(slug);
    for (const [id, x] of Object.entries(r)) console.log(`${id} ${x.ok ? 'raggiungibile' : 'NON raggiungibile'} (${x.status})`);
    return console.log('Raggiungibile non vuol dire verificato: il contenuto va letto.');
  }
  if (cmd === 'ready') { ready(slug, by); return show(slug); }
  if (cmd === 'submit') { submit(slug, by); return show(slug); }
  if (cmd === 'show') return show(slug);
  if (cmd === 'decide') throw Error('La decisione G1 si prende solo dalla pagina del dossier, da Antonio.');
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
