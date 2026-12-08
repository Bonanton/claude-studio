// Content Radar page: lists candidates from /api/factory/radar, edits them, selects one into the Factory.
import {ask} from './fx-ask.js';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const href = u => /^https?:\/\//i.test(String(u ?? '')) ? esc(u) : '#';
const num = n => n == null ? '<span class="fx-null">null</span>' : Number(n).toLocaleString('it-IT', {maximumFractionDigits: 2});
const LABELS = {views: 'Visualizzazioni', likes: 'Like', comments: 'Commenti', shares: 'Condivisioni', saves: 'Salvataggi', duration_s: 'Durata (s)',
  followers: 'Follower / iscritti', channel_median_views: 'Mediana del canale', outlier_score: 'Outlier (× mediana)'};
const QUAL = {tutorial: 'Tutorial pratico', italia: 'Pubblico italiano', monetizzazione: 'Monetizzazione', crescita_override: 'Crescita (a giudizio)'};
const EDIT = {suggested_title: 'Titolo proposto', tool: 'Strumento AI', problem: 'Problema risolto', audience: 'Pubblico', tutorial_idea: 'Idea di tutorial',
  lead_magnet: 'Lead magnet', affiliate: 'Affiliazione', notes: 'Note'};
let filter = 'attivi', data = {candidates: []};

function toast(text, bad) { const m = $('msg'); m.textContent = text; m.style.borderColor = bad ? 'var(--danger)' : 'var(--accent)'; m.style.display = 'block'; setTimeout(() => m.style.display = 'none', 3500); }
async function call(url, method = 'GET', body) {
  const r = await fetch(url, {method, headers: body ? {'content-type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || r.status);
  return j;
}

function card(c) {
  const s = c.score ?? {}, crit = (s.criteria ?? []).map(x => `<tr><td>${esc(x.label)} <span class="fx-tag">${x.weight}%</span></td><td>${x.value ?? '<span class="fx-null">—</span>'}</td>
    <td>${x.kind ? `<span class="fx-k-${x.kind}">${x.kind}</span>` : ''}</td><td>${esc(x.reason)}</td></tr>`).join('');
  const metrics = Object.entries(c.metrics).map(([k, m]) => `<tr><td>${LABELS[k] ?? k}</td><td>${num(m.value)}</td>
    <td>${m.kind ? `<span class="fx-k-${m.kind}">${m.kind}</span>` : ''}</td><td>${esc(m.source ?? '')}</td><td>${esc(m.collected_at?.slice(0, 16).replace('T', ' ') ?? '')}</td></tr>`).join('');
  const sources = c.sources.map(x => `<li><a href="${href(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a> · ${esc(x.via)} · ${esc(x.collected_at?.slice(0, 10))}</li>`).join('');
  const judge = Object.entries(QUAL).map(([k, label]) => `<div class="fx-judge" data-k="${k}"><span>${label}${c.qualitative[k]?.by ? `<br><small>${esc(c.qualitative[k].by)}, ${esc(c.qualitative[k].at?.slice(0, 10))} · qualitativo</small>` : ''}</span>
    <input type="number" min="0" max="100" value="${c.qualitative[k]?.score ?? ''}" placeholder="0-100">
    <input type="text" value="${esc(c.qualitative[k]?.reason ?? '')}" placeholder="motivazione (obbligatoria)">
    <button class="fx-btn" data-act="judge">Salva</button></div>`).join('');
  const edit = Object.entries(EDIT).map(([k, label]) => `<label class="fx-edit"><span>${label}</span><input data-f="${k}" value="${esc(c.editorial[k] ?? '')}"></label>`).join('');
  const sel = c.status === 'selezionato';
  return `<article class="fx-card fx-${c.status}" data-id="${c.id}">
    <div class="fx-head"><div class="fx-score ${s.complete ? 'fx-full' : 'fx-partial'}"><b>${s.total ?? '—'}</b><small>${s.complete ? 'completo' : 'PARZIALE'}<br>${s.coverage ?? 0}% dei criteri</small></div>
      <div style="flex:1"><h2>${esc(c.editorial.suggested_title || c.title || '(senza titolo)')}</h2>
        <div class="fx-meta"><span class="fx-tag">${esc(c.platform)}</span><span class="fx-tag">${esc(c.status)}</span>${c.creator.handle ? `@${esc(c.creator.handle)} · ` : ''}
          ${c.published_at ? `pubblicato ${esc(c.published_at.slice(0, 10))} · ` : ''}<a href="${href(c.url)}" target="_blank" rel="noopener">apri l'originale</a>
          ${c.project ? ` · progetto <b>${esc(c.project)}</b>` : ''}</div>
        <div class="fx-meta">${esc(s.note ?? '')}</div>
        ${c.difficulty?.text ? `<div class="fx-meta">Difficoltà tecnica: <b>${esc(c.difficulty.text)}</b> <small>(${esc(c.difficulty.by)}, ${esc(c.difficulty.at?.slice(0, 10))} · descrittiva, non conta nel punteggio)</small></div>` : ''}
        ${c.target?.fuori ? `<div class="fx-off">⚠ Fuori target: ${esc(c.target.reason)} <small>(${esc(c.target.by)}, ${esc(c.target.at?.slice(0, 10))})</small></div>` : ''}</div></div>
    <details><summary>Perché questo punteggio (6 criteri)</summary><table><tr><th>Criterio</th><th>Punti</th><th>Tipo</th><th>Motivazione</th></tr>${crit}</table></details>
    <details><summary>Metriche, fonti e date</summary><table><tr><th>Metrica</th><th>Valore</th><th>Tipo</th><th>Fonte</th><th>Raccolto</th></tr>${metrics}</table>
      <ul class="fx-meta">${sources}</ul>${c.questions.length ? `<p class="fx-meta">Domande ricorrenti: ${c.questions.map(esc).join(' · ')}</p>` : ''}</details>
    ${sel ? '' : `<details><summary>Modifica e valuta</summary>${edit}<div class="fx-actions"><button class="fx-btn" data-act="edit">Salva modifiche</button></div>
      <div class="fx-judge" data-difficulty><span>Difficoltà tecnica</span><input type="text" value="${esc(c.difficulty?.text ?? '')}" placeholder="descrittiva, non conta nel punteggio">
        <button class="fx-btn" data-act="difficulty">Salva</button></div>${judge}
      <div class="fx-judge" data-target><span>Pubblico di Nora</span><select><option value="">non valutato</option><option value="dentro" ${c.target?.fuori === false ? 'selected' : ''}>in target</option><option value="fuori" ${c.target?.fuori ? 'selected' : ''}>fuori target</option></select>
        <input type="text" value="${esc(c.target?.reason ?? '')}" placeholder="motivazione (obbligatoria)"><button class="fx-btn" data-act="target">Salva</button></div></details>
    <div class="fx-actions">
      ${c.status !== 'salvato' ? '<button class="fx-btn" data-act="status" data-v="salvato">Salva</button>' : ''}
      ${c.status !== 'scartato' ? '<button class="fx-btn fx-warn" data-act="status" data-v="scartato">Scarta</button>' : '<button class="fx-btn" data-act="status" data-v="nuovo">Ripristina</button>'}
      ${c.status !== 'scartato' ? '<button class="fx-btn fx-main" data-act="select">Seleziona per la produzione</button>' : ''}
    </div>`}
  </article>`;
}

function render() {
  const groups = {attivi: c => c.status === 'nuovo' || c.status === 'salvato', 'fuori target': c => c.target?.fuori === true, salvati: c => c.status === 'salvato', selezionati: c => c.status === 'selezionato', scartati: c => c.status === 'scartato', tutti: () => true};
  $('filters').innerHTML = Object.keys(groups).map(k => `<button class="fx-pill ${k === filter ? 'fx-on' : ''}" data-filter="${k}">${k} (${data.candidates.filter(groups[k]).length})</button>`).join('');
  const list = data.candidates.filter(groups[filter]);
  $('list').innerHTML = list.length ? list.map(card).join('') : '<p class="fx-sub">Nessun candidato in questo gruppo.</p>';
  const b = data.budget;
  $('budget').innerHTML = b ? `<span class="fx-pill">Budget ${esc(b.month)}</span><span class="fx-pill">vidIQ: ${b.vidiq.used}/${b.vidiq.limit} crediti</span><span class="fx-pill">Apify: ${b.apify.used_usd}/${b.apify.limit_usd} $</span>` : '';
}

async function load() {
  data = await call('/api/factory/radar'); render();
  const {projects} = await call('/api/factory/projects');
  $('projects').innerHTML = projects.length ? projects.map(p => `<p><b>${esc(p.slug)}</b> · ${esc(p.title)} · stato <span class="fx-tag">${esc(p.state)}</span> · aggiornato ${esc(p.updated_at.slice(0, 16).replace('T', ' '))} · <a href="/dashboard/dossier.html?project=${encodeURIComponent(p.slug)}" style="color:var(--accent)">Research Dossier</a></p>`).join('') : '<p class="fx-sub">Nessun progetto ancora.</p>';
}

$('filters').addEventListener('click', e => { const f = e.target.dataset.filter; if (f) { filter = f; render(); } });
$('add').addEventListener('click', async () => { try { await call('/api/factory/radar', 'POST', {url: $('url').value}); $('url').value = ''; toast('Aggiunto. I numeri (visualizzazioni, like, data) arrivano solo da una fonte: per YouTube serve la chiave YouTube Data API, per TikTok e Instagram vidIQ o Apify con il tuo ok.'); load(); } catch (e) { toast(e.message, true); } });
$('rescore').addEventListener('click', async () => { try { await call('/api/factory/radar/score', 'POST', {}); toast("Punteggi ricalcolati. Cambiano solo se ci sono dati nuovi (o col passare dei giorni, per l'attualità): il ricalcolo non va a leggere niente online."); load(); } catch (e) { toast(e.message, true); } });
$('list').addEventListener('click', async e => {
  const btn = e.target.closest('button[data-act]'); if (!btn) return;
  const card = btn.closest('.fx-card'), id = card.dataset.id, act = btn.dataset.act;
  try {
    if (act === 'status') await call(`/api/factory/radar/${id}`, 'PATCH', {status: btn.dataset.v});
    if (act === 'edit') { const editorial = {}; card.querySelectorAll('input[data-f]').forEach(i => editorial[i.dataset.f] = i.value); await call(`/api/factory/radar/${id}`, 'PATCH', {editorial}); }
    if (act === 'difficulty') await call(`/api/factory/radar/${id}`, 'PATCH', {difficulty: btn.closest('.fx-judge').querySelector('input').value});
    if (act === 'judge') { const row = btn.closest('.fx-judge'), [score, reason] = row.querySelectorAll('input');
      await call(`/api/factory/radar/${id}`, 'PATCH', {qualitative: {[row.dataset.k]: score.value === '' ? null : {score: Number(score.value), reason: reason.value}}}); }
    if (act === 'target') { const row = btn.closest('.fx-judge'), sel = row.querySelector('select').value, reason = row.querySelector('input').value;
      await call(`/api/factory/radar/${id}`, 'PATCH', {target: sel ? {fuori: sel === 'fuori', reason} : null}); }
    if (act === 'select') {
      const slug = await ask('Nome breve del progetto (minuscole e trattini):', {input: true, placeholder: 'notebooklm-pdf', ok: 'Avanti'}); if (!slug) return;
      if (!await ask(`Selezioni questo candidato per la produzione?\nNasce il progetto "${slug}" in stato "in attesa di ricerca".`, {ok: 'Seleziona'})) return;
      await call(`/api/factory/radar/${id}/select`, 'POST', {slug});
    }
    toast('Fatto'); load();
  } catch (err) { toast(err.message, true); }
});
load().catch(e => { $('list').innerHTML = `<p class="fx-sub">Errore: ${esc(e.message)}</p>`; });
