#!/usr/bin/env node
// Carosello Instagram di un progetto Content Factory (o di un file qualsiasi), un solo comando:
//   npm run carosello -- <slug>          legge projects/content-factory/<slug>/carosello/carosello.json
//   npm run carosello -- <file.json>     stessa cosa, fuori dalla factory (prove)
// Controlla le regole, poi scrive accanto al JSON slide-01.png … (1080x1350, 4:5) e anteprima.png con tutte le slide.
// L'agente scrive solo il JSON (skills/carosello/SKILL.md). Niente viene pubblicato da qui.
// Handle e parola CTA di default vengono da settings/user.json (me.handle, me.keyword): nessuna configurazione nuova.
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {pagina, W, H} from './carosello/render.mjs';
import {check} from './carosello/check.mjs';
import {factoryDir, readProject, STATES, SLUG} from './factory-states.js';
import {settings} from './settings.mjs';
import {browserBinary} from './tools.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FONT = join(root, 'library/themes/editorial/fonts/files/Archivo-Variable.ttf');

function locate(arg) {
  if (arg.endsWith('.json')) return resolve(arg);
  if (!SLUG.test(arg)) throw Error(`Né un file .json né uno slug valido: ${arg}`);
  const {state} = readProject(root, arg);
  // Si scrive dopo G1, come la guida: i fatti vengono dal dossier approvato.
  if (STATES.indexOf(state) < STATES.indexOf('editorial_draft') || ['rejected', 'error'].includes(state))
    throw Error(`Il carosello si scrive dopo G1: ${arg} è in "${state}"`);
  return join(factoryDir(root), arg, 'carosello', 'carosello.json');
}

const chrome = (args) => spawnSync(browserBinary(), ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-sandbox',
  '--force-device-scale-factor=1', '--virtual-time-budget=3000', ...args], {encoding: 'utf8', maxBuffer: 1 << 26});

export function build(file) {
  if (!existsSync(file)) throw Error(`Manca ${file}: scrivilo prima (skills/carosello/SKILL.md)`);
  const c = JSON.parse(readFileSync(file, 'utf8'));
  const me = settings().me || {};
  c.handle ??= me.handle ? '@' + String(me.handle).replace(/^@/, '') : '';
  for (const s of c.slide || []) if (s.tipo === 'cta') s.parola ??= c.parola || me.keyword || 'GUIDA';
  const r = check(c);
  for (const e of r.errors) console.log(`✗ ${e}`);
  for (const w of r.warnings) console.log(`⚠ ${w}`);
  if ((c.slide || []).some(s => !['copertina', 'problema', 'passo', 'lista', 'prezzo', 'verdetto', 'cta'].includes(s.tipo))) throw Error('Slide di tipo sconosciuto: non disegno nulla');
  const dir = dirname(file), tmp = mkdtempSync(join(tmpdir(), 'carosello-')), n = c.slide.length, files = [];
  try {
    for (const [k, s] of c.slide.entries()) {
      const html = join(tmp, `${k + 1}.html`), png = join(dir, `slide-${String(k + 1).padStart(2, '0')}.png`);
      writeFileSync(html, pagina(c, s, k + 1, n, {dir, font: FONT}));
      const url = pathToFileURL(html).href;
      const shot = chrome([`--screenshot=${png}`, `--window-size=${W},${H}`, url]);
      if (shot.status !== 0 || !existsSync(png)) throw Error(`Slide ${k + 1} non disegnata: ${shot.stderr?.slice(-300)}`);
      if (/data-fuori="1"/.test(chrome([`--window-size=${W},${H}`, '--dump-dom', url]).stdout)) {
        r.errors.push(`Slide ${k + 1}: il testo esce dal riquadro, accorcialo`); console.log(`✗ Slide ${k + 1}: il testo esce dal riquadro, accorcialo`);
      }
      files.push(png);
    }
    // Anteprima: tutte le slide su un foglio, per la revisione di Antonio.
    const cols = 4, rows = Math.ceil(n / cols), tw = 360, th = 450, gap = 10;
    const sheet = join(tmp, 'sheet.html');
    writeFileSync(sheet, `<body style="margin:0;background:#222;display:flex;flex-wrap:wrap;gap:${gap}px;padding:${gap}px">` +
      files.map(f => `<img style="width:${tw}px;height:${th}px" src="${pathToFileURL(f).href}">`).join('') + '</body>');
    chrome(['--allow-file-access-from-files', `--screenshot=${join(dir, 'anteprima.png')}`,
      `--window-size=${cols * (tw + gap) + gap},${rows * (th + gap) + gap}`, pathToFileURL(sheet).href]);
  } finally { rmSync(tmp, {recursive: true, force: true}); }
  console.log(`${r.errors.length ? 'DA SISTEMARE' : 'OK'} · ${n} slide in ${dir} · anteprima.png${r.errors.length ? ' · non pubblicabile così' : ''}`);
  return {...r, ok: !r.errors.length, files};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  try {
    if (!arg) { console.log('npm run carosello -- <slug> | <file.json>'); process.exit(1); }
    process.exit(build(locate(arg)).ok ? 0 : 1);
  } catch (e) { console.error(e.message); process.exit(1); }
}
