# Crediti

`beats.mjs`, `clean.mjs`, `ganci.mjs` e `lessico.mjs` sono adattamenti in italiano di strumenti di
**instagram-agent-skill** di Jake Schincariol:
https://github.com/Jakeschincariol/instagram-agent-skill (commit d03c56b, letto il 04/12/2026).

- `beats.mjs` deriva da `skills/ig-reel/beats.py`.
- `clean.mjs` deriva dai primi due passaggi di `skills/ig-human/humanize.py` e dall'elenco dei caratteri invisibili di `slop.json`.
- `ganci.mjs` riprende la struttura di `hookscore.py` (cinque controlli, media e minimo, penalità per gli errori gravi);
  parole, soglie ed errori gravi sono riscritti per l'italiano e per un gancio parlato.
- `lessico.mjs` riprende l'idea di `detect.py` e `slop.json` (frasi, parole, strutture con un suggerimento). Le voci di
  `frasi-fatte.json` sono scritte da zero in italiano: nessuna è tradotta dall'elenco inglese.

Cosa abbiamo cambiato: riscritti in JavaScript; durata stimata a sillabe più pause, tarata sulla voce reale di Nora;
parole, numeri, nomi e parole vuote italiane; modalità «voce» e «didascalia»; emoji composte preservate; messaggi in italiano.

Il codice originale è distribuito con la licenza MIT, riportata qui sotto come richiede la licenza.

---

MIT License

Copyright (c) 2026 Jake Schincariol

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
