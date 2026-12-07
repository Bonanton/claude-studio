// Self-test of the guide's G2 rules: node pipeline/guide/selftest.mjs (no files, no network).
import assert from 'node:assert/strict';
import {check} from './check.mjs';
import {SECTION_KEYS} from './model.mjs';

const claims = new Map([
  ['k1', {id: 'k1', status: 'verificato', nature: 'fatto', key: true, text: 'Claude è disponibile in Italia.'}],
  ['k2', {id: 'k2', status: 'verificato', nature: 'dichiarazione', text: 'Il produttore dice che le clip durano 6 secondi.'}],
  ['k3', {id: 'k3', status: 'da_verificare', nature: 'ipotesi', text: 'Forse funziona in italiano.'}],
  ['k4', {id: 'k4', status: 'contraddetto', nature: 'dichiarazione', text: 'Si installa sul piano Free.'}],
  ['k5', {id: 'k5', status: 'verificato', nature: 'fatto', text: '100 crediti gratuiti ai nuovi account.'}],
]);
const base = () => ({title: 't', subtitle: 's', privacy_url: '/privacy',
  sections: Object.fromEntries(SECTION_KEYS.map(k => [k, [{kind: 'fatto', claims: ['k1'], text: 'ok'}]]))});
const run = (mutate) => { const g = base(); mutate(g); return check({guide: g, claims}); };
const has = (r, re) => r.errors.some(e => re.test(e));
let n = 0; const t = (name, fn) => { fn(); n++; console.log(`✓ ${name}`); };

t('a complete guide passes', () => assert.equal(run(() => {}).ok, true));
t('privacy link is required', () => assert.ok(has(run(g => delete g.privacy_url), /privacy/)));
t('every section is required', () => assert.ok(has(run(g => delete g.sections.limiti), /limiti/)));
t('a contradicted claim is refused', () => assert.ok(has(run(g => g.sections.accesso.push({kind: 'da_provare', claims: ['k4'], text: 'x'})), /contraddetta/)));
t('an unverified claim cannot be a fact', () => assert.ok(has(run(g => g.sections.esempi.push({kind: 'fatto', claims: ['k3'], text: 'x'})), /da_provare/)));
t('a maker claim cannot be a fact', () => assert.ok(has(run(g => g.sections.esempi.push({kind: 'fatto', claims: ['k2'], text: 'x'})), /produttore/)));
t('a maker claim is fine as produttore', () => assert.equal(run(g => g.sections.esempi.push({kind: 'produttore', claims: ['k2'], text: 'x'})).ok, true));
t('"gratis" needs a verified claim saying so', () => assert.ok(has(run(g => g.sections.consigli.push({kind: 'consiglio', text: 'È gratis.'})), /gratis/)));
t('"gratuiti" with the claim behind it passes', () => assert.equal(run(g => g.sections.costi.push({kind: 'fatto', claims: ['k5'], text: 'Ci sono crediti gratuiti.'})).ok, true));
t('advice cannot state prices without a claim', () => assert.ok(has(run(g => g.sections.consigli.push({kind: 'consiglio', text: 'Costa 10 €.'})), /prezzi/)));
t('an untested prompt must say so', () => assert.ok(has(run(g => g.sections.prompt.push({kind: 'consiglio', type: 'prompt', prompt: 'x'})), /prompt/)));
t('affiliate links need a disclosure', () => assert.ok(has(run(g => g.sections.alternative.push({kind: 'consiglio', text: 'x', links: [{url: 'https://a.b', affiliate: true}]})), /affiliate_disclosure/)));
t('unknown claim ids are refused', () => assert.ok(has(run(g => g.sections.esempi.push({kind: 'fatto', claims: ['k99'], text: 'x'})), /non esiste/)));
const tried = (tested, extra = {}) => run(g => g.sections.esempi.push({kind: 'provato', text: 'Clip fatta con 87 crediti.', tested, ...extra}));
t('a tried block with date and result passes, numbers included', () => assert.equal(tried({date: '2026-12-06', result: 'Clip di 6 s, 87 crediti.'}).ok, true));
t('a tried block needs a test record', () => assert.ok(has(tried(undefined), /tested/)));
t('a tried block needs a real date', () => assert.ok(has(tried({date: '6/12/2026', result: 'x'}), /AAAA-MM-GG/)));
t('an impossible date is refused', () => assert.ok(has(tried({date: '2026-02-30', result: 'x'}), /AAAA-MM-GG/)));
t('a test cannot be in the future', () => assert.ok(has(check({guide: (() => { const g = base(); g.sections.esempi.push({kind: 'provato', text: 'x', tested: {date: '2026-12-08', result: 'x'}}); return g; })(), claims}, {today: '2026-12-07'}), /futuro/)));
t('a tried block needs a result', () => assert.ok(has(tried({date: '2026-12-06', result: ' '}), /result/)));
t('"tested" on another kind is refused', () => assert.ok(has(run(g => g.sections.prompt.push({kind: 'consiglio', type: 'prompt', prompt: 'x', tested: true})), /tested/)));
t('a tried prompt passes', () => assert.equal(run(g => g.sections.prompt.push({kind: 'provato', type: 'prompt', prompt: 'x', tested: {date: '2026-12-06', result: 'ok'}})).ok, true));
t('one free test does not make it "gratis"', () => assert.ok(has(tried({date: '2026-12-06', result: 'x'}, {text: 'È gratis.'}), /gratis/)));
t('a tried block cannot cite a contradicted claim', () => assert.ok(has(tried({date: '2026-12-06', result: 'x'}, {claims: ['k4']}), /contraddetta/)));
console.log(`${n} test superati`);
