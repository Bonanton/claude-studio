#!/usr/bin/env node
// Controlli sul copione prima di registrare o di pagare la voce. Gratis, tutto in locale, niente rete.
//   npm run script-check -- tempi <file.txt | ->  [--target 30]     scaletta: una battuta per riga, durata stimata con la voce di Nora
//   npm run script-check -- tempi --project <nome> [--target 30]   le battute di un progetto (shots[].narration) e, se esiste
//                                                                 voice/voice.json, la durata reale accanto alla stima
//   npm run script-check -- pulisci <file.txt | -> [--per voce|didascalia] [-o pulito.txt] [--solo-rapporto]
//   npm run script-check -- ganci <file | ->  [--json]            punteggio dei ganci, uno per riga, dal più forte
//   npm run script-check -- ganci --project <nome>               il gancio (prima narrazione) di un progetto a shot
//   npm run script-check -- frasi <file | ->                     solo le frasi fatte da IA (anche dentro «pulisci»)
//   npm run script-check -- taratura                              quanto sbaglia la stima sui progetti con la voce di Nora
// Da instagram-agent-skill (Jake Schincariol, MIT), adattato in italiano: vedi pipeline/script-check/CREDITS.md.
import {readFileSync, writeFileSync, existsSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyse, render, duration, NORA} from './script-check/beats.mjs';
import {clean, report} from './script-check/clean.mjs';
import {scan, reportLessico} from './script-check/lessico.mjs';
import {rankHooks, scoreHook, renderHooks} from './script-check/ganci.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const flag = (args, name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const input = p => p === '-' || p === undefined ? readFileSync(0, 'utf8') : readFileSync(p, 'utf8');

/** Battute e durate reali di un progetto a shot: la narrazione di ogni shot è una battuta. */
export function projectBeats(name, base = root) {
  const dir = join(base, 'projects', name);
  if (!/^[\w-]+$/.test(name) || !existsSync(join(dir, 'storyboard.json'))) throw Error(`Progetto senza storyboard: ${name}`);
  const sb = JSON.parse(readFileSync(join(dir, 'storyboard.json'), 'utf8'));
  const shots = (sb.shots ?? []).filter(s => s.narration);
  if (!shots.length) throw Error(`${name} non ha battute narrate (shots[].narration): i progetti da footage non sono ancora supportati`);
  const vf = join(dir, 'voice', 'voice.json'), voice = existsSync(vf) ? JSON.parse(readFileSync(vf, 'utf8')) : null;
  const real = shots.map(s => { const w = voice?.shots?.[s.id]?.words; return w?.length ? w[w.length - 1].end - w[0].start : null; });
  return {beats: shots.map(s => s.narration), real: real.some(x => x != null) ? real : null, voice: voice ? {provider: voice.provider, id: voice.voice, speed: voice.speed} : null};
}

/** Errore della stima sui progetti fatti con la voce di Nora (stessa voce e velocità della taratura). */
export function calibration(base = root) {
  const rows = [];
  for (const name of readdirSync(join(base, 'projects'))) {
    const vf = join(base, 'projects', name, 'voice', 'voice.json');
    if (!existsSync(vf)) continue;
    const v = JSON.parse(readFileSync(vf, 'utf8'));
    if (v.voice !== 'kAzI34nYjizE0zON6rXv' || v.speed !== 1.05) continue;
    for (const s of Object.values(v.shots ?? {})) {
      const w = s.words ?? [];
      if (w.length < 3) continue;
      const real = w[w.length - 1].end - w[0].start, est = duration(s.text).seconds;
      rows.push({name, real, est, err: Math.abs(est - real) / real});
    }
  }
  const errs = rows.map(r => r.err).sort((a, b) => a - b);
  return {frasi: rows.length, progetti: [...new Set(rows.map(r => r.name))],
    errore_medio: errs.reduce((a, b) => a + b, 0) / (errs.length || 1), errore_p90: errs[Math.floor(errs.length * 0.9)] ?? null};
}

function main(argv) {
  const [cmd, ...args] = argv;
  if (cmd === 'tempi') {
    const target = flag(args, 'target') ? Number(flag(args, 'target')) : null, project = flag(args, 'project');
    if (target !== null && !(target > 0)) throw Error(`--target vuole i secondi, un numero maggiore di zero (non «${flag(args, 'target')}»)`);
    let a;
    if (project) {
      const p = projectBeats(project);
      if (p.voice && (p.voice.id !== 'kAzI34nYjizE0zON6rXv' || p.voice.speed !== 1.05))
        console.log(`Attenzione: questo progetto usa un'altra voce o velocità (${p.voice.provider} ${p.voice.id}, ${p.voice.speed}); la stima è tarata su Nora.`);
      a = analyse(p.beats, {target, real: p.real});
    } else a = analyse(input(args.find((x, i) => (x === '-' || !x.startsWith('-')) && args[i - 1] !== '--target')), {target});
    if (!a) { console.error('Copione vuoto'); process.exitCode = 2; return; }
    process.stdout.write(args.includes('--json') ? JSON.stringify(a, null, 2) + '\n' : render(a));
    return;
  }
  if (cmd === 'pulisci') {
    const file = args.find((x, i) => (x === '-' || !x.startsWith('-')) && !['--per', '-o'].includes(args[i - 1])) ?? '-';
    const r = clean(input(file), {mode: flag(args, 'per') ?? 'didascalia'});
    process.stdout.write(report(r) + '\n' + reportLessico(scan(r.text)));
    const out = args.includes('-o') ? args[args.indexOf('-o') + 1] : null;
    if (out) { writeFileSync(out, r.text, 'utf8'); console.log(`Testo pulito scritto in ${out}`); }
    else if (!args.includes('--solo-rapporto')) process.stdout.write('\n' + r.text + (r.text.endsWith('\n') ? '' : '\n'));
    return;
  }
  if (cmd === 'ganci') {
    const project = flag(args, 'project');
    const list = project ? [scoreHook(projectBeats(project).beats[0])] : rankHooks(input(args.find(x => x === '-' || !x.startsWith('-'))));
    if (!list.length) { console.error('Nessun gancio'); process.exitCode = 2; return; }
    process.stdout.write(args.includes('--json') ? JSON.stringify(list, null, 2) + '\n' : renderHooks(list));
    return;
  }
  if (cmd === 'frasi') {
    const r = scan(input(args.find(x => x === '-' || !x.startsWith('-'))));
    process.stdout.write(args.includes('--json') ? JSON.stringify(r, null, 2) + '\n' : reportLessico(r));
    return;
  }
  if (cmd === 'taratura') {
    const c = calibration();
    console.log(`${c.frasi} frasi da ${c.progetti.join(', ')} · errore medio ${(c.errore_medio * 100).toFixed(1)}% · 9 frasi su 10 entro il ${(c.errore_p90 * 100).toFixed(0)}%`);
    console.log(`Valori in uso: ${NORA.sec_per_syllable} s per sillaba + ${NORA.pause} s per pausa (${NORA.label}).`);
    return;
  }
  console.log('Uso: npm run script-check -- tempi <file|-> [--target s] | tempi --project <nome> | ganci <file|-> | ganci --project <nome> | frasi <file|-> | pulisci <file|-> [--per voce|didascalia] [-o out] | taratura');
  process.exitCode = cmd ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
