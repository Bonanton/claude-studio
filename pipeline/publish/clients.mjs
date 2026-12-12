// The two services, nothing else: Zernio (Instagram, Facebook, TikTok, comment automations) and Buffer (YouTube, TikTok).
// printed. `fetch` is injectable so the self-test runs offline with fake answers.
//   ZERNIO_API_KEY   Zernio API v1 (supported until 7 March 2027; move this file to v2 before then)
//   BUFFER_API_KEY   Buffer personal key (publish.buffer.com/settings/api), GraphQL on api.buffer.com
import {readFileSync, statSync} from 'node:fs';
import {basename, extname, join} from 'node:path';

export function envKey(root, name) {
  if (process.env[name]) return process.env[name].trim();
  try {
    for (const line of readFileSync(join(root, '.env.local'), 'utf8').split(/\r?\n/)) {
      const [k, ...v] = line.split('=');
      if (k.trim() === name && v.join('=').trim()) return v.join('=').trim().replace(/^["']|["']$/g, '');
    }
  } catch {}
  return null;
}

const TYPES = {'.mp4': 'video/mp4', '.mov': 'video/quicktime', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png'};
// A GraphQL string literal (JSON strings are valid GraphQL strings); ids only, so the input type names need no guessing.
const lit = v => JSON.stringify(String(v));
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function zernio(key, {fetch = globalThis.fetch, readFile = readFileSync} = {}) {
  if (!key) throw Error('ZERNIO_API_KEY mancante in .env.local');
  const API = 'https://zernio.com/api/v1';
  async function call(method, path, body, headers = {}) {
    const r = await fetch(`${API}${path}`, {method, headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers},
      body: body ? JSON.stringify(body) : undefined});
    const text = await r.text();
    let json = {}; try { json = text ? JSON.parse(text) : {}; } catch {}
    if (r.status === 402) throw Error(`Zernio ${path}: ${json.error ?? 'pagamento richiesto'} (${json.code ?? 402})`);
    if (!r.ok) throw Error(`Zernio ${method} ${path}: HTTP ${r.status} ${json.error ?? json.message ?? text.slice(0, 200)}`);
    return {status: r.status, json};
  }
  return {
    /** Connected Instagram accounts: [{id, username}]. */
    async accounts(platform) {
      const {json} = await call('GET', `/accounts?platform=${platform}`);
      return (json.accounts ?? []).map(a => ({id: a._id ?? a.id, username: a.username ?? a.displayName}));
    },
    /** Local file -> public URL (temporary storage for 7 days, kept for good once a post uses it). */
    async upload(file) {
      const contentType = TYPES[extname(file).toLowerCase()];
      if (!contentType) throw Error(`Tipo di file non supportato: ${file}`);
      const {json} = await call('POST', '/media/presign', {filename: basename(file).replace(/[^\w.-]+/g, '_'), contentType});
      const put = await fetch(json.uploadUrl, {method: 'PUT', headers: {'Content-Type': contentType}, body: readFile(file)});
      if (!put.ok) throw Error(`Upload su Zernio non riuscito: HTTP ${put.status}`);
      return json.publicUrl;
    },
    /** Schedule a post. Same idempotency key on a retry = no duplicate. A 409 (same content, same account, 24 h) is a duplicate too. */
    async createPost(body, idempotencyKey) {
      const {status, json} = await call('POST', '/posts', body, {'Idempotency-Key': idempotencyKey});
      const post = json.post ?? json;
      return {id: post._id ?? post.id, status: post.status, replay: status === 200};
    },
    /** {status: scheduled|publishing|published|partial|failed|…, url, publishedAt, error} */
    async getPost(id) {
      const {json} = await call('GET', `/posts/${id}`);
      const post = json.post ?? json, p = (post.platforms ?? [])[0] ?? {};
      return {status: p.status ?? post.status, url: p.platformPostUrl ?? null, publishedAt: p.publishedAt ?? post.publishedAt ?? null,
        error: p.errorMessage ?? null};
    },
    /** The profile the accounts belong to: the only one, or the default one. */
    async profileId() {
      const {json} = await call('GET', '/profiles');
      const list = json.profiles ?? [];
      const pick = list.length === 1 ? list[0] : list.find(p => p.isDefault);
      if (!pick) throw Error(`Zernio ha ${list.length} profili e nessuno predefinito`);
      return pick._id ?? pick.id;
    },
    /** Comment-to-DM (or public reply only) automation, bound to a Zernio post: it arms itself when the post goes out. */
    async createAutomation(body) {
      const {json} = await call('POST', '/comment-automations', body);
      const a = json.automation ?? json;
      return {id: a._id ?? a.id, active: a.isActive};
    },
    /** Metrics of one post (lifetime totals). null when Zernio has none yet. */
    async analytics(postId) {
      const {json} = await call('GET', `/analytics?postId=${encodeURIComponent(postId)}`);
      const row = (json.posts ?? [json])[0];
      return row?.analytics ?? null;
    },
  };
}

export function buffer(key, {fetch = globalThis.fetch, wait = sleep} = {}) {
  if (!key) throw Error('BUFFER_API_KEY mancante in .env.local (crea la chiave su publish.buffer.com/settings/api)');
  async function gql(query, variables = {}) {
    const r = await fetch('https://api.buffer.com', {method: 'POST', headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({query, variables})});
    const json = await r.json().catch(() => ({}));
    if (!r.ok || json.errors?.length) throw Error(`Buffer: ${json.errors?.map(e => e.message).join('; ') || `HTTP ${r.status}`}`);
    return json.data;
  }
  return {
    gql,
    async organizations() {
      const d = await gql('query { account { organizations { id name } } }');
      return d.account.organizations;
    },
    async channels(organizationId) {
      const d = await gql(`query { channels(input: {organizationId: ${lit(organizationId)}}) { id name service isDisconnected } }`);
      return d.channels;
    },
    /** Public URL -> Buffer asset id, waiting until it is ready (Buffer holds the request up to 60 s, then we poll). */
    async uploadFromUrl(url, name, organizationId) {
      const r = await fetch('https://uploads.buffer.com/uploads/url', {method: 'POST',
        headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'wait=60'},
        body: JSON.stringify({url, metadata: {name, organizationId}})});
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(`Upload su Buffer non riuscito: HTTP ${r.status} ${json.error ?? ''}`.trim());
      let {id, status} = json;
      for (let delay = 5000, waited = 0; status === 'processing'; delay = Math.min(delay * 2, 60000)) {
        if (waited > 20 * 60000) throw Error('Buffer sta ancora elaborando il video dopo 20 minuti: riprova più tardi');
        await wait(delay); waited += delay;
        const d = await gql(`query { assets(input: {organizationId: ${lit(organizationId)}, ids: [${lit(id)}]}) { edges { node { id status } } } }`);
        status = d.assets.edges[0]?.node?.status ?? 'failed';
      }
      if (status !== 'ready') throw Error(`Buffer non ha accettato il video (stato ${status})`);
      return id;
    },
    async createPost(input) {
      const d = await gql(`mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) {
        __typename ... on PostActionSuccess { post { id status dueAt } } ... on MutationError { message } } }`, {input});
      const res = d.createPost;
      if (!res.post) throw Error(`Buffer ha rifiutato il post: ${res.message ?? res.__typename}`);
      return {id: res.post.id, status: res.post.status};
    },
    /** {status: scheduled|sent|error|…, url, publishedAt, error, metrics} */
    async getPost(id) {
      const d = await gql(`query { post(input: {id: ${lit(id)}}) { id status sentAt externalLink
        error { message } metrics { type value } metricsUpdatedAt } }`);
      const p = d.post;
      return {status: String(p.status).toLowerCase(), url: p.externalLink ?? null, publishedAt: p.sentAt ?? null,
        error: p.error?.message ?? null, metrics: p.metrics, metricsUpdatedAt: p.metricsUpdatedAt ?? null};
    },
    /** Read-only check that the field names this code sends still exist (run on the first real use). */
    async introspect(typeName) {
      const d = await gql('query T($n: String!) { __type(name: $n) { inputFields { name } fields { name } } }', {n: typeName});
      return (d.__type?.inputFields ?? d.__type?.fields ?? []).map(f => f.name);
    },
  };
}

export const fileSizeMb = f => statSync(f).size / 1e6;
