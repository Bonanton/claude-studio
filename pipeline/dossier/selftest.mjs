#!/usr/bin/env node
// Offline self-test of the Research Dossier: a temporary folder, synthetic data, no network, no real project touched.
//   node pipeline/dossier/selftest.mjs
import {mkdtempSync, rmSync, readFileSync, existsSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as model from './model.mjs';
import {check, FREE} from './check.mjs';
import {render} from './render.mjs';
import * as radar from '../radar/store.mjs';
import {createProject, transition, readProject} from '../factory-states.js';
import {ready, submit, decide, status} from '../dossier.mjs';
import {privateIp, checkPublic} from './links.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'dossier-test-'));
let ok = 0, bad = 0;
const t = (label, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`); };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
const today = new Date().toISOString().slice(0, 10), old = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);

// A complete synthetic research (example.org / example.com: reserved test domains, not a real tool).
const full = {
  tool: {name: 'Strumento di prova', official_url: 'https://example.org/'},
  sources: [
    {ref: 'home', url: 'https://example.org/', title: 'Sito', publisher: 'Produttore', type: 'ufficiale', verified_at: today},
    {ref: 'price', url: 'https://example.org/pricing', title: 'Prezzi', publisher: 'Produttore', type: 'prezzi', verified_at: today},
    {ref: 'rev', url: 'https://example.com/review', title: 'Recensione', publisher: 'Rivista', type: 'indipendente', verified_at: today},
  ],
  claims: [
    {section: 'descrizione', text: 'Uno strumento che riassume documenti.', status: 'verificato', sources: ['home'], key: true},
    {section: 'problema', text: 'Leggere documenti lunghi richiede tempo.', status: 'verificato', sources: ['rev']},
    {section: 'pubblico', text: 'Persone non tecniche che lavorano con molti PDF.', status: 'verificato', sources: ['rev']},
    {section: 'accesso', text: 'Si accede dal sito con un account email.', status: 'verificato', sources: ['home']},
    {section: 'disponibilita', text: 'Disponibile in Italia, interfaccia in italiano.', status: 'verificato', sources: ['home']},
    {section: 'procedura', text: 'Si carica il PDF e si preme Riassumi.', status: 'verificato', sources: ['home']},
    {section: 'funzionalita', text: 'Riassunti, domande sul documento.', status: 'verificato', sources: ['home']},
    {section: 'limiti', text: 'Massimo 20 pagine per documento nel piano base.', status: 'verificato', sources: ['price'], key: true},
    {section: 'prezzi', text: 'Piano base gratuito, piano Pro a 10 € al mese.', status: 'verificato', sources: ['price'], key: true},
    {section: 'alternative', text: 'Altri strumenti di riassunto esistono.', status: 'da_verificare'},
    {section: 'pro_contro', text: 'Pro: semplice. Contro: limite di pagine.', status: 'verificato', sources: ['rev']},
    {section: 'esempi', text: 'Riassumere un contratto di affitto.', status: 'verificato', sources: ['rev']},
    {section: 'valutazione', text: 'Utile a chi gestisce contratti, da provare su casi reali.', status: 'da_verificare', nature: 'ipotesi'},
  ],
  na: {affiliazione: 'Nessun programma di affiliazione trovato sul sito ufficiale.'},
};

try {
  // a Radar candidate with open questions, a project selected from it (synthetic)
  const cand = radar.blank('https://www.tiktok.com/@prova/video/1', {platform: 'tiktok', title: 'Video di prova'});
  cand.qualitative.italia = {score: 50, reason: 'Interfaccia italiana da verificare', by: 'agente', at: '2026-12-03T10:00:00Z'};
  cand.difficulty = {text: 'bassa', by: 'agente', at: '2026-12-03T10:00:00Z'};
  radar.upsert(tmp, cand);
  createProject(tmp, {slug: 'prova', title: 'Prova', candidate: {id: cand.id, url: cand.url}, by: 'antonio'});
  t('init rifiutato fuori da research_pending', throws(() => model.init(tmp, 'prova'), /research_pending/));
  transition(tmp, 'prova', 'research_pending', {by: 'antonio'});
  const d0 = model.init(tmp, 'prova', {tool: 'Strumento di prova'});
  t('init: istantanea del Radar salvata', existsSync(join(model.researchDir(tmp, 'prova'), 'radar.json')));
  t('init: domande del Radar diventano «da verificare»', d0.sections.disponibilita.claims[0]?.status === 'da_verificare' && /Interfaccia italiana/.test(d0.sections.disponibilita.claims[0].text));
  t('init: difficoltà ereditata come domanda', d0.sections.pubblico.claims.length === 1);
  t('init due volte rifiutato', throws(() => model.init(tmp, 'prova')));
  t('slug con percorso rifiutato', throws(() => model.researchDir(tmp, '../x')));

  // checker on an empty dossier
  let res = check(model.read(tmp, 'prova'));
  t('dossier vuoto: bloccato', !res.ok && res.errors.some(e => /fonte ufficiale/.test(e.msg)) && res.errors.some(e => /indipendente/.test(e.msg)));
  t('ready bloccato con errori', throws(() => ready('prova', 'agente', tmp), /errori bloccanti/));

  // validation of what comes in
  t('URL non http rifiutato', throws(() => model.importResearch(tmp, 'prova', {sources: [{url: 'javascript:alert(1)', type: 'ufficiale', verified_at: today}]})));
  t('tipo di fonte inventato rifiutato', throws(() => model.importResearch(tmp, 'prova', {sources: [{url: 'https://x.example', type: 'blog', verified_at: today}]})));
  t('fonte senza data di verifica rifiutata', throws(() => model.importResearch(tmp, 'prova', {sources: [{url: 'https://x.example', type: 'ufficiale'}]})));
  t('verificato senza fonte rifiutato', throws(() => model.importResearch(tmp, 'prova', {claims: [{section: 'prezzi', text: 'Costa 5 euro', status: 'verificato'}]})));
  t('fonte inesistente rifiutata', throws(() => model.importResearch(tmp, 'prova', {claims: [{section: 'prezzi', text: 'Costa 5 euro', status: 'verificato', sources: ['s99']}]})));
  t('sezione inventata rifiutata', throws(() => model.importResearch(tmp, 'prova', {claims: [{section: 'segreti', text: 'abcdef'}]})));
  t('ipotesi «verificata» rifiutata', throws(() => model.importResearch(tmp, 'prova', {sources: [], claims: [{section: 'esempi', text: 'Forse funziona anche in italiano', status: 'verificato', nature: 'ipotesi', sources: []}]})));
  t('natura inventata rifiutata', throws(() => model.importResearch(tmp, 'prova', {claims: [{section: 'esempi', text: 'abcdefgh', nature: 'opinione'}]})));
  t('non applicabile senza motivo rifiutato', throws(() => model.markNa(tmp, 'prova', 'affiliazione', 'no')));

  // a full research passes
  const imp = model.importResearch(tmp, 'prova', full);
  t('import completo', imp.sources === 3 && imp.claims_added === 13, JSON.stringify(imp));
  res = check(model.read(tmp, 'prova'));
  t('controllo superato', res.ok, res.errors.map(e => e.where + ' ' + e.msg).join(' | '));
  t('non verificate derivate dagli stati', res.unverified.length === 4 && res.unverified.every(u => u.status !== 'verificato'));
  { // a dossier written before a section existed still reads, with that section empty
    const f = join(model.researchDir(tmp, 'prova'), 'dossier.json'), raw = readFileSync(f, 'utf8'), old = JSON.parse(raw);
    delete old.sections.valutazione; writeFileSync(f, JSON.stringify(old));
    const back = model.read(tmp, 'prova').dossier.sections.valutazione;
    t('dossier vecchio: sezione nuova vuota, non rotta', back && back.claims.length === 0 && back.na === null);
    writeFileSync(f, raw);
  }
  t('stessa URL non duplica la fonte', model.importResearch(tmp, 'prova', {sources: [{url: 'https://example.org/', type: 'ufficiale', verified_at: today}]}).sources === 3);

  // rules on official sources and on "free"
  const s = model.read(tmp, 'prova');
  const mutate = f => { const c = structuredClone(s); f(c); return check(c); };
  t('prezzo verificato con sola fonte indipendente: bloccato', !mutate(c => { c.dossier.sections.prezzi.claims[0].sources = ['s3']; }).ok);
  t('«gratis» verificato senza fonte ufficiale: bloccato', mutate(c => { c.dossier.sections.funzionalita.claims[0] = {...c.dossier.sections.funzionalita.claims[0], text: 'Tutto gratis', sources: ['s3']}; }).errors.some(e => /gratuità/.test(e.msg)));
  t('«gratis» da verificare: avviso', mutate(c => { c.dossier.sections.alternative.claims[0].text = 'Un\'alternativa free'; }).warnings.some(w => /Gratuità non verificata/.test(w.msg)));
  t('riconosce gratis/gratuito/free/senza costi', ['gratis', 'gratuita', 'Free plan', 'senza costi'].every(x => FREE.test(x)) && !FREE.test('gratitudine'));
  t('affermazione importante senza fonte: bloccata', !mutate(c => { c.dossier.sections.alternative.claims[0].key = true; }).ok);
  t('sezione prezzi senza verificate: bloccata', !mutate(c => { c.dossier.sections.prezzi.claims[0].status = 'da_verificare'; }).ok);
  t('fonte di 45 giorni: da riverificare (avviso)', mutate(c => { c.sources[0].verified_at = old; }).warnings.some(w => /riverificare/.test(w.msg)));
  t('dichiarazione del produttore solo da fonte indipendente: bloccata', !mutate(c => { c.dossier.sections.funzionalita.claims[0].nature = 'dichiarazione'; c.dossier.sections.funzionalita.claims[0].sources = ['s3']; }).ok);
  t('ipotesi segnata verificata a mano: bloccata', !mutate(c => { c.dossier.sections.esempi.claims[0].nature = 'ipotesi'; }).ok);
  t('nessuna fonte indipendente: bloccato', !mutate(c => { c.sources[2].type = 'creator'; }).ok);

  // state machine and locks
  ready('prova', 'agente', tmp);
  t('ready: research_ready', readProject(tmp, 'prova').state === 'research_ready');
  model.updateClaim(tmp, 'prova', 'k5', {note: 'nota'}, 'agente');
  t('modifica in research_ready riapre la ricerca', readProject(tmp, 'prova').state === 'research_pending');
  model.updateClaim(tmp, 'prova', 'k5', {text: 'Testo corretto a mano'}, 'antonio');
  t('testo di un\'affermazione correggibile', Object.values(model.read(tmp, 'prova').dossier.sections).flatMap(s => s.claims).find(c => c.id === 'k5').text === 'Testo corretto a mano');
  { const v = Object.values(model.read(tmp, 'prova').dossier.sections).flatMap(s => s.claims).find(c => c.status === 'verificato');
    t('verificata senza fonti rifiutata', !!v && throws(() => model.updateClaim(tmp, 'prova', v.id, {sources: []}, 'agente'), /senza fonti/)); }
  t('testo vuoto rifiutato', throws(() => model.updateClaim(tmp, 'prova', 'k5', {text: ' '}, 'antonio')));
  ready('prova', 'agente', tmp); submit('prova', 'agente', tmp);
  t('submit: in attesa di G1', readProject(tmp, 'prova').state === 'awaiting_research_approval');
  t('in attesa di G1 il dossier è in sola lettura', throws(() => model.updateClaim(tmp, 'prova', 'k5', {status: 'da_verificare'}, 'agente'), /sola lettura/));
  { const before = model.fingerprint(tmp, 'prova');
    t('import a dossier bloccato: rifiutato senza scrivere le fonti', throws(() => model.importResearch(tmp, 'prova', {sources: [{url: 'https://nuova.example', type: 'indipendente', verified_at: today}]}), /sola lettura/)
      && model.fingerprint(tmp, 'prova') === before); }
  t('l\'agente non può decidere G1', throws(() => decide('prova', 'approva', 'agente', '', tmp), /Antonio/));
  t('modifiche senza motivo rifiutate', throws(() => decide('prova', 'modifiche', 'antonio', '', tmp)));
  t('decisione inventata rifiutata', throws(() => decide('prova', 'pubblica', 'antonio', '', tmp)));
  decide('prova', 'modifiche', 'antonio', 'manca un esempio', tmp);
  t('chiedi modifiche: torna in ricerca', readProject(tmp, 'prova').state === 'research_pending');
  ready('prova', 'agente', tmp); submit('prova', 'agente', tmp);
  const sub = JSON.parse(readFileSync(join(model.researchDir(tmp, 'prova'), 'submission.json'), 'utf8'));
  writeFileSync(join(model.researchDir(tmp, 'prova'), 'dossier.json'), readFileSync(join(model.researchDir(tmp, 'prova'), 'dossier.json'), 'utf8').replace('riassume', 'RIASSUME'));
  t('dossier cambiato dopo l\'invio: approvazione rifiutata', throws(() => decide('prova', 'approva', 'antonio', '', tmp), /cambiato/));
  writeFileSync(join(model.researchDir(tmp, 'prova'), 'dossier.json'), readFileSync(join(model.researchDir(tmp, 'prova'), 'dossier.json'), 'utf8').replace('RIASSUME', 'riassume'));
  t('impronta ripristinata', model.fingerprint(tmp, 'prova') === sub.hash);
  decide('prova', 'approva', 'antonio', '', tmp);
  const st = status('prova', tmp);
  t('G1 approvato: editorial_draft, impronta registrata', st.project.state === 'editorial_draft' && st.approval.hash === sub.hash && st.approval.by === 'antonio');
  t('G1 nel registro delle approvazioni', st.project.approvals.at(-1).gate === 'G1' && st.project.approvals.at(-1).by === 'antonio');
  t('approvare non genera contenuti editoriali', !existsSync(join(tmp, 'projects', 'content-factory', 'prova', 'editorial')));
  t('dopo G1 il dossier è in sola lettura', throws(() => model.markNa(tmp, 'prova', 'esempi', 'non serve qui'), /sola lettura/));
  t('nessuna modifica dopo l\'approvazione', st.changed_since_approval === false);

  // markdown
  const md = readFileSync(model.paths(tmp, 'prova').md, 'utf8');
  t('dossier.md: fonti con data, non verificate, data di aggiornamento', /## Fonti/.test(md) && md.includes(`verificata il ${today}`) && /## Informazioni non verificate/.test(md) && /Aggiornato il/.test(md));
  t('dossier.md: nessun HTML dal web', !render({...model.read(tmp, 'prova'), dossier: {...model.read(tmp, 'prova').dossier, tool: {name: '<script>x</script>'}}}).includes('<script>'));
} finally { rmSync(tmp, {recursive: true, force: true}); }

// gratis: parole intere
t('«freelance» non è una promessa di gratuità', !FREE.test('Per freelance e agenzie') && FREE.test('Piano free') && !FREE.test('Costa 100 €') && FREE.test('Costa 0 €'));

// controllo dei link: solo indirizzi pubblici, anche dietro un nome
for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])
  t(`indirizzo interno rifiutato: ${ip}`, privateIp(ip));
t('indirizzi pubblici accettati', !privateIp('8.8.8.8') && !privateIp('2606:4700::1111'));
const fakeDns = map => async h => (map[h] ?? []).map(address => ({address}));
const refused = async (url, map = {}) => { try { await checkPublic(url, fakeDns(map)); return false; } catch { return true; } };
t('nome che punta al computer rifiutato', await refused('https://trappola.example/x', {'trappola.example': ['127.0.0.1']}));
t('nome con un indirizzo pubblico e uno interno rifiutato', await refused('https://misto.example', {'misto.example': ['8.8.8.8', '10.0.0.1']}));
t('localhost con il punto finale rifiutato', await refused('http://localhost./') && await refused('http://LOCALHOST.:4600/api'));
t('nome pubblico accettato', !(await refused('https://eur-lex.europa.eu/x', {'eur-lex.europa.eu': ['147.67.0.1']})));
t('protocollo non web rifiutato', await refused('file:///C:/x') && await refused('ftp://x.example', {'x.example': ['8.8.8.8']}));

// dashboard: le scritture firmate «antonio» solo dalla pagina (progetto inesistente: niente viene scritto)
const {factoryApi, fromPage} = await import('../../dashboard/factory-api.mjs');
const callApi = (method, path, headers) => { let code = null;
  factoryApi({method, headers}, {}, path, {sendJson: (_, c) => { code = c; return {}; }, body: (q, r, n, cb) => cb({decision: 'nessuna'}),
    foreign: q => Boolean(q.headers.origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(q.headers.origin)});
  return code; };
const fake = '/api/factory/projects/zz-inesistente-prova';
t('G1 da script rifiutata (403)', callApi('POST', `${fake}/research/decide`, {}) === 403 && callApi('POST', `${fake}/research/submit`, {}) === 403);
t('modifica di un claim da script rifiutata (403)', callApi('PATCH', `${fake}/dossier/claims/k1`, {}) === 403);
t('Origin locale senza Sec-Fetch-Site rifiutata', callApi('POST', `${fake}/research/decide`, {origin: 'http://localhost:4600'}) === 403);
t('dalla pagina della dashboard passa la protezione', fromPage({headers: {origin: 'http://127.0.0.1:4600', 'sec-fetch-site': 'same-origin'}})
  && callApi('POST', `${fake}/research/decide`, {origin: 'http://127.0.0.1:4600', 'sec-fetch-site': 'same-origin'}) === 409);

console.log(`\n${ok}/${ok + bad} test superati`);
process.exit(bad ? 1 : 0);
