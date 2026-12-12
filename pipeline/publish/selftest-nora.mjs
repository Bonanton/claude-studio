// Self-test of the Nora Studio publication: node pipeline/publish/selftest-nora.mjs (temporary folder, fake services, no network).
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as N from './nora.mjs';

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log(`✓ ${name}`); };
const NOW = new Date('2026-12-12T18:00:00Z');
const dir = mkdtempSync(join(tmpdir(), 'nora-pubblica-'));
const video = join(dir, 'finale.mp4');
writeFileSync(video, 'video');

const spec = (mut = () => {}) => {
  const s = {video, durata: 50.8, when: '2026-12-13T15:00', titolo: 'Freebuff, prova',
    instagram: {caption: 'Commenta FREEBUFF e ti mando la guida #ai'}, facebook: {caption: 'Commenta FREEBUFF'},
    tiktok: {caption: 'Commenta FREEBUFF'}, youtube: {title: 'Freebuff #Shorts', description: 'Guida: https://x'},
    parola: 'FREEBUFF', guida: 'https://nora-link.vercel.app/freebuff'};
  mut(s); return s;
};
const chk = mut => N.check(spec(mut), {now: NOW});

// Fake services: they record every call, never touch the network.
function fakes({zernioAccounts = {instagram: [{id: 'ig', username: 'norazerosbatti'}], facebook: [{id: 'fb', username: 'Norazerosbatti'}], tiktok: []},
  bufferChannels = [{id: 'yt', name: 'Nora Zero Sbatti', service: 'youtube'}, {id: 'tt', name: 'norazerosbatti', service: 'tiktok'}],
  failOn = null} = {}) {
  const calls = [];
  let k = 0;
  const zernio = {
    async accounts(p) { return zernioAccounts[p] ?? []; },
    async upload(f) { calls.push(['upload', f]); return 'https://media.zernio.com/temp/v.mp4'; },
    async createPost(body, key) {
      calls.push(['zernio.post', body.platforms[0].platform, key, body]);
      if (failOn === body.platforms[0].platform) throw Error('rifiutato');
      return {id: `z-${body.platforms[0].platform}`, status: 'scheduled'};
    },
    async profileId() { return 'prof'; },
    async createAutomation(body) { calls.push(['automation', body]); if (failOn === 'automation') throw Error('409'); return {id: `a-${++k}`}; },
  };
  const buffer = {
    async organizations() { return [{id: 'org', name: 'Nora Zero Sbatti'}]; },
    async channels() { return bufferChannels; },
    async uploadFromUrl(url) { calls.push(['buffer.upload', url]); return 'asset'; },
    async createPost(input) {
      calls.push(['buffer.post', input.channelId, input]);
      if (failOn === input.channelId) throw Error('Buffer: limite di 10 post programmati');
      return {id: `b-${input.channelId}`, status: 'scheduled'};
    },
  };
  return {services: {zernio, buffer}, calls};
}
const guideUp = async () => ({status: 200});
const guideDown = async () => ({status: 404});
let specN = 0;
const writeSpec = s => { const d = mkdtempSync(join(dir, `ep${++specN}-`)); const f = join(d, 'pubblica.json'); writeFileSync(f, JSON.stringify(s)); return f; };

// Rules ------------------------------------------------------------------------------------------------------------
await t('a complete spec passes', () => assert.equal(chk().ok, true));
await t('no network chosen is refused', () => assert.equal(chk(s => { for (const k of N.SOCIAL) delete s[k]; }).ok, false));
await t('a time less than 10 minutes away is refused', () => assert.equal(chk(s => { s.when = '2026-12-12T19:05'; }).ok, false));
await t('a missing video is refused', () => assert.equal(chk(s => { s.video = join(dir, 'nessuno.mp4'); }).ok, false));
await t('a keyword with a space is refused', () => assert.equal(chk(s => { s.parola = 'FREE BUFF'; }).ok, false));
await t('a keyword without a guide link is refused', () => assert.equal(chk(s => { delete s.guida; }).ok, false));
await t('a Facebook Reel over 90 seconds is refused', () => assert.equal(chk(s => { s.durata = 120; }).ok, false));
await t('a long video is fine without Facebook', () => assert.equal(chk(s => { s.durata = 120; delete s.facebook; }).ok, true));
await t('a caption that does not name the keyword is flagged', () => assert.ok(chk(s => { s.tiktok.caption = 'guarda'; }).warnings.some(w => /TikTok/.test(w))));
await t('hype words are flagged', () => assert.ok(chk(s => { s.instagram.caption += ' incredibile'; }).warnings.some(w => /incredibile/.test(w))));
await t('a YouTube title over 100 characters is refused', () => assert.equal(chk(s => { s.youtube.title = 'x'.repeat(101); }).ok, false));

// Routes -----------------------------------------------------------------------------------------------------------
await t('Instagram and Facebook go through Zernio, TikTok and YouTube through Buffer (today\'s accounts)', async () => {
  const r = await N.routes(fakes().services, N.SOCIAL);
  assert.deepEqual(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.via])), {instagram: 'zernio', facebook: 'zernio', tiktok: 'buffer', youtube: 'buffer'});
  assert.equal(r.youtube.channelId, 'yt');
});
await t('TikTok moves to Zernio by itself when it is connected there', async () => {
  const r = await N.routes(fakes({zernioAccounts: {instagram: [{id: 'ig'}], tiktok: [{id: 'tz', username: 'nora'}]}}).services, ['tiktok']);
  assert.equal(r.tiktok.via, 'zernio'); assert.equal(r.tiktok.accountId, 'tz');
});
await t('a network connected nowhere is an error', async () => {
  await assert.rejects(N.routes(fakes({zernioAccounts: {}}).services, ['facebook']), /nessun account/);
});
await t('two YouTube channels without a choice is an error, never a guess', async () => {
  const two = [{id: 'a', service: 'youtube'}, {id: 'b', service: 'youtube'}];
  await assert.rejects(N.routes(fakes({bufferChannels: two}).services, ['youtube']), /2 canali/);
});

// Bodies -----------------------------------------------------------------------------------------------------------
await t('the Facebook post is a Reel and the TikTok one carries TikTok\'s consent fields', () => {
  assert.equal(N.zernioBody('facebook', spec(), {accountId: 'fb', videoUrl: 'u'}).platforms[0].platformSpecificData.contentType, 'reel');
  const tk = N.zernioBody('tiktok', spec(), {accountId: 'tk', videoUrl: 'u'});
  assert.equal(tk.tiktokSettings.privacy_level, 'PUBLIC_TO_EVERYONE'); assert.equal(tk.tiktokSettings.express_consent_given, true);
});
await t('every post is scheduled at 15:00 Rome time', () => {
  assert.equal(N.zernioBody('instagram', spec(), {accountId: 'ig', videoUrl: 'u'}).scheduledFor, '2026-12-13T14:00:00.000Z');
  assert.equal(N.bufferInput('tiktok', spec(), {channelId: 'tt', assetId: 'a'}).dueAt, '2026-12-13T14:00:00.000Z');
});
await t('the YouTube post is a public Short with the title', () => {
  const y = N.bufferInput('youtube', spec(), {channelId: 'yt', assetId: 'a'}).metadata.youtube;
  assert.equal(y.type, 'short'); assert.equal(y.title, 'Freebuff #Shorts'); assert.equal(y.privacy, 'public');
});
await t('the Instagram automation asks for a follow, Facebook does not, TikTok only replies', () => {
  const ig = N.automationBody('instagram', spec(), {profileId: 'p', accountId: 'ig', postId: 'z'});
  assert.equal(ig.audience.whenUnknown, 'verify'); assert.ok(ig.dmMessage.includes('https://nora-link.vercel.app/freebuff'));
  assert.deepEqual(ig.keywords, ['FREEBUFF']); assert.equal(ig.postId, 'z');
  assert.equal(N.automationBody('facebook', spec(), {profileId: 'p', accountId: 'fb', postId: 'z'}).audience.followerStatus, 'any');
  const tk = N.automationBody('tiktok', spec(), {profileId: 'p', accountId: 'tk', postId: 'z'});
  assert.equal(tk.dmMessage, undefined); assert.match(tk.commentReply, /bio/);
});
await t('the DM texts from the panel are used as written', () => {
  const ig = N.automationBody('instagram', spec(s => { s.dm = {message: 'Eccola: https://g', variations: ['a', '']}; }), {profileId: 'p', accountId: 'ig', postId: 'z'});
  assert.equal(ig.dmMessage, 'Eccola: https://g'); assert.deepEqual(ig.dmMessageVariations, ['a']);
});

// Runs -------------------------------------------------------------------------------------------------------------
await t('the check alone sends nothing and lists the plan', async () => {
  const f = fakes();
  const r = await N.publish({specFile: writeSpec(spec()), services: f.services, now: NOW, fetch: guideUp});
  assert.equal(r.ok, true); assert.equal(r.sent, false); assert.equal(f.calls.length, 0);
  assert.deepEqual(r.plan.map(p => `${p.social}:${p.via}`), ['instagram:zernio', 'facebook:zernio', 'tiktok:buffer', 'youtube:buffer']);
  assert.ok(r.warnings.some(w => /TikTok passa da Buffer/.test(w)));
});
await t('a guide page that does not answer blocks the publication', async () => {
  const r = await N.publish({specFile: writeSpec(spec()), services: fakes().services, now: NOW, fetch: guideDown});
  assert.equal(r.ok, false); assert.ok(r.errors.some(e => /guida non risponde/.test(e)));
  const c = await N.publish({specFile: writeSpec(spec()), services: fakes().services, now: NOW, fetch: guideDown, confirm: true, by: 'antonio'});
  assert.equal(c.sent, false);
});
await t('confirming without who decides is refused', async () => {
  await assert.rejects(N.publish({specFile: writeSpec(spec()), services: fakes().services, now: NOW, fetch: guideUp, confirm: true}), /G5/);
});
await t('confirm: one upload, four posts, one Buffer asset, two automations', async () => {
  const f = fakes(), file = writeSpec(spec());
  const r = await N.publish({specFile: file, services: f.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  assert.equal(r.ok, true); assert.equal(r.complete, true);
  assert.equal(f.calls.filter(c => c[0] === 'upload').length, 1);
  assert.equal(f.calls.filter(c => c[0] === 'buffer.upload').length, 1);
  assert.deepEqual(f.calls.filter(c => /post$/.test(c[0])).map(c => c[1]), ['instagram', 'facebook', 'tt', 'yt']);
  assert.deepEqual(f.calls.filter(c => c[0] === 'automation').map(c => c[1].accountId), ['ig', 'fb']);
  const saved = JSON.parse(readFileSync(join(file, '..', 'esito.json'), 'utf8'));
  assert.equal(saved.social.instagram.id, 'z-instagram'); assert.equal(saved.social.instagram.automazioneId, 'a-1');
  assert.equal(saved.confermato.da, 'antonio');
  assert.equal(existsSync(join(file, '..', '.pubblica.lock')), false);
});
await t('running it again sends nothing twice', async () => {
  const f = fakes(), file = writeSpec(spec());
  await N.publish({specFile: file, services: f.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  const before = f.calls.length;
  const r = await N.publish({specFile: file, services: f.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  assert.equal(r.complete, true); assert.equal(f.calls.length, before);
});
await t('one network failing does not stop the others, and a retry sends only that one', async () => {
  const file = writeSpec(spec());
  const bad = fakes({failOn: 'tt'});
  const r = await N.publish({specFile: file, services: bad.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  assert.equal(r.ok, false); assert.equal(r.complete, false); assert.ok(r.errors.some(e => /TikTok.*limite/.test(e)));
  assert.ok(bad.calls.some(c => c[0] === 'buffer.post' && c[1] === 'yt'));
  const good = fakes();
  const again = await N.publish({specFile: file, services: good.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  assert.equal(again.complete, true);
  assert.deepEqual(good.calls.map(c => c[0] + ':' + (c[1]?.accountId ?? c[1])), ['buffer.post:tt']);   // video and asset reused
});
await t('a failed automation is retried alone, the post is kept', async () => {
  const file = writeSpec(spec(s => { delete s.facebook; delete s.tiktok; delete s.youtube; }));
  const bad = fakes({failOn: 'automation'});
  const r = await N.publish({specFile: file, services: bad.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  assert.equal(r.complete, false); assert.equal(r.result.social.instagram.id, 'z-instagram');
  const good = fakes();
  const again = await N.publish({specFile: file, services: good.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  assert.equal(again.complete, true); assert.deepEqual(good.calls.map(c => c[0]), ['automation']);
});
await t('a retry reuses the same Zernio idempotency key', async () => {
  const file = writeSpec(spec(s => { delete s.facebook; delete s.tiktok; delete s.youtube; }));
  const bad = fakes({failOn: 'instagram'});
  await N.publish({specFile: file, services: bad.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  const good = fakes();
  await N.publish({specFile: file, services: good.services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'});
  assert.equal(bad.calls.find(c => c[0] === 'zernio.post')[2], good.calls.find(c => c[0] === 'zernio.post')[2]);
});
await t('a publication already running is refused', async () => {
  const file = writeSpec(spec());
  writeFileSync(join(file, '..', '.pubblica.lock'), '1');
  await assert.rejects(N.publish({specFile: file, services: fakes().services, now: NOW, fetch: guideUp, confirm: true, by: 'antonio'}), /già in corso/);
});
await t('without a keyword no automation is made', async () => {
  const f = fakes();
  const r = await N.publish({specFile: writeSpec(spec(s => { delete s.parola; delete s.guida; })), services: f.services, now: NOW, confirm: true, by: 'antonio',
    fetch: async () => { throw Error('nessuna rete'); }});
  assert.equal(r.complete, true); assert.equal(f.calls.filter(c => c[0] === 'automation').length, 0);
});

// Following: real response shapes (Zernio analytics and Buffer post, read on 12/12/2026), fake services.
const ZERNIO_ANALYTICS = {impressions: 121, reach: 105, likes: 1, comments: 3, shares: 0, saves: 1, views: 121, igReelsAvgWatchTime: 6056,
  lastUpdated: '2026-12-11T16:06:24Z', engagementRate: 4.13};
const FRESH = {...ZERNIO_ANALYTICS, lastUpdated: '2027-01-01T00:00:00Z'};
const BUFFER_POST = {status: 'sent', url: 'https://tiktok.com/@n/video/1', publishedAt: '2026-12-11T14:05:49.290Z', error: null,
  metrics: [{type: 'reactions', value: 2}, {type: 'comments', value: 0}, {type: 'views', value: 225}, {type: 'shares', value: 0},
    {type: 'reach', value: 0}, {type: 'averageTimeWatched', value: 2.89}], metricsUpdatedAt: '2026-12-12T12:21:00.743Z'};
function followFakes(z = {}, b = {}, analytics = ZERNIO_ANALYTICS) {
  return {zernio: {async getPost(id) { if (z[id] instanceof Error) throw z[id]; return z[id]; },
    async analytics() { if (analytics instanceof Error) throw analytics; return analytics; }},
    buffer: {async getPost(id) { return b[id]; }}};
}
function followDir(social) {
  const d = mkdtempSync(join(dir, 'segui-'));
  writeFileSync(join(d, 'pubblica.json'), '{}');
  writeFileSync(join(d, 'esito.json'), JSON.stringify({confermato: {da: 'antonio', il: '2026-12-12T10:00:00Z'}, social}));
  return join(d, 'pubblica.json');
}
const readEsito = f => JSON.parse(readFileSync(join(f, '..', 'esito.json'), 'utf8'));
await t('metrics: Zernio and Buffer shapes map to the same fields', async () => {
  assert.deepEqual(N.metrics('zernio', ZERNIO_ANALYTICS), {views: 121, likes: 1, comments: 3, shares: 0, saves: 1, reach: 105, durata_media: 6.1,
    aggiornate: '2026-12-11T16:06:24Z'});
  assert.deepEqual(N.metrics('buffer', BUFFER_POST), {views: 225, likes: 2, comments: 0, shares: 0, saves: null, reach: 0, durata_media: 2.89,
    aggiornate: '2026-12-12T12:21:00.743Z'});
});
await t('follow: still scheduled, nothing out, no statistics', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}, tiktok: {via: 'buffer', id: 't'}});
  const r = await N.follow({specFile: f, services: followFakes({i: {status: 'scheduled'}}, {t: {status: 'buffer'}}), now: NOW});
  assert.equal(r.pubblicato, false); assert.equal(r.chiuso, false); assert.equal(r.prossima, null);
  assert.equal(readEsito(f).social.instagram.stato, 'in attesa'); assert.deepEqual(readEsito(f).statistiche, []);
});
await t('follow: out on both, link saved, 24h read the next day, then 3g and 7g', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}, tiktok: {via: 'buffer', id: 't'}});
  const sv = followFakes({i: {status: 'published', url: 'https://ig/r', publishedAt: '2026-12-11T14:00:00Z'}}, {t: BUFFER_POST}, FRESH);
  let r = await N.follow({specFile: f, services: sv, now: new Date('2026-12-11T20:00:00Z')});
  assert.equal(r.pubblicato, true); assert.equal(r.chiuso, true); assert.equal(r.statistiche.length, 0);
  assert.equal(r.prossima, '2026-12-12T14:00:00.000Z'); assert.equal(readEsito(f).social.instagram.url, 'https://ig/r');
  r = await N.follow({specFile: f, services: sv, now: new Date('2026-12-12T15:00:00Z')});
  assert.equal(r.statistiche[0].label, '24h'); assert.equal(r.statistiche[0].ore, 25); assert.equal(r.statistiche[0].social.tiktok.views, 225);
  r = await N.follow({specFile: f, services: sv, now: new Date('2026-12-12T16:00:00Z')});
  assert.equal(r.statistiche.length, 1, 'no second reading of the same snapshot');
  await N.follow({specFile: f, services: sv, now: new Date('2026-12-14T15:00:00Z')});
  r = await N.follow({specFile: f, services: sv, now: new Date('2026-12-18T15:00:00Z')});
  assert.deepEqual(r.statistiche.map(x => x.label), ['24h', '3g', '7g']); assert.equal(r.finito, true); assert.equal(r.prossima, null);
});
await t('follow: after days off, one reading under the latest label, the earlier ones marked skipped', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}});
  const r = await N.follow({specFile: f, services: followFakes({i: {status: 'published', publishedAt: '2026-12-11T14:00:00Z'}}, {}, FRESH), now: new Date('2026-12-15T14:00:00Z')});
  assert.deepEqual(r.statistiche.map(x => [x.label, Boolean(x.saltata)]), [['24h', true], ['3g', false]]);
  assert.equal(r.statistiche[1].ore, 96); assert.equal(r.prossima, '2026-12-18T14:00:00.000Z');
});
await t('follow: a post the service failed is "fallito" with its reason, not a retry for publish', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}, tiktok: {via: 'buffer', id: 't'}});
  const r = await N.follow({specFile: f, services: followFakes({i: {status: 'failed', error: 'video troppo lungo'}}, {t: BUFFER_POST}), now: NOW});
  const e = readEsito(f).social.instagram;
  assert.equal(e.stato, 'fallito'); assert.equal(e.motivo, 'video troppo lungo'); assert.equal(e.errore, undefined); assert.equal(e.id, 'i');
  assert.equal(r.pubblicato, false); assert.equal(r.chiuso, true);
});
await t('follow: a service that does not answer is an error for that post only', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}, tiktok: {via: 'buffer', id: 't'}});
  const r = await N.follow({specFile: f, services: followFakes({i: Error('rete')}, {t: BUFFER_POST}), now: NOW});
  assert.equal(r.ok, false); assert.match(r.errori[0], /rete/); assert.equal(readEsito(f).social.tiktok.stato, 'uscito');
});
await t('follow: skipped while a publication holds the lock, nothing written', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}});
  writeFileSync(join(f, '..', '.pubblica.lock'), '1');
  const r = await N.follow({specFile: f, services: followFakes({i: {status: 'published'}}), now: new Date()});
  assert.equal(r.occupato, true); assert.equal(readEsito(f).social.instagram.stato, undefined);
});

await t('follow: numbers not synced yet, the reading waits an hour', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}});
  const sv = followFakes({i: {status: 'published', publishedAt: '2026-12-11T14:00:00Z'}}, {}, {...ZERNIO_ANALYTICS, lastUpdated: null});
  const r = await N.follow({specFile: f, services: sv, now: new Date('2026-12-12T15:00:00Z')});
  assert.deepEqual(r.statistiche, []); assert.equal(r.prossima, '2026-12-12T16:00:00.000Z');
  assert.deepEqual(readEsito(f).statisticheRinviate.mancano, ['instagram']);
});
await t('follow: analytics call failing, no reading saved', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}});
  const r = await N.follow({specFile: f, services: followFakes({i: {status: 'published', publishedAt: '2026-12-11T14:00:00Z'}}, {}, Error('500')),
    now: new Date('2026-12-12T15:00:00Z')});
  assert.deepEqual(r.statistiche, []); assert.equal(r.ok, false);
});
await t('follow: 12 hours past due, the reading is saved as incomplete', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}, tiktok: {via: 'buffer', id: 't'}});
  const sv = followFakes({i: {status: 'published', publishedAt: '2026-12-11T14:00:00Z'}}, {t: {...BUFFER_POST, metricsUpdatedAt: '2026-12-12T20:00:00Z'}},
    {...ZERNIO_ANALYTICS, lastUpdated: '2026-12-10T00:00:00Z'});
  const r = await N.follow({specFile: f, services: sv, now: new Date('2026-12-13T03:00:00Z')});
  const x = r.statistiche[0];
  assert.equal(x.incompleta, true); assert.deepEqual(x.mancano, ['instagram']); assert.equal(x.social.tiktok.views, 225);
});
await t('follow: a post deleted on the service is "fallito", nothing left to wait for', async () => {
  const f = followDir({instagram: {via: 'zernio', id: 'i'}});
  const r = await N.follow({specFile: f, services: followFakes({i: Error('Zernio GET /posts/i: HTTP 404 Post not found')}), now: NOW});
  assert.equal(readEsito(f).social.instagram.stato, 'fallito'); assert.match(readEsito(f).social.instagram.motivo, /cancellato/);
  assert.equal(r.chiuso, true); assert.equal(r.ok, true);
});
rmSync(dir, {recursive: true, force: true});
console.log(`\n${n} controlli superati, nessuna chiamata in rete.`);
