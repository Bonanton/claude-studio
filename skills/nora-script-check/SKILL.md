---
name: nora-script-check
description: Check a Nora Zero Sbatti script or caption before recording or paying for the voice. Scores hooks in Italian (order, loss, number or question; greeting and preamble fail), flags Italian AI clichés («è fondamentale sottolineare», «non è solo X, è Y»), times every beat with Nora's real voice (hook over 3 s, beats over 4 s, runs with nothing concrete, loop back to the hook, length against a target) and strips machine fingerprints from text (invisible characters, and for captions em dashes, curly quotes, ellipses). Use after writing a script or caption, before ElevenLabs, or when the user asks "quanto dura", "controlla il copione", "pulisci la didascalia", "quale gancio è meglio", "ci sono frasi fatte". Free and local.
---

# Controllo del copione (Nora)

Due strumenti gratuiti che girano sul computer, senza rete e senza crediti. Adattati in italiano da
instagram-agent-skill di Jake Schincariol (MIT): crediti in `pipeline/script-check/CREDITS.md`.

## 1. Tempi: `npm run script-check -- tempi`

Una battuta per riga. Una riga lunga viene spezzata a fine frase.

```
npm run script-check -- tempi copione.txt --target 30
npm run script-check -- tempi --project <nome>          # le narrazioni di un progetto a shot, con la durata reale se c'è voice.json
npm run script-check -- taratura                        # quanto sbaglia la stima sui progetti già fatti con la voce di Nora
```

**Come stima la durata.** Conta le sillabe e le pause date dalla punteggiatura: 0,172 s per sillaba più 0,244 s per
pausa. I valori sono tarati su 55 frasi reali della voce di Nora (ElevenLabs «Sami», velocità 1.05). Errore medio
circa 7%: 9 frasi su 10 restano entro il 16%. Con un'altra voce o un'altra velocità è solo un'indicazione.

**Cosa segnala:**
- il gancio oltre 3 s;
- una battuta oltre 4 s: va spezzata, oppure deve cambiare qualcosa a schermo;
- tre battute di fila senza niente di concreto, cioè un numero (anche scritto in lettere), un prezzo o un nome;
- se l'ultima battuta riprende una parola del gancio (loop);
- quanto si scosta la durata dall'obiettivo.

Usalo **prima** di generare la voce a pagamento: correggere il copione è gratis, rifare la voce no.

## 2. Pulizia tecnica: `npm run script-check -- pulisci`

```
npm run script-check -- pulisci didascalia.txt --per didascalia -o didascalia-pulita.txt
npm run script-check -- pulisci take.md --per voce --solo-rapporto
```

- **didascalia** (testo per Instagram):
  - toglie i caratteri invisibili;
  - converte i caratteri che sulla tastiera del telefono non ci sono: trattino lungo → virgola, `…` → `...`, apostrofo e virgolette curve → dritti;
  - i link restano intatti;
  - le emoji composte (👨‍💻) restano intere.
- **voce** (copione per ElevenLabs):
  - toglie solo gli invisibili;
  - **lascia** `—` e `…`, perché dirigono l'intonazione (AGENTS.md, «Direct the voice with punctuation»).
- Le virgolette basse «» non si toccano mai: sono corrette in italiano, il rapporto le segnala soltanto.
- Dopo la pulizia il rapporto elenca anche le frasi fatte (sezione 4).

## 3. Ganci: `npm run script-check -- ganci`

```
npm run script-check -- ganci ganci.txt          # 3-5 varianti, una per riga: le ordina dalla più forte
npm run script-check -- ganci --project <nome>   # il gancio (prima battuta) di un progetto
```

Cinque controlli da 0 a 100, poi media·0,6 + minimo·0,4:
- **durata** parlata con la voce di Nora: piena entro 3 s;
- **concreto**: un numero (anche in lettere), un prezzo, una percentuale, un nome;
- **posta in gioco**: soldi, tempo, un errore, un rischio (una domanda vera vale metà);
- **partenza**: la parola che pesa nelle prime quattro; «ciao», «allora», «oggi» in testa tolgono punti;
- **a chi parla**: «tu» o un ordine meglio di «io», «io» meglio di nessuno.

Accanto al gancio dice quali dei quattro tipi di Nora ha: **ordine, perdita, numero, domanda**. Se non ne ha nessuno lo dice.
Errori gravi (−15 l'uno): saluto, preambolo («oggi vi parlo», «in questo video»), «smetti di scorrere», hashtag, emoji.
Ogni frase fatta da togliere vale −10. FORTE: 70 o più, nessun controllo sotto 55, niente errori né frasi fatte.

**È un'euristica, non una previsione.** Dice se il gancio ha gli ingredienti, non se il reel andrà bene. Non è tarata sui
risultati di Nora: quando ci saranno abbastanza reel pubblicati con i numeri, va confrontata con quelli. Usala per
scegliere tra varianti dello stesso gancio, non per bocciare un'idea.

## 4. Frasi fatte: `npm run script-check -- frasi`

```
npm run script-check -- frasi copione.txt
```

Segnala, con un suggerimento, le frasi tipiche dei testi generati in italiano: aperture («nel mondo frenetico di oggi»),
connettivi («è fondamentale sottolineare»), aggettivi vuoti («rivoluzionario», «game changer»), chiusure («in
conclusione», «spero ti sia stato utile») e forme («Non è solo X, è Y», «Il risultato?» da solo su una riga, tris di
aggettivi, muro di hashtag, tre parole in maiuscolo di fila).
- **Non sostituisce niente**: in italiano cambiare una parola rompe genere e accordo. Decidi tu.
- «togli» = quasi sempre da riscrivere; «guarda» = può essere italiano normale («innovativo», «flusso di lavoro»).
- L'elenco è `pipeline/script-check/frasi-fatte.json`: quando trovi una frase fatta nuova, aggiungila lì.

## Dove sta nel flusso

1. Copione, con `nora-short` o `nora-risposta`, con 3-5 varianti del gancio.
2. `ganci` sulle varianti, `tempi` e `frasi` sul copione.
3. Correzioni.
4. Voce in bozza con Gemini, poi la versione finale con ElevenLabs.
5. Didascalia con `nora-caption`.
6. `pulisci --per didascalia`.

Niente viene pubblicato da questi strumenti.

Test: `node pipeline/script-check/selftest.mjs`.
