---
name: research-dossier
description: Research and verify the AI tool behind a selected Content Factory project and build its Research Dossier (npm run dossier, dashboard page /dashboard/dossier.html?project=<slug>), up to gate G1. Use when a Radar candidate has been selected (project in research_pending) or the user asks to research, verify or fact-check a tool for a guide or video. Every claim carries a status and its sources; nothing is invented; the G1 decision is always the user's.
---

# Research Dossier

After the user selects a Radar candidate, the project is in `research_pending`. The dossier is the verified research
the guide, article and scripts will be written from later (SPECIFICA TECNICA §4). This phase stops at gate G1:
**it never writes editorial content.**

Code: `pipeline/dossier.mjs` (commands and the research-phase moves), `pipeline/dossier/model.mjs` (files, sections,
import, locks), `check.mjs` (the rules), `render.mjs` (dossier.md), `links.mjs` (link reachability).
Files: `projects/content-factory/<slug>/research/` (git-ignored): `radar.json`, `sources.json`, `dossier.json`,
`dossier.md` (generated), `submission.json`, `approval.json`, `reach.json`.

## Steps

1. `npm run dossier -- init <slug> --tool "<name>"` — freezes the Radar candidate in `radar.json` and turns its open
   questions (agent judgements, difficulty) into claims `da_verificare`.
2. Research with free tools only: web search (standard mode) and reading the pages. Order: the official site, its
   documentation, pricing page and changelog; then independent sources (press, reviews, third-party tutorials).
   Cover the ten points of §4.1: the tool, official site, current features, geographic availability and language,
   limits, prices and plans, free vs paid features, alternatives, concrete use cases, official + independent sources.
3. Write what you found in a JSON file (UTF-8; never pass accented text as shell arguments on Windows) and
   `npm run dossier -- import <slug> <file.json>`:
   ```json
   {"tool": {"name": "…", "official_url": "https://…"},
    "sources": [{"ref": "pricing", "url": "https://…", "title": "…", "publisher": "…", "type": "prezzi", "verified_at": "2026-12-04", "note": "…"}],
    "claims": [{"section": "prezzi", "text": "…", "status": "verificato", "sources": ["pricing"], "key": true, "note": "…"}],
    "na": {"affiliazione": "Nessun programma di affiliazione trovato sul sito ufficiale (controllato il …)."}}
   ```
   Sections: descrizione, problema, pubblico, accesso, disponibilita, procedura, funzionalita, limiti, prezzi,
   alternative, pro_contro, esempi, affiliazione. Source types: ufficiale, documentazione, prezzi, changelog (official);
   indipendente; creator (someone's video: never enough on its own).
   Statuses: `verificato` (read on the cited source, on that date), `da_verificare`, `non_verificabile`, `contraddetto`.
4. `npm run dossier -- check <slug>`, fix, then `npm run dossier -- ready <slug>` (refused while errors remain).
5. Optional: `npm run dossier -- links <slug>` checks the links answer. That is not verification: say «raggiungibile».
6. `npm run dossier -- submit <slug>` and send the user the page from `npm run link` +
   `/dashboard/dossier.html?project=<slug>`. **Stop there.**

## Rules

1. **Never invent** a link, price, limit, feature or affiliate programme. Not found = not in the dossier, or a claim
   `non_verificabile` saying what was searched.
2. A claim is `verificato` only if you read it on a cited source; set `verified_at` to the day you read it.
3. Prices, limits, availability, access and affiliation need an **official** source to be verified. "Gratis", "free",
   "senza costi" need the official pricing page: a free tier for the described feature, not for something else.
4. Mark the claims the content will rely on with `"key": true`: they must have sources.
5. Sources older than 30 days are flagged: re-read them before submitting.
6. While the dossier waits for G1 it is read-only. **Never take the G1 decision**: approve / ask for changes / reject
   is the user's, on the dossier page only. Approving moves the project to `editorial_draft` and generates nothing.
7. Use only free tools here (web search, page reading). No vidIQ or Apify credits for research.
