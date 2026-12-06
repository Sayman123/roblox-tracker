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
