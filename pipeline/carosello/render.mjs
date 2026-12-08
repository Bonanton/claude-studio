// Carosello Instagram (4:5, 1080x1350) of Nora Zero Sbatti: one HTML page per slide, drawn from carosello.json.
// The agent writes only the JSON (same idea as NoraKit): the look lives here. Plain Node, no dependencies.
import {readFileSync, existsSync} from 'node:fs';
import {resolve, extname} from 'node:path';
import {pathToFileURL} from 'node:url';

export const W = 1080, H = 1350;
export const TYPES = ['copertina', 'problema', 'passo', 'lista', 'prezzo', 'verdetto', 'cta'];
// The channel's look, same as scripts/copertina.mjs: navy with dots, yellow accent, Archivo; red only for warnings and stamps.
const ST0 = {sfondo: '#0c1440', pannello: '#141f5a', bordo: '#26327c', testo: '#fff', tenue: '#aab3d9',
  accento: '#f5d33a', accento2: '#ff4d4d', ok: '#c8f542', blu: '#3d5bff'};
const esc = s => String(s ?? '').replace(/[&<>"]/g, x => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[x]);
// **parola** → evidenziatore giallo; [DA VERIFICARE] → bollino rosso, così non sfugge in revisione.
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<mark>$1</mark>').replace(/\[DA VERIFICARE\]/g, '<span class="dv">DA VERIFICARE</span>').replace(/\n/g, '<br>');
const tit = (t, acc) => esc(t).split(/(\s+)/).map(w => acc && acc.toLowerCase().split(/\s+/).includes(w.toLowerCase().replace(/[^\wÀ-ÿ€$%]/g, '')) ? `<em>${w}</em>` : w).join('');
const imgIn = dir => f => { const p = resolve(dir, f); if (!existsSync(p)) return `<div class="noimg">screenshot: ${esc(f)}</div>`;
  const m = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'}[extname(p).toLowerCase()] || 'image/png';
  return `<img class="shot" src="data:${m};base64,${readFileSync(p).toString('base64')}">`; };

const corpo = (s, i, n, dir) => {
  const img = imgIn(dir);
  switch (s.tipo) {
    case 'copertina': return `<div class="cop">
      ${s.sopra ? `<div class="badge">${esc(s.sopra)}</div>` : ''}
      <h1 class="big">${tit(s.titolo, s.accento)}</h1>
      ${s.sotto ? `<p class="sub">${md(s.sotto)}</p>` : ''}</div>`;
    case 'problema': return `<h1>${tit(s.titolo, s.accento)}</h1><p class="txt">${md(s.testo)}</p>`;
    case 'passo': return `<div class="num">${esc(s.n ?? i)}</div><h1>${tit(s.titolo, s.accento)}</h1>
      ${s.testo ? `<p class="txt">${md(s.testo)}</p>` : ''}${s.img ? img(s.img) : ''}`;
    case 'lista': return `<h1>${tit(s.titolo, s.accento)}</h1><ul>${(s.voci || []).map(v =>
      `<li><b class="${v.ok === false ? 'no' : 'si'}">${v.ok === false ? '✗' : '✓'}</b><span>${md(v.t)}</span></li>`).join('')}</ul>`;
    case 'prezzo': return `<div class="pz"><div class="pill">${esc((s.etichetta || 'Costo').toUpperCase())}</div>
      <div class="val">${md(s.valore)}</div>${s.nota ? `<p class="txt c">${md(s.nota)}</p>` : ''}</div>`;
    case 'verdetto': return `<h1>${tit(s.titolo || 'Il verdetto', 'verdetto')}</h1><div class="ver">
      ${[['Funziona?', s.funziona], ['Costo', s.costo], ['Fatica', s.fatica]].map(([d, r]) =>
        `<div class="riga"><span>${d}</span><strong>${md(r || '—')}</strong></div>`).join('')}</div>
      ${s.timbro ? `<div class="timbro">${esc(s.timbro)}</div>` : ''}`;
    case 'cta': return `<div class="cta"><p class="sopra">${esc(s.testo || 'Vuoi la guida passo passo?')}</p>
      <div class="kw-l">Commenta</div><div class="kw">${esc(s.parola || 'GUIDA')}</div>
      ${s.sotto ? `<p class="sub">${md(s.sotto)}</p>` : ''}</div>`;
    default: throw Error(`Tipo di slide sconosciuto: ${s.tipo}`);
  }
};

export const pagina = (c, s, i, n, {dir, font}) => { const ST = {...ST0, ...(c.stile || {})}; return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Archivo;src:url('${pathToFileURL(font).href}');font-weight:100 900}
*{box-sizing:border-box}html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
body{background:${ST.sfondo};background-image:radial-gradient(${ST.bordo} 1.6px,transparent 1.6px);background-size:44px 44px;
  color:${ST.testo};font-family:Archivo,'Segoe UI',Arial,sans-serif;position:relative}
.top{position:absolute;top:0;left:0;right:0;height:96px;background:${ST.accento};color:${ST.sfondo};display:flex;align-items:center;
  justify-content:space-between;padding:0 56px;font-family:Archivo;font-weight:900;font-size:40px;letter-spacing:1px}
.top small{font-weight:800;font-size:30px}
.cop{display:flex;flex-direction:column}
.box{position:absolute;top:150px;left:72px;right:72px;bottom:150px;display:flex;flex-direction:column;justify-content:center}
h1{font-family:Archivo;font-weight:900;font-size:84px;line-height:1.04;margin:0 0 34px;text-transform:uppercase;letter-spacing:1px}
h1.big{font-size:112px}
em{font-style:normal;color:${ST.accento}}
mark{background:${ST.accento};color:${ST.sfondo};padding:0 10px;border-radius:6px}
.txt{font-size:46px;line-height:1.35;margin:0;font-weight:500;color:#e9e9f2}.txt.c{text-align:center;color:${ST.tenue}}
.badge{align-self:flex-start;background:${ST.accento2};color:#fff;font-family:Archivo;font-weight:900;font-size:46px;padding:8px 28px;border-radius:12px;
  transform:rotate(-3deg);margin-bottom:40px}
.sub{font-size:46px;line-height:1.3;font-weight:700;color:${ST.tenue};margin:0}
.num{font-family:Archivo;font-weight:900;font-size:150px;line-height:1;color:${ST.accento};margin-bottom:10px}
.shot{margin-top:34px;max-height:470px;max-width:100%;align-self:center;border-radius:22px;border:4px solid ${ST.bordo}}
.noimg{margin-top:34px;height:300px;border:4px dashed ${ST.bordo};border-radius:22px;display:flex;align-items:center;justify-content:center;
  color:${ST.tenue};font-size:34px}
ul{list-style:none;margin:0;padding:0}li{display:flex;gap:26px;align-items:flex-start;font-size:48px;line-height:1.25;margin:0 0 34px;font-weight:600}
li b{font-size:58px;width:60px;flex:none}.si{color:${ST.ok}}.no{color:${ST.accento2}}
.pz{display:flex;flex-direction:column;align-items:center;text-align:center}
.pill{background:${ST.blu};font-weight:800;font-size:38px;padding:10px 34px;border-radius:40px;margin-bottom:24px}
.val{font-family:Archivo;font-weight:900;font-size:150px;white-space:nowrap;line-height:1.05;margin-bottom:30px}
.ver{background:${ST.pannello};border:3px solid ${ST.bordo};border-radius:28px;padding:20px 44px}
.riga{display:flex;justify-content:space-between;align-items:baseline;gap:30px;padding:26px 0;border-bottom:2px solid ${ST.bordo};font-family:Archivo;font-weight:900}
.riga:last-child{border:0}.riga span{font-size:54px;color:${ST.tenue}}.riga strong{font-weight:900;font-size:62px;color:${ST.accento};text-align:right;text-transform:uppercase}
.timbro{align-self:center;margin-top:46px;border:7px solid ${ST.accento2};color:${ST.accento2};font-family:Archivo;font-weight:900;font-size:64px;padding:6px 30px;
  border-radius:16px;transform:rotate(-6deg);text-transform:uppercase}
.cta{display:flex;flex-direction:column;align-items:center;text-align:center}
.cta .sopra{font-size:50px;font-weight:700;margin:0 0 40px}
.kw-l{font-family:Archivo;font-weight:900;font-size:80px;text-transform:uppercase}
.kw{background:${ST.accento2};font-family:Archivo;font-weight:900;font-size:180px;line-height:1.1;padding:4px 56px;border-radius:26px;margin:14px 0 44px;transform:rotate(-2deg)}
.dv{background:${ST.accento2};color:#fff;font-weight:800;font-size:.6em;padding:2px 12px;border-radius:8px;vertical-align:middle}
.foot{position:absolute;bottom:0;left:0;right:0;height:120px;display:flex;align-items:center;justify-content:space-between;padding:0 56px;
  font-size:32px;font-weight:700;color:${ST.tenue}}
.dots{display:flex;gap:12px}.dots i{width:16px;height:16px;border-radius:8px;background:${ST.bordo}}.dots i.on{background:${ST.accento};width:44px}
.next{color:${ST.accento}}
</style></head><body>
<div class="top"><span>${esc(c.serie || 'NORA ZERO SBATTI')}</span><small>${i}/${n}</small></div>
<div class="box">${corpo(s, i, n, dir)}</div>
<div class="foot"><span>${esc(c.handle || '')}</span><div class="dots">${Array.from({length: n}, (_, k) => `<i class="${k + 1 === i ? 'on' : ''}"></i>`).join('')}</div>
<span class="next">${i < n ? 'scorri →' : 'salva ★'}</span></div>
<script>document.fonts.ready.then(()=>{const b=document.querySelector('.box');if(b.scrollHeight>b.clientHeight+2||b.scrollWidth>b.clientWidth+2)document.body.dataset.fuori='1'})</script>
</body></html>`; };

