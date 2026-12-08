#!/usr/bin/env node
// Publication of a Content Factory project: Instagram Reel through Zernio, YouTube Short through Buffer (both free plans).
//   npm run pubblica -- verifica                      keys, accounts and Buffer field names; sends nothing
//   npm run pubblica -- <slug>                        checks publish/publish.json and says what it would do; sends nothing
//   npm run pubblica -- <slug> --conferma [--by antonio]   schedules the posts (gate G5) -> state "scheduled"
// The spec is projects/content-factory/<slug>/publish/publish.json (format in pipeline/publish/model.mjs).
// Optional choices in settings/user.json: {"publish": {"instagramAccount": "…", "bufferOrganization": "…", "youtubeChannel": "…"}};
// without them the only connected account is used. Statistics: npm run statistiche.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {settings} from './settings.mjs';
import {envKey, zernio, buffer} from './publish/clients.mjs';
import {publish, resolveTargets} from './publish/run.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const slug = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--by');
const prefs = settings().publish ?? {};

// The field names this code sends to Buffer's createPost; checked against Buffer's own schema by "verifica".
const BUFFER_FIELDS = ['channelId', 'text', 'schedulingType', 'mode', 'dueAt', 'assets', 'metadata'];

async function verify() {
  const zk = envKey(root, 'ZERNIO_API_KEY'), bk = envKey(root, 'BUFFER_API_KEY');
  console.log(`${zk ? '✓' : '✗'} ZERNIO_API_KEY ${zk ? 'presente' : 'mancante in .env.local'}`);
  console.log(`${bk ? '✓' : '✗'} BUFFER_API_KEY ${bk ? 'presente' : 'mancante in .env.local (publish.buffer.com/settings/api)'}`);
  if (!zk || !bk) process.exit(1);
  const services = {zernio: zernio(zk), buffer: buffer(bk)};
  const t = await resolveTargets(services, ['instagram', 'youtube'], prefs);
  console.log(`✓ Instagram: ${t.instagram.name} (Zernio)`);
  console.log(`✓ YouTube: ${t.youtube.name} (Buffer)`);
  const fields = await services.buffer.introspect('CreatePostInput');
  const missing = BUFFER_FIELDS.filter(f => !fields.includes(f));
  console.log(missing.length ? `✗ Buffer non conosce più questi campi: ${missing.join(', ')}` : '✓ Buffer: i campi di createPost corrispondono');
  if (missing.length) process.exit(1);
}

try {
  if (!slug) { console.log('npm run pubblica -- verifica | <slug> [--conferma --by antonio]'); process.exit(1); }
  if (slug === 'verifica') await verify();
  else {
    const confirm = Boolean(flag('--conferma'));
    const by = confirm ? (typeof flag('--by') === 'string' ? flag('--by') : 'antonio') : null;
    const services = {zernio: zernio(envKey(root, 'ZERNIO_API_KEY')), buffer: buffer(envKey(root, 'BUFFER_API_KEY'))};
    await publish({root, slug, services, prefs, confirm, by});
  }
} catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
