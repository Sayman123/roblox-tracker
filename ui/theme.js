// Theme and accent colour, shared by the main window and the mini widget.
// Status colours (online blue, in game green, Studio orange) never change: they mean something.
const ACCENTS = { blue: '#3987e5', purple: '#8b5cf6', pink: '#e0569b', teal: '#129a9a', red: '#d9434b' };
let themeSettings = {};
function applyTheme(st) {
  themeSettings = st || {};
  const light = themeSettings.theme === 'light' || (themeSettings.theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  const a = ACCENTS[themeSettings.accent] || ACCENTS.blue;
  document.documentElement.style.setProperty('--accent', a);
  document.documentElement.style.setProperty('--bar', a);
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyTheme(themeSettings));
