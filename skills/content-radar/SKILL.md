---
name: content-radar
description: Find and rank topic candidates for the channel with the Content Radar (npm run radar, dashboard page /dashboard/factory.html). Use when the user asks for video ideas, trending AI tools, what competitors post that works, or to fill the Radar. Collects only real metrics (null when missing), scores six criteria with reasons, never selects a topic on its own, and asks before any paid run.
---

# Content Radar

The Radar turns links and source results into **candidates**, scores them on six criteria and lets the user discard,
edit, save or select them. Selecting creates a Content Factory project (`projects/content-factory/<slug>/`, state
`research_pending`). Everything lives in `projects/content-factory/` (git-ignored).

Code: `pipeline/radar.mjs` (commands), `pipeline/radar/store.mjs` (archive), `pipeline/radar/score.mjs` (scoring),
`pipeline/radar/sources.mjs` + `youtube.mjs` (sources), `pipeline/radar/budget.mjs` (budgets, Apify estimate),
`pipeline/factory-states.js` (states and gates). Dashboard: `/dashboard/factory.html`.

## Rules

1. **Never invent a metric.** A value a source did not return stays `null`. Every metric keeps `kind`
   (`misurato` from a platform or API, `stimato` computed from measured values, `qualitativo` a judgement),
   `source` and `collected_at`.
2. **Never select a candidate yourself.** `select` needs the user's decision (`--by antonio`).
3. **No spend without an estimate and an explicit ok.** vidIQ calls cost credits (stated by each tool); Apify runs cost
   dollars. Free reads (vidiq_balance, fetch-actor-details) are fine.
4. Only public data about content and creators; recurring questions from comments are written as questions, never with
   the names of who asked.
5. YouTube statistics are kept at most 30 days (`npm run radar -- expire`); YouTube is shown as the source.

## Sources, cheapest first

| Source | How | Cost |
|---|---|---|
| Links from the user or found on the web | `npm run radar -- add <url>` | free |
| YouTube Data API | `npm run radar -- enrich` (videos.list + channels.list only, never search.list) | free quota; needs `YOUTUBE_API_KEY` in `.env.local` (ask the user before it is enabled) |
| vidIQ (connector) | `vidiq_instagram_tiktok_outlier_search` (5 credits), `vidiq_youtube_search` (5), `vidiq_channel_stats` (5) | monthly credits: check `vidiq_balance` and `npm run radar -- budget` first; log after: `npm run radar -- vidiq-log <credits> <tool>` |
| Apify TikTok Scraper | `npm run radar -- apify-plan …` → show the estimate → after the user's ok run `clockworks/tiktok-scraper` with **exactly** that input, `logApify` the run, `import --from apify-tiktok` | pay per result (free tier credit); no paid add-ons |
| Instagram via Apify | only when it adds something the other sources lack | as above |

Reddit: not used until a reliable source is found.

## vidIQ results → import

The connector's fields differ by tool; write each result as one row of this shape (values exactly as the tool returned
them, missing ones omitted) and import with `--from vidiq`:

```json
[{"url": "https://www.tiktok.com/@creator/video/123", "tool": "instagram_tiktok_outlier_search", "title": "…",
  "views": 120000, "likes": 9000, "comments": 400, "shares": 300, "followers": 15000, "outlier_score": 8.1,
  "handle": "creator", "published_at": "2026-11-28T10:00:00Z"}]
```

## Judgements (qualitative criteria)

`npm run radar -- judge <id> tutorial|italia|monetizzazione <0-100> "<reason>" --by agente` — always with a reason
the user can check (e.g. «lo strumento ha una prova gratuita e un'interfaccia in italiano»). `crescita_override` only
when the date-based measure is misleading, with the reason. The agent's judgements are provisional: they stay
`qualitativo`, signed `agente` with the date, and the user can change them on the Radar page.

`npm run radar -- difficulty <id> "<bassa|media|alta: why>" --by agente` — technical difficulty for the viewer,
descriptive only: shown on the card, never part of the score.

`npm run radar -- target <id> fuori|dentro "<reason>"` — outside Nora's audience (AI tools for non-technical people).
Flagged candidates stay visible under the «fuori target» filter; nothing is deleted automatically.

## Weights (SPECIFICA TECNICA §3.1)

Performance rispetto al canale 25 · Crescita e attualità 20 · Interesse nei commenti 20 · Tutorial pratico 15 ·
Pubblico italiano 10 · Monetizzazione 10. The total uses only criteria with data and shows the coverage.

Performance against the creator's median (vidIQ outlier, or views ÷ channel median): 40 + 20 × log10(ratio), 0-100,
so 1× = 40, 10× = 60, 100× = 80, 1.000× and over = 100. Null, zero or invalid values give no points, never an error.
The fallback without a median (views ÷ followers) keeps its own scale: 0,1 = 40, 1 = 70, 10 = 100.
