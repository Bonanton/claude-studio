// Publication of a Content Factory project (SPECIFICA TECNICA §13, states ready_to_publish -> completed).
// Pure rules, no network: what publish.json must hold, which posts it makes, when statistics are due.
//
// projects/content-factory/<slug>/publish/publish.json (written by the agent, approved by Antonio):
//   {"video": "projects/<video>/out/final.mp4",           // vertical, 3 min at most (a Short on YouTube)
//    "cover": "projects/<video>/out/cover.jpg",          // optional: Instagram and YouTube cover
//    "when": "2026-12-12T18:30",                          // local time in Europe/Rome (or with an offset)
//    "instagram": {"caption": "…"},                       // via Zernio; leave the key out to skip Instagram
//    "youtube": {"title": "…", "description": "…", "category": "28"}}  // via Buffer; leave it out to skip YouTube
// What happened is kept next to it in publish/result.json and publish/analytics.json.
import {existsSync, readFileSync, renameSync, writeFileSync, mkdirSync} from 'node:fs';
import {isAbsolute, join} from 'node:path';
import {factoryDir} from '../factory-states.js';

export const TZ = 'Europe/Rome';
export const PLATFORMS = ['instagram', 'youtube'];
export const VIA = {instagram: 'zernio', youtube: 'buffer'};
// Snapshots of the statistics, in hours after the post went out. The last one completes the project.
export const SNAPSHOTS = [{label: '24h', hours: 24}, {label: '3g', hours: 72}, {label: '7g', hours: 168}];
export const METRICS = ['views', 'likes', 'comments', 'shares', 'saves', 'reach', 'impressions'];

export const paths = (root, slug) => {
  const dir = join(factoryDir(root), slug, 'publish');
  return {dir, spec: join(dir, 'publish.json'), result: join(dir, 'result.json'), analytics: join(dir, 'analytics.json'),
    csv: join(factoryDir(root), 'statistiche.csv')};
};
export const readJson = (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
export function writeJson(file, data) {
  mkdirSync(join(file, '..'), {recursive: true});
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 1) + '\n', 'utf8');
  renameSync(tmp, file);
}

/** Offset of a time zone at an instant, in minutes (e.g. 60 for Rome in winter). */
function offsetMinutes(date, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'}).formatToParts(date).map(p => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** "2026-12-12T18:30" in Rome (or any ISO time with Z / an offset) -> Date. null when it is not a real time. */
export function parseWhen(when, tz = TZ) {
  if (typeof when !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/.exec(when.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '0', zone] = m;
  const naive = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  const check = new Date(naive);
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d || +h > 23 || +mi > 59) return null;
  if (zone) return new Date(zone === 'Z' ? naive : naive - (zone[0] === '-' ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(4)) * 60000);
  let t = naive - offsetMinutes(new Date(naive), tz) * 60000;      // two passes settle the daylight-saving edge
  t = naive - offsetMinutes(new Date(t), tz) * 60000;
  return new Date(t);
}

const resolveFile = (root, p) => (isAbsolute(p) ? p : join(root, p));

/** The rules for publish.json. Errors block publication; warnings are shown. */
export function check(spec, {root = '.', now = new Date(), exists = existsSync} = {}) {
  const errors = [], warnings = [];
  if (!spec || typeof spec !== 'object') return {ok: false, errors: ['publish.json mancante o non valido'], warnings, targets: []};
  const targets = PLATFORMS.filter(p => spec[p]);
  if (!targets.length) errors.push('Nessuna piattaforma: aggiungi "instagram" e/o "youtube"');
  if (!spec.video) errors.push('Manca "video" (il file finale, es. projects/<video>/out/final.mp4)');
  else if (!/\.(mp4|mov)$/i.test(spec.video)) errors.push('"video" deve essere un .mp4 o .mov');
  else if (!exists(resolveFile(root, spec.video))) errors.push(`Il video non esiste: ${spec.video}`);
  if (spec.cover && !/\.(jpe?g|png)$/i.test(spec.cover)) errors.push('"cover" deve essere .jpg o .png');
  else if (spec.cover && !exists(resolveFile(root, spec.cover))) errors.push(`La copertina non esiste: ${spec.cover}`);
  const when = parseWhen(spec.when);
  if (!when) errors.push('"when" deve essere un orario come 2026-12-12T18:30 (ora di Roma)');
  else if (when.getTime() < now.getTime() + 10 * 60000) errors.push('"when" deve essere almeno 10 minuti nel futuro');
  else if (when.getTime() > now.getTime() + 60 * 86400000) warnings.push('"when" è a più di 60 giorni: sicuro?');
  if (spec.instagram) {
    const c = spec.instagram.caption ?? '';
    if (!c.trim()) errors.push('Instagram: manca "caption"');
    if (c.length > 2200) errors.push(`Instagram: didascalia di ${c.length} caratteri (massimo 2200)`);
    if ((c.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 5) warnings.push('Instagram: più di 5 hashtag');
  }
  if (spec.youtube) {
    const {title = '', description = ''} = spec.youtube;
    if (!title.trim()) errors.push('YouTube: manca "title"');
    if (title.length > 100) errors.push(`YouTube: titolo di ${title.length} caratteri (massimo 100)`);
    if (/[<>]/.test(title + description)) errors.push('YouTube: "<" e ">" non sono ammessi in titolo e descrizione');
    if (description.length > 5000) errors.push('YouTube: descrizione oltre 5000 caratteri');
    if (!/#shorts/i.test(title + description)) warnings.push('YouTube: nessun #Shorts (non serve, ma aiuta la ricerca)');
  }
  for (const text of [spec.instagram?.caption, spec.youtube?.title, spec.youtube?.description].filter(Boolean)) {
    const w = text.match(/\b(rivoluzionari[oa]|incredibil[ei])\b/i);
    if (w) warnings.push(`Parola da evitare per il tono del canale: "${w[0]}"`);
  }
  return {ok: !errors.length, errors, warnings, targets, when};
}

/** Zernio v1 body for the Instagram Reel. */
export function zernioBody(spec, {accountId, videoUrl, coverUrl}) {
  return {content: spec.instagram.caption, scheduledFor: parseWhen(spec.when).toISOString(), timezone: TZ,
    mediaItems: [{type: 'video', url: videoUrl, ...(coverUrl ? {thumbnail: coverUrl} : {})}],
    platforms: [{platform: 'instagram', accountId, platformSpecificData: {shareToFeed: true}}]};
}

/** Buffer createPost input for the YouTube Short. */
export function bufferInput(spec, {channelId, assetId}) {
  const y = spec.youtube;
  return {channelId, text: y.description ?? '', schedulingType: 'automatic', mode: 'customScheduled',
    dueAt: parseWhen(spec.when).toISOString(), assets: [{video: {id: assetId}}],
    metadata: {youtube: {type: 'short', title: y.title, categoryId: String(y.category ?? '28'), privacy: 'public',
      madeForKids: false, notifySubscribers: true}}};
}

/** Which snapshot is due now for a post that went out at `sentAt`, given the ones already taken. null = none. */
export function dueSnapshot(sentAt, taken, now = new Date()) {
  const hours = (now.getTime() - new Date(sentAt).getTime()) / 3600000;
  const due = SNAPSHOTS.filter(s => hours >= s.hours && !taken.includes(s.label));
  return due.length ? due[due.length - 1] : null;          // late runs jump to the latest one due
}

/** Zernio analytics -> common metrics (null when the platform does not give one). */
export function fromZernio(a = {}) {
  return Object.fromEntries(METRICS.map(k => [k, Number.isFinite(a[k]) ? a[k] : null]));
}
/** Buffer metrics [{type, value}] -> common metrics. Buffer says "reactions" where others say likes. */
export function fromBuffer(list = []) {
  const by = Object.fromEntries((list ?? []).map(m => [m.type, Number(m.value)]));
  const pick = (...keys) => { for (const k of keys) if (Number.isFinite(by[k])) return by[k]; return null; };
  return {views: pick('views'), likes: pick('likes', 'reactions'), comments: pick('comments'), shares: pick('shares', 'reposts'),
    saves: pick('saves'), reach: pick('reach'), impressions: pick('impressions')};
}

/** One CSV of every project's snapshots, for a spreadsheet. */
export function csv(rows) {
  const head = ['progetto', 'titolo', 'piattaforma', 'pubblicato', 'rilevazione', 'rilevato_il', ...METRICS, 'link'];
  const cell = v => (v == null ? '' : /[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [head, ...rows.map(r => head.map(h => r[h]))].map(r => r.map(cell).join(',')).join('\n') + '\n';
}
