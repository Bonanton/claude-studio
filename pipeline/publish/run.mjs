// The publication and statistics steps, with the services passed in (real ones from clients.mjs, fake ones in the
// self-test). Every step writes what it did to publish/result.json before moving on, so a run that stops halfway can be
// run again: what is done is skipped, never sent twice (Zernio also gets the same idempotency key).
import {randomUUID} from 'node:crypto';
import {basename, isAbsolute, join} from 'node:path';
import {readProject, transition} from '../factory-states.js';
import * as M from './model.mjs';

const abs = (root, p) => (isAbsolute(p) ? p : join(root, p));
const MEDIA_MAX_AGE = 6 * 86400000;          // Zernio keeps an unused upload for 7 days

/** Which account and channel to use: settings first ("publish" in settings/user.json), else the only one connected. */
export async function resolveTargets({zernio, buffer}, targets, prefs = {}) {
  const out = {};
  if (targets.includes('instagram')) {
    const list = await zernio.accounts('instagram');
    const want = prefs.instagramAccount;
    const pick = want ? list.find(a => a.id === want || a.username === want) : list.length === 1 ? list[0] : null;
    if (!pick) throw Error(want ? `Account Instagram "${want}" non trovato su Zernio` : `Zernio ha ${list.length} account Instagram: scegline uno in settings/user.json → publish.instagramAccount`);
    out.instagram = {accountId: pick.id, name: pick.username};
  }
  if (targets.includes('youtube')) {
    const orgs = await buffer.organizations();
    const org = prefs.bufferOrganization ? orgs.find(o => o.id === prefs.bufferOrganization || o.name === prefs.bufferOrganization) : orgs.length === 1 ? orgs[0] : null;
    if (!org) throw Error(`Buffer: ${orgs.length} organizzazioni, scegline una in settings/user.json → publish.bufferOrganization`);
    const yt = (await buffer.channels(org.id)).filter(c => c.service === 'youtube' && !c.isDisconnected);
    const want = prefs.youtubeChannel;
    const ch = want ? yt.find(c => c.id === want || c.name === want) : yt.length === 1 ? yt[0] : null;
    if (!ch) throw Error(want ? `Canale YouTube "${want}" non trovato su Buffer` : `Buffer ha ${yt.length} canali YouTube collegati: scegline uno in publish.youtubeChannel`);
    out.youtube = {organizationId: org.id, channelId: ch.id, name: ch.name};
  }
  return out;
}

/**
 * Publish (schedule) one project. Without `confirm` nothing is sent: it checks and says what it would do.
 * With it, `by` is who confirmed (gate G5) and the project moves ready_to_publish -> scheduled once every post exists.
 */
export async function publish({root, slug, services, prefs = {}, confirm = false, by = null, now = new Date(), log = console.log}) {
  const project = readProject(root, slug), p = M.paths(root, slug);
  const result = M.readJson(p.result, {platforms: {}});
  const resuming = Object.values(result.platforms).some(e => e.id);
  if (project.state !== 'ready_to_publish') throw Error(`Si pubblica solo da "ready_to_publish" (G5): ${slug} è in "${project.state}"`);
  const spec = M.readJson(p.spec, null);
  const c = M.check(spec, {root, now});
  for (const e of c.errors) log(`✗ ${e}`);
  for (const w of c.warnings) log(`⚠ ${w}`);
  if (!c.ok) throw Error('publish.json ha errori: niente è stato inviato');
  const targets = await resolveTargets(services, c.targets, prefs);
  const when = c.when.toLocaleString('it-IT', {timeZone: M.TZ, dateStyle: 'full', timeStyle: 'short'});
  for (const t of c.targets) {
    const done = result.platforms[t]?.id;
    log(`${done ? '✓ già fatto' : '→'} ${t === 'instagram' ? 'Instagram Reel' : 'YouTube Short'} su ${targets[t].name} via ${M.VIA[t]}, ${when}${done ? ` (id ${done})` : ''}`);
  }
  if (!confirm) { log('Prova: niente inviato. Per pubblicare davvero: --conferma (decisione G5 di Antonio).'); return {sent: false, result}; }
  if (!by) throw Error('--conferma è la decisione G5: serve chi decide (--by)');
  if (resuming) log('Riprendo una pubblicazione lasciata a metà: salto quello che è già fatto.');

  const save = () => M.writeJson(p.result, result);
  const {zernio, buffer} = services;
  // One upload to Zernio serves both: Instagram uses the URL, Buffer copies the file from it.
  const fresh = result.media && now.getTime() - new Date(result.media.at).getTime() < MEDIA_MAX_AGE && result.media.video === spec.video;
  if (!fresh) {
    log(`Carico il video (${basename(spec.video)})…`);
    result.media = {at: now.toISOString(), video: spec.video, videoUrl: await zernio.upload(abs(root, spec.video))};
    if (spec.cover) result.media.coverUrl = await zernio.upload(abs(root, spec.cover));
    save();
  }
  if (spec.instagram && !result.platforms.instagram?.id) {
    const entry = result.platforms.instagram ??= {via: 'zernio', key: randomUUID()};
    save();                                                  // the key is on disk before the call: a retry reuses it
    const post = await zernio.createPost(M.zernioBody(spec, {accountId: targets.instagram.accountId, videoUrl: result.media.videoUrl,
      coverUrl: result.media.coverUrl}), entry.key);
    Object.assign(entry, {id: post.id, status: post.status, scheduledFor: c.when.toISOString(), account: targets.instagram.name});
    save();
    log(`✓ Instagram programmato (Zernio ${post.id})`);
  }
  if (spec.youtube && !result.platforms.youtube?.id) {
    const entry = result.platforms.youtube ??= {via: 'buffer'};
    if (!entry.assetId) {
      log('Passo il video a Buffer…');
      entry.assetId = await buffer.uploadFromUrl(result.media.videoUrl, basename(spec.video), targets.youtube.organizationId);
      save();
    }
    const post = await buffer.createPost(M.bufferInput(spec, {channelId: targets.youtube.channelId, assetId: entry.assetId}));
    Object.assign(entry, {id: post.id, status: post.status, scheduledFor: c.when.toISOString(), account: targets.youtube.name});
    save();
    log(`✓ YouTube programmato (Buffer ${post.id})`);
  }
  transition(root, slug, 'scheduled', {by, note: `programmato per ${c.when.toISOString()} su ${c.targets.join(' e ')}`});
  log(`Fatto: ${slug} è "scheduled". Le statistiche arrivano con npm run statistiche.`);
  return {sent: true, result};
}

/** Read status and metrics of one platform's post. */
async function readPost(services, platform, entry, log) {
  if (entry.via === 'zernio') {
    const s = await services.zernio.getPost(entry.id);
    const sent = s.status === 'published';
    return {...s, sent, failed: ['failed', 'partial', 'cancelled'].includes(s.status),
      metrics: sent ? M.fromZernio(await services.zernio.analytics(entry.id).catch(e => { log(`⚠ statistiche Instagram non lette: ${e.message}`); return {}; }) ?? {}) : null};
  }
  const s = await services.buffer.getPost(entry.id);
  return {...s, sent: s.status === 'sent', failed: s.status === 'error', metrics: s.status === 'sent' ? M.fromBuffer(s.metrics) : null};
}

/**
 * Follow one scheduled or published project: mark it published when every post is out, take the 24h / 3g / 7g
 * snapshots, complete it after the last one. Returns a short line for the summary.
 */
export async function follow({root, slug, services, now = new Date(), log = console.log}) {
  let project = readProject(root, slug);
  const p = M.paths(root, slug), result = M.readJson(p.result, null);
  if (!result?.platforms || !Object.keys(result.platforms).length) return `${slug}: nessun post registrato`;
  const analytics = M.readJson(p.analytics, {snapshots: []});
  const states = {};
  for (const [platform, entry] of Object.entries(result.platforms)) {
    if (!entry.id) continue;
    states[platform] = await readPost(services, platform, entry, log);
    const s = states[platform];
    if (s.failed) log(`✗ ${slug} ${platform}: pubblicazione non riuscita${s.error ? ` (${s.error})` : ''}. Controlla su ${entry.via}.`);
    if (s.sent && !entry.publishedAt) { entry.publishedAt = s.publishedAt ?? now.toISOString(); entry.url = s.url; }
  }
  M.writeJson(p.result, result);
  const all = Object.values(result.platforms).filter(e => e.id);
  const allSent = all.length && all.every(e => e.publishedAt);
  if (project.state === 'scheduled' && allSent) {
    transition(root, slug, 'published', {note: all.map(e => e.url).filter(Boolean).join(' ')});
    project = transition(root, slug, 'analytics_pending', {note: 'in attesa delle statistiche'});
    log(`✓ ${slug} pubblicato: ${all.map(e => e.url).filter(Boolean).join(' · ')}`);
  }
  if (project.state !== 'analytics_pending') return `${slug}: ${project.state}${allSent ? '' : ', in attesa di uscire'}`;
  const first = all.map(e => e.publishedAt).sort()[0];
  const due = M.dueSnapshot(first, analytics.snapshots.map(s => s.label), now);
  if (!due) return `${slug}: pubblicato, prossima rilevazione più avanti`;
  const snap = {label: due.label, at: now.toISOString(), platforms: {}};
  for (const [platform, s] of Object.entries(states)) snap.platforms[platform] = s.metrics;
  analytics.snapshots.push(snap);
  M.writeJson(p.analytics, analytics);
  const line = Object.entries(snap.platforms).map(([pl, m]) => `${pl} ${m?.views ?? '–'} viste, ${m?.likes ?? '–'} like, ${m?.comments ?? '–'} commenti`).join(' · ');
  log(`✓ ${slug} rilevazione ${due.label}: ${line}`);
  if (due.label === M.SNAPSHOTS.at(-1).label) { transition(root, slug, 'completed', {note: 'statistiche a 7 giorni raccolte'}); log(`✓ ${slug} completato`); }
  return `${slug}: rilevazione ${due.label}`;
}

/** Every snapshot of every project, flat, for the CSV. */
export function rows(root, slugs) {
  const out = [];
  for (const slug of slugs) {
    const p = M.paths(root, slug), result = M.readJson(p.result, null), a = M.readJson(p.analytics, null);
    if (!result || !a) continue;
    const title = (() => { try { return readProject(root, slug).title; } catch { return ''; } })();
    for (const s of a.snapshots) for (const [platform, m] of Object.entries(s.platforms)) {
      const e = result.platforms[platform] ?? {};
      out.push({progetto: slug, titolo: title, piattaforma: platform, pubblicato: e.publishedAt?.slice(0, 16) ?? '', rilevazione: s.label,
        rilevato_il: s.at.slice(0, 16), ...(m ?? {}), link: e.url ?? ''});
    }
  }
  return out;
}
