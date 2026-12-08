// Self-test of the carousel rules: node pipeline/carosello/selftest.mjs (no files, no network, no browser).
import assert from 'node:assert/strict';
import {check} from './check.mjs';
import {pagina} from './render.mjs';

const base = () => ({fonte: 'scheda prova', slide: [
  {tipo: 'copertina', titolo: 'Fattura gratis in 5 minuti?'}, {tipo: 'problema', titolo: 'La promessa', testo: 'x'},
  {tipo: 'passo', n: 1, titolo: 'Uno'}, {tipo: 'passo', n: 2, titolo: 'Due'}, {tipo: 'prezzo', valore: '12 €/mese'},
  {tipo: 'verdetto', funziona: 'Sì', costo: '12 €', fatica: 'Bassa'}, {tipo: 'cta', parola: 'GUIDA'}]});
const run = m => { const c = base(); m(c); return check(c); };
const has = (r, re) => r.errors.some(e => re.test(e));
let n = 0; const t = (name, fn) => { fn(); n++; console.log(`✓ ${name}`); };

t('a complete carousel passes', () => assert.equal(run(() => {}).ok, true));
t('fewer than 6 slides is refused', () => assert.ok(has(run(c => c.slide.splice(1, 2)), /da 6 a 8/)));
t('more than 8 slides is refused', () => assert.ok(has(run(c => c.slide.splice(1, 0, ...c.slide.slice(1, 3))), /da 6 a 8/)));
t('it opens with the cover', () => assert.ok(has(run(c => c.slide.reverse()), /copertina/)));
t('it closes with the cta', () => assert.ok(has(run(c => c.slide.pop() && c.slide.push({tipo: 'lista', titolo: 'x'})), /cta/)));
t('[DA VERIFICARE] blocks publication', () => assert.ok(has(run(c => (c.slide[5].fatica = '[DA VERIFICARE]')), /DA VERIFICARE/)));
t('unknown slide types are refused', () => assert.ok(has(run(c => (c.slide[2].tipo = 'boh')), /sconosciuto/)));
t('one ask only', () => assert.ok(has(run(c => c.slide.splice(5, 0, {tipo: 'cta'})), /una sola/)));
t('text is escaped, never markup', () => assert.ok(!pagina({}, {tipo: 'problema', titolo: '<b>x', testo: '<script>'}, 1, 7, {dir: '.', font: '/a.ttf'}).includes('<script>alert')
  && pagina({}, {tipo: 'problema', titolo: 'x', testo: '<img src=x>'}, 1, 7, {dir: '.', font: '/a.ttf'}).includes('&lt;img')));
t('**word** becomes the yellow highlighter', () => assert.ok(pagina({}, {tipo: 'problema', titolo: 'x', testo: 'un **abbonamento**'}, 1, 7, {dir: '.', font: '/a.ttf'}).includes('<mark>abbonamento</mark>')));
console.log(`${n} prove superate`);
