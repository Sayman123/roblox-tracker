// Shared state, formatting, tooltip, chart helpers and global click handlers. Loaded first.
const $ = (s) => document.querySelector(s);
// errors in the window go to the app log, so "Problem melden" contains them
window.addEventListener('error', (e) => api.logError(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => api.logError(`promise: ${e.reason?.message || e.reason}`));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const H = 3600e3, DAY = 24 * H;
const STATUS = ['Offline', 'Online', 'Im Spiel', 'In Roblox Studio'];
const COLOR = ['var(--s0)', 'var(--s1)', 'var(--s2)', 'var(--s3)'];

let data = { users: [], settings: {} };
let view = { sel: null, tab: 'stats', days: 7 };
const cache = { profile: {}, inventory: {}, game: {}, mutual: {} }; // id -> {p: promise, v: value once loaded}
// one request per person at a time, even if the minute refresh re-renders meanwhile
const load = (kind, id, fn, fallback) => (cache[kind][id] ??= { p: fn(id).catch(() => fallback).then((v) => (cache[kind][id].v = v)) });
let search = '';

// ---------- Formatting ----------
const fmtDur = (ms) => {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} Min.`;
  return `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`;
};
const fmtTime = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtDate = (t) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtNum = (n) => (n == null ? '–' : Number(n).toLocaleString('de-DE'));
const dayLabel = (d, i) => (i === 0 ? 'Heute' : i === 1 ? 'Gestern' : new Date(d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }));
const fmtIn = (t) => { const m = Math.max(1, Math.round((t - Date.now()) / 60000)); return m < 60 ? `in ${m} Min.` : `in ${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`; };
const pct = (x) => `${Math.round(x * 100)} %`;
/** "Diese Woche 40 % weniger als sonst (5 Std. statt 9 Std.)" */
const trendText = (t) => `Diese Woche ${Math.round(Math.abs(t.change) * 100)} % ${t.change > 0 ? 'mehr' : 'weniger'} online als sonst (${fmtDur(t.thisWeek)} statt ${fmtDur(t.usual)})`;
const trendArrow = (t) => (t ? `<span class="tarrow ${t.change > 0 ? 'up' : 'down'}" data-tip="${esc(trendText(t))}" aria-label="${esc(trendText(t))}">${t.change > 0 ? '▲' : '▼'}</span>` : '');

/** Text for an online prediction (see predictOnline in logic.js). */
function predictText(p) {
  if (p.kind === 'first') return `Meist ab <b>${fmtTime(p.at)}</b> online · heute wahrscheinlich ${fmtIn(p.at)} <span class="pc">(${pct(p.chance)})</span>`;
  if (p.kind === 'later') return `Vielleicht gegen <b>${new Date(p.at).getHours()} Uhr</b> online <span class="pc">(${pct(p.chance)})</span>`;
  if (p.kind === 'unlikely') return 'Heute eher nicht mehr online';
  return 'Noch zu wenig Daten für eine Vorhersage (braucht ein paar Tage)';
}
const fmtAgo = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `vor ${Math.max(1, m)} Min.`;
  if (m < 12 * 60) return `vor ${Math.round(m / 60)} Std.`;
  const d = new Date(t), y = new Date(); y.setDate(y.getDate() - 1);
  if (d.toDateString() === new Date().toDateString()) return `heute ${fmtTime(t)}`;
  if (d.toDateString() === y.toDateString()) return `gestern ${fmtTime(t)}`;
  return `am ${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}`;
};
const statusText = (u) => {
  const l = u.live || { type: 0 };
  if (l.type === 2) return `Spielt ${l.gameName}`;
  if (!l.type && u.lastSeen) return `Offline · zuletzt ${fmtAgo(u.lastSeen)}`;
  return STATUS[l.type] || 'Offline';
};
const avatar = (u, cls = '') => `<span class="avatar ${cls}">${u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span class="dot s${u.live?.type || 0}"></span></span>`;

// ---------- Tooltip ----------
const tip = $('#tip');
document.addEventListener('mousedown', () => { tip.style.display = 'none'; }); // the page often changes on click
document.addEventListener('mousemove', (e) => {
  const el = e.target.closest('[data-tip]');
  if (!el) { tip.style.display = 'none'; return; }
  tip.textContent = el.dataset.tip;
  tip.style.display = 'block';
  const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
  tip.style.left = x + 'px';
  tip.style.top = (e.clientY + 16) + 'px';
});

// ---------- Updates ----------
// release notes are plain text from GitHub: escaped, line breaks kept, markdown bullets shown as •
const notesHtml = (t) => (t ? `<div class="unotes">${esc(t).replace(/^\s*[-*]\s+/gm, '• ').replace(/\*\*/g, '').replace(/\n/g, '<br>')}</div>` : '');
let updateBusy = false;
const updateBar = () => {
  let html = '';
  if (data.updated) {
    html += `<div class="update-bar done"><div><span>✅ <b>Aktualisiert auf Version ${esc(data.updated.to)}</b> (vorher ${esc(data.updated.from)}).</span>${notesHtml(data.updated.notes)}</div>
      <button class="btn icon" id="updClose" aria-label="Hinweis schließen" data-tip="Schließen">✕</button></div>`;
  }
  if (data.update) {
    html += `<div class="update-bar"><div><span>🎉 <b>Version ${esc(data.update)}</b> ist da (du hast ${esc(data.version)}).</span>${notesHtml(data.updateNotes)}</div>
      <button class="btn primary" data-update ${updateBusy ? 'disabled' : ''}>${updateBusy ? 'Lade Update…' : 'Jetzt updaten'}</button></div>`;
  }
  return html;
};
const errorBars = () => (data.outage ? `<div class="error-bar">⚠️ Roblox hat wohl gerade eine Störung (seit ${fmtTime(data.outage)}): fast alle sind gleichzeitig offline gegangen. Die App wartet ein paar Minuten, bevor sie das glaubt, und schickt solange keine Meldungen.</div>` : '')
  + (data.lastError ? `<div class="error-bar">${esc(data.lastError)}</div>` : '');
api.onUpdateProgress((pct) => {
  document.querySelectorAll('[data-update]').forEach((b) => { b.textContent = pct >= 0 ? `Lade Update… ${pct} %` : 'Lade Update…'; if (pct >= 100) b.textContent = 'Installiere…'; });
});
document.addEventListener('click', async (e) => {
  if (!e.target.closest('#updClose')) return;
  await api.dismissUpdated();
  data.updated = null;
  document.querySelectorAll('.update-bar.done').forEach((x) => x.remove());
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-update]');
  if (!b) return;
  b.disabled = true;
  updateBusy = true; // keeps the button in its loading state when the page refreshes meanwhile
  b.textContent = 'Lade Update…';
  const r = await api.installUpdate();
  if (r?.error) { updateBusy = false; alert(r.error); b.disabled = false; b.textContent = 'Jetzt updaten'; }
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-join]');
  if (b) api.joinServer(Number(b.dataset.join), b.dataset.server);
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-export]');
  if (!b) return;
  b.disabled = true;
  const n = await api.exportCsv(b.dataset.export ? Number(b.dataset.export) : null).catch(() => false);
  b.disabled = false;
  if (n !== false) b.textContent = `Gespeichert (${fmtNum(n)} Sitzungen) ✓`;
});

// open links (game, profile, group, item) in the browser
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (b) api.openUrl(b.dataset.open, b.dataset.oid);
});

function recordsHtml(r) {
  if (!r || (!r.longest && !r.bestStreak)) return '';
  return `<div class="card"><h2>Rekorde</h2><div class="hint">Seit die App diese Person beobachtet.</div>
    <div class="tiles" style="margin:0">
      <div class="tile rec"><div class="k">Längste Session</div><div class="v">${r.longest ? fmtDur(r.longest.ms) : '–'}</div><div class="k">${r.longest ? 'am ' + fmtDate(r.longest.start) : ''}</div></div>
      <div class="tile rec"><div class="k">Längste Serie</div><div class="v">${r.bestStreak} ${r.bestStreak === 1 ? 'Tag' : 'Tage'}</div><div class="k">am Stück online</div></div>
      <div class="tile rec"><div class="k">Aktuelle Serie</div><div class="v">${r.currentStreak} ${r.currentStreak === 1 ? 'Tag' : 'Tage'}</div><div class="k">${r.currentStreak ? 'läuft noch 🔥' : 'heute noch nicht online'}</div></div>
      <div class="tile rec"><div class="k">Lieblingsspiel</div><div class="v small">${r.favGame ? esc(r.favGame.game) : '–'}</div><div class="k">${r.favGame ? fmtDur(r.favGame.ms) + ' insgesamt' : ''}</div></div>
    </div></div>`;
}

function columnsHtml(values, tipFn) {
  const max = Math.max(...values, 0.0001);
  if (values.every((v) => v === 0)) return '<div class="none">Noch keine Daten. Lass die App eine Weile laufen.</div>';
  return `<div class="cols">${values.map((v, h) => `<div class="c" data-tip="${esc(tipFn(v, h))}"><i style="height:${(v / max) * 100}%"></i></div>`).join('')}</div>
    <div class="cols-axis">${values.map((_, h) => `<span>${h % 3 === 0 ? h : ''}</span>`).join('')}</div>`;
}

