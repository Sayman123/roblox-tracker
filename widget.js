// Mini widget: who is online, grouped by game, with join buttons, a small event ticker and a compact avatar-only mode
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const order = { 2: 0, 3: 1, 1: 2 };
const icons = {}; // universeId -> url

async function render() {
  const [d, ev] = await Promise.all([api.state(), api.widgetEvents()]);
  const T = (de, en) => (d.settings.lang === 'en' ? en : de);
  applyTheme(d.settings);
  const compact = !!d.settings.widgetCompact;
  const since = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m} ${T('Min.', 'min')}` : `${Math.floor(m / 60)} ${T('Std.', 'h')}${m % 60 ? ` ${m % 60}` : ''}`; };
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? T('gerade', 'now') : m < 60 ? T(`vor ${m} Min.`, `${m} min ago`) : T(`vor ${Math.floor(m / 60)} Std.`, `${Math.floor(m / 60)} h ago`); };
  document.documentElement.lang = d.settings.lang === 'en' ? 'en' : 'de';
  document.body.classList.toggle('wcompact', compact);
  document.getElementById('wpinT').textContent = T('Oben', 'On top');
  document.getElementById('wpinL').title = T('Fenster bleibt über allen anderen Fenstern', 'Window stays above all other windows');
  const cb = document.getElementById('wcomp');
  cb.textContent = compact ? '☰' : '▦';
  cb.title = compact ? T('Liste anzeigen', 'Show list') : T('Kompakt: nur Profilbilder', 'Compact: pictures only');
  document.getElementById('wpin').checked = d.settings.widgetPin !== false;

  const on = d.users.filter((u) => u.live?.type).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || order[a.live.type] - order[b.live.type] || a.displayName.localeCompare(b.displayName));
  const need = [...new Set(on.map((u) => u.live.universeId).filter((id) => id && !(id in icons)))];
  if (need.length) Object.assign(icons, await api.gameIcons(need));
  document.getElementById('wcount').textContent = on.length ? T(`${on.length} von ${d.users.length} online`, `${on.length} of ${d.users.length} online`) : T('Gerade niemand online', 'Nobody online right now');
  const label = (l) => (l.type === 2 ? l.gameName : l.type === 3 ? 'Roblox Studio' : 'Online');
  const pic = (u) => `<span class="avatar">${u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span class="dot s${u.live.type}"></span></span>`;

  if (compact) {
    document.getElementById('wlist').innerHTML = `<div class="wpics">${on.map((u) => `<button class="wpic" data-id="${u.id}" title="${esc(`${u.displayName} · ${label(u.live)} · ${T('seit', 'for')} ${since(u.live.since)}`)}">${pic(u)}</button>`).join('')}</div>`;
    document.getElementById('wticker').innerHTML = '';
    return;
  }
  // one block per game (biggest first), then Studio, then plain online
  const groups = {};
  for (const u of on) { const k = u.live.type === 2 ? 'g' + (u.live.universeId || u.live.gameName) : 't' + u.live.type; (groups[k] ??= { live: u.live, people: [] }).people.push(u); }
  const list = Object.values(groups).sort((a, b) => order[a.live.type] - order[b.live.type] || b.people.length - a.people.length);
  document.getElementById('wlist').innerHTML = rejoinHtml(d, T) + list.map((g) => {
    const srv = g.people.map((u) => u.live.gameId).filter(Boolean);
    const same = g.people.length > 1 && srv.length === g.people.length && new Set(srv).size === 1;
    return `<div class="wgroup">
      <div class="wghead">${icons[g.live.universeId] ? `<img class="wgi" src="${esc(icons[g.live.universeId])}" alt="">` : ''}<b>${esc(label(g.live))}</b><span class="wn">${g.people.length}</span>${same ? `<span class="wsame">${T('gleicher Server', 'same server')}</span>` : ''}</div>
      ${g.people.map((u) => `<div class="person wprow" data-id="${u.id}" role="button" tabindex="0" title="${T('In der App öffnen', 'Open in the app')}">
        ${pic(u)}
        <span class="who"><div class="n">${u.fav ? '<span class="star">★</span> ' : ''}${esc(u.displayName)}</div><div class="st">${T('seit', 'for')} ${since(u.live.since)}</div></span>
        ${u.live.gameId && u.live.joinPlaceId ? `<button class="btn wjoin" data-join="${u.live.joinPlaceId}" data-gid="${esc(u.live.gameId)}">${T('Beitreten', 'Join')}</button>` : ''}
      </div>`).join('')}
    </div>`;
  }).join('');
  document.getElementById('wticker').innerHTML = ev.length ? ev.map((e) => `<div><span>${esc(e.text)}</span><span class="wago">${ago(e.t)}</span></div>`).join('') : '';
}

document.getElementById('wlist').addEventListener('click', (e) => {
  const j = e.target.closest('[data-join]');
  if (j) { api.joinServer(Number(j.dataset.join), j.dataset.gid); return; }
  const b = e.target.closest('[data-id]');
  if (b) api.focusUser(Number(b.dataset.id));
});
document.getElementById('wlist').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.id) api.focusUser(Number(e.target.dataset.id)); });
document.getElementById('wpin').addEventListener('change', (e) => api.widgetPin(e.target.checked));
document.getElementById('wcomp').addEventListener('click', async () => { await api.widgetCompact(!document.body.classList.contains('wcompact')); render(); });
api.onUpdate(render);
render();
