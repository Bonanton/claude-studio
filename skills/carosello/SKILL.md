---
name: carosello
description: Turn a Content Factory project (approved dossier, guide or short script) or a Nora Zero Sbatti trial sheet into an Instagram carousel of 6-8 slides in the channel's look (npm run carosello). Use when the user asks for a carosello, carousel or slide post. Writes only carosello.json; never publishes.
---

# Carosello Instagram (4:5)

Un solo comando, nessuna configurazione: `npm run carosello -- <slug>` (o `-- <file.json>` per una prova fuori dalla factory).
Codice: `pipeline/carosello.mjs`, `pipeline/carosello/render.mjs` (lo stile del canale, come la copertina), `check.mjs` (le regole).

## Passi

1. **Fonte unica dei fatti**: il dossier approvato al G1 (`projects/content-factory/<slug>/research/dossier.json`), la guida
   o il copione dello short dello stesso progetto. Per una prova fuori factory: `episodi/<ep>/01-scheda-prova.md` di nora-studio.
   Un numero o un fatto che non c'è diventa `[DA VERIFICARE]`: il comando lo segna come errore e la slide mostra un bollino rosso.
2. **Scrivi** `projects/content-factory/<slug>/carosello/carosello.json` con lo schema standard (7 slide):

   ```json
   {"fonte": "dossier di <slug>", "slide": [
     {"tipo": "copertina", "sopra": "PROVATO DA ANTONIO", "titolo": "Fattura gratis in 5 minuti?", "accento": "gratis", "sotto": "Cosa c'è dopo il primo clic."},
     {"tipo": "problema", "titolo": "La promessa", "accento": "promessa", "testo": "Il sito dice: **fattura gratis** in cinque minuti."},
     {"tipo": "passo", "n": 1, "titolo": "Ci siamo registrati", "testo": "Fin qui, tutto gratis.", "img": "registrazione.png"},
     {"tipo": "passo", "n": 2, "titolo": "Poi arriva il conto", "accento": "conto", "testo": "Per scaricarla serve un **abbonamento**."},
     {"tipo": "prezzo", "etichetta": "Costo vero", "valore": "12 €/mese", "nota": "Chiesto dal sito durante la prova."},
     {"tipo": "verdetto", "funziona": "Sì", "costo": "12 €/mese", "fatica": "Bassa", "timbro": "Non è gratis"},
     {"tipo": "cta", "testo": "Vuoi le alternative gratuite?", "sotto": "Te la mando in DM. Salva il post."}
   ]}
   ```

   Altri tipi: `lista` (`voci: [{"t": "…", "ok": false}]`). `**parola**` = evidenziatore giallo, `accento` = parola del titolo in giallo.
   `img` è uno screenshot vero messo nella stessa cartella (niente UI finte). Handle e parola CTA arrivano da
   `settings/user.json` (`me.handle`, `me.keyword`); la parola deve essere quella dell'automazione DM di Zernio per questo post.
3. `npm run carosello -- <slug>`: controlla le regole (6-8 slide, copertina prima, una sola cta alla fine, niente
   `[DA VERIFICARE]`, testo che non esce dal riquadro) e scrive `slide-01.png`… e `anteprima.png` nella stessa cartella.
   Correggi finché esce `OK`.
4. Guarda tu `anteprima.png` (si legge sul telefono? una idea per slide?), poi mostrala ad Antonio. Didascalia con
   `/nora-caption` (lavoro B: la prima riga è l'hook). La pubblicazione è sempre una decisione di Antonio.

## Scrivere bene le slide

- Copertina: massimo 8 parole, una promessa o un numero concreto. Niente "rivoluzionario", "incredibile".
- Una idea per slide, massimo 40 parole. Linguaggio da bar, non da brochure.
- Il prezzo vero e il verdetto onesto sono il motivo per cui si salva il post: non saltarli.
