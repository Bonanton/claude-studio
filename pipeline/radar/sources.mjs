// Content Radar sources: recognise a link, and turn what each source returns into a candidate.
// Sources stay separate from scoring (score.mjs) and from the archive (store.mjs). Only official data or data read by
// the agent through its connectors comes in; a value a source does not give stays null.
import {blank, metric} from './store.mjs';

/** Platform and content id from a URL, or throws. */
export function parseUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { throw Error(`Link non valido: ${raw}`); }
  if (!/^https?:$/.test(u.protocol)) throw Error('Solo link http(s)');
  const host = u.hostname.replace(/^www\.|^m\./, '').toLowerCase();
  const on = domain => host === domain || host.endsWith('.' + domain);   // «evilyoutube.com» is not YouTube
  if (host === 'youtu.be') return {platform: 'youtube', id: u.pathname.slice(1).split('/')[0], url: u.href};
  if (on('youtube.com')) {
    const id = u.searchParams.get('v') || (u.pathname.match(/^\/(shorts|live|embed)\/([\w-]{6,})/) ?? [])[2];
    if (!id) throw Error('Link YouTube senza id del video');
    return {platform: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}`};
  }
  if (on('tiktok.com')) {
    const m = u.pathname.match(/^\/@([\w.-]+)\/video\/(\d+)/);
    return {platform: 'tiktok', id: m?.[2] ?? null, handle: m?.[1] ?? null, url: m ? `https://www.tiktok.com/@${m[1]}/video/${m[2]}` : u.href};
  }
  if (on('instagram.com')) {
    const m = u.pathname.match(/^\/(?:[\w.]+\/)?(reel|reels|p)\/([\w-]+)/);
    return {platform: 'instagram', id: m?.[2] ?? null, url: m ? `https://www.instagram.com/reel/${m[2]}/` : u.href};
  }
  return {platform: 'web', id: null, url: u.href};
}

/**
 * Title and author of a YouTube video from YouTube's public oEmbed endpoint: free, no key, no quota. It gives NO numbers
 * (views, likes, date): those need the YouTube Data API key. Returns null when it does not answer (private video, offline).
 * Only ever called for a URL parseUrl recognised as YouTube, and only to youtube.com.
 */
export async function youtubeOembed(url, fetcher = fetch) {
  try {
    const r = await fetcher(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, {signal: AbortSignal.timeout(5000), redirect: 'error'});
    if (!r.ok) return null;
    const j = await r.json();
    return {title: String(j.title ?? '').slice(0, 200) || null, author: String(j.author_name ?? '').slice(0, 120) || null,
      author_url: /^https:\/\/(www\.)?youtube\.com\//.test(j.author_url ?? '') ? j.author_url : null};
  } catch { return null; }
}

/** A candidate from a link added by hand: the platform is known, the numbers are not (null until a source fills them). */
export function manual(url, {title = '', notes = ''} = {}) {
  const p = parseUrl(url), c = blank(p.url, {platform: p.platform, title, via: 'manuale'});
  if (p.handle) c.creator.handle = p.handle;
  if (notes) c.editorial.notes = notes;
  return c;
}

/** One row of the Apify TikTok Scraper dataset (clockworks/tiktok-scraper) -> candidate. Field names from its output. */
export function fromApifyTikTok(item, collected_at = new Date().toISOString()) {
  const url = item.webVideoUrl || (item.authorMeta?.name && item.id ? `https://www.tiktok.com/@${item.authorMeta.name}/video/${item.id}` : null);
  if (!url) throw Error('Riga Apify senza link al video');
  const c = blank(url, {platform: 'tiktok', title: (item.text || '').slice(0, 140), via: 'apify:clockworks/tiktok-scraper'});
  const src = 'Apify TikTok Scraper', m = (v, kind = 'misurato') => metric(typeof v === 'number' ? v : null, kind, src, collected_at);
  Object.assign(c.metrics, {views: m(item.playCount), likes: m(item.diggCount), comments: m(item.commentCount),
    shares: m(item.shareCount), saves: m(item.collectCount), duration_s: m(item.videoMeta?.duration), followers: m(item.authorMeta?.fans)});
  c.creator = {handle: item.authorMeta?.name ?? null, name: item.authorMeta?.nickName ?? null, url: item.authorMeta?.profileUrl ?? null};
  c.published_at = item.createTimeISO ?? null;
  c.sources[0].collected_at = collected_at;
  return c;
}

/** A vidIQ result normalised by the agent (the connector's own fields vary by tool), see skills/content-radar. */
export function fromVidiq(row, collected_at = new Date().toISOString()) {
  if (!row?.url) throw Error('Risultato vidIQ senza url');
  const p = parseUrl(row.url), c = blank(p.url, {platform: p.platform, title: (row.title || row.caption || '').slice(0, 140), via: `vidiq:${row.tool || 'outlier'}`});
  const src = `vidIQ ${row.tool || 'outlier'}${row.rounded ? ' (valori arrotondati come mostrati da vidIQ, es. 236.1K)' : ''}`;
  const m = v => metric(typeof v === 'number' ? v : null, 'misurato', src, collected_at);
  Object.assign(c.metrics, {views: m(row.views), likes: m(row.likes), comments: m(row.comments), shares: m(row.shares),
    duration_s: m(row.duration_s), followers: m(row.followers), outlier_score: m(row.outlier_score), channel_median_views: m(row.median_views)});
  c.creator = {handle: row.handle ?? p.handle ?? null, name: row.creator ?? null, url: null};
  c.published_at = row.published_at ?? null;
  c.sources[0].collected_at = collected_at;
  return c;
}
