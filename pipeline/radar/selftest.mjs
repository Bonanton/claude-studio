#!/usr/bin/env node
// Offline self-test of the Content Radar: runs in a temporary folder, no network, no real data touched.
//   node pipeline/radar/selftest.mjs
// The numbers below are synthetic test inputs (never written to the real archive).
import {mkdtempSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as store from './store.mjs';
import {scoreCandidate, medianPoints} from './score.mjs';
import {parseUrl, manual, fromApifyTikTok, fromVidiq, youtubeOembed} from './sources.mjs';
import {seconds} from './youtube.mjs';
import {createProject, transition, readProject} from '../factory-states.js';

const tmp = mkdtempSync(join(tmpdir(), 'radar-test-'));
let ok = 0, bad = 0;
const t = (label, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`); };
const throws = fn => { try { fn(); return false; } catch { return true; } };

try {
  // links
  t('YouTube watch', parseUrl('https://www.youtube.com/watch?v=abcdefghijk').id === 'abcdefghijk');
  t('YouTube shorts', parseUrl('https://youtube.com/shorts/abcdefghijk').id === 'abcdefghijk');
  t('youtu.be', parseUrl('https://youtu.be/abcdefghijk?t=3').id === 'abcdefghijk');
  t('TikTok', parseUrl('https://www.tiktok.com/@nome.utente/video/7312345678901234567').handle === 'nome.utente');
  t('Instagram reel', parseUrl('https://www.instagram.com/reel/DgaalqPt7lQ/?igsh=x').id === 'DgaalqPt7lQ');
  t('link non http rifiutato', throws(() => parseUrl('javascript:alert(1)')));
  t('durata ISO', seconds('PT1M5S') === 65 && seconds('PT2H') === 7200);

  // manual candidate: everything null, score null
  const m = manual('https://www.tiktok.com/@a/video/1');
  const sm = scoreCandidate(m);
  t('manuale: metriche tutte null', Object.values(m.metrics).every(x => x.value === null && x.kind === null));
  t('manuale: punteggio null e copertura 0', sm.total === null && sm.coverage === 0);

  // Apify row (synthetic) -> measured metrics, followers, date
  const row = {webVideoUrl: 'https://www.tiktok.com/@prova/video/99', text: 'prova', playCount: 30000, diggCount: 2000, commentCount: 150,
    shareCount: 40, collectCount: 90, videoMeta: {duration: 42}, authorMeta: {name: 'prova', fans: 5000}, createTimeISO: new Date(Date.now() - 5 * 864e5).toISOString()};
  const a = fromApifyTikTok(row);
  t('Apify: views misurato', a.metrics.views.value === 30000 && a.metrics.views.kind === 'misurato');
  t('Apify: follower autore', a.metrics.followers.value === 5000);
  t('Apify: campo mancante resta null', fromApifyTikTok({...row, shareCount: undefined}).metrics.shares.value === null);
  const sa = scoreCandidate(a);
  const perf = sa.criteria.find(x => x.key === 'performance');
  t('performance da views/follower (6× → stimato)', perf.kind === 'stimato' && perf.value === clampTest(40 + 30 * Math.log10(6 / 0.1)), `${perf.value}`);
  t('crescita misurata dalla data', sa.criteria.find(x => x.key === 'crescita').kind === 'misurato');
  t('copertura 65% senza giudizi', sa.coverage === 65, `${sa.coverage}`);

  // vidIQ normalised row: outlier wins over the ratio
  const v = fromVidiq({url: 'https://www.instagram.com/reel/ABC123/', views: 10000, followers: 100000, outlier_score: 4});
  t('vidIQ: outlier 4× = 52 (scala calibrata)', scoreCandidate(v).criteria[0].value === 52);

  // store: upsert, edit rules, judgments need a reason, never select via edit
  store.upsert(tmp, a);
  t('nessun valore misurato sovrascritto da null', store.upsert(tmp, {...fromApifyTikTok(row), metrics: {views: store.metric(null)}}).metrics.views.value === 30000);
  t('giudizio senza motivazione rifiutato', throws(() => store.edit(tmp, a.id, {qualitative: {tutorial: {score: 80, reason: ''}}})));
  t('punteggio fuori scala rifiutato', throws(() => store.edit(tmp, a.id, {qualitative: {tutorial: {score: 120, reason: 'motivo valido'}}})));
  store.edit(tmp, a.id, {qualitative: {tutorial: {score: 80, reason: 'si mostra in 3 passi'}, italia: {score: 60, reason: 'poco coperto in italiano'}, monetizzazione: {score: 40, reason: 'nessuna affiliazione nota'}}});
  const full = scoreCandidate(store.get(tmp, a.id));
  t('con i giudizi copertura 100%', full.coverage === 100 && full.criteria.filter(x => x.kind === 'qualitativo').length === 3);
  t('punteggio completo etichettato', full.complete === true && full.label === 'completo');
  t('punteggio parziale etichettato', sa.complete === false && sa.label === 'parziale: 65% dei criteri');
  t('fuori target senza motivazione rifiutato', throws(() => store.edit(tmp, a.id, {target: {fuori: true, reason: ''}})));
  store.edit(tmp, a.id, {target: {fuori: true, reason: 'tema non legato agli strumenti AI'}});
  t('fuori target salvato con chi e motivo', store.get(tmp, a.id).target.fuori === true && store.get(tmp, a.id).target.by === 'antonio');
  t('stato "selezionato" vietato da edit', throws(() => store.edit(tmp, a.id, {status: 'selezionato'})));
  store.edit(tmp, a.id, {status: 'scartato'});
  t('scartato salvato su disco', store.get(tmp, a.id).status === 'scartato');

  // factory states
  createProject(tmp, {slug: 'prova-radar', title: 'Prova'});
  t('progetto nasce in idea', readProject(tmp, 'prova-radar').state === 'idea');
  t('idea → published rifiutato', throws(() => transition(tmp, 'prova-radar', 'published')));
  transition(tmp, 'prova-radar', 'research_pending', {by: 'antonio'});
  transition(tmp, 'prova-radar', 'research_ready');
  transition(tmp, 'prova-radar', 'awaiting_research_approval');
  t('uscita da G1 senza chi decide rifiutata', throws(() => transition(tmp, 'prova-radar', 'editorial_draft')));
  const p = transition(tmp, 'prova-radar', 'editorial_draft', {by: 'antonio', note: 'ok dossier'});
  t('G1 registrato con chi e quando', p.approvals.at(-1).gate === 'G1' && p.approvals.at(-1).by === 'antonio');
  t('slug non valido rifiutato', throws(() => createProject(tmp, {slug: '../x', title: 'x'})));
  // performance calibration (approved 03/12): 40 + 20 × log10(ratio to the creator's median), 0-100
  const withOut = (x, extra = {}) => { const c = store.blank('https://www.tiktok.com/@p/video/' + Math.random().toString().slice(2));
    c.metrics.outlier_score = store.metric(x, 'misurato', 'test'); Object.assign(c.metrics, extra); return scoreCandidate(c).criteria.find(k => k.key === 'performance'); };
  const want = {0.5: 34, 1: 40, 2: 46, 4: 52, 10: 60, 127: 82, 272: 89, 686: 97, 1000: 100, 5000: 100, 1e9: 100};
  for (const [x, p] of Object.entries(want)) t(`performance ${x}× = ${p}`, withOut(Number(x)).value === p, `(ottenuto ${withOut(Number(x)).value})`);
  t('127×, 272×, 686× distinti e crescenti', withOut(127).value < withOut(272).value && withOut(272).value < withOut(686).value);
  t('mai sopra 100 né sotto 0', [1e-9, 1e-3, 1e12].every(x => { const p = medianPoints(x); return p >= 0 && p <= 100; }));
  for (const [label, x] of [['null', null], ['zero', 0], ['negativo', -5], ['NaN', NaN], ['Infinity', Infinity], ['testo', '272']]) {
    let r; const err = throws(() => { r = withOut(x); });
    t(`outlier ${label}: nessun errore, nessun punteggio`, !err && r.value === null && r.kind === null, err ? '(errore)' : `(${r.value})`);
  }
  { const c = store.blank('https://www.tiktok.com/@p/video/m1'); c.metrics.views = store.metric(5000, 'misurato', 't'); c.metrics.channel_median_views = store.metric(0, 'misurato', 't');
    const p = scoreCandidate(c).criteria.find(k => k.key === 'performance');
    t('mediana zero: nessuna divisione per zero, nessun punteggio', p.value === null && /non validi/.test(p.reason)); }
  { const c = store.blank('https://www.tiktok.com/@p/video/m2'); c.metrics.views = store.metric(12700, 'misurato', 't'); c.metrics.channel_median_views = store.metric(100, 'misurato', 't');
    t('visualizzazioni/mediana usa la stessa scala (127× = 82)', scoreCandidate(c).criteria.find(k => k.key === 'performance').value === 82); }
  { const c = store.blank('https://www.tiktok.com/@p/video/m3'); c.metrics.views = store.metric(1000, 'misurato', 't'); c.metrics.followers = store.metric(1000, 'misurato', 't');
    t('riserva visualizzazioni/follower invariata (rapporto 1 = 70)', scoreCandidate(c).criteria.find(k => k.key === 'performance').value === 70); }

  // technical difficulty: descriptive, editable, never in the score
  { const c = store.upsert(tmp, store.blank('https://www.tiktok.com/@p/video/d1')), before = scoreCandidate(c);
    const e = store.edit(tmp, c.id, {difficulty: 'alta: serve il terminale'}, 'agente');
    t('difficoltà salvata con autore e data', e.difficulty.text === 'alta: serve il terminale' && e.difficulty.by === 'agente' && !!e.difficulty.at);
    const after = scoreCandidate(e);
    t('difficoltà non cambia il punteggio', after.total === before.total && after.coverage === before.coverage);
    t('difficoltà azzerabile', store.edit(tmp, c.id, {difficulty: ''}, 'antonio').difficulty.text === null);
    t('qualitativo resta qualitativo (non misurato)', scoreCandidate(store.edit(tmp, c.id, {qualitative: {tutorial: {score: 70, reason: 'prova di giudizio'}}}, 'agente')).criteria.find(k => k.key === 'tutorial').kind === 'qualitativo'); }
  // revisione: dati sporchi non devono produrre NaN né punti inventati
  { const c = manual('https://www.youtube.com/watch?v=revisione01');
    c.published_at = 'ieri';
    const cr = scoreCandidate(c).criteria.find(k => k.key === 'crescita');
    t('data non valida: crescita null, non NaN', cr.value === null && /non valida/.test(cr.reason));
    c.published_at = null; c.metrics.views = store.metric(1000, 'misurato', 'prova'); c.metrics.comments = store.metric(-5, 'misurato', 'prova');
    t('commenti negativi ignorati', scoreCandidate(c).criteria.find(k => k.key === 'interesse').value === null);
    t('totale mai NaN', !Number.isNaN(scoreCandidate(c).total)); }
  t('dominio simile a YouTube non è YouTube', parseUrl('https://evilyoutube.com/watch?v=abcdefghijk').platform === 'web');
  t('sottodominio YouTube riconosciuto', parseUrl('https://music.youtube.com/watch?v=abcdefghijk').platform === 'youtube');
  { const budget = await import('./budget.mjs');
    t('crediti vidIQ non validi rifiutati', throws(() => budget.logVidiq(tmp, NaN, 'outliers')) && throws(() => budget.logVidiq(tmp, -3, 'outliers')) && throws(() => budget.logVidiq(tmp, 5, '')));
    t('stima Apify non valida rifiutata', throws(() => budget.logApify(tmp, {estimate_usd: NaN, approved_by: 'antonio'})));
    t('budget intatto dopo i rifiuti', budget.status(tmp).vidiq.used === 0 && budget.status(tmp).apify.used_usd === 0); }
  { const fake = async () => ({ok: true, json: async () => ({title: 'Titolo di prova', author_name: 'Canale', author_url: 'https://www.youtube.com/@canale'})});
    const o = await youtubeOembed('https://www.youtube.com/watch?v=abcdefghijk', fake);
    t('oEmbed: titolo e canale, nessun numero', o.title === 'Titolo di prova' && o.author === 'Canale' && !('views' in o));
    t('oEmbed che non risponde: null, nessun errore', await youtubeOembed('x', async () => { throw Error('offline'); }) === null);
    t('oEmbed: link del canale non YouTube scartato', (await youtubeOembed('x', async () => ({ok: true, json: async () => ({title: 'a', author_url: 'javascript:alert(1)'})}))).author_url === null); }
  // nora-radar.mjs (Nora Studio's dashboard, phase G4): same archive and scores, no Factory project on select
  { const NR = await import('../nora-radar.mjs');
    const rej = async p => { try { await p; return false; } catch { return true; } };
    const fake = async () => ({ok: true, json: async () => ({title: 'Video di prova', author_name: 'Canale'})});
    const a = (await NR.run(tmp, 'aggiungi', undefined, {url: 'https://youtu.be/noraradar01', notes: 'da Nora'}, {fetcher: fake})).candidate;
    t('Nora: aggiungi un link (titolo da oEmbed, note, punteggio calcolato)', a.title === 'Video di prova' && a.editorial.notes === 'da Nora' && a.score !== null);
    const l = await NR.run(tmp, 'lista');
    t('Nora: lista con criteri e stati', l.candidates.some(c => c.id === a.id) && l.criteria.length === 6 && l.statuses.includes('scartato'));
    const m = (await NR.run(tmp, 'modifica', a.id, {editorial: {problem: 'troppi file'}, qualitative: {italia: {score: 80, reason: 'nessuno ne parla in italiano'}}})).candidate;
    t('Nora: modifica firmata antonio e ricalcola', m.editorial.problem === 'troppi file' && m.qualitative.italia.by === 'antonio'
      && m.score.criteria.find(k => k.key === 'italia').value === 80);
    t('Nora: «selezionato» non si mette con modifica', await rej(NR.run(tmp, 'modifica', a.id, {status: 'selezionato'})));
    t('Nora: id non valido rifiutato', await rej(NR.run(tmp, 'modifica', '../x', {title: 'x'})));
    t('Nora: seleziona senza chi decide rifiutato', await rej(NR.run(tmp, 'seleziona', a.id, {progetto: 'video-prova'})));
    t('Nora: seleziona con progetto non valido rifiutato', await rej(NR.run(tmp, 'seleziona', a.id, {progetto: '../x', by: 'antonio'})));
    await NR.run(tmp, 'modifica', a.id, {status: 'scartato'});
    t('Nora: uno scartato non si seleziona', await rej(NR.run(tmp, 'seleziona', a.id, {progetto: 'video-prova', by: 'antonio'})));
    await NR.run(tmp, 'modifica', a.id, {status: 'salvato'});
    const s = (await NR.run(tmp, 'seleziona', a.id, {progetto: 'video-prova', by: 'antonio'})).candidate;
    t('Nora: seleziona segna il progetto Nora', s.status === 'selezionato' && s.project === 'video-prova');
    t('Nora: nessun progetto Factory creato', !existsSync(join(tmp, 'projects', 'content-factory', 'video-prova')));
    t('Nora: non si seleziona due volte', await rej(NR.run(tmp, 'seleziona', a.id, {progetto: 'altro', by: 'antonio'})));
    const y = store.upsert(tmp, store.blank('https://youtu.be/scadenza001', {platform: 'youtube'}));
    const data = store.readAll(tmp); data.candidates.find(c => c.id === y.id).metrics.views = store.metric(500, 'misurato', 'YouTube Data API', '2026-01-01T00:00:00Z'); store.writeAll(tmp, data);
    t('Nora: scadenza azzera le statistiche YouTube vecchie', (await NR.run(tmp, 'scadenza', undefined, {}, {now: Date.parse('2026-03-01')})).expired === 1
      && store.get(tmp, y.id).metrics.views.value === null);
    t('Nora: comando sconosciuto rifiutato', await rej(NR.run(tmp, 'cancella'))); }
} finally { rmSync(tmp, {recursive: true, force: true}); }

function clampTest(x) { return Math.max(0, Math.min(100, Math.round(x))); }

console.log(`\n${ok}/${ok + bad} test superati`);
process.exit(bad ? 1 : 0);
