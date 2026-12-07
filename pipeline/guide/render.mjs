// guide.json -> one static HTML page in the nora-link look (dark, yellow accent, cards, copy buttons), ready for the
// nora-link folder and for printing to PDF (print CSS switches to a light page). Pure function of the data.
import {SECTIONS, BADGES, badgeOf} from './model.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// Only **bold** is allowed inside text: everything else is escaped.
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
const safeUrl = u => /^(https:\/\/|\/)/.test(String(u ?? '')) ? esc(u) : '#';

const CSS = `*{box-sizing:border-box}
body{margin:0;background:#07090F;color:#fff;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;line-height:1.55;font-size:17px}
.w{max-width:680px;margin:0 auto;padding:28px 18px 64px}
header{display:flex;align-items:center;gap:14px;margin-bottom:18px}
header img{width:64px;height:64px;border-radius:50%;object-fit:cover;object-position:50% 18%;border:3px solid #FFD23F}
header small{color:#9AA3B5;display:block}
h1{font-size:30px;line-height:1.2;margin:6px 0 10px;letter-spacing:-0.3px}
h2{font-size:22px;line-height:1.25;margin:0 0 12px}
h3{font-size:18px;margin:16px 0 6px}
.sub{color:#9AA3B5;margin:0 0 18px;font-size:18px}
.legend{font-size:14px;color:#9AA3B5}
.card{background:#121826;border:2px solid #232B3D;border-radius:18px;padding:18px;margin:16px 0}
.blk{margin:12px 0}
.blk p{margin:0 0 6px}
.badge{display:inline-block;font-size:12px;font-weight:800;border-radius:6px;padding:1px 8px;margin-bottom:4px;letter-spacing:.2px}
.b-produttore{background:#2B3A5C;color:#BFD0FF}.b-da_provare{background:#FF8A3B;color:#07090F}.b-consiglio{background:#22C55E;color:#07090F}.b-provato{background:#FFD23F;color:#07090F}
.blk.k-provato{border-left:3px solid #FFD23F;padding-left:10px}
.res{font-size:15px;color:#C9D1E0;margin:4px 0 0}
.blk.k-da_provare{border-left:3px solid #FF8A3B;padding-left:10px}
.blk.k-produttore{border-left:3px solid #4A5E8F;padding-left:10px}
sup a{color:#FFD23F;text-decoration:none;font-size:12px}
ol.steps,ul{padding-left:22px;margin:4px 0}
ol.steps li,ul li{margin:6px 0}
.pr{background:#0B0F18;border:1px dashed #3A4560;border-radius:12px;padding:12px;margin:6px 0;white-space:pre-wrap;font-family:ui-monospace,Consolas,monospace;font-size:15px}
.cp{background:#FFD23F;color:#07090F;border:0;border-radius:8px;font-weight:800;padding:6px 12px;cursor:pointer;font:inherit;font-size:14px}
.toc a{color:#FFD23F;text-decoration:none}
.src li{font-size:15px;margin:6px 0}.src a{color:#FFD23F;word-break:break-word}
footer{color:#9AA3B5;font-size:14px;margin-top:28px}footer a{color:#FFD23F}
@media print{body{background:#fff;color:#111;font-size:12pt}.card{background:#fff;border:1px solid #ccc;break-inside:avoid-page}
.sub,.legend,footer,header small{color:#444}.pr{background:#f5f5f5;border-color:#999;color:#111}.cp{display:none}
sup a,.src a,.toc a,footer a{color:#7a5a00}.b-produttore{background:#dfe6f7;color:#223}.w{max-width:none;padding:0}}`;

export function render({guide, claims, sources}, {hash = ''} = {}) {
  const order = [];                                  // sources numbered by first citation
  const refs = ids => {
    const nums = [];
    for (const id of ids ?? []) for (const sid of claims.get(id)?.sources ?? []) {
      if (!sources.has(sid)) continue;
      if (!order.includes(sid)) order.push(sid);
      const n = order.indexOf(sid) + 1;
      if (!nums.includes(n)) nums.push(n);
    }
    return nums.sort((a, b) => a - b).map(n => `<sup><a href="#f${n}">[${n}]</a></sup>`).join('');
  };
  const block = b => {
    const label = badgeOf(b), badge = label ? `<span class="badge b-${b.kind}">${esc(label)}</span>` : '';
    const title = b.title ? `<h3>${md(b.title)}</h3>` : '';
    const r = refs(b.claims);
    const item = i => typeof i === 'string' ? md(i) : `${i.title ? `<b>${md(i.title)}</b> ` : ''}${md(i.text)}`;
    let body = '';
    if ((b.type ?? 'p') === 'p') body = `<p>${md(b.text)}${r}</p>`;
    if (b.type === 'list') body = `${b.text ? `<p>${md(b.text)}</p>` : ''}<ul>${b.items.map(i => `<li>${item(i)}</li>`).join('')}</ul>${r ? `<p>${r}</p>` : ''}`;
    if (b.type === 'steps') body = `${b.text ? `<p>${md(b.text)}</p>` : ''}<ol class="steps">${b.items.map(i => `<li>${item(i)}</li>`).join('')}</ol>${r ? `<p>${r}</p>` : ''}`;
    if (b.type === 'prompt') body = `${b.text ? `<p>${md(b.text)}${r}</p>` : ''}<div class="pr">${esc(b.prompt)}</div><button class="cp" type="button">Copia il prompt</button>`;
    const res = b.kind === 'provato' && b.tested?.result ? `<p class="res"><b>Com'è andata:</b> ${md(b.tested.result)}</p>` : '';
    return `<div class="blk k-${b.kind}">${title}${badge}${body}${res}</div>`;
  };
  const sections = SECTIONS.map((s, i) => `<section class="card" id="${s.key}"><h2>${i + 2}. ${esc(s.label)}</h2>${(guide.sections[s.key] ?? []).map(block).join('')}</section>`).join('\n');
  const toc = `<section class="card toc"><h2>Indice</h2><ol start="2">${SECTIONS.map(s => `<li><a href="#${s.key}">${esc(s.label)}</a></li>`).join('')}<li><a href="#fonti">Link e fonti</a></li></ol></section>`;
  const fonti = `<section class="card" id="fonti"><h2>${SECTIONS.length + 2}. Link e fonti</h2><p class="legend">Le fonti sono state lette e controllate il giorno indicato. Prezzi e condizioni possono cambiare: ricontrolla sempre sul sito ufficiale.</p>
<ol class="src">${order.map((sid, i) => { const s = sources.get(sid); return `<li id="f${i + 1}"><a href="${safeUrl(s.url)}" rel="noopener" target="_blank">${esc(s.title)}</a> · ${esc(s.publisher)} · controllata il ${esc(s.verified_at)}</li>`; }).join('')}</ol></section>`;
  const legend = `<p class="legend">Come leggere questa guida: il testo senza etichetta è verificato sulle fonti (numeri tra parentesi). <span class="badge b-produttore">${BADGES.produttore}</span> è quello che dichiara chi vende lo strumento. <span class="badge b-da_provare">${BADGES.da_provare}</span> sono passaggi, idee e interpretazioni che non abbiamo ancora provato o verificato di persona. <span class="badge b-consiglio">${BADGES.consiglio}</span> è la nostra opinione. <span class="badge b-provato">${BADGES.provato}</span> è quello che abbiamo fatto di persona, con la data della prova e com'è andata.</p>`;
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(guide.title)} — Nora</title>
<meta name="robots" content="noindex">
<meta name="description" content="${esc(guide.subtitle)}">
<link rel="icon" href="/nora.jpg">
<style>${CSS}</style>
</head>
<body><div class="w">
<header><img src="${safeUrl(guide.avatar ?? '/nora.jpg')}" alt="Nora" onerror="this.remove()"><div><b>${esc(guide.brand ?? 'Nora Zero Sbatti')}</b><small>Guida gratuita · aggiornata il ${esc(guide.updated ?? '')}</small></div></header>
<h1>${esc(guide.title)}</h1>
<p class="sub">${esc(guide.subtitle)}</p>
${legend}
${toc}
${sections}
${fonti}
<footer>${guide.affiliate_disclosure ? `<p>${md(guide.affiliate_disclosure)}</p>` : '<p>Nessun link in questa guida è affiliato: non riceviamo commissioni da chi la cita.</p>'}
<p>Questa guida è informativa e non è consulenza legale né fiscale. Nora è un personaggio creato con l'intelligenza artificiale. <a href="${safeUrl(guide.privacy_url)}">Informativa privacy</a></p>
${hash ? `<p>Versione ${esc(hash)}</p>` : ''}</footer>
</div>
<script>document.querySelectorAll('.cp').forEach(b=>b.onclick=()=>{navigator.clipboard.writeText(b.previousElementSibling.textContent).then(()=>{b.textContent='Copiato ✓';setTimeout(()=>b.textContent='Copia il prompt',1500)})})</script>
</body>
</html>
`;
}
