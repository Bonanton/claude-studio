// YouTube Data API v3, read-only and cheap: videos.list and channels.list only (1 quota unit each, up to 50 ids a call).
// Never search.list (100 searches a day in its own bucket): topics come from links, vidIQ or Antonio.
// Key: YOUTUBE_API_KEY in the environment or .env.local; never printed. Policy: statistics may be kept at most 30 days
// (radar refresh/expire handle it) and YouTube is shown as the source.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {metric} from './store.mjs';

const API = 'https://www.googleapis.com/youtube/v3';
export const MAX_AGE_DAYS = 30;

export function apiKey(root) {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY.trim();
  try {
    for (const line of readFileSync(join(root, '.env.local'), 'utf8').split(/\r?\n/)) {
      const [k, ...v] = line.split('=');
      if (k.trim() === 'YOUTUBE_API_KEY' && v.join('=').trim()) return v.join('=').trim().replace(/^["']|["']$/g, '');
    }
  } catch {}
  return null;
}

async function get(path, params, key) {
  const url = `${API}/${path}?${new URLSearchParams({...params, key})}`;
  const r = await fetch(url);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(`YouTube ${path}: ${r.status} ${body.error?.message ?? ''}`.trim());
  return body;
}

/** ISO 8601 duration (PT1M5S) -> seconds. */
export const seconds = iso => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ''); return m ? ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) : null; };

/** Fill YouTube candidates (by video id) with measured metrics. Returns {filled, units}. Without a key: nothing, a clear reason. */
export async function enrich(root, items) {
  const key = apiKey(root);
  if (!key) return {filled: [], units: 0, skipped: 'YOUTUBE_API_KEY non presente: YouTube Data API non ancora attivata (resta null).'};
  const now = new Date().toISOString(), src = 'YouTube Data API', filled = [];
  let units = 0;
  for (let i = 0; i < items.length; i += 50) {
    const batch = items.slice(i, i + 50);
    const vids = await get('videos', {part: 'snippet,statistics,contentDetails', id: batch.map(b => b.videoId).join(','), maxResults: 50}, key); units += 1;
    const channels = [...new Set(vids.items.map(v => v.snippet.channelId))];
    const ch = channels.length ? await get('channels', {part: 'statistics,snippet', id: channels.join(',')}, key) : {items: []}; if (channels.length) units += 1;
    const subs = Object.fromEntries(ch.items.map(c => [c.id, {n: c.statistics.hiddenSubscriberCount ? null : Number(c.statistics.subscriberCount), title: c.snippet.title, handle: c.snippet.customUrl ?? null}]));
    for (const v of vids.items) {
      const c = batch.find(b => b.videoId === v.id)?.candidate;
      if (!c) continue;
      const n = x => (x === undefined ? null : Number(x)), s = subs[v.snippet.channelId] ?? {};
      Object.assign(c.metrics, {views: metric(n(v.statistics.viewCount), 'misurato', src, now), likes: metric(n(v.statistics.likeCount), 'misurato', src, now),
        comments: metric(n(v.statistics.commentCount), 'misurato', src, now), duration_s: metric(seconds(v.contentDetails.duration), 'misurato', src, now),
        followers: metric(s.n ?? null, 'misurato', src, now)});
      c.title = c.title || v.snippet.title;
      c.published_at = v.snippet.publishedAt;
      c.creator = {handle: s.handle, name: s.title ?? v.snippet.channelTitle, url: `https://www.youtube.com/channel/${v.snippet.channelId}`};
      filled.push(c);
    }
  }
  return {filled, units};
}
