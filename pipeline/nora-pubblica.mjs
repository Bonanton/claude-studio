#!/usr/bin/env node
// Publication of a Nora Studio episode, launched by the dashboard's "Pubblica" panel (Nora Studio never sees the keys).
//   node pipeline/nora-pubblica.mjs <episode>/pubblica/pubblica.json              checks and says what it would do; sends nothing
//   node pipeline/nora-pubblica.mjs <spec> --conferma --by antonio                schedules posts and automations (gate G5)
//   node pipeline/nora-pubblica.mjs <spec> --segui                                 post out? link, failures, statistics at 24h/3g/7g
//   node pipeline/nora-pubblica.mjs canali                                        where each network would go; sends nothing
// The last line is "@@ESITO <json>" for the dashboard. Format of the spec and rules: pipeline/publish/nora.mjs.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {settings} from './settings.mjs';
import {envKey, zernio, buffer} from './publish/clients.mjs';
import {publish, follow, routes, SOCIAL, NAMES} from './publish/nora.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const target = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--by');
const prefs = settings().publish ?? {};
const out = obj => console.log('@@ESITO ' + JSON.stringify(obj));

try {
  if (!target) { console.log('node pipeline/nora-pubblica.mjs canali | <pubblica.json> [--conferma --by antonio]'); process.exit(1); }
  const services = {zernio: zernio(envKey(root, 'ZERNIO_API_KEY')), buffer: buffer(envKey(root, 'BUFFER_API_KEY'))};
  if (target === 'canali') {
    const canali = {};
    for (const s of SOCIAL) {
      try { const t = (await routes(services, [s], prefs))[s]; canali[s] = {via: t.via, account: t.name}; }
      catch (e) { canali[s] = {errore: e.message}; }
      console.log(`${NAMES[s]}: ${canali[s].via ? `${canali[s].account} via ${canali[s].via}` : canali[s].errore}`);
    }
    out({ok: true, canali});
  } else if (args.includes('--segui')) {
    const r = await follow({specFile: resolve(target), services, log: console.log});
    for (const e of r.errori) console.log(`✗ ${e}`);
    out(r);
  } else {
    const confirm = Boolean(flag('--conferma'));
    const by = confirm ? (typeof flag('--by') === 'string' ? flag('--by') : null) : null;
    const r = await publish({specFile: resolve(target), services, prefs, confirm, by, firma: settings().me?.name, log: console.log});
    for (const e of r.errors) console.log(`✗ ${e}`);
    for (const w of r.warnings) console.log(`⚠ ${w}`);
    for (const p of r.plan) console.log(`${p.fatto ? '✓' : '→'} ${p.nome} su ${p.account} via ${p.via}, ${p.quando}`);
    out({ok: r.ok, sent: r.sent, complete: r.complete, plan: r.plan, errors: r.errors, warnings: r.warnings, social: r.result.social});
    if (!r.ok) process.exitCode = 2;
  }
} catch (e) {
  console.log(`✗ ${e.message}`);
  out({ok: false, errors: [e.message]});
  process.exit(1);
}
