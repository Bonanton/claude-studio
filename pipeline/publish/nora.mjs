// Publication of a Nora Studio episode: the dashboard's "Pubblica" panel (gate G5), through Zernio and Buffer.
// Pure rules (check, routes, bodies) plus one run that schedules the posts and the comment automations.
//
// <episode>/pubblica/pubblica.json, written by Nora Studio:
//   {"video": "<absolute path>.mp4", "cover": "<absolute path>.jpg",     // cover optional
//    "durata": 50.8,                                                     // seconds, optional (Facebook Reels: 3–90 s)
//    "when": "2026-12-13T15:00",                                         // local time in Europe/Rome
//    "titolo": "Freebuff, l'agente gratuito…",                           // names the automations
//    "instagram": {"caption": "…"}, "facebook": {"caption": "…"}, "tiktok": {"caption": "…"},
//    "youtube": {"title": "…", "description": "…", "category": "28"},   // leave a key out to skip that network
//    "parola": "FREEBUFF", "guida": "https://nora-link.vercel.app/freebuff",   // optional: the comment keyword
//    "dm": {"message": "…", "variations": ["…"]}}                       // optional: default texts below
// What happened goes to pubblica/esito.json next to it; a run that stops halfway can be run again and skips what is done.
// Each network goes through Zernio when Zernio has that account connected, else through Buffer (YouTube: always Buffer).
import {randomUUID} from 'node:crypto';
import {existsSync, writeFileSync, unlinkSync, statSync} from 'node:fs';
import {basename, dirname, join} from 'node:path';
import {TZ, parseWhen, readJson, writeJson} from './model.mjs';

export const SOCIAL = ['instagram', 'facebook', 'tiktok', 'youtube'];
export const NAMES = {instagram: 'Instagram Reel', facebook: 'Facebook Reel', tiktok: 'TikTok', youtube: 'YouTube Short'};
const ON_ZERNIO = ['instagram', 'facebook', 'tiktok'];
const ON_BUFFER = ['tiktok', 'youtube'];
const MEDIA_MAX_AGE = 6 * 86400000;          // Zernio keeps an unused upload for 7 days
const LOCK_MAX_AGE = 20 * 60000;
const HYPE = /\b(rivoluzionari[oa]|incredibil[ei])\b/i;

const text = (spec, s) => (s === 'youtube' ? spec.youtube?.description : spec[s]?.caption) ?? '';

/** The rules for pubblica.json. Errors block publication; warnings are shown. */
export function check(spec, {now = new Date(), exists = existsSync} = {}) {
  const errors = [], warnings = [];
  if (!spec || typeof spec !== 'object') return {ok: false, errors: ['pubblica.json mancante o non valido'], warnings, social: []};
  const social = SOCIAL.filter(s => spec[s]);
  if (!social.length) errors.push('Nessun social scelto');
  if (!spec.video) errors.push('Manca il video finale');
  else if (!/\.(mp4|mov)$/i.test(spec.video)) errors.push('Il video deve essere un .mp4 o .mov');
  else if (!exists(spec.video)) errors.push(`Il video non esiste: ${basename(spec.video)}`);
  if (spec.cover && !/\.(jpe?g|png)$/i.test(spec.cover)) errors.push('La copertina deve essere .jpg o .png');
  else if (spec.cover && !exists(spec.cover)) errors.push(`La copertina non esiste: ${basename(spec.cover)}`);
  const when = parseWhen(spec.when);
  if (!when) errors.push('Data e ora non valide (es. 2026-12-13T15:00, ora di Roma)');
  else if (when.getTime() < now.getTime() + 10 * 60000) errors.push('Data e ora: almeno 10 minuti da adesso');
  else if (when.getTime() > now.getTime() + 60 * 86400000) warnings.push('La data è a più di 60 giorni: sicuro?');
  for (const s of ['instagram', 'facebook', 'tiktok']) {
    if (!spec[s]) continue;
    const c = spec[s].caption ?? '';
    if (!c.trim()) errors.push(`${NAMES[s]}: manca la didascalia`);
    if (c.length > 2200) errors.push(`${NAMES[s]}: didascalia di ${c.length} caratteri (massimo 2200)`);
  }
  if (spec.instagram && ((spec.instagram.caption ?? '').match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 5) warnings.push('Instagram: più di 5 hashtag');
  if (spec.facebook && Number.isFinite(spec.durata) && (spec.durata < 3 || spec.durata > 90)) errors.push(`Facebook Reel: il video dura ${Math.round(spec.durata)} s (da 3 a 90)`);
  if (spec.youtube) {
    const {title = '', description = ''} = spec.youtube;
    if (!title.trim()) errors.push('YouTube: manca il titolo');
    if (title.length > 100) errors.push(`YouTube: titolo di ${title.length} caratteri (massimo 100)`);
    if (/[<>]/.test(title + description)) errors.push('YouTube: "<" e ">" non sono ammessi in titolo e descrizione');
    if (description.length > 5000) errors.push('YouTube: descrizione oltre 5000 caratteri');
  }
  if (spec.parola) {
    if (!/^[\p{L}\p{N}]{2,24}$/u.test(spec.parola)) errors.push('La parola chiave è una sola parola, senza spazi né simboli');
    if (!/^https:\/\/[^\s]+$/.test(spec.guida ?? '')) errors.push('Con la parola chiave serve il link della guida (https://…)');
    const ask = new RegExp(`\\b${spec.parola}\\b`, 'i');
    for (const s of ['instagram', 'facebook', 'tiktok']) if (spec[s] && !ask.test(spec[s].caption ?? '')) warnings.push(`${NAMES[s]}: la didascalia non nomina ${spec.parola}`);
  }
  for (const s of social) {
    const w = (text(spec, s) + ' ' + (spec.youtube && s === 'youtube' ? spec.youtube.title : '')).match(HYPE);
    if (w) warnings.push(`${NAMES[s]}: parola da evitare per il tono del canale, "${w[0]}"`);
  }
  return {ok: !errors.length, errors, warnings, social, when};
}

/** Which service and account carries each network: Zernio when it has that account, else Buffer. */
export async function routes({zernio, buffer}, social, prefs = {}) {
  const out = {};
  let org = null, channels = null;
  const bufferChannels = async () => {
    if (channels) return channels;
    const orgs = await buffer.organizations();
    org = prefs.bufferOrganization ? orgs.find(o => o.id === prefs.bufferOrganization || o.name === prefs.bufferOrganization) : orgs.length === 1 ? orgs[0] : null;
    if (!org) throw Error(`Buffer: ${orgs.length} organizzazioni, scegline una in settings/user.json → publish.bufferOrganization`);
    channels = (await buffer.channels(org.id)).filter(c => !c.isDisconnected);
    return channels;
  };
  for (const s of social) {
    if (ON_ZERNIO.includes(s)) {
      const list = await zernio.accounts(s);
      const want = prefs[`${s}Account`];
      const pick = want ? list.find(a => a.id === want || a.username === want) : list.length === 1 ? list[0] : null;
      if (pick) { out[s] = {via: 'zernio', accountId: pick.id, name: pick.username}; continue; }
      if (list.length > 1) throw Error(`Zernio ha ${list.length} account ${s}: scegline uno in settings/user.json → publish.${s}Account`);
    }
    if (ON_BUFFER.includes(s)) {
      const list = (await bufferChannels()).filter(c => c.service === s);
      const want = prefs[`${s}Channel`];
      const ch = want ? list.find(c => c.id === want || c.name === want) : list.length === 1 ? list[0] : null;
      if (ch) { out[s] = {via: 'buffer', organizationId: org.id, channelId: ch.id, name: ch.name}; continue; }
      if (list.length > 1) throw Error(`Buffer ha ${list.length} canali ${s}: scegline uno in settings/user.json → publish.${s}Channel`);
    }
    throw Error(`${NAMES[s]}: nessun account collegato né su Zernio né su Buffer`);
  }
  return out;
}

/** Zernio v1 body for one network. */
export function zernioBody(social, spec, {accountId, videoUrl, coverUrl}) {
  const base = {content: spec[social].caption, scheduledFor: parseWhen(spec.when).toISOString(), timezone: TZ,
    mediaItems: [{type: 'video', url: videoUrl, ...(coverUrl ? {thumbnail: coverUrl} : {})}]};
  if (social === 'instagram') return {...base, platforms: [{platform: 'instagram', accountId, platformSpecificData: {shareToFeed: true}}]};
  if (social === 'facebook') return {...base, platforms: [{platform: 'facebook', accountId, platformSpecificData: {contentType: 'reel'}}]};
  if (social === 'tiktok') return {...base, platforms: [{platform: 'tiktok', accountId}], tiktokSettings: {privacy_level: 'PUBLIC_TO_EVERYONE',
    allow_comment: true, allow_duet: true, allow_stitch: true, content_preview_confirmed: true, express_consent_given: true}};
  throw Error(`${social} non passa da Zernio`);
}

/** Buffer createPost input for one network. */
export function bufferInput(social, spec, {channelId, assetId}) {
  const base = {channelId, schedulingType: 'automatic', mode: 'customScheduled', dueAt: parseWhen(spec.when).toISOString(),
    assets: [{video: {id: assetId}}]};
  if (social === 'youtube') {
    const y = spec.youtube;
    return {...base, text: y.description ?? '', metadata: {youtube: {type: 'short', title: y.title, categoryId: String(y.category ?? '28'),
      privacy: 'public', madeForKids: false, notifySubscribers: true}}};
  }
  if (social === 'tiktok') return {...base, text: spec.tiktok.caption};
  throw Error(`${social} non passa da Buffer`);
}

/** The DM texts: the ones in the spec, else the usual ones (signed with the user's name from settings, if any). */
export function dmTexts(spec) {
  const {parola, guida} = spec;
  const firma = spec.firma ? ` ${spec.firma}` : '';          // the user's name from settings (me.name), never hard-coded
  const message = spec.dm?.message?.trim() || `Ecco la guida della puntata ${parola} 👇\n${guida}\nGrazie che mi segui! 💛${firma}`;
  const variations = Array.isArray(spec.dm?.variations) ? spec.dm.variations.filter(v => typeof v === 'string' && v.trim()).slice(0, 5)
    : [`Promesso, eccola! 🔗 Puntata ${parola}: ${guida}\nBuona prova!${firma}`, `Ciao! La guida della puntata ${parola} è qui: ${guida} 💛${firma}`];
  return {message, variations};
}

/** The comment automation for one Zernio post: DM with follow check on Instagram, DM on Facebook, public reply on TikTok. */
export function automationBody(social, spec, {profileId, accountId, postId}) {
  const p = spec.parola.toUpperCase();
  const base = {profileId, accountId, name: `${spec.titolo ?? basename(spec.video)} · ${p}`.slice(0, 120), trigger: 'comment', postId,
    postTitle: (spec.titolo ?? '').slice(0, 120) || undefined, keywords: [p], matchMode: 'word', repeatPolicy: {mode: 'once'}};
  if (social === 'tiktok') return {...base, commentReply: 'Il link è in bio 🔗',
    commentReplyVariations: ['Trovi tutto nel link in bio 🔗', 'Link in bio, sezione puntate 💛']};
  const {message, variations} = dmTexts(spec);
  const common = {...base, typoTolerance: true, dmMessage: message, dmMessageVariations: variations, linkTracking: true,
    publicReplyPolicy: 'after_dm'};
  if (social === 'facebook') return {...common, commentReply: 'Ti ho scritto in privato 📩',
    commentReplyVariations: ['Controlla i messaggi 📩', 'Mandata in privato 💛'], audience: {followerStatus: 'any', whenUnknown: 'send'}};
  return {...common, commentReply: 'Ti ho scritto in DM 📩',
    commentReplyVariations: ['Controlla i DM 📩', 'Mandata! Guarda nei messaggi 💛', 'Fatto, ti ho scritto in privato 📩'],
    audience: {followerStatus: 'follower', whenUnknown: 'verify'},
    followGate: {message: `Ciao! Ti mando subito la guida della puntata ${p} 💛 Mi segui? Poi tocca «Ti seguo» qui sotto.`,
      buttonLabel: 'Ti seguo', profileButtonLabel: 'Vai al profilo',
      notFollowingMessage: 'Mi sa che non mi segui ancora 🙈 Seguimi dal profilo e poi tocca di nuovo «Ti seguo»: ti mando subito la guida!'}};
}

/** The guide page must answer before a DM sends people to it. */
export async function guideOk(url, fetch = globalThis.fetch) {
  try { const r = await fetch(url, {method: 'GET', redirect: 'follow'}); return r.status === 200; } catch { return false; }
}

function takeLock(file, now) {
  if (existsSync(file) && now.getTime() - statSync(file).mtimeMs < LOCK_MAX_AGE) throw Error('Una pubblicazione di questo progetto è già in corso');
  writeFileSync(file, String(process.pid));
}

/**
 * Check (and, with `confirm`, schedule) one episode. Never throws for a single network: its error is recorded and the
 * others go on; run again to retry only what is missing. Returns {ok, sent, complete, plan, errors, warnings, result}.
 */
export async function publish({specFile, services, prefs = {}, confirm = false, by = null, now = new Date(), log = () => {},
  fetch = globalThis.fetch, firma = null}) {
  const spec = readJson(specFile, null), resultFile = join(dirname(specFile), 'esito.json');
  if (spec && firma && !spec.firma) spec.firma = firma;
  const result = readJson(resultFile, {social: {}});
  const c = check(spec, {now});
  const errors = [...c.errors], warnings = [...c.warnings];
  let targets = {};
  if (c.ok) {
    try { targets = await routes(services, c.social, prefs); } catch (e) { errors.push(e.message); }
  }
  if (c.ok && spec.parola && !(await guideOk(spec.guida, fetch))) errors.push(`La pagina della guida non risponde: ${spec.guida}`);
  const when = c.when?.toLocaleString('it-IT', {timeZone: TZ, dateStyle: 'full', timeStyle: 'short'});
  const plan = c.social.filter(s => targets[s]).map(s => ({social: s, nome: NAMES[s], via: targets[s].via, account: targets[s].name, quando: when,
    fatto: Boolean(result.social[s]?.id), id: result.social[s]?.id ?? null,
    automazione: spec.parola && targets[s].via === 'zernio' ? (s === 'tiktok' ? 'risposta «link in bio»' : 'DM con la guida') : null}));
  if (spec?.parola) for (const s of c.social) if (targets[s]?.via === 'buffer' && s !== 'youtube') warnings.push(`${NAMES[s]} passa da Buffer: niente risposta automatica a chi commenta ${spec.parola}`);
  if (!confirm || errors.length) return {ok: !errors.length, sent: false, complete: plan.every(p => p.fatto), plan, errors, warnings, result};
  if (!by) throw Error('La conferma è la decisione G5: serve chi decide');

  const lock = join(dirname(specFile), '.pubblica.lock');
  takeLock(lock, now);
  const save = () => writeJson(resultFile, result);
  const {zernio, buffer} = services;
  try {
    result.confermato = {da: by, il: now.toISOString()};
    const fresh = result.media && now.getTime() - new Date(result.media.at).getTime() < MEDIA_MAX_AGE && result.media.video === spec.video;
    if (!fresh) {
      log(`Carico il video (${basename(spec.video)})…`);
      result.media = {at: now.toISOString(), video: spec.video, videoUrl: await zernio.upload(spec.video)};
      if (spec.cover) result.media.coverUrl = await zernio.upload(spec.cover);
      save();
    }
    let profileId = null;
    for (const s of c.social) {
      const t = targets[s], entry = result.social[s] ??= {via: t.via};
      delete entry.errore;
      try {
        if (!entry.id && t.via === 'zernio') {
          entry.key ??= randomUUID();
          save();                                            // the key is on disk before the call: a retry reuses it
          const post = await zernio.createPost(zernioBody(s, spec, {accountId: t.accountId, videoUrl: result.media.videoUrl,
            coverUrl: result.media.coverUrl}), entry.key);
          Object.assign(entry, {id: post.id, stato: post.status, quando: c.when.toISOString(), account: t.name, accountId: t.accountId});
          save();
          log(`✓ ${NAMES[s]} programmato (Zernio ${post.id})`);
        }
        if (!entry.id && t.via === 'buffer') {
          if (!result.media.bufferAssetId) {
            log('Passo il video a Buffer…');
            result.media.bufferAssetId = await buffer.uploadFromUrl(result.media.videoUrl, basename(spec.video), t.organizationId);
            save();
          }
          const post = await buffer.createPost(bufferInput(s, spec, {channelId: t.channelId, assetId: result.media.bufferAssetId}));
          Object.assign(entry, {id: post.id, stato: post.status, quando: c.when.toISOString(), account: t.name});
          save();
          log(`✓ ${NAMES[s]} programmato (Buffer ${post.id})`);
        }
        if (spec.parola && t.via === 'zernio' && entry.id && !entry.automazioneId) {
          profileId ??= await zernio.profileId();
          const a = await zernio.createAutomation(automationBody(s, spec, {profileId, accountId: t.accountId, postId: entry.id}));
          entry.automazioneId = a.id;
          save();
          log(`✓ ${NAMES[s]}: risposta a ${spec.parola} pronta (${a.id})`);
        }
      } catch (e) {
        entry.errore = e.message;
        save();
        errors.push(`${NAMES[s]}: ${e.message}`);
        log(`✗ ${NAMES[s]}: ${e.message}`);
      }
    }
  } finally {
    try { unlinkSync(lock); } catch {}
  }
  const done = s => result.social[s]?.id && (!spec.parola || targets[s].via !== 'zernio' || result.social[s].automazioneId);
  const complete = c.social.every(done);
  for (const p of plan) { p.fatto = Boolean(result.social[p.social]?.id); p.id = result.social[p.social]?.id ?? null; }
  return {ok: !errors.length, sent: true, complete, plan, errors, warnings, result};
}
