// Content Factory: the states of a project and the only transitions allowed between them (SPECIFICA TECNICA §13).
// A project lives in projects/content-factory/<slug>/project.json (git-ignored); every change is appended to
// approvals/history.json, so nothing is ever overwritten without a trace. Plain Node, no dependencies.
import {existsSync, mkdirSync, readFileSync, writeFileSync, renameSync} from 'node:fs';
import {join} from 'node:path';

export const STATES = ['idea', 'research_pending', 'research_ready', 'awaiting_research_approval', 'editorial_draft',
  'awaiting_editorial_approval', 'storyboard', 'awaiting_storyboard_approval', 'production', 'quality_check',
  'awaiting_final_approval', 'ready_to_publish', 'scheduled', 'published', 'analytics_pending', 'completed', 'rejected', 'error'];

// from -> allowed next states. A move out of an "awaiting_*" state is a decision: it needs `by` (who decided).
const NEXT = {
  idea: ['research_pending', 'rejected'],
  research_pending: ['research_ready', 'rejected'],
  research_ready: ['awaiting_research_approval', 'research_pending'],
  awaiting_research_approval: ['editorial_draft', 'research_pending', 'rejected'],       // G1
  editorial_draft: ['awaiting_editorial_approval'],
  awaiting_editorial_approval: ['storyboard', 'editorial_draft', 'rejected'],             // G2
  storyboard: ['awaiting_storyboard_approval'],
  awaiting_storyboard_approval: ['production', 'storyboard', 'rejected'],                 // G3
  production: ['quality_check'],
  quality_check: ['awaiting_final_approval', 'production'],
  awaiting_final_approval: ['ready_to_publish', 'production', 'rejected'],                // G4
  ready_to_publish: ['scheduled', 'awaiting_final_approval'],                             // G5: confirm publication
  scheduled: ['published', 'ready_to_publish'],
  published: ['analytics_pending'],
  analytics_pending: ['completed'],
  completed: [],
  rejected: ['idea'],                     // reopened only on purpose
  error: [],                              // leaves only back to the state it came from (recorded in `error_from`)
};
export const GATES = {awaiting_research_approval: 'G1', awaiting_editorial_approval: 'G2', awaiting_storyboard_approval: 'G3',
  awaiting_final_approval: 'G4', ready_to_publish: 'G5'};

export const factoryDir = root => join(root, 'projects', 'content-factory');
export const SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;
const projectDir = (root, slug) => { if (!SLUG.test(slug)) throw Error(`Slug non valido: ${slug}`); return join(factoryDir(root), slug); };

function writeAtomic(file, data) {
  mkdirSync(join(file, '..'), {recursive: true});
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 1) + '\n', 'utf8');
  renameSync(tmp, file);
}
const readJson = (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };

export function readProject(root, slug) {
  const file = join(projectDir(root, slug), 'project.json');
  if (!existsSync(file)) throw Error(`Nessun progetto ${slug}`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

function record(root, slug, entry) {
  const file = join(projectDir(root, slug), 'approvals', 'history.json');
  const list = readJson(file, []);
  list.push(entry);
  writeAtomic(file, list);
}

/** Create a project in state `idea` (never later: no project skips the early gates). */
export function createProject(root, {slug, title, topic = '', sources = [], profile = 'shorts', formats = [], candidate = null, by = 'antonio'}) {
  const dir = projectDir(root, slug);
  if (existsSync(join(dir, 'project.json'))) throw Error(`Il progetto ${slug} esiste già`);
  const now = new Date().toISOString();
  const project = {id: slug, slug, title, topic, state: 'idea', sources, created_at: now, updated_at: now,
    profile, formats, costs: {estimated_usd: 0, actual_usd: 0, items: []}, approvals: [], candidate, version: 1};
  writeAtomic(join(dir, 'project.json'), project);
  record(root, slug, {at: now, from: null, to: 'idea', by, note: 'progetto creato'});
  return project;
}

/** Move a project to `to` if the transition is allowed; decisions out of a gate need `by`. Returns the project. */
export function transition(root, slug, to, {by = null, note = ''} = {}) {
  if (!STATES.includes(to)) throw Error(`Stato sconosciuto: ${to}`);
  const project = readProject(root, slug), from = project.state;
  if (to === 'error') project.error_from = from;
  else if (from === 'error') { if (to !== project.error_from) throw Error(`Da error si torna solo a ${project.error_from}`); delete project.error_from; }
  else if (!NEXT[from].includes(to)) throw Error(`Passaggio non permesso: ${from} → ${to} (permessi: ${NEXT[from].join(', ') || 'nessuno'})`);
  const gate = GATES[from];
  if (gate && to !== 'error' && !by) throw Error(`${from} → ${to} è una decisione del gate ${gate}: serve chi decide (by)`);
  const now = new Date().toISOString();
  project.state = to; project.updated_at = now; project.version += 1;
  if (gate && to !== 'error') project.approvals.push({gate, decision: to, by, at: now, note, version: project.version});
  writeAtomic(join(projectDir(root, slug), 'project.json'), project);
  record(root, slug, {at: now, from, to, by, note, gate: gate ?? null});
  return project;
}

export const allowedNext = state => [...(NEXT[state] ?? [])];
