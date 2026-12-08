// In-page confirm/prompt for the Content Factory pages. The app's built-in browser answers the browser's own
// confirm()/prompt() with "Cancel" by itself, so the approval buttons need a dialog drawn inside the page.
// ask(text) -> true | null; ask(text, {input: true}) -> the typed string | null.
const css = `
.fx-ask-back{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:1000}
.fx-ask{background:var(--panel,#16161c);color:var(--text,#eee);border:1px solid var(--accent,#f5d33a);border-radius:12px;
  padding:20px 22px;max-width:440px;width:calc(100% - 40px);box-shadow:0 10px 40px rgba(0,0,0,.5);font:inherit}
.fx-ask p{margin:0 0 14px;white-space:pre-line;line-height:1.45}
.fx-ask input{width:100%;box-sizing:border-box;margin:0 0 14px;padding:8px 10px;border-radius:8px;border:1px solid #555;background:#0e0e12;color:inherit;font:inherit}
.fx-ask-row{display:flex;gap:10px;justify-content:flex-end}
.fx-ask-row button{padding:8px 16px;border-radius:8px;border:1px solid #555;background:transparent;color:inherit;cursor:pointer;font:inherit}
.fx-ask-row button.fx-ask-ok{background:var(--accent,#f5d33a);border-color:var(--accent,#f5d33a);color:#111;font-weight:600}`;

export function ask(text, {input = false, placeholder = '', ok = 'Conferma', cancel = 'Annulla'} = {}) {
  if (!document.getElementById('fx-ask-css')) {
    const s = document.createElement('style'); s.id = 'fx-ask-css'; s.textContent = css; document.head.append(s);
  }
  return new Promise(resolve => {
    const back = document.createElement('div'); back.className = 'fx-ask-back';
    const box = document.createElement('div'); box.className = 'fx-ask'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    const p = document.createElement('p'); p.textContent = text; box.append(p);
    let field = null;
    if (input) { field = document.createElement('input'); field.placeholder = placeholder; box.append(field); }
    const row = document.createElement('div'); row.className = 'fx-ask-row';
    const no = document.createElement('button'); no.type = 'button'; no.textContent = cancel;
    const yes = document.createElement('button'); yes.type = 'button'; yes.className = 'fx-ask-ok'; yes.textContent = ok;
    row.append(no, yes); box.append(row); back.append(box); document.body.append(back);
    const done = v => { document.removeEventListener('keydown', key); back.remove(); resolve(v); };
    const accept = () => { if (!field) return done(true); const v = field.value.trim(); if (v) done(v); else field.focus(); };
    const key = e => { if (e.key === 'Escape') done(null); if (e.key === 'Enter') accept(); };
    no.onclick = () => done(null); yes.onclick = accept;
    back.onclick = e => { if (e.target === back) done(null); };
    document.addEventListener('keydown', key);
    (field || yes).focus();
  });
}
