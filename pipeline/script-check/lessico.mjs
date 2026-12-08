// Frasi fatte da IA in italiano: solo segnalazioni, mai sostituzioni (genere e numero si romperebbero).
// L'elenco sta in frasi-fatte.json ed è nostro: si allunga a mano. Idea da detect.py / slop.json di instagram-agent-skill
// (Jake Schincariol, MIT, vedi CREDITS.md); le voci italiane sono scritte da zero.
import {readFileSync} from 'node:fs';

const LIST = JSON.parse(readFileSync(new URL('./frasi-fatte.json', import.meta.url), 'utf8'));
const W = '[\\p{L}\\p{N}_]';
// \b in JavaScript conosce solo le lettere inglesi: «più» o «rivoluzionerà» non avrebbero confini. Questo sì.
const BOUNDARY = `(?:(?<!${W})(?=${W})|(?<=${W})(?!${W}))`;
const compile = (src, caseSensitive) => new RegExp(src.replaceAll('\\b', BOUNDARY), caseSensitive ? 'gu' : 'giu');

export const VOCI = LIST.voci.map(v => ({...v, re: compile(`(?<!${W})(?:${v.cerca})(?!${W})`)}));
export const STRUTTURE = LIST.strutture.map(s => ({...s, re: compile(s.cerca, s.maiuscole)}));

const URLS = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/g;

/** Trova frasi fatte e strutture. Restituisce {voci: [{trovato, suggerisci, famiglia, peso, n}], strutture: [...], punti}. */
export function scan(text) {
  const t = String(text).replace(URLS, ' ');
  const voci = [], strutture = [];
  for (const v of VOCI) {
    const m = [...t.matchAll(v.re)].map(x => x[0]);
    if (m.length) voci.push({trovato: [...new Set(m.map(s => s.toLowerCase()))], suggerisci: v.suggerisci, famiglia: v.famiglia, peso: v.peso, n: m.length});
  }
  for (const s of STRUTTURE) {
    const m = [...t.matchAll(s.re)].map(x => x[0].trim());
    if (m.length) strutture.push({id: s.id, nome: s.nome, fix: s.fix, esempio: m[0].slice(0, 70), n: m.length});
  }
  const punti = voci.reduce((a, v) => a + v.peso * v.n, 0) + strutture.reduce((a, s) => a + 2 * s.n, 0);
  return {voci, strutture, punti};
}

export function reportLessico(r) {
  const out = ['FRASI FATTE (solo segnalazioni: decidi tu)', '='.repeat(40)];
  if (!r.voci.length && !r.strutture.length) { out.push('  Nessuna frase fatta trovata.'); return out.join('\n') + '\n'; }
  for (const v of [...r.voci].sort((a, b) => b.peso - a.peso))
    out.push(`  ${v.peso === 2 ? 'togli ' : 'guarda'}  «${v.trovato.join('», «')}»${v.n > 1 ? ` ×${v.n}` : ''} → ${v.suggerisci}`);
  for (const s of r.strutture) out.push(`  forma   ${s.nome}: «${s.esempio}»${s.n > 1 ? ` ×${s.n}` : ''} → ${s.fix}`);
  out.push(`  Punteggio frasi fatte: ${r.punti} (0 è l'obiettivo; «guarda» può anche essere italiano normale).`);
  return out.join('\n') + '\n';
}
