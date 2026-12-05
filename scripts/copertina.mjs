#!/usr/bin/env node
// Copertina "frame 0" per Reel/Short nello stile del canale: navy con griglia e scie di luce, icona del tool al centro,
// nome del tool in Archivo gigante, sottotitolo (la promessa) e handle. Tutto dentro la zona sicura delle app.
// Regole del canale: l'etichetta (es. GRATIS) solo se è vera; la pillola "Commenta PAROLA" solo se la chiedi con --parola.
//
//   node scripts/copertina.mjs --tool "NotebookLM" --sottotitolo "Riassume 50 PDF in 1 minuto" \
//        [--etichetta GRATIS] [--parola GUIDA] [--icona logo.png] [--handle @tuohandle] [--colore "#f5d33a"] [--seme 7] \
//        [--out copertina.png] [--video reel.mp4 --secondi 0.4 --video-out reel-con-copertina.mp4]
//
// --video: la copertina sostituisce i primi --secondi del video (l'audio resta intatto), così è il frame 0
// che YouTube e Instagram mostrano. Con --secondi 0 la copertina viene aggiunta PRIMA del video (allunga di 1 frame).
// Il browser: CHROME_PATH, oppure quello installato da `npm run setup` (.tools/browser).
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve, extname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
if (!arg('tool')) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 11).join('\n')); process.exit(1); }

const settings = (() => { try { return JSON.parse(readFileSync(join(root, 'settings/user.json'), 'utf8')); } catch { return {}; } })();
const o = {
  tool: arg('tool'), etichetta: arg('etichetta', ''), sottotitolo: arg('sottotitolo', ''),
  parola: arg('parola', ''), handle: arg('handle', settings.me?.handle ? '@' + settings.me.handle.replace(/^@/, '') : ''),
  colore: arg('colore', '#f5d33a'), seme: Number(arg('seme', 7)), icona: arg('icona'),
};
const out = resolve(arg('out', 'copertina.png'));
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const NAVY = '#0c1440';
const font = f => pathToFileURL(join(root, f)).href;
let icon = '';
if (o.icona) {
  const mime = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'}[extname(o.icona).toLowerCase()] || 'image/png';
  icon = `<img src="data:${mime};base64,${readFileSync(resolve(o.icona)).toString('base64')}">`;
} else icon = `<span class="glyph">${esc(o.tool.trim()[0]?.toUpperCase() || 'AI')}</span>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Archivo;src:url('${font('library/themes/editorial/fonts/files/Archivo-Variable.ttf')}');font-weight:100 900}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:${NAVY}}
body{--a:${o.colore};--n:${NAVY};position:relative;font-family:Archivo,sans-serif;color:#fff}
canvas{position:absolute;inset:0}
.ring{position:absolute;left:50%;top:740px;width:560px;height:560px;transform:translate(-50%,-50%);border-radius:50%;
  border:6px solid color-mix(in srgb,var(--a) 70%,#fff);box-shadow:0 0 60px var(--a),inset 0 0 60px color-mix(in srgb,var(--a) 60%,transparent);
  background:radial-gradient(circle,color-mix(in srgb,var(--a) 18%,var(--n)) 0%,var(--n) 70%)}
.icon{position:absolute;left:50%;top:740px;width:300px;height:300px;transform:translate(-50%,-50%);border-radius:72px;overflow:hidden;
  background:linear-gradient(145deg,#fff,#e9e6f2);box-shadow:0 0 0 6px #fff,0 0 80px 10px color-mix(in srgb,var(--a) 80%,#fff);display:flex;align-items:center;justify-content:center}
.icon img{width:100%;height:100%;object-fit:cover}
.glyph{font-weight:900;font-size:200px;color:var(--n)}
.title{position:absolute;left:40px;right:40px;top:1060px;display:flex;justify-content:center;align-items:stretch;gap:22px;white-space:nowrap}
.chip{font-weight:900;line-height:1.1;background:var(--a);color:var(--n);padding:4px 26px 0;border-radius:10px;box-shadow:0 0 40px var(--a)}
.name{font-weight:900;line-height:1.1;letter-spacing:-1px;color:#fff;padding-top:6px;text-shadow:0 0 34px color-mix(in srgb,var(--a) 85%,transparent),0 5px 0 rgba(0,0,0,.6)}
.sub{position:absolute;left:40px;right:40px;top:1262px;text-align:center;text-wrap:balance;font-weight:850;font-size:54px;letter-spacing:0;text-transform:uppercase;line-height:1.15;text-shadow:0 3px 12px #000}
.pill{position:absolute;left:50%;top:1405px;transform:translateX(-50%);white-space:nowrap;font-weight:750;font-size:44px;padding:16px 42px;border-radius:60px;
  background:rgba(255,255,255,.08);border:3px solid rgba(255,255,255,.85);backdrop-filter:blur(6px);box-shadow:0 0 30px rgba(255,255,255,.15)}
.pill b{color:var(--a);font-weight:900}
.handle{position:absolute;left:0;right:0;top:1505px;text-align:center;font-size:32px;font-weight:600;opacity:.65;letter-spacing:1px}
</style></head><body>
<canvas id="c" width="1080" height="1920"></canvas>
<div class="ring"></div><div class="icon">${icon}</div>
<div class="title" id="t">${o.etichetta ? `<span class="chip">${esc(o.etichetta)}</span>` : ''}<span class="name">${esc(o.tool)}</span></div>
<div class="sub">${esc(o.sottotitolo)}</div>
${o.parola ? `<div class="pill">Commenta <b>${esc(o.parola)}</b> →</div>` : ''}
<div class="handle">${esc(o.handle)}</div>
<script>
// Scie di luce e scintille, deterministiche (stesso --seme = stessa copertina).
let s=${o.seme}*9301+49297; const r=()=>(s=(s*9301+49297)%233280)/233280;
const c=document.getElementById('c').getContext('2d'), A=getComputedStyle(document.body).getPropertyValue('--a').trim();
const g=c.createRadialGradient(540,760,40,540,760,1100); g.addColorStop(0,'#1c2a6e'); g.addColorStop(.45,'#0c1440'); g.addColorStop(1,'#070b26');
c.fillStyle=g; c.fillRect(0,0,1080,1920);
// la griglia del canale, leggera
c.strokeStyle='rgba(255,255,255,.06)'; c.lineWidth=2; for(let x=0;x<=1080;x+=90){c.beginPath();c.moveTo(x,0);c.lineTo(x,1920);c.stroke();}
for(let y=0;y<=1920;y+=90){c.beginPath();c.moveTo(0,y);c.lineTo(1080,y);c.stroke();}
c.globalCompositeOperation='lighter';
const cols=[A,'#ffffff','#8fa8ff',A];
for(let i=0;i<9;i++){ const col=cols[i%cols.length], a0=r()*6.28, rad=320+r()*260, tilt=.35+r()*.5;
  c.beginPath(); for(let k=0;k<=120;k++){ const a=a0+k/120*(3+r()*.02); const wob=Math.sin(a*3+i)*30;
    const x=540+Math.cos(a)*(rad+wob)*1.15, y=760+Math.sin(a)*(rad+wob)*tilt*1.6-(k-60)*1.2; k?c.lineTo(x,y):c.moveTo(x,y);}
  for(const [w,al] of [[26,.05],[12,.12],[4,.55],[1.5,.9]]){c.strokeStyle=col;c.globalAlpha=al;c.lineWidth=w;c.stroke();}}
for(let i=0;i<140;i++){const x=r()*1080,y=200+r()*1300,z=r()*3+.5;c.globalAlpha=.25+r()*.6;c.fillStyle=r()<.5?'#fff':A;c.beginPath();c.arc(x,y,z,0,6.28);c.fill();}
c.globalAlpha=1; c.globalCompositeOperation='source-over';
const v=c.createLinearGradient(0,1000,0,1920); v.addColorStop(0,'rgba(7,11,38,0)'); v.addColorStop(.35,'rgba(7,11,38,.75)'); v.addColorStop(1,'rgba(7,11,38,.95)');
c.fillStyle=v; c.fillRect(0,1000,1080,920);
// Titolo: il più grande possibile entro 1000 px.
document.fonts.ready.then(()=>{const t=document.getElementById('t');let f=150;do{t.style.fontSize=f+'px';f-=4;}while(t.scrollWidth>1000&&f>60);document.title='ok';});
</script></body></html>`;

const dir = mkdtempSync(join(tmpdir(), 'copertina-'));
const page = join(dir, 'copertina.html');
writeFileSync(page, html);
let chrome = process.env.CHROME_PATH;
if (!chrome) { try { chrome = (await import(pathToFileURL(join(root, 'pipeline/tools.mjs')).href)).browserBinary(); } catch {} }
if (!chrome || !existsSync(chrome)) { console.error('Browser non trovato: esegui `npm run setup` oppure imposta CHROME_PATH.'); process.exit(1); }
const shot = spawnSync(chrome, ['--headless', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1',
  `--screenshot=${out}`, '--window-size=1080,1920', '--virtual-time-budget=3000', pathToFileURL(page).href], {encoding: 'utf8'});
if (!existsSync(out)) { console.error('Screenshot non riuscito:\n' + (shot.stderr || '').slice(-800)); process.exit(1); }
console.log(`Copertina: ${out}`);

const video = arg('video');
if (video) {
  const secs = Number(arg('secondi', 0.4)), dest = resolve(arg('video-out', video.replace(/(\.\w+)$/, '-copertina$1')));
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', video], {encoding: 'utf8'}).stdout.trim().split(',');
  const [w, h, rate] = [probe[0], probe[1], probe[2] || '30'];
  const scale = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${rate}`;
  const args = secs > 0
    ? ['-i', video, '-loop', '1', '-t', String(secs), '-i', out, '-filter_complex', `[1:v]${scale}[cv];[0:v][cv]overlay=enable='lt(t,${secs})':eof_action=pass,format=yuv420p[v]`, '-map', '[v]', '-map', '0:a?']
    : ['-loop', '1', '-t', '0.05', '-i', out, '-i', video, '-f', 'lavfi', '-t', '0.05', '-i', 'anullsrc=r=48000:cl=stereo',
       '-filter_complex', `[0:v]${scale}[a];[1:v]${scale}[b];[a][2:a][b][1:a]concat=n=2:v=1:a=1[v][au]`, '-map', '[v]', '-map', '[au]'];
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args, '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', dest], {stdio: 'inherit'});
  if (r.status) process.exit(r.status);
  console.log(`Video con copertina al frame 0: ${dest}`);
}
