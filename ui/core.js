// Shared state, formatting, tooltip, chart helpers and global click handlers. Loaded first.
const $ = (s) => document.querySelector(s);
// errors in the window go to the app log, so "Problem melden" contains them
window.addEventListener('error', (e) => api.logError(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => api.logError(`promise: ${e.reason?.message || e.reason}`));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const H = 3600e3, DAY = 24 * H;
// UI language (Settings → Sprache): T('German', 'English')
const T = (de, en) => (data.settings?.lang === 'en' ? en : de);
const LOC = () => T('de-DE', 'en-GB');
const STATUS = () => T(['Offline', 'Online', 'Im Spiel', 'In Roblox Studio'], ['Offline', 'Online', 'In game', 'In Roblox Studio']);
const COLOR = ['var(--s0)', 'var(--s1)', 'var(--s2)', 'var(--s3)'];

let data = { users: [], settings: {} };
let view = { sel: null, tab: 'stats', days: 7 };
const cache = { profile: {}, inventory: {}, game: {}, mutual: {}, badges: {} }; // id -> {p: promise, v: value once loaded}
// one request per person at a time, even if the minute refresh re-renders meanwhile
const load = (kind, id, fn, fallback) => (cache[kind][id] ??= { p: fn(id).catch(() => fallback).then((v) => (cache[kind][id].v = v)) });
let search = '';

// ---------- Formatting ----------
const fmtDur = (ms) => {
  const m = Math.round(ms / 60000), mi = T('Min.', 'min');
  if (m < 60) return `${m} ${mi}`;
  return `${Math.floor(m / 60)} ${T('Std.', 'h')}${m % 60 ? ` ${m % 60} ${mi}` : ''}`;
};
const fmtTime = (t) => new Date(t).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' });
const fmtDate = (t) => new Date(t).toLocaleDateString(LOC(), { day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtNum = (n) => (n == null ? '–' : Number(n).toLocaleString(LOC()));
const dayLabel = (d, i) => (i === 0 ? T('Heute', 'Today') : i === 1 ? T('Gestern', 'Yesterday') : new Date(d).toLocaleDateString(LOC(), { weekday: 'short', day: '2-digit', month: '2-digit' }));
const fmtIn = (t) => `in ${fmtDur(Math.max(1, Math.round((t - Date.now()) / 60000)) * 60000)}`;
const pct = (x) => `${Math.round(x * 100)} %`;
/** "Diese Woche 40 % weniger als sonst (5 Std. statt 9 Std.)" */
const trendText = (t) => T(`Diese Woche ${Math.round(Math.abs(t.change) * 100)} % ${t.change > 0 ? 'mehr' : 'weniger'} online als sonst (${fmtDur(t.thisWeek)} statt ${fmtDur(t.usual)})`,
  `This week ${Math.round(Math.abs(t.change) * 100)} % ${t.change > 0 ? 'more' : 'less'} online than usual (${fmtDur(t.thisWeek)} instead of ${fmtDur(t.usual)})`);
const trendArrow = (t) => (t ? `<span class="tarrow ${t.change > 0 ? 'up' : 'down'}" data-tip="${esc(trendText(t))}" aria-label="${esc(trendText(t))}">${t.change > 0 ? '▲' : '▼'}</span>` : '');

/** Text for an online prediction (see predictOnline in logic.js). */
function predictText(p) {
  if (p.kind === 'first') return T(`Meist ab <b>${fmtTime(p.at)}</b> online · heute wahrscheinlich ${fmtIn(p.at)}`, `Usually online from <b>${fmtTime(p.at)}</b> · today probably ${fmtIn(p.at)}`) + ` <span class="pc">(${pct(p.chance)})</span>`;
  if (p.kind === 'later') return T(`Vielleicht gegen <b>${new Date(p.at).getHours()} Uhr</b> online`, `Maybe online around <b>${fmtTime(new Date(p.at).setMinutes(0))}</b>`) + ` <span class="pc">(${pct(p.chance)})</span>`;
  if (p.kind === 'unlikely') return T('Heute eher nicht mehr online', 'Probably not online again today');
  return T('Noch zu wenig Daten für eine Vorhersage (braucht ein paar Tage)', 'Not enough data for a prediction yet (needs a few days)');
}
const fmtAgo = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return T(`vor ${Math.max(1, m)} Min.`, `${Math.max(1, m)} min ago`);
  if (m < 12 * 60) return T(`vor ${Math.round(m / 60)} Std.`, `${Math.round(m / 60)} h ago`);
  const d = new Date(t), y = new Date(); y.setDate(y.getDate() - 1);
  if (d.toDateString() === new Date().toDateString()) return `${T('heute', 'today')} ${fmtTime(t)}`;
  if (d.toDateString() === y.toDateString()) return `${T('gestern', 'yesterday')} ${fmtTime(t)}`;
  return `${T('am', 'on')} ${d.toLocaleDateString(LOC(), { day: '2-digit', month: '2-digit' })}`;
};
const statusText = (u) => {
  const l = u.live || { type: 0 };
  if (u.gone) return u.gone.why === 'deleted' ? T('🚫 Konto gelöscht', '🚫 Account deleted') : T('🚫 Konto gesperrt', '🚫 Account banned');
  if (l.type === 2) return T(`Spielt ${l.gameName}`, `Playing ${l.gameName}`);
  if (!l.type && u.lastSeen) return T(`Offline · zuletzt ${fmtAgo(u.lastSeen)}`, `Offline · last seen ${fmtAgo(u.lastSeen)}`);
  return STATUS()[l.type] || 'Offline';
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
    html += `<div class="update-bar done"><div><span>✅ <b>${T('Aktualisiert auf Version', 'Updated to version')} ${esc(data.updated.to)}</b> (${T('vorher', 'was')} ${esc(data.updated.from)}).</span>${notesHtml(data.updated.notes)}</div>
      <button class="btn icon" id="updClose" aria-label="${T('Hinweis schließen', 'Close notice')}" data-tip="${T('Schließen', 'Close')}">✕</button></div>`;
  }
  if (data.update) {
    html += `<div class="update-bar"><div><span>🎉 <b>Version ${esc(data.update)}</b> ${T('ist da', 'is here')} (${T('du hast', 'you have')} ${esc(data.version)}).</span>${notesHtml(data.updateNotes)}</div>
      <button class="btn primary" data-update ${updateBusy ? 'disabled' : ''}>${updateBusy ? T('Lade Update…', 'Downloading…') : T('Jetzt updaten', 'Update now')}</button></div>`;
  }
  return html;
};
const errorBars = () => (data.outage ? `<div class="error-bar">${T(`⚠️ Roblox hat wohl gerade eine Störung (seit ${fmtTime(data.outage)}): fast alle sind gleichzeitig offline gegangen. Die App wartet ein paar Minuten, bevor sie das glaubt, und schickt solange keine Meldungen.`,
  `⚠️ Roblox seems to be down (since ${fmtTime(data.outage)}): almost everyone went offline at once. The app waits a few minutes before believing it and sends no alerts meanwhile.`)}</div>` : '')
  + (data.lastError ? `<div class="error-bar">${esc(data.lastError)}</div>` : '');
api.onUpdateProgress((pct) => {
  document.querySelectorAll('[data-update]').forEach((b) => { b.textContent = pct >= 0 ? `${T('Lade Update…', 'Downloading…')} ${pct} %` : T('Lade Update…', 'Downloading…'); if (pct >= 100) b.textContent = T('Installiere…', 'Installing…'); });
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
  b.textContent = T('Lade Update…', 'Downloading…');
  const r = await api.installUpdate();
  if (r?.error) { updateBusy = false; alert(r.error); b.disabled = false; b.textContent = T('Jetzt updaten', 'Update now'); }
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
  if (n !== false) b.textContent = T(`Gespeichert (${fmtNum(n)} Sitzungen) ✓`, `Saved (${fmtNum(n)} sessions) ✓`);
});

// open links (game, profile, group, item) in the browser
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (b) api.openUrl(b.dataset.open, b.dataset.oid);
});

function recordsHtml(r) {
  if (!r || (!r.longest && !r.bestStreak)) return '';
  return `<div class="card"><h2>${T('Rekorde', 'Records')}</h2><div class="hint">${T('Seit die App diese Person beobachtet.', 'Since the app started tracking this person.')}</div>
    <div class="tiles" style="margin:0">
      <div class="tile rec"><div class="k">${T('Längste Session', 'Longest session')}</div><div class="v">${r.longest ? fmtDur(r.longest.ms) : '–'}</div><div class="k">${r.longest ? T('am ', 'on ') + fmtDate(r.longest.start) : ''}</div></div>
      <div class="tile rec"><div class="k">${T('Längste Serie', 'Longest streak')}</div><div class="v">${daysTxt(r.bestStreak)}</div><div class="k">${T('am Stück online', 'online in a row')}</div></div>
      <div class="tile rec"><div class="k">${T('Aktuelle Serie', 'Current streak')}</div><div class="v">${daysTxt(r.currentStreak)}</div><div class="k">${r.currentStreak ? T('läuft noch 🔥', 'still going 🔥') : T('heute noch nicht online', 'not online yet today')}</div></div>
      <div class="tile rec"><div class="k">${T('Lieblingsspiel', 'Favourite game')}</div><div class="v small">${r.favGame ? esc(r.favGame.game) : '–'}</div><div class="k">${r.favGame ? fmtDur(r.favGame.ms) + T(' insgesamt', ' in total') : ''}</div></div>
    </div></div>`;
}
const daysTxt = (n) => `${n} ${n === 1 ? T('Tag', 'day') : T('Tage', 'days')}`;

function columnsHtml(values, tipFn) {
  const max = Math.max(...values, 0.0001);
  if (values.every((v) => v === 0)) return `<div class="none">${T('Noch keine Daten. Lass die App eine Weile laufen.', 'No data yet. Let the app run for a while.')}</div>`;
  return `<div class="cols">${values.map((v, h) => `<div class="c" data-tip="${esc(tipFn(v, h))}"><i style="height:${(v / max) * 100}%"></i></div>`).join('')}</div>
    <div class="cols-axis">${values.map((_, h) => `<span>${h % 3 === 0 ? h : ''}</span>`).join('')}</div>`;
}

