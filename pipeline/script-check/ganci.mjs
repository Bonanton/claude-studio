// Punteggio dei ganci in italiano, pensato per la voce di Nora (un gancio parlato, non solo scritto).
// Struttura da hookscore.py di instagram-agent-skill (Jake Schincariol, MIT, vedi CREDITS.md): cinque controlli 0-100,
// media·0.6 + minimo·0.4, meno 15 per ogni errore grave. Parole, soglie e errori gravi sono riscritti per l'italiano:
// - la lunghezza si misura in secondi parlati (stima tarata su Nora), non in parole;
// - concreto = numeri (anche in lettere), prezzi, percentuali, nomi propri (stessa regola di «tempi»);
// - errori gravi italiani: saluto, preambolo («oggi vi parlo», «in questo video»), «smetti di scorrere», hashtag, emoji.
// È un'euristica: dice se un gancio ha gli ingredienti, non se funzionerà. Non è tarata sui dati di Nora.
import {tokens, concrete, duration, HOOK_WINDOW, NORA} from './beats.mjs';
import {scan} from './lessico.mjs';

const POSTA = new Set(('perso perdi perdere perdono persi sbagli sbagliato sbagliando errore errori gratis gratuito gratuita soldi euro ' +
  'ore minuti secondi giorni nessuno mai smetti smettila rischi rischio multa multe truffa truffe segreto vietato illegale ' +
  'attenzione problema peggio peggiore meglio migliore costa costano paghi pagare pago risparmi risparmiare risparmio ' +
  'invece senza prima dopo basta fine sbagliata morto finito licenziato rubato rubano spreco sprechi buttato buttare ' +
  'nascosto nascosta trucco subito concorrenti nessuna niente zero doppio metà').split(' '));
const DEBOLI = new Set('ciao allora dunque quindi ok okay bene ragazzi salve buongiorno buonasera eccoci oggi beh cioè praticamente'.split(' '));
const TU = /^(tu|ti|te|tuo|tua|tuoi|tue|hai|sai|puoi|devi|vuoi|stai|fai|paghi|perdi|usi|spendi|conosci|sbagli|scrivi|lavori|cerchi|ricevi|apri|guardi)$/i;
const IMPERATIVI = /^(apri|guarda|scrivi|smetti|prova|usa|copia|chiedi|salva|metti|leggi|ascolta|scarica|cancella|togli|cambia|incolla|dimentica|aspetta|fermati|immagina|pensa|segui|commenta|controlla|evita)$/i;
const IO = /^(io|ho|mi|me|mio|mia|miei|mie|sono|abbiamo|noi|nostro|nostra)$/i;

const GRAVI = [
  {id: 'saluto', re: /^\s*(ciao( a tutti| ragazzi| raga)?|salve|buongiorno|buonasera|benvenut[iae]|eccoci)\b/iu, nome: 'apre con un saluto'},
  {id: 'preambolo', re: /\b(in questo (video|reel)|oggi (ti|vi) (parlo|mostro|spiego|faccio vedere|racconto)|oggi parliamo|(ti|vi) voglio (parlare|mostrare)|parliamo di)\b/iu, nome: 'preambolo invece del punto'},
  {id: 'scorrere', re: /\b(smetti di scorrere|non scorrere|fermati un attimo|aspetta,? non andare)\b/iu, nome: 'chiede attenzione invece di guadagnarla'},
  {id: 'hashtag', re: /#\p{L}/u, nome: 'hashtag nel gancio'},
  {id: 'emoji', re: /\p{Extended_Pictographic}/u, nome: 'emoji nel gancio (non si sente nella voce)'},
];

const NUMERI = /^(due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|venti|trenta|cento|mille|mila)$/i;
const clamp = x => Math.max(0, Math.min(100, Math.round(x)));

export function scoreHook(text, {voice = NORA} = {}) {
  const hook = String(text).trim();
  const words = tokens(hook).filter(w => /\p{L}|\p{N}/u.test(w));
  const lower = words.map(w => w.toLowerCase());
  const sec = duration(hook, voice).seconds;

  // 1. durata parlata: entro 3 s pieno, poi cala
  const lunghezza = clamp(words.length < 4 ? 55 : sec <= HOOK_WINDOW ? 100 : sec <= 3.5 ? 80 : sec <= 4.5 ? 55 : 30);
  // 2. concreto
  const conc = concrete(hook);
  const concreto = clamp(conc.length ? 45 + 30 * conc.length : 15);
  // 3. posta in gioco: cosa si perde, si guadagna, si rischia
  const posta = lower.filter(w => POSTA.has(w));
  const domanda = /\?\s*["»”]?\s*$/u.test(hook);
  // una domanda vera apre una curiosità: vale come mezza posta in gioco (regola di Nora: ordine, perdita, numero o domanda)
  const tensione = posta.length >= 2 ? 100 : posta.length === 1 ? 70 : domanda ? 60 : 20;
  // 4. partenza: la prima parola che pesa (concreta o di posta) entro le prime 4
  const first = lower.findIndex((w, i) => POSTA.has(w) || conc.includes(words[i]));
  let partenza = first < 0 ? 35 : first <= 3 ? 100 : first <= 6 ? 70 : 45;
  if (DEBOLI.has(lower[0])) partenza -= 30;
  partenza = clamp(partenza);
  // 5. a chi parla
  const tu = lower.some(w => TU.test(w)), imp = IMPERATIVI.test(lower[0] ?? '') || (lower[0] === 'non' && /^\p{L}+(are|ere|ire)(lo|la|li|le|ne|si|mi|ti)?$/u.test(lower[1] ?? '')), io = lower.some(w => IO.test(w));
  const destinatario = tu ? 100 : imp ? 90 : domanda ? 85 : io ? 70 : 35;
  // i quattro tipi di gancio di Nora (settimana 2026-12-01): quali ingredienti ha
  const tipi = [imp && 'ordine', posta.some(w => /^(pers[oie]|perd\w*|sbagl\w*|errore|errori|spreco|sprechi|buttat\w*|multa|multe|truffa|truffe|rubat\w*|rubano|paghi|costa\w*)$/.test(w)) && 'perdita',
    conc.some(w => /\d|€|%/.test(w) || NUMERI.test(w)) && 'numero', domanda && 'domanda'].filter(Boolean);

  const checks = {lunghezza, concreto, tensione, partenza, destinatario};
  const vals = Object.values(checks), mean = vals.reduce((a, b) => a + b, 0) / vals.length, min = Math.min(...vals);
  const gravi = GRAVI.filter(g => g.re.test(hook)).map(g => g.nome);
  const lessico = scan(hook);
  // preambolo, «smetti di scorrere», hashtag ed emoji sono già errori gravi: non contarli due volte
  lessico.strutture = lessico.strutture.filter(s => !['in-questo-video', 'scorrere', 'muro-hashtag', 'emoji-razzo'].includes(s.id));
  const fatte = lessico.voci.filter(v => v.peso === 2).length + lessico.strutture.length;
  const punteggio = clamp(mean * 0.6 + min * 0.4 - 15 * gravi.length - 10 * fatte);
  const verdetto = punteggio >= 70 && min >= 55 && !gravi.length && !fatte ? 'FORTE' : punteggio >= 50 ? 'OK' : 'DEBOLE';

  const consigli = [];
  if (lunghezza < 80) consigli.push(`dura circa ${sec.toFixed(1)} s: taglia fino a stare sotto i ${HOOK_WINDOW} s`);
  if (concreto < 50) consigli.push('manca un numero, un prezzo o un nome: «3 ore», «18 €», «Claude»');
  if (tensione < 70) consigli.push('manca cosa si perde o si guadagna: soldi, tempo, un errore, un rischio');
  if (partenza < 70) consigli.push(first < 0 ? 'nessuna parola che pesa: mettine una nelle prime quattro' : `la parola che pesa arriva tardi (parola ${first + 1}): portala avanti`);
  if (!tipi.length) consigli.push('non è un ordine, una perdita, un numero né una domanda: scegline uno');
  if (destinatario < 70) consigli.push('non parla a nessuno: usa «tu» o un ordine («Apri…», «Smetti di…»)');
  for (const v of lessico.voci) consigli.push(`frase fatta «${v.trovato[0]}»: ${v.suggerisci}`);
  for (const s of lessico.strutture) consigli.push(`${s.nome}: ${s.fix}`);

  return {gancio: hook, secondi: Number(sec.toFixed(2)), parole: words.length, punteggio, verdetto, tipi, controlli: checks,
    errori_gravi: gravi, concreti: conc, posta, consigli};
}

/** Più ganci: uno per riga (righe vuote e righe che iniziano con # ignorate). Ordinati dal più forte. */
export function rankHooks(text) {
  return String(text).split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/u, '').trim())
    .filter(l => l && !/^#\s/.test(l)).map(l => scoreHook(l)).sort((a, b) => b.punteggio - a.punteggio);
}

export function renderHooks(list) {
  const out = ['GANCI (euristica italiana, non una previsione)', '='.repeat(40)];
  list.forEach((h, i) => {
    const c = h.controlli;
    out.push(`${String(i + 1).padStart(2)}. ${h.verdetto.padEnd(6)} ${String(h.punteggio).padStart(3)}  «${h.gancio}»${h.tipi.length ? `  [${h.tipi.join(', ')}]` : ''}`);
    out.push(`    ${h.secondi.toFixed(1)} s · durata ${c.lunghezza} · concreto ${c.concreto} · posta ${c.tensione} · partenza ${c.partenza} · a chi parla ${c.destinatario}`);
    for (const g of h.errori_gravi) out.push(`    ✗ ${g}`);
    for (const k of h.consigli) out.push(`    → ${k}`);
  });
  return out.join('\n') + '\n';
}
