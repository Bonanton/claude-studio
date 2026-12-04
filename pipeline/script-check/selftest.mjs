// node pipeline/script-check/selftest.mjs — controlli del copione (tempi e pulizia), senza rete.
import {analyse, duration, syllables, concrete, tokens, splitBeats, render, NORA} from './beats.mjs';
import {clean} from './clean.mjs';
import {scan} from './lessico.mjs';
import {scoreHook, rankHooks} from './ganci.mjs';
import {calibration, projectBeats} from '../script-check.mjs';
import {existsSync} from 'node:fs';

let ok = 0, ko = 0;
const t = (name, cond, extra = '') => { if (cond) { ok++; console.log(`OK   ${name}`); } else { ko++; console.log(`FAIL ${name} ${extra}`); } };

// parole e sillabe italiane
t('accenti e apostrofi nelle parole', tokens("È l'AI più economica, 30 € al mese").join('|') === "È|l'AI|più|economica|30|€|al|mese", tokens("È l'AI più economica, 30 € al mese").join('|'));
t('sillabe: intelligenza = 5', syllables('intelligenza') === 5);
t('sillabe: cifre lette come parole', syllables('2026') === 6 && syllables('30') === 3);
t('pause: la chiusa finale non conta', duration('Apri Claude.').seconds < duration('Apri, Claude.').seconds);
t('stima vicina a una frase reale (±20%)', Math.abs(duration("Una chiave API è una password che spende soldi a tuo nome.").seconds - 3.71) / 3.71 < 0.2);

// cose concrete
t('concreto: numeri in lettere', concrete('In dieci secondi hai la lista').includes('dieci'));
t('concreto: prezzo e percentuale', concrete('Costa 18 € e risparmi il 40%').length >= 2);
t('concreto: nome proprio a metà frase', concrete('Poi apri Claude e scrivi').includes('Claude'));
t('non concreto: maiuscola a inizio frase', concrete('Apri il file. Poi scrivi').length === 0);

// scaletta
const s = analyse('Ho perso tre ore a fare a mano una cosa che Claude fa in trenta secondi, ogni singola settimana.\nApri il file.\nScrivi la richiesta.\nAspetta.\nTre ore contro trenta secondi.', {target: 30});
t('gancio lungo segnalato', s.beats[0].flags.some(f => f.includes('gancio')));
t('etichette gancio e chiusura', s.beats[0].label === 'GANCIO' && s.beats.at(-1).label === 'CHIUSURA');
t('tre battute astratte segnalate', s.notes.some(n => n.startsWith('Battute 2-4')));
t('loop riconosciuto in italiano', s.notes.some(n => n.startsWith('Loop') && n.includes('ore')));
t('sotto obiettivo segnalato', s.notes.some(n => n.includes("sotto l'obiettivo")));
t('nessun loop se non ripete', analyse('Claude scrive i post.\nFine del video.').notes.some(n => n.startsWith('Nessun loop')));
t('paragrafo lungo spezzato a fine frase', splitBeats('Prima frase abbastanza lunga da contare qualcosa. Seconda frase altrettanto lunga per superare il limite. Terza frase che chiude tutto quanto il discorso.').length > 1);
t('copione vuoto: null', analyse('  \n ') === null);
t('durate reali riportate', analyse(['Uno.', 'Due.'], {real: [1, 2]}).real_seconds === 3);

// pulizia
const d = clean('Ciao​ — guarda… “questo” ’n • ok https://a.it/x—y 👨‍💻 «Nora»', {mode: 'didascalia'});
t('didascalia: invisibile tolto', !d.text.includes('​'));
t('didascalia: trattino lungo → virgola', d.text.startsWith('Ciao, guarda...'), JSON.stringify(d.text));
t('didascalia: virgolette e apostrofo dritti', d.text.includes('"questo"') && d.text.includes("'n"));
t('didascalia: link intatto', d.text.includes('https://a.it/x—y'));
t('emoji composta preservata', d.text.includes('👨‍💻'));
t('virgolette basse lasciate e segnalate', d.text.includes('«Nora»') && d.kept.some(k => k.name.includes('«»')));
const v = clean('Apri Claude — e aspetta…  fatto', {mode: 'voce'});
t('voce: trattino e puntini restano', v.text.includes('—') && v.text.includes('…') && v.kept.length === 2);
t('voce: spazio unificatore normalizzato', !v.text.includes(' '));
t('modalità sconosciuta rifiutata', (() => { try { clean('x', {mode: 'post'}); return false; } catch { return true; } })());

// frasi fatte
const f = scan('Nel mondo frenetico di oggi è fondamentale sottolineare che questo strumento rivoluzionerà tutto. Non è solo un tool, è un alleato.');
t('frasi fatte: apertura e connettivo trovati', f.voci.some(v => v.famiglia === 'aperture') && f.voci.some(v => v.famiglia === 'connettivi'));
t('frasi fatte: «Non è solo X, è Y»', f.strutture.some(s => s.id === 'non-solo-e'));
t('confini con lettere accentate', scan('più incredibile').voci.length === 1 && scan('incredibilità').voci.length === 0);
t('niente falsi allarmi su un copione pulito', scan('Smetti di incollare le chiavi API nella chat. Costa 18 € al mese.').punti === 0);
t('tris di aggettivi sì, elenco di nomi no', scan('rivoluzionario, potentissimo e innovativo').strutture.length === 1 && scan('copione, struttura e sottotitoli').strutture.length === 0);
t('tutorial normale non segnalato', scan('Ho copiato, incollato e salvato. Ora ti faccio vedere come si fa.').strutture.length === 0);
t('timecode senza 0:60', render({voice: 'x', total_words: 1, total_syllables: 1, total_seconds: 60, real_seconds: null, target: null,
  beats: [{start: 59.96, dur: 1, real: null, label: '', text: 'x', flags: []}], notes: []}).includes('1:00.0'));
t('link ignorati', scan('https://sito.it/incredibile').punti === 0);
t('maiuscole: la parola chiave sola va bene', !scan('Commenta GUIDA').strutture.length && scan('NON PERDERE TEMPO').strutture.length === 1);
t('muro di hashtag da 6', scan('#a1 #b2 #c3 #d4 #e5').strutture.length === 0 && scan('#a1 #b2 #c3 #d4 #e5 #f6').strutture.length === 1);

// ganci
const forte = scoreHook('Smetti di pagare 20 € al mese per ChatGPT.');
t('gancio forte: ordine con prezzo', forte.verdetto === 'FORTE' && forte.tipi.includes('ordine') && forte.tipi.includes('numero'), JSON.stringify(forte));
const saluto = scoreHook('Ciao a tutti, oggi vi parlo di intelligenza artificiale');
t('saluto e preambolo bocciati', saluto.verdetto === 'DEBOLE' && saluto.errori_gravi.length === 2, JSON.stringify(saluto.errori_gravi));
t('emoji nel gancio = errore grave', scoreHook('Guarda questo trucco 🚀').errori_gravi.length === 1);
t('«Non è solo…» non è un ordine', !scoreHook('Non è solo un tool, è un alleato.').tipi.includes('ordine'));
t('«Non incollare…» è un ordine', scoreHook('Non incollare le chiavi in chat.').tipi.includes('ordine'));
t('«sei» numero non vale come «tu»', scoreHook('Ho perso sei ore.').controlli.destinatario < 100);
t('domanda riconosciuta', scoreHook('Perché paghi ancora 20 € al mese?').tipi.includes('domanda'));
t('gancio lungo penalizzato', scoreHook('Ho perso tre ore a fare a mano una cosa che Claude fa in trenta secondi ogni singola settimana.').controlli.lunghezza < 60);
t('frase fatta nel gancio abbassa il verdetto', scoreHook('Questo strumento incredibile ti fa risparmiare 3 ore.').verdetto !== 'FORTE');
const r = rankHooks('# prova\n- Ciao a tutti\n1. Smetti di pagare 20 € al mese.\n\n');
t('classifica: elenco ripulito e ordinato', r.length === 2 && r[0].gancio.startsWith('Smetti'));

// progetti reali, se ci sono su questo computer (i progetti non sono nel repository)
if (existsSync(new URL('../../projects/chiavi/voice/voice.json', import.meta.url))) {
  const c = calibration();
  t('taratura: errore medio sotto il 10%', c.frasi > 20 && c.errore_medio < 0.10, JSON.stringify(c));
  const p = projectBeats('chiavi');
  t('progetto: battute e durate reali', p.beats.length > 3 && p.real.filter(x => x != null).length === p.beats.length);
} else console.log('--   taratura e progetti saltati: nessun progetto con la voce di Nora su questo computer');

console.log(`\n${ok}/${ok + ko} test superati`);
process.exitCode = ko ? 1 : 0;
