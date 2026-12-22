// Theme and accent colour, shared by the main window and the mini widget.
// Status colours (online blue, in game green, Studio orange) never change: they mean something.
const ACCENTS = { blue: '#3987e5', purple: '#8b5cf6', pink: '#e0569b', teal: '#129a9a', red: '#d9434b' };
const DARK_THEMES = ['dark', 'black', 'midnight', 'purple'];
let themeSettings = {};
/** Text on the accent: white, or dark when the colour is too light for white. */
function onAccent(hex) {
  const lin = (i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return 1.05 / (L + 0.05) >= 3 ? '#ffffff' : '#1c1c1a'; // white while it stays readable (3:1, like the built-in colours)
}
function applyTheme(st) {
  themeSettings = st || {};
  const t = themeSettings.theme || 'dark';
  const light = t === 'light' || (t === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : DARK_THEMES.includes(t) ? t : 'dark';
  const a = themeSettings.accent === 'custom' && /^#[0-9a-f]{6}$/i.test(themeSettings.accentColor || '') ? themeSettings.accentColor : ACCENTS[themeSettings.accent] || ACCENTS.blue;
  const r = document.documentElement.style;
  r.setProperty('--accent', a); r.setProperty('--bar', a); r.setProperty('--on-accent', onAccent(a));
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyTheme(themeSettings));

/** "Back to your last server" bar, for the overview and the widget. Hidden while you are on that server, or after 6 h. */
function rejoinHtml(d, T) {
  const ls = d.lastServer, me = d.authUser?.id || d.settings.meId;
  if (!ls || Date.now() - ls.t > 6 * 3600e3) return '';
  if (d.users.find((u) => u.id === me)?.live?.gameId === ls.gameId) return '';
  const m = Math.round((Date.now() - ls.t) / 60000);
  const ago = m < 1 ? T('gerade eben', 'just now') : m < 60 ? T(`vor ${m} Min.`, `${m} min ago`) : T(`vor ${Math.floor(m / 60)} Std.`, `${Math.floor(m / 60)} h ago`);
  const esc2 = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  return `<div class="rejoin"><span>↩ ${T('Zuletzt in', 'Last in')} <b>${esc2(ls.gameName)}</b> · ${ago}${m > 30 ? ` · <small>${T('Server ist vielleicht schon zu', 'server may be closed by now')}</small>` : ''}</span>
    <button class="btn primary" data-rejoin>${T('Zurück', 'Rejoin')}</button></div>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-rejoin]'); if (b) api.rejoin(b.dataset.rejoin || null); });
