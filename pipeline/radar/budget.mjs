// Content Radar budgets: vidIQ credits and Apify dollars per month, in projects/content-factory/_radar/budget.json.
// Limits come from settings (radar.vidiqMonthlyCredits, radar.apifyMonthlyUsd); every spend is logged before it is
// made, and a run that would exceed the month is refused until Antonio raises the limit.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {radarDir} from './store.mjs';
import {settings} from '../settings.mjs';

const file = root => join(radarDir(root), 'budget.json');
const month = () => new Date().toISOString().slice(0, 7);

// Apify TikTok Scraper prices on the FREE tier, read from the Actor's pricing on 2026-12-03 (fetch-actor-details).
export const APIFY_TIKTOK = {actor: 'clockworks/tiktok-scraper', checked: '2026-12-03', tier: 'FREE', perResult: 0.0037, perStart: 0.001,
  paidAddOns: ['oldestPostDateUnified', 'newestPostDate', 'mostDiggs', 'leastDiggs', 'videoSearchSorting', 'videoSearchDateFilter',
    'shouldDownloadVideos', 'maxFollowersPerProfile', 'maxFollowingPerProfile', 'commentsPerPost', 'downloadSubtitlesOptions', 'aiVideoDescription', 'aiVideoSummary', 'proxyCountryCode']};

export function limits(root) {
  const r = settings().radar ?? {};
  return {vidiqCredits: r.vidiqMonthlyCredits ?? 150, apifyUsd: r.apifyMonthlyUsd ?? 5};
}
export function read(root) {
  let d; try { d = JSON.parse(readFileSync(file(root), 'utf8')); } catch { d = {}; }
  d.months ??= {}; d.months[month()] ??= {vidiq: [], apify: []};
  return d;
}
const write = (root, d) => { mkdirSync(radarDir(root), {recursive: true}); writeFileSync(file(root), JSON.stringify(d, null, 1) + '\n', 'utf8'); };

export function status(root) {
  const d = read(root), m = d.months[month()], lim = limits(root);
  const vidiq = m.vidiq.reduce((s, x) => s + x.credits, 0), apify = m.apify.reduce((s, x) => s + (x.actual_usd ?? x.estimate_usd), 0);
  return {month: month(), vidiq: {used: vidiq, limit: lim.vidiqCredits, left: lim.vidiqCredits - vidiq},
    apify: {used_usd: +apify.toFixed(4), limit_usd: lim.apifyUsd, left_usd: +(lim.apifyUsd - apify).toFixed(4)}};
}

/** Log vidIQ credits spent (after the call, from the tool's stated cost). Refuses if the month would go over. */
export function logVidiq(root, credits, tool, note = '') {
  if (!Number.isFinite(credits) || credits <= 0) throw Error(`Crediti vidIQ non validi: ${credits} (serve un numero maggiore di zero)`);
  if (!tool) throw Error('Serve il nome dello strumento vidIQ usato');
  const s = status(root);
  if (credits > s.vidiq.left) throw Error(`Budget vidIQ del mese superato: restano ${s.vidiq.left} crediti, servono ${credits}`);
  const d = read(root); d.months[month()].vidiq.push({at: new Date().toISOString(), credits, tool, note}); write(root, d);
  return status(root);
}

/** Estimate an Apify TikTok run without starting it. Paid add-ons are refused, not priced. */
export function planTikTok(root, {profiles = [], hashtags = [], searchQueries = [], postURLs = [], resultsPerPage = 20}) {
  const n = Math.max(1, Math.min(200, Number(resultsPerPage) || 20));
  const groups = profiles.length + hashtags.length + searchQueries.length;
  const results = postURLs.length + groups * n;
  if (!results) throw Error('Dai almeno un profilo, hashtag, ricerca o link');
  const input = {resultsPerPage: n, profileScrapeSections: ['videos'], profileSorting: 'latest', excludePinnedPosts: true,
    shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadSlideshowImages: false, shouldDownloadAvatars: false,
    shouldDownloadMusicCovers: false, commentsPerPost: 0, maxFollowersPerProfile: 0, maxFollowingPerProfile: 0,
    downloadSubtitlesOptions: 'NEVER_DOWNLOAD_SUBTITLES'};
  if (profiles.length) input.profiles = profiles;
  if (hashtags.length) input.hashtags = hashtags;
  if (searchQueries.length) input.searchQueries = searchQueries;
  if (postURLs.length) input.postURLs = postURLs;
  const estimate = +(results * APIFY_TIKTOK.perResult + APIFY_TIKTOK.perStart).toFixed(4), s = status(root);
  return {actor: APIFY_TIKTOK.actor, input, max_results: results, estimate_usd: estimate,
    prices: `${APIFY_TIKTOK.perResult} $ a risultato + ${APIFY_TIKTOK.perStart} $ ad avvio (livello ${APIFY_TIKTOK.tier}, verificato il ${APIFY_TIKTOK.checked})`,
    budget: s.apify, fits: estimate <= s.apify.left_usd,
    note: 'Nessun filtro a pagamento. Stima massima: TikTok può restituire meno risultati. Da eseguire solo dopo l\'ok di Antonio.'};
}

/** Record an approved Apify run (estimate before, actual after if known). */
export function logApify(root, {estimate_usd, actual_usd = null, run_id = null, approved_by}) {
  if (!approved_by) throw Error('Serve chi ha autorizzato la spesa');
  if (!Number.isFinite(estimate_usd) || estimate_usd < 0) throw Error(`Stima Apify non valida: ${estimate_usd}`);
  if (actual_usd != null && (!Number.isFinite(actual_usd) || actual_usd < 0)) throw Error(`Costo Apify non valido: ${actual_usd}`);
  const s = status(root);
  if (estimate_usd > s.apify.left_usd) throw Error(`Budget Apify del mese superato: restano ${s.apify.left_usd} $`);
  const d = read(root); d.months[month()].apify.push({at: new Date().toISOString(), estimate_usd, actual_usd, run_id, approved_by}); write(root, d);
  return status(root);
}
