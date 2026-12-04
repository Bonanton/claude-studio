// Pulizia «tecnica» di un testo prima di pubblicarlo: toglie i segni che una tastiera non produce.
// Adattato da humanize.py di instagram-agent-skill (Jake Schincariol, licenza MIT: vedi CREDITS.md), solo i primi due
// passaggi (caratteri invisibili e tipografia). Le frasi fatte italiane sono in lessico.mjs (il comando le aggiunge al rapporto).
// Differenze dall'originale:
// - due modalità: «voce» (copione per ElevenLabs: trattini lunghi e puntini restano, perché dirigono l'intonazione, vedi
//   AGENTS.md) e «didascalia» (testo per Instagram: trattini, virgolette curve e puntini diventano quelli della tastiera);
// - lo zero width joiner dentro le emoji composte (👨‍💻) resta: toglierlo spezza l'emoji;
// - le virgolette basse «» non si toccano: in italiano sono corrette, il rapporto le segnala soltanto.

const INVISIBLE = [
  ['​', 'spazio a larghezza zero', 'delete'], ['‌', 'separatore a larghezza zero', 'delete'],
  ['⁠', 'word joiner', 'delete'], ['﻿', 'BOM', 'delete'], ['­', 'trattino morbido', 'delete'],
  ['᠎', 'separatore vocale mongolo', 'delete'], ['؜', 'segno arabo di direzione', 'delete'],
  ['‎', 'segno da sinistra a destra', 'delete'], ['‏', 'segno da destra a sinistra', 'delete'], ['⁣', 'separatore invisibile', 'delete'],
  [' ', 'spazio unificatore', 'space'], [' ', 'spazio stretto unificatore', 'space'], [' ', 'spazio sottile', 'space'],
  [' ', 'spazio per cifre', 'space'], [' ', 'spazio em', 'space'], [' ', 'spazio en', 'space'],
];
const ZWJ_OUTSIDE_EMOJI = /(?<!\p{Extended_Pictographic}️?)‍|‍(?!\p{Extended_Pictographic})/gu;
const TAGS = /[\u{E0000}-\u{E007F}]/gu;
const URL = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/g;

function count(text, re) { return (text.match(re) ?? []).length; }

export function clean(input, {mode = 'didascalia'} = {}) {
  if (!['voce', 'didascalia'].includes(mode)) throw Error(`Modalità sconosciuta: ${mode} (voce | didascalia)`);
  const urls = [];
  let text = String(input).replace(URL, m => { urls.push(m); return `\u0000${urls.length - 1}\u0000`; });
  const fixed = [], kept = [];
  const apply = (re, to, name) => { const n = count(text, re); if (n) { fixed.push({name, count: n}); text = text.replace(re, to); } };

  for (const [ch, name, action] of INVISIBLE) apply(new RegExp(ch, 'g'), action === 'delete' ? '' : ' ', `invisibile: ${name}`);
  apply(ZWJ_OUTSIDE_EMOJI, '', 'invisibile: zero width joiner fuori da un\'emoji');
  apply(TAGS, '', 'invisibile: caratteri tag Unicode');
  const stray = [...text].filter(c => /\p{Cf}/u.test(c) && c !== '‍' && c !== '\u0000');
  if (stray.length) { fixed.push({name: 'invisibile: altri caratteri di formato', count: stray.length}); text = [...text].filter(c => !stray.includes(c)).join(''); }

  if (mode === 'didascalia') {
    apply(/\s*—\s*/g, ', ', 'trattino lungo — → virgola');
    apply(/(?<=\d)\s*–\s*(?=\d)/g, '-', 'trattino medio tra numeri → trattino');
    apply(/\s*–\s*/g, ', ', 'trattino medio usato come lungo → virgola');
    apply(/…/g, '...', 'puntini … → ...');
    apply(/[‘’]/g, "'", 'apostrofo curvo → \'');
    apply(/[“”]/g, '"', 'virgolette curve → "');
    apply(/•/g, '-', 'pallino • → trattino');
    text = text.replace(/,\s*([,.;:!?])/g, '$1').replace(/,\s*\n/g, '\n').replace(/^,\s*/gm, '');
  } else {
    const dash = count(text, /—/g), dots = count(text, /…/g);
    if (dash) kept.push({name: 'trattino lungo —', count: dash, why: 'nella voce dà la spinta: lascialo'});
    if (dots) kept.push({name: 'puntini …', count: dots, why: 'nella voce tengono la pausa prima di una rivelazione: lasciali'});
  }
  const guill = count(text, /[«»]/g);
  if (guill) kept.push({name: 'virgolette basse «»', count: guill, why: 'corrette in italiano; su Instagram sembrano testo impaginato, valuta tu'});

  text = text.replace(/\u0000(\d+)\u0000/g, (_, i) => urls[Number(i)]);
  return {text, mode, fixed, kept};
}

export function report(r) {
  const out = [`PULIZIA TECNICA (${r.mode})`, '='.repeat(40)];
  if (!r.fixed.length) out.push('  Niente da correggere.');
  for (const f of r.fixed) out.push(`  corretto  ${String(f.count).padStart(3)} × ${f.name}`);
  for (const k of r.kept) out.push(`  lasciato  ${String(k.count).padStart(3)} × ${k.name}: ${k.why}`);
  return out.join('\n') + '\n';
}
