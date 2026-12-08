# Adattamento Italia — come usare questo repo per il canale

Fork locale di [blotato/contentskills](https://github.com/blotato/contentskills) (licenza AGPL-3.0) adattato a:
**Shorts/Reel in italiano, formato ibrido: demo nella metà superiore, avatar AI nella metà inferiore.**

## Cosa è stato cambiato rispetto all'originale

| File | Modifica |
| --- | --- |
| `pipeline/transcribe.py` | Whisper multilingue `small` + lingua `it` di default (l'originale usava `small.en`, solo inglese). Cambiabile con `CONTENTSKILLS_LANG=en`. |
| `pipeline/setup.mjs` | Prepara il modello `small` multilingue invece di `small.en`. |
| `pipeline/cut.py` | Il taglio automatico riconosce anche gli intercalari italiani (ehm, eh, mmm, boh). |
| `scripts/impila.sh` | **Nuovo.** Unisce registrazione schermo (sopra) + video avatar (sotto) in un 1080x1920. |
| `pipeline/voice_gemini.py` + `voice.mjs` | **Nuovo.** Voce Gemini TTS (`"provider": "gemini"`), con timing delle parole ricavato da Whisper in locale. |
| `media-manifest.json` + `pipeline/setup.mjs` | **Nuovo.** Video, suoni e immagini dei temi (circa 500 MB) non stanno nel repo: `npm run setup` li scarica dall'originale Blotato e li verifica con SHA-256. |
| `scripts/copertina.mjs` | **Nuovo.** Copertina al frame 0 nello stile del canale (navy, giallo, Archivo): icona e nome del tool, sottotitolo, handle. "GRATIS" e "Commenta PAROLA →" solo se li chiedi. PNG da caricare come copertina, e/o incollata sui primi 0,4 s del video. |
| `pipeline/carosello.mjs` + `skills/carosello/` | **Nuovo.** Carosello Instagram 4:5 (6-8 slide) nello stile degli short: `npm run carosello -- <slug>`. |
| `AGENTS.md` | In testa: regole per lavorare in italiano, formato del canale, voci, niente UI finte di default. |

## Flusso di lavoro (costo: 0 € oltre a quello che già paghi)

1. **Voce**: genera l'audio con ElevenLabs (il tuo clone) partendo dallo script.
2. **Avatar**: genera il video dell'avatar con quell'audio (HeyGen / altro tool che già usi).
3. **Demo**: registra lo schermo con OBS (gratis) mentre mostri il tool.
4. **Impila**:
   ```bash
   scripts/impila.sh demo.mp4 avatar.mp4 grezzo.mp4 adatta 0.3
   ```
5. **Monta con Claude Code** aperto in questa cartella:
   > "Monta il video grezzo.mp4 come progetto `tool-xyz`: sottotitoli in italiano sulla linea di mezzo, zoom sulle parole chiave, tema modern, CTA finale 'Commenta GUIDA'."

   Sotto il cofano: `npm run cut` → `npm run footage` → storyboard → tu approvi → `npm run make` → `projects/tool-xyz/out/cut.mp4`.

### Alternativa "faceless" (senza avatar)
Script → voce → grafiche animate generate dal repo. Le voci gratuite Kokoro sono **solo inglesi**, quindi:

| Voce | Quando | Chiave in `.env.local` |
| --- | --- | --- |
| Gemini TTS (`gemini-3.8-flash-tts`, o `-flash-lite-tts` più economico) | bozze e prove, costa pochi centesimi | `GEMINI_API_KEY=...` |
| ElevenLabs Starter (tua voce clonata, `eleven_multilingual_v2`) | take finale | `ELEVENLABS_API_KEY=...` |

Lo Starter ha circa 30.000 caratteri al mese: uno Short da 60 secondi ne usa circa 900, quindi sono circa 30 Short.
Il programma paga solo le frasi nuove o modificate.

## Cose da sapere (onestamente)

- **Serve un computer** con Node 22+, FFmpeg e `uv`, e ~2 GB liberi. Il rendering avviene in locale: su un portatile
  normale qualche minuto per uno Short. Non serve una GPU.
- **Gli strumenti "paid" sono opzionali**: `skills/generate` (kie.ai, clip AI a pagamento) e la pubblicazione via
  Blotato (abbonamento). Per il budget da 100 €/mese **non servono**: si pubblica con `npm run pubblica` (Zernio + Buffer, piani gratis).
- **Le UI "finte"** (Claude, Instagram) sono pensate per i contenuti di Blotato: usale con parsimonia, il pubblico
  italiano preferisce vedere lo schermo vero.
- **Licenza AGPL**: i video che produci sono tuoi. Se pubblichi il codice modificato o lo offri come servizio online,
  devi rendere pubblico anche il codice.

## Sulla VPS (opzionale)
Funziona anche su una VPS Linux senza schermo: servono Node 22+, FFmpeg, `uv`, circa 4 GB di RAM e 5 GB di disco.
Il pannello web ascolta solo su `127.0.0.1`, quindi aprilo dal tuo PC con un tunnel SSH:
`ssh -L 4600:127.0.0.1:4600 utente@tua-vps`, poi apri `http://localhost:4600/dashboard/`.
Consiglio: fai prima la prova sul PC e poi sposta tutto sulla VPS, se ti serve automatizzare.

## Copertina al frame 0
```bash
npm run copertina -- --tool "NotebookLM" --sottotitolo "Riassume 50 PDF in un minuto" \
  --icona logo-notebooklm.png --out copertina.png --video projects/x/out/final.mp4 --secondi 0.4
```
- `--icona`: logo o screenshot del tool (PNG/JPG/SVG); senza, mette l'iniziale. `--colore` cambia l'accento (di default il giallo `#f5d33a`).
- `--etichetta GRATIS`: solo se il tool è davvero gratis. Senza, il titolo è solo il nome del tool.
- `--parola GUIDA`: aggiunge la pillola "Commenta GUIDA →". Di default non c'è (in copertina stanca); se la usi, deve essere
  la stessa parola dell'automazione Zernio.
- Per le copertine con la promessa gigante e l'avatar usa `scripts/cover.mjs` (`projects/<p>/cover.json`).
- `--secondi 0.4` copre solo i primi 0,4 s del video (l'audio resta): è il frame che YouTube/Instagram mostrano.

## Pubblicazione e statistiche (gratis)
Instagram passa da **Zernio** (Reel), YouTube da **Buffer** (Short): entrambi sui piani gratuiti, nessun costo in più.
In `.env.local` servono `ZERNIO_API_KEY` e `BUFFER_API_KEY` (Buffer: publish.buffer.com/settings/api, "Personal Access", durata 1 anno).

1. Il progetto della Content Factory deve essere in `ready_to_publish` (dopo G4).
2. Scrivi `projects/content-factory/<slug>/publish/publish.json`:
   ```json
   {"video": "projects/<video>/out/final.mp4", "when": "2026-12-12T18:30",
    "instagram": {"caption": "…"},
    "youtube": {"title": "… #Shorts", "description": "…", "category": "28"}}
   ```
   `when` è l'ora di Roma. Togli `instagram` o `youtube` per pubblicare su una sola piattaforma. `cover` (jpg/png) è facoltativo:
   la copertina al frame 0 c'è già nel video.
3. `npm run pubblica -- verifica`: controlla chiavi, account e campi di Buffer, senza inviare niente (da fare al primo uso).
4. `npm run pubblica -- <slug>`: prova, dice cosa farebbe. `npm run pubblica -- <slug> --conferma` programma davvero (gate G5,
   decisione di Antonio). Se si ferma a metà, rilancialo: salta quello che è già fatto.
5. `npm run statistiche` una volta al giorno: segna i post usciti, salva visualizzazioni, like, commenti, condivisioni
   (su Instagram anche salvataggi e reach) a 24 ore, 3 giorni e 7 giorni, poi chiude il progetto.
   Riepilogo di tutti i video in `projects/content-factory/statistiche.csv` (si apre con Excel o Google Fogli).

Limiti: Buffer gratis tiene al massimo 10 post programmati; i numeri si aggiornano circa una volta al giorno.
L'API v1 di Zernio funziona fino al 7 marzo 2027: prima di allora va spostata alla v2 (`pipeline/publish/clients.mjs`).
