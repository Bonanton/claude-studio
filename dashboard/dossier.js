// Research Dossier page: shows one project's research (/api/factory/projects/<slug>/dossier), lets Antonio check claims
// while the research is open, and take the G1 decision. Everything from the web (titles, URLs, claims) is escaped.
import {ask} from './fx-ask.js';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const href = u => /^https?:\/\//i.test(String(u ?? '')) ? esc(u) : '#';
const slug = new URLSearchParams(location.search).get('project') ?? '';
const LABEL = {verificato: 'verificato', da_verificare: 'da verificare', non_verificabile: 'non verificabile', contraddetto: 'contraddetto'};
const NATURE = {fatto: '', dichiarazione: ' <span class="fx-tag">dichiarazione del produttore</span>', ipotesi: ' <span class="fx-tag">ipotesi</span>'};
const STATE = {research_pending: 'ricerca in corso', research_ready: 'pronto da inviare', awaiting_research_approval: 'in attesa della tua approvazione (G1)',
  editorial_draft: 'approvato (G1): la produzione editoriale non è ancora iniziata', rejected: 'rifiutato'};
const api = `/api/factory/projects/${encodeURIComponent(slug)}`;

function toast(text, bad) { const m = $('msg'); m.textContent = text; m.style.borderColor = bad ? 'var(--danger)' : 'var(--accent)'; m.style.display = 'block'; setTimeout(() => m.style.display = 'none', 5000); }
async function call(url, method = 'GET', body) {
  const r = await fetch(url, {method, headers: body ? {'content-type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || r.status);
  return j;
}

function view(s) {
  const p = s.project, editable = ['research_pending', 'research_ready'].includes(p.state);
  $('title').textContent = `Research Dossier · ${p.title}`;
  const head = `<div class="fx-box"><h2>${esc(p.title)}</h2>
    <div class="fx-meta"><span class="fx-tag">${esc(p.state)}</span> ${esc(STATE[p.state] ?? '')}</div>
    ${s.dossier ? `<div class="fx-meta">Strumento: <b>${esc(s.dossier.tool.name ?? '—')}</b> · sito ufficiale: ${s.dossier.tool.official_url ? `<a href="${href(s.dossier.tool.official_url)}" target="_blank" rel="noopener">${esc(s.dossier.tool.official_url)}</a>` : '<i>non indicato</i>'}</div>
    <div class="fx-meta">Aggiornato il ${esc(s.dossier.updated_at.slice(0, 16).replace('T', ' '))} da ${esc(s.dossier.updated_by)} · revisione ${s.dossier.revision} · impronta <code>${esc(s.hash)}</code></div>` : ''}
    ${s.submission ? `<div class="fx-meta">Inviato per G1 il ${esc(s.submission.at.slice(0, 16).replace('T', ' '))} (impronta ${esc(s.submission.hash)})</div>` : ''}
    ${s.approval ? `<div class="fx-meta">Gate G1: <b>${esc(s.approval.decision)}</b> da ${esc(s.approval.by)} il ${esc(s.approval.at.slice(0, 10))}${s.approval.note ? ` — ${esc(s.approval.note)}` : ''}</div>` : ''}
    ${s.changed_since_approval ? '<div class="fx-alert">Il dossier è cambiato dopo la decisione G1: l\'impronta non corrisponde più.</div>' : ''}
    ${p.state === 'awaiting_research_approval' && s.changed_since_submission ? '<div class="fx-alert">Il dossier è cambiato dopo l\'invio: non si può approvare così.</div>' : ''}
    ${s.radar?.candidate ? `<div class="fx-meta">Dal Radar: <a href="${href(s.radar.candidate.url)}" target="_blank" rel="noopener">${esc(s.radar.candidate.title || s.radar.candidate.url)}</a> · punteggio ${esc(s.radar.candidate.score?.total ?? '—')} (${esc(s.radar.candidate.score?.label ?? '')})</div>` : ''}
    ${actions(s)}</div>`;
  if (!s.dossier) return head + '<div class="fx-box"><p class="fx-sub">Il dossier non è ancora aperto: chiedi all\'agente di avviare la ricerca su questo progetto.</p></div>';

  const c = s.check, num = new Map(s.sources.map((x, i) => [x.id, i + 1]));
  const checkBox = `<div class="fx-box"><h2>Controllo ${c.ok ? '<span class="fx-ok">— nessun errore bloccante</span>' : `<span class="fx-err">— ${c.errors.length} errori bloccanti</span>`}</h2>
    <div class="fx-meta">${c.stats.sources} fonti (${c.stats.official} ufficiali, ${c.stats.independent} indipendenti) · ${c.stats.claims} affermazioni: ${c.stats.verificato} verificate, ${c.stats.da_verificare} da verificare, ${c.stats.non_verificabile} non verificabili, ${c.stats.contraddetto} contraddette · ${c.stats.fatti} fatti, ${c.stats.dichiarazioni} dichiarazioni del produttore, ${c.stats.ipotesi} ipotesi</div>
    ${c.errors.map(e => `<div class="fx-meta fx-err">⛔ ${esc(e.where)}: ${esc(e.msg)}</div>`).join('')}
    ${c.warnings.map(w => `<div class="fx-meta fx-warn">⚠ ${esc(w.where)}: ${esc(w.msg)}</div>`).join('')}</div>`;

  const sections = s.sections.map(sec => {
    const x = s.dossier.sections[sec.key];
    const claims = x.claims.map(k => `<div class="fx-claim" data-id="${esc(k.id)}" data-status="${esc(k.status)}" data-note="${esc(k.note ?? '')}"><div>${k.key ? '<b>' : ''}${esc(k.text)}${k.key ? '</b>' : ''}${NATURE[k.nature ?? 'fatto'] ?? ''}
        <div class="fx-meta fx-src">${k.sources.map(id => { const src = s.sources.find(z => z.id === id); return `<a href="${href(src?.url)}" target="_blank" rel="noopener" title="${esc(src?.title ?? '')}">[${num.get(id) ?? '?'}]</a>`; }).join('')}
          ${esc(k.added_by)} · ${esc(k.added_at.slice(0, 10))}${k.checked_by ? ` · controllato da ${esc(k.checked_by)}` : ''}${k.note ? ` · <i>${esc(k.note)}</i>` : ''}</div></div>
      <div><span class="fx-st-${esc(k.status)}">● ${esc(LABEL[k.status] ?? k.status)}</span>${editable ? `
        <select>${s.statuses.map(st => `<option value="${st}" ${st === k.status ? 'selected' : ''}>${LABEL[st]}</option>`).join('')}</select>
        <input type="text" value="${esc(k.note ?? '')}" placeholder="nota"><button class="fx-btn fx-small" data-act="claim">Salva</button>` : ''}</div></div>`).join('');
    return `<div class="fx-box"><h2>${esc(sec.label)}</h2>${x.na ? `<p class="fx-na">Non applicabile: ${esc(x.na.reason)} (${esc(x.na.by)}, ${esc(x.na.at.slice(0, 10))})</p>` : ''}
      ${claims || (x.na ? '' : '<p class="fx-na">Da compilare.</p>')}</div>`;
  }).join('');

  const unverified = `<div class="fx-box"><h2>Informazioni non verificate</h2>${c.unverified.length ? c.unverified.map(u => `<div class="fx-meta"><span class="fx-st-${esc(u.status)}">● ${esc(LABEL[u.status])}</span>${NATURE[u.nature ?? 'fatto'] ?? ''} · ${esc(u.section)}: ${esc(u.text)}</div>`).join('') : '<p class="fx-na">Nessuna.</p>'}</div>`;
  const sources = `<div class="fx-box"><h2>Fonti</h2><table><tr><th>#</th><th>Fonte</th><th>Tipo</th><th>Verificata il</th><th>Link</th></tr>
    ${s.sources.map(x => { const r = s.reach?.[x.id];
      return `<tr><td>${num.get(x.id)}</td><td><a href="${href(x.url)}" target="_blank" rel="noopener">${esc(x.title ?? x.url)}</a><div class="fx-meta">${esc(x.publisher ?? '')} · ${esc(x.url)}${x.note ? ` · ${esc(x.note)}` : ''}</div></td>
        <td>${esc(x.type)}</td><td>${esc(x.verified_at)}</td><td>${r ? `${r.ok ? 'raggiungibile' : 'non raggiungibile'} il ${esc(r.at.slice(0, 10))}` : '—'}</td></tr>`; }).join('')}</table>
    <p class="fx-meta">«Raggiungibile» vuol dire solo che la pagina risponde; la verifica è la lettura del contenuto, con la sua data.</p></div>`;
  return head + checkBox + sections + unverified + sources;
}

function actions(s) {
  const st = s.project.state;
  if (st === 'research_pending' && s.dossier) return `<div class="fx-actions"><button class="fx-btn" data-act="ready" ${s.check?.ok ? '' : 'disabled title="Prima vanno risolti gli errori bloccanti"'}>Segna come pronto</button></div>`;
  if (st === 'research_ready') return '<div class="fx-actions"><button class="fx-btn fx-main" data-act="submit">Invia per la mia approvazione (G1)</button></div>';
  if (st === 'awaiting_research_approval') return `<div class="fx-dec"><textarea id="note" rows="2" placeholder="Nota (obbligatoria per chiedere modifiche o rifiutare)"></textarea>
    <div class="fx-actions"><button class="fx-btn fx-main" data-act="decide" data-d="approva" ${s.changed_since_submission ? 'disabled' : ''}>Approva argomento e dossier (G1) — non genera ancora contenuti</button>
    <button class="fx-btn" data-act="decide" data-d="modifiche">Chiedi modifiche</button><button class="fx-btn fx-danger" data-act="decide" data-d="rifiuta">Rifiuta</button></div></div>`;
  return '';
}

async function load() {
  if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(slug)) { $('app').innerHTML = '<p class="fx-sub">Progetto non indicato.</p>'; return; }
  try { $('app').innerHTML = view(await call(`${api}/dossier`)); } catch (e) { $('app').innerHTML = `<p class="fx-sub">${esc(e.message)}</p>`; }
}

$('app').addEventListener('click', async e => {
  const btn = e.target.closest('button[data-act]'); if (!btn || btn.disabled) return;
  const act = btn.dataset.act;
  try {
    if (act === 'claim') { const row = btn.closest('.fx-claim'), patch = {};
      // send only what changed: re-sending the same status would stamp the claim "controllato" without a real check
      if (row.querySelector('select').value !== row.dataset.status) patch.status = row.querySelector('select').value;
      if (row.querySelector('input').value !== row.dataset.note) patch.note = row.querySelector('input').value;
      if (!Object.keys(patch).length) return toast('Niente da salvare');
      await call(`${api}/dossier/claims/${row.dataset.id}`, 'PATCH', patch);
      toast(document.querySelector('.fx-tag')?.textContent === 'research_ready' ? 'Salvato: il dossier torna in ricerca, va rifatto «Segna come pronto»' : 'Salvato'); }
    if (act === 'ready') { await call(`${api}/research/ready`, 'POST', {}); toast('Pronto: ora puoi inviarlo per l\'approvazione'); }
    if (act === 'submit') { await call(`${api}/research/submit`, 'POST', {}); toast('Inviato: in attesa della tua decisione G1'); }
    if (act === 'decide') {
      const d = btn.dataset.d, note = $('note').value;
      if (d === 'approva' && !await ask('Approvi argomento e dossier? Il progetto passa alla fase editoriale, ma nessun contenuto viene generato adesso.', {ok: 'Approva'})) return;
      await call(`${api}/research/decide`, 'POST', {decision: d, note}); toast(d === 'approva' ? 'Approvato (G1). Nessun contenuto generato.' : 'Decisione registrata');
    }
    load();
  } catch (err) { toast(err.message, true); }
});
load();
