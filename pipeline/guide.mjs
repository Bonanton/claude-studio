#!/usr/bin/env node
// Guida gratuita (lead magnet) of a Content Factory project, from its approved Research Dossier (SPECIFICA TECNICA §5.1).
//   npm run guide -- check <slug>     the G2 rules for the guide (errors block G2)
//   npm run guide -- render <slug>    check, then write guide/index.html (refuses on errors)
//   npm run guide -- pdf <slug>       render, then print guide/guida.pdf with the bundled Chrome
// The agent writes guide/guide.json; nothing here publishes: copying the page to nora-link is a separate step with
// Antonio's ok. G2 (guide + article + script) is Antonio's decision, taken on the dashboard.
import {spawnSync} from 'node:child_process';
import {writeFileSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import * as model from './guide/model.mjs';
import {check} from './guide/check.mjs';
import {render} from './guide/render.mjs';
import {readProject} from './factory-states.js';
import {browserBinary} from './tools.mjs';

export const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ALLOWED = ['editorial_draft', 'awaiting_editorial_approval'];

function report(slug) {
  const r = check(model.read(root, slug));
  for (const e of r.errors) console.log(`✗ ${e}`);
  for (const w of r.warnings) console.log(`⚠ ${w}`);
  const c = r.counts;
  console.log(`${r.ok ? 'OK' : 'ERRORI'} · ${r.errors.length} errori, ${r.warnings.length} avvisi · blocchi: ${c.fatto ?? 0} fatti, ${c.produttore ?? 0} del produttore, ${c.da_provare ?? 0} da provare, ${c.consiglio ?? 0} consigli, ${c.provato ?? 0} provati da noi`);
  return r;
}

export function writeHtml(slug) {
  const project = readProject(root, slug);
  if (!ALLOWED.includes(project.state)) throw Error(`La guida si scrive dopo G1: ${slug} è in "${project.state}"`);
  const r = report(slug);
  if (!r.ok) throw Error('Guida non scritta: correggi gli errori');
  const p = model.paths(root, slug), hash = model.fingerprint(root, slug);
  mkdirSync(p.dir, {recursive: true});
  writeFileSync(p.html, render(model.read(root, slug), {hash}), 'utf8');
  console.log(`Scritta ${p.html} (versione ${hash})`);
  return p;
}

function pdf(slug) {
  const p = writeHtml(slug);
  const out = spawnSync(browserBinary(), ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${p.pdf}`,
    pathToFileURL(p.html).href], {encoding: 'utf8'});
  if (out.status !== 0) throw Error(`Stampa PDF non riuscita: ${out.stderr?.slice(-400)}`);
  console.log(`Scritto ${p.pdf}`);
}

const [cmd, slug] = process.argv.slice(2);
try {
  if (!slug || !['check', 'render', 'pdf'].includes(cmd)) { console.log('npm run guide -- check|render|pdf <slug>'); process.exit(1); }
  if (cmd === 'check') process.exit(report(slug).ok ? 0 : 1);
  if (cmd === 'render') writeHtml(slug);
  if (cmd === 'pdf') pdf(slug);
} catch (e) { console.error(e.message); process.exit(1); }
