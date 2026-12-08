// Self-test of publication and statistics: node pipeline/publish/selftest.mjs (temporary folder, fake services, no network).
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as M from './model.mjs';
import {publish, follow, rows} from './run.mjs';
import {buffer as bufferClient} from './clients.mjs';
import {createProject, transition, readProject} from '../factory-states.js';

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log(`✓ ${name}`); };
const NOW = new Date('2026-12-10T10:00:00Z');
const quiet = () => {};

// Model -----------------------------------------------------------------------------------------------------------
await t('Rome local time in winter is UTC+1', () => assert.equal(M.parseWhen('2026-12-12T18:30').toISOString(), '2026-12-12T17:30:00.000Z'));
await t('Rome local time in summer is UTC+2', () => assert.equal(M.parseWhen('2027-07-01T09:00').toISOString(), '2027-07-01T07:00:00.000Z'));
await t('an explicit offset wins', () => assert.equal(M.parseWhen('2026-12-12T18:30+00:00').toISOString(), '2026-12-12T18:30:00.000Z'));
await t('an impossible date is refused', () => assert.equal(M.parseWhen('2026-02-30T10:00'), null));

const okSpec = () => ({video: 'v.mp4', when: '2026-12-12T18:30', instagram: {caption: 'Prova #ai'}, youtube: {title: 'Titolo #Shorts', description: 'd'}});
const chk = (mut = () => {}) => { const s = okSpec(); mut(s); return M.check(s, {now: NOW, exists: () => true}); };
await t('a complete spec passes', () => assert.equal(chk().ok, true));
await t('a past time is refused', () => assert.ok(chk(s => { s.when = '2026-12-10T10:30'; }).errors.some(e => /futuro/.test(e))));
await t('a missing video file is refused', () => assert.equal(M.check(okSpec(), {now: NOW, exists: () => false}).ok, false));
await t('a YouTube title over 100 characters is refused', () => assert.ok(chk(s => { s.youtube.title = 'x'.repeat(101); }).errors.some(e => /100/.test(e))));
await t('angle brackets are refused on YouTube', () => assert.equal(chk(s => { s.youtube.title = 'a < b'; }).ok, false));
await t('no platform is refused', () => assert.equal(chk(s => { delete s.instagram; delete s.youtube; }).ok, false));
await t('Instagram only is fine', () => assert.deepEqual(chk(s => { delete s.youtube; }).targets, ['instagram']));
await t('hype words are flagged', () => assert.ok(chk(s => { s.instagram.caption = 'Un tool incredibile'; }).warnings.some(w => /incredibile/.test(w))));
await t('the Buffer input is a public Short, scheduled at the exact time', () => {
  const i = M.bufferInput(okSpec(), {channelId: 'c', assetId: 'a'});
  assert.equal(i.mode, 'customScheduled'); assert.equal(i.dueAt, '2026-12-12T17:30:00.000Z');
  assert.equal(i.metadata.youtube.type, 'short'); assert.equal(i.metadata.youtube.madeForKids, false); assert.deepEqual(i.assets, [{video: {id: 'a'}}]);
});
await t('the Zernio body is a Reel shared to the feed', () => {
  const b = M.zernioBody(okSpec(), {accountId: 'ig', videoUrl: 'https://u/v.mp4'});
  assert.equal(b.platforms[0].platform, 'instagram'); assert.equal(b.platforms[0].platformSpecificData.shareToFeed, true); assert.equal(b.timezone, 'Europe/Rome');
});
await t('snapshots come due at 24 h, 3 days and 7 days', () => {
  const sent = '2026-12-01T10:00:00Z';
  assert.equal(M.dueSnapshot(sent, [], new Date('2026-12-01T20:00:00Z')), null);
  assert.equal(M.dueSnapshot(sent, [], new Date('2026-12-02T11:00:00Z')).label, '24h');
  assert.equal(M.dueSnapshot(sent, ['24h'], new Date('2026-12-02T12:00:00Z')), null);
  assert.equal(M.dueSnapshot(sent, ['24h'], new Date('2026-12-09T12:00:00Z')).label, '7g');   // a late run jumps ahead
});
await t('Buffer reactions count as likes', () => assert.equal(M.fromBuffer([{type: 'reactions', value: 7}, {type: 'views', value: 90}]).likes, 7));
await t('missing metrics stay null, never zero', () => assert.equal(M.fromZernio({views: 5}).saves, null));
await t('the CSV quotes commas', () => assert.ok(M.csv([{progetto: 'a', titolo: 'x, y'}]).includes('"x, y"')));

// Publication with fake services ------------------------------------------------------------------------------------
const root = mkdtempSync(join(tmpdir(), 'publish-test-'));
const calls = [];
const fakes = (over = {}) => ({
  zernio: {
    accounts: async () => [{id: 'ig1', username: 'norazerosbatti'}],
    upload: async f => { calls.push(['upload', f]); return `https://media/${f.split('/').pop()}`; },
    createPost: async (body, key) => { calls.push(['zernio.createPost', key]); return {id: 'z1', status: 'scheduled'}; },
    getPost: async () => ({status: 'published', url: 'https://instagram.com/reel/1', publishedAt: '2026-12-12T17:30:05Z'}),
    analytics: async () => ({views: 1200, likes: 80, comments: 9, shares: 4, saves: 11, reach: 900, impressions: 1500}),
    ...over.zernio},
  buffer: {
    organizations: async () => [{id: 'o1', name: 'Nora Zero Sbatti'}],
    channels: async () => [{id: 'y1', name: 'Nora Zero Sbatti', service: 'youtube'}, {id: 't1', name: 'x', service: 'tiktok'}],
    uploadFromUrl: async url => { calls.push(['buffer.upload', url]); return 'asset1'; },
    createPost: async input => { calls.push(['buffer.createPost', input.channelId]); return {id: 'b1', status: 'scheduled'}; },
    getPost: async () => ({status: 'sent', url: 'https://youtube.com/shorts/1', publishedAt: '2026-12-12T17:31:00Z',
      metrics: [{type: 'views', value: 3000}, {type: 'likes', value: 120}, {type: 'comments', value: 15}]}),
    ...over.buffer},
});
const setup = slug => {
  createProject(root, {slug, title: 'Prova'});
  for (const [to, by] of [['research_pending'], ['research_ready'], ['awaiting_research_approval'], ['editorial_draft', 'a'], ['awaiting_editorial_approval'],
    ['storyboard', 'a'], ['awaiting_storyboard_approval'], ['production', 'a'], ['quality_check'], ['awaiting_final_approval'], ['ready_to_publish', 'a']])
    transition(root, slug, to, {by});
  const p = M.paths(root, slug);
  mkdirSync(p.dir, {recursive: true});
  writeFileSync(join(root, 'v.mp4'), 'x');
  writeFileSync(p.spec, JSON.stringify(okSpec()));
  return p;
};

try {
  await t('a dry run sends nothing and keeps the state', async () => {
    setup('prova-a'); calls.length = 0;
    await publish({root, slug: 'prova-a', services: fakes(), now: NOW, log: quiet});
    assert.equal(calls.length, 0); assert.equal(readProject(root, 'prova-a').state, 'ready_to_publish');
  });
  await t('--conferma needs who decides', async () => {
    await assert.rejects(publish({root, slug: 'prova-a', services: fakes(), now: NOW, confirm: true, log: quiet}), /G5/);
  });
  await t('confirming schedules both posts with one upload and records gate G5', async () => {
    calls.length = 0;
    await publish({root, slug: 'prova-a', services: fakes(), now: NOW, confirm: true, by: 'antonio', log: quiet});
    assert.deepEqual(calls.map(c => c[0]), ['upload', 'zernio.createPost', 'buffer.upload', 'buffer.createPost']);
    const pr = readProject(root, 'prova-a');
    assert.equal(pr.state, 'scheduled'); assert.equal(pr.approvals.at(-1).gate, 'G5'); assert.equal(pr.approvals.at(-1).by, 'antonio');
  });
  await t('publishing twice is refused', async () => {
    await assert.rejects(publish({root, slug: 'prova-a', services: fakes(), now: NOW, confirm: true, by: 'antonio', log: quiet}), /scheduled/);
  });
  await t('a run that failed on YouTube resumes without posting Instagram again', async () => {
    const p = setup('prova-b'); calls.length = 0;
    const broken = fakes({buffer: {createPost: async () => { throw Error('Buffer giù'); }}});
    await assert.rejects(publish({root, slug: 'prova-b', services: broken, now: NOW, confirm: true, by: 'antonio', log: quiet}), /Buffer giù/);
    assert.equal(readProject(root, 'prova-b').state, 'ready_to_publish');
    const key = JSON.parse(readFileSync(p.result, 'utf8')).platforms.instagram.key;
    calls.length = 0;
    await publish({root, slug: 'prova-b', services: fakes(), now: NOW, confirm: true, by: 'antonio', log: quiet});
    assert.deepEqual(calls.map(c => c[0]), ['buffer.createPost']);     // video and asset reused, Instagram untouched
    assert.equal(readProject(root, 'prova-b').state, 'scheduled'); assert.ok(key);
  });
  await t('two Instagram accounts without a choice stop before sending', async () => {
    setup('prova-c'); calls.length = 0;
    const two = fakes({zernio: {accounts: async () => [{id: 'a', username: 'a'}, {id: 'b', username: 'b'}]}});
    await assert.rejects(publish({root, slug: 'prova-c', services: two, now: NOW, confirm: true, by: 'antonio', log: quiet}), /instagramAccount/);
    assert.equal(calls.length, 0);
  });
  await t('before the posts go out, nothing changes', async () => {
    const waiting = fakes({zernio: {getPost: async () => ({status: 'scheduled'})}, buffer: {getPost: async () => ({status: 'scheduled'})}});
    await follow({root, slug: 'prova-a', services: waiting, now: new Date('2026-12-12T10:00:00Z'), log: quiet});
    assert.equal(readProject(root, 'prova-a').state, 'scheduled');
  });
  await t('once both are out the project is published, then waits for statistics', async () => {
    await follow({root, slug: 'prova-a', services: fakes(), now: new Date('2026-12-12T18:00:00Z'), log: quiet});
    assert.equal(readProject(root, 'prova-a').state, 'analytics_pending');
    const r = JSON.parse(readFileSync(M.paths(root, 'prova-a').result, 'utf8'));
    assert.equal(r.platforms.youtube.url, 'https://youtube.com/shorts/1');
  });
  await t('the 24 h snapshot keeps both platforms', async () => {
    await follow({root, slug: 'prova-a', services: fakes(), now: new Date('2026-12-13T18:00:00Z'), log: quiet});
    const a = JSON.parse(readFileSync(M.paths(root, 'prova-a').analytics, 'utf8'));
    assert.equal(a.snapshots[0].label, '24h'); assert.equal(a.snapshots[0].platforms.instagram.saves, 11); assert.equal(a.snapshots[0].platforms.youtube.views, 3000);
  });
  await t('the 7-day snapshot completes the project', async () => {
    await follow({root, slug: 'prova-a', services: fakes(), now: new Date('2026-12-19T18:00:00Z'), log: quiet});
    assert.equal(readProject(root, 'prova-a').state, 'completed');
  });
  await t('a failed post is reported and the project stays scheduled', async () => {
    const lines = [];
    const failed = fakes({zernio: {getPost: async () => ({status: 'failed', error: 'video troppo lungo'})}, buffer: {getPost: async () => ({status: 'scheduled'})}});
    await follow({root, slug: 'prova-b', services: failed, now: new Date('2026-12-12T18:00:00Z'), log: l => lines.push(l)});
    assert.ok(lines.some(l => /troppo lungo/.test(l))); assert.equal(readProject(root, 'prova-b').state, 'scheduled');
  });
  await t('the summary has one row per platform and snapshot', () => assert.equal(rows(root, ['prova-a', 'prova-b']).length, 4));

  // The Buffer client against a fake HTTP server -----------------------------------------------------------------------
  await t('Buffer upload waits while the video is processing', async () => {
    let polls = 0;
    const fetch = async (url, opt) => {
      if (url.includes('/uploads/url')) return {ok: true, status: 202, json: async () => ({id: 'as1', status: 'processing'})};
      polls++;
      const body = JSON.parse(opt.body);
      assert.ok(body.query.includes('"as1"'));
      return {ok: true, json: async () => ({data: {assets: {edges: [{node: {id: 'as1', status: polls < 2 ? 'processing' : 'ready'}}]}}})};
    };
    const id = await bufferClient('k', {fetch, wait: async () => {}}).uploadFromUrl('https://m/v.mp4', 'v.mp4', 'o1');
    assert.equal(id, 'as1'); assert.equal(polls, 2);
  });
  await t('a Buffer MutationError becomes a clear error', async () => {
    const fetch = async () => ({ok: true, json: async () => ({data: {createPost: {__typename: 'InvalidInputError', message: 'title too long'}}})});
    await assert.rejects(bufferClient('k', {fetch}).createPost({}), /title too long/);
  });
} finally { rmSync(root, {recursive: true, force: true}); }

console.log(`\n${n} test passati`);
