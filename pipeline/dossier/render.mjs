// dossier.md: a readable copy generated from dossier.json and sources.json. Never edit it by hand: it is rewritten.
// Every claim carries its status and its source numbers; sources list URL, type and the date they were checked.
import {SECTIONS} from './model.mjs';
import {check} from './check.mjs';

const BADGE = {verificato: '✅ verificato', da_verificare: '❓ da verificare', non_verificabile: '⚪ non verificabile', contraddetto: '❌ contraddetto'};
const NATURE = {fatto: '', dichiarazione: ' · 📣 dichiarazione del produttore', ipotesi: ' · 💭 ipotesi'};
const md = s => String(s ?? '').replace(/([\\`*_[\]<>#|])/g, '\\$1').replace(/\n+/g, ' ');

export function render({dossier, sources, radar, approval, reach = {}}, {hash = null} = {}) {
  const res = check({dossier, sources}), num = new Map(sources.map((s, i) => [s.id, i + 1]));
  const ref = ids => ids.length ? ' ' + ids.map(id => `[${num.get(id) ?? '?'}]`).join('') : '';
  const out = [`# Research Dossier — ${md(dossier.tool?.name ?? dossier.slug)}`, '',
    `> File generato da dossier.json: non modificarlo a mano. Aggiornato il ${dossier.updated_at.slice(0, 16).replace('T', ' ')} da ${md(dossier.updated_by)} (revisione ${dossier.revision}${hash ? `, impronta ${hash}` : ''}).`, '',
    `**Sito ufficiale:** ${dossier.tool?.official_url ? md(dossier.tool.official_url) : '_non indicato_'}  `,
    `**Controllo:** ${res.ok ? 'nessun errore bloccante' : `${res.errors.length} errori bloccanti`}, ${res.warnings.length} avvisi · ${res.stats.verificato} verificate, ${res.stats.da_verificare} da verificare, ${res.stats.non_verificabile} non verificabili, ${res.stats.contraddetto} contraddette · ${res.stats.fatti} fatti, ${res.stats.dichiarazioni} dichiarazioni del produttore, ${res.stats.ipotesi} ipotesi.`];
  if (approval) out.push(`**Gate G1:** ${md(approval.decision)} da ${md(approval.by)} il ${approval.at.slice(0, 10)} (impronta ${approval.hash}).`);
  if (radar?.candidate) out.push('', `**Dal Radar:** ${md(radar.candidate.title)} — ${md(radar.candidate.url)} (punteggio ${radar.candidate.score?.total ?? '—'}, ${md(radar.candidate.score?.label ?? '')}).`);
  for (const sec of SECTIONS) {
    const {na, claims} = dossier.sections[sec.key];
    out.push('', `## ${sec.label}`);
    if (na) out.push(`_Non applicabile: ${md(na.reason)} (${md(na.by)}, ${na.at.slice(0, 10)})._`);
    if (!claims.length && !na) out.push('_Da compilare._');
    for (const c of claims) out.push(`- ${c.key ? '**' : ''}${md(c.text)}${c.key ? '**' : ''}${ref(c.sources)} — ${BADGE[c.status]}${NATURE[c.nature ?? 'fatto']}${c.note ? ` · _${md(c.note)}_` : ''}`);
  }
  out.push('', '## Informazioni non verificate', res.unverified.length ? '' : '_Nessuna._');
  for (const u of res.unverified) out.push(`- ${BADGE[u.status]}${NATURE[u.nature ?? 'fatto']} · ${md(u.section)}: ${md(u.text)}`);
  out.push('', '## Fonti');
  for (const s of sources) {
    const r = reach[s.id];
    out.push(`${num.get(s.id)}. ${md(s.title ?? s.url)} — ${md(s.publisher ?? '')} · ${s.type} · ${md(s.url)} · verificata il ${s.verified_at}${r ? ` · link ${r.ok ? 'raggiungibile' : `non raggiungibile (${md(r.status)})`} il ${r.at.slice(0, 10)}` : ''}`);
  }
  if (res.errors.length || res.warnings.length) {
    out.push('', '## Controllo');
    for (const e of res.errors) out.push(`- ⛔ ${md(e.where)}: ${md(e.msg)}`);
    for (const w of res.warnings) out.push(`- ⚠ ${md(w.where)}: ${md(w.msg)}`);
  }
  return out.join('\n') + '\n';
}
