#!/usr/bin/env node
// Upload a local file to Zernio media storage and print its public URL (for posts on Zernio and Buffer).
//   node scripts/zernio-upload.mjs <file>
// Needs ZERNIO_API_KEY in .env.local (never printed). Flow: POST /v1/media/presign -> PUT the bytes -> publicUrl.
// The URL lives in temporary storage for 7 days; creating a post that uses it copies it to permanent storage.
import {readFileSync, statSync} from 'node:fs';
import {basename, extname, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/zernio-upload.mjs <file>'); process.exit(2); }
const env = readFileSync(join(root, '.env.local'), 'utf8').split(/\r?\n/).find(l => l.startsWith('ZERNIO_API_KEY='));
const key = env?.slice('ZERNIO_API_KEY='.length).trim();
if (!key) { console.error('ZERNIO_API_KEY missing in .env.local'); process.exit(1); }
const types = {'.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf'};
const contentType = types[extname(file).toLowerCase()];
if (!contentType) { console.error(`Unsupported file type: ${extname(file)}`); process.exit(1); }

const r = await fetch('https://zernio.com/api/v1/media/presign', {method: 'POST', headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
  body: JSON.stringify({filename: basename(file).replace(/[^\w.-]+/g, '_'), contentType})});
if (!r.ok) { console.error(`presign failed: HTTP ${r.status} ${await r.text()}`); process.exit(1); }
const {uploadUrl, publicUrl} = await r.json();
const put = await fetch(uploadUrl, {method: 'PUT', headers: {'Content-Type': contentType}, body: readFileSync(file)});
if (!put.ok) { console.error(`upload failed: HTTP ${put.status}`); process.exit(1); }
const check = await fetch(publicUrl, {method: 'HEAD'});
console.error(`uploaded ${(statSync(file).size / 1e6).toFixed(1)} MB, public check HTTP ${check.status}`);
console.log(publicUrl);
