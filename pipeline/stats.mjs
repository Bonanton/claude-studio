#!/usr/bin/env node
// Statistics of published Content Factory projects (free: Zernio and Buffer analytics already in the plans).
//   npm run statistiche              every project in "scheduled" or "analytics_pending"
//   npm run statistiche -- <slug>    one project
// For each: marks it "published" when every post is out, takes the 24h, 3-day and 7-day snapshots (views, likes,
// comments, shares, saves, reach where the platform gives them) into publish/analytics.json, completes it after the
// 7-day one, and rewrites projects/content-factory/statistiche.csv. Run it once a day (by hand or on a schedule);
// a late run takes the latest snapshot due. Both services refresh their numbers about once a day.
import {existsSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {factoryDir, readProject} from './factory-states.js';
import {envKey, zernio, buffer} from './publish/clients.mjs';
import {follow, rows} from './publish/run.mjs';
import * as M from './publish/model.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const all = existsSync(factoryDir(root)) ? readdirSync(factoryDir(root), {withFileTypes: true}).filter(d => d.isDirectory()).map(d => d.name) : [];
const only = process.argv[2];
const active = (only ? [only] : all).filter(s => { try { return ['scheduled', 'analytics_pending'].includes(readProject(root, s).state); } catch { return false; } });

try {
  if (active.length) {
    const zk = envKey(root, 'ZERNIO_API_KEY'), bk = envKey(root, 'BUFFER_API_KEY');
    const services = {zernio: zk ? zernio(zk) : null, buffer: bk ? buffer(bk) : null};
    for (const slug of active) {
      try { console.log(await follow({root, slug, services})); } catch (e) { console.error(`✗ ${slug}: ${e.message}`); }
    }
  } else console.log(only ? `${only} non è in attesa di pubblicazione o statistiche` : 'Nessun progetto programmato o in attesa di statistiche');
  const table = rows(root, all);
  if (table.length) { writeFileSync(M.paths(root, '_').csv, M.csv(table), 'utf8'); console.log(`Riepilogo: ${join('projects', 'content-factory', 'statistiche.csv')} (${table.length} righe)`); }
} catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
