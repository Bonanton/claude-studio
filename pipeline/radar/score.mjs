// Content Radar scoring: the six criteria and weights of SPECIFICA TECNICA §3.1. Each criterion returns a 0-100 value
// (or null when its data is missing), its kind (misurato/stimato/qualitativo) and the reason in plain Italian.
// The total is the weighted mean of the criteria that have data; `coverage` says how much of the weight that is, and
// `complete`/`label` say whether it is a full score or a partial one (never shown as if all six were measured).
// Nothing is invented: no data, no points.
export const CRITERIA = [
  {key: 'performance', label: 'Performance rispetto al canale', weight: 25},
  {key: 'crescita', label: 'Crescita e attualità', weight: 20},
  {key: 'interesse', label: 'Domande e interesse nei commenti', weight: 20},
  {key: 'tutorial', label: 'Possibilità di un tutorial pratico', weight: 15},
  {key: 'italia', label: 'Opportunità per il pubblico italiano', weight: 10},
  {key: 'monetizzazione', label: 'Potenziale di monetizzazione', weight: 10},
];

const clamp = x => Math.max(0, Math.min(100, Math.round(x)));
const v = m => m?.value ?? null;
const fmt = n => n == null ? '—' : Number(n).toLocaleString('it-IT', {maximumFractionDigits: 2});

// Ratio to the creator's median: 40 + 20 × log10(ratio), 0-100. 1× = 40, 10× = 60, 100× = 80, 1.000× and over = 100.
// Calibrated on vidIQ outliers (127-686×), which the earlier log2 scale flattened to 100. (03/12/2026)
export const medianPoints = x => clamp(40 + 20 * Math.log10(x));
const SCALE = '1× = 40, 10× = 60, 100× = 80, 1.000× = 100.';
// A ratio is usable only when it is a finite number above zero; anything else (null, 0, negative, NaN, text) is missing data.
const usable = x => typeof x === 'number' && Number.isFinite(x) && x > 0;

function performance(c) {
  const out = v(c.metrics.outlier_score), views = v(c.metrics.views), fol = v(c.metrics.followers), med = v(c.metrics.channel_median_views);
  if (usable(out)) return {value: medianPoints(out), kind: 'misurato',
    reason: `${fmt(out)}× la mediana del creator (fonte: ${c.metrics.outlier_score.source}). ${SCALE}`};
  if (usable(views) && usable(med)) { const x = views / med;
    return {value: medianPoints(x), kind: 'stimato',
      reason: `${fmt(views)} visualizzazioni contro una mediana di canale di ${fmt(med)}: ${fmt(x)}×. ${SCALE}`}; }
  // Fallback without a median: a different measure (views per follower), kept on its own scale until it is verified.
  if (usable(views) && usable(fol)) { const r = views / fol;
    return {value: clamp(40 + 30 * Math.log10(r / 0.1)), kind: 'stimato',
      reason: `${fmt(views)} visualizzazioni con ${fmt(fol)} follower/iscritti: rapporto ${fmt(r)}. 0,1 = 40, 1 = 70, 10 = 100.`}; }
  const bad = [out, med, views, fol].some(x => x != null && !usable(x)) ? ' Valori nulli, zero o non validi ignorati.' : '';
  return {value: null, kind: null, reason: `Mancano dati: ${[!usable(views) && 'visualizzazioni', !usable(fol) && !usable(med) && !usable(out) && 'follower o mediana del canale'].filter(Boolean).join(' e ')}.${bad}`};
}

function crescita(c, now) {
  const q = c.qualitative.crescita_override;
  if (q?.score != null) return {value: q.score, kind: 'qualitativo', reason: `Valutazione: ${q.reason}`};
  if (!c.published_at) return {value: null, kind: null, reason: 'Manca la data di pubblicazione.'};
  const published = Date.parse(c.published_at);
  if (!Number.isFinite(published)) return {value: null, kind: null, reason: `Data di pubblicazione non valida: ${c.published_at}.`};
  const days = Math.max(0, (now - published) / 864e5), views = v(c.metrics.views);
  const value = clamp(100 * Math.exp(-days / 30));
  const speed = views != null && days >= 1 ? ` Velocità: ${fmt(Math.round(views / days))} visualizzazioni al giorno.` : '';
  return {value, kind: 'misurato', reason: `Pubblicato ${Math.round(days)} giorni fa: 0 giorni = 100, 30 giorni ≈ 37, 90 giorni ≈ 5.${speed}`};
}

function interesse(c) {
  const comments = v(c.metrics.comments), views = v(c.metrics.views);
  const qs = c.questions.length ? ` Domande ricorrenti annotate: ${c.questions.length}.` : '';
  const okComments = typeof comments === 'number' && Number.isFinite(comments) && comments >= 0;
  if (!okComments || !usable(views)) return {value: null, kind: null, reason: `Mancano ${!okComments ? 'i commenti' : 'le visualizzazioni'} (o non sono validi).${qs}`};
  const per1000 = comments / views * 1000;
  return {value: clamp(per1000 * 25), kind: 'stimato', reason: `${fmt(comments)} commenti su ${fmt(views)} visualizzazioni = ${fmt(per1000)} ogni 1.000 (4 o più = 100).${qs}`};
}

const judged = key => c => { const q = c.qualitative[key];
  return q?.score == null ? {value: null, kind: null, reason: 'Non ancora valutato.'}
    : {value: q.score, kind: 'qualitativo', reason: `${q.reason} (valutato da ${q.by}, ${q.at?.slice(0, 10)})`}; };

const RULES = {performance, crescita, interesse, tutorial: judged('tutorial'), italia: judged('italia'), monetizzazione: judged('monetizzazione')};

export function scoreCandidate(c, now = Date.now()) {
  const criteria = CRITERIA.map(k => ({...k, ...RULES[k.key](c, now)}));
  const have = criteria.filter(x => x.value != null), weight = have.reduce((s, x) => s + x.weight, 0);
  const total = weight ? Math.round(have.reduce((s, x) => s + x.value * x.weight, 0) / weight) : null;
  const complete = weight === 100;
  return {total, coverage: weight, complete, label: total == null ? 'senza dati' : complete ? 'completo' : `parziale: ${weight}% dei criteri`,
    criteria, computed_at: new Date(now).toISOString(),
    note: weight === 100 ? 'Tutti i criteri valutati.' : `Punteggio su ${weight}% del peso: mancano ${criteria.filter(x => x.value == null).map(x => x.label.toLowerCase()).join(', ')}.`};
}
