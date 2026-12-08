import {scene, h, esc, url, fitSize} from '../../kit.js';

// A still Reel cover (the frame shown in the feed before playback and on the profile grid). Everything that must be
// read sits inside the 3:4 grid crop (1080x1440, centred: y 240-1680) and clear of the app's top bar: a small pill
// (kicker), a giant two-to-three line promise with one word on a highlight, a keyword chip, and the presenter's cut-out
// at the bottom of that crop. Static: seek(t) changes nothing, so any frame of it is the cover.
export const meta = {duration: 1};
export const defaults = {
  mode: 'nora', kicker: 'LA PROVA', lines: ['Uno studio video', 'con UNA frase', 'a Claude'], highlight: 'UNA',
  keyword: 'GUIDA', keywordLabel: 'Commenta', avatar: null, avatarHeight: 560, avatarSide: 'right',
};

export function mount(el, props = defaults) {
  const p = {...defaults, ...props}, {root, M} = scene(el, {mode: p.mode, ambient: false});
  const accent = '#f5d33a', ink = M.fieldInk ?? M.ink;
  // the 3:4 grid crop, for reference only (not drawn): x 0-1080, y 240-1680
  const top = 330;
  h(root, 'a', {left: 80, top, padding: '12px 26px', borderRadius: 999, background: accent, color: '#0c1440', font: '900 38px/1 Archivo', letterSpacing: '.04em'}, esc(p.kicker));
  const width = 920, size = Math.min(...p.lines.map(l => fitSize(l, width * .9, 150, {weight: 900})));
  const block = h(root, 'a', {left: 80, top: top + 110, width, font: `900 ${size}px/1.02 Archivo`, letterSpacing: '-.02em', color: ink});
  const mark = w => w === p.highlight ? `<span style="background:${accent};color:#0c1440;padding:0 .12em;border-radius:.12em">${esc(w)}</span>` : esc(w);
  block.innerHTML = p.lines.map(line => `<div style="margin:.06em 0">${line.split(' ').map(mark).join(' ')}</div>`).join('');
  const chipTop = top + 110 + p.lines.length * size * 1.14 + 50;
  if (p.keyword) h(root, 'a', {left: 80, top: chipTop, display: 'flex', alignItems: 'center', gap: 18, padding: '18px 30px', borderRadius: 22, background: 'rgba(255,255,255,.1)', border: `3px solid ${accent}`, color: ink, font: '800 46px/1 Archivo'},
    `${esc(p.keywordLabel)} <span style="background:${accent};color:#0c1440;padding:6px 16px;border-radius:12px">${esc(p.keyword)}</span>`);
  if (p.avatar) h(root, 'a', {[p.avatarSide === 'left' ? 'left' : 'right']: 20, top: 1680 - p.avatarHeight, height: p.avatarHeight},
    `<img src="${esc(url(p.avatar))}" style="display:block;height:100%;filter:drop-shadow(0 18px 30px rgba(0,0,0,.4))">`);
  return {seek() {}};
}
