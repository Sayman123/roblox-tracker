// Mini widget: only the people who are online right now
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const label = (l) => (l.type === 2 ? l.gameName : l.type === 3 ? 'Roblox Studio' : 'Online');
const order = { 2: 0, 3: 1, 1: 2 };
const icons = {}; // universeId -> url

async function render() {
  const d = await api.state();
  const on = d.users.filter((u) => u.live?.type).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || order[a.live.type] - order[b.live.type] || a.displayName.localeCompare(b.displayName));
  const need = [...new Set(on.map((u) => u.live.universeId).filter((id) => id && !(id in icons)))];
  if (need.length) Object.assign(icons, await api.gameIcons(need));
  document.getElementById('wcount').textContent = on.length ? `${on.length} von ${d.users.length} online` : 'Gerade niemand online';
  document.getElementById('wpin').checked = d.settings.widgetPin !== false;
  document.getElementById('wlist').innerHTML = on.map((u) => `
    <button class="person" data-id="${u.id}" title="In der App öffnen">
      <span class="avatar">${u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span class="dot s${u.live.type}"></span></span>
      <span class="who"><div class="n">${u.fav ? '<span class="star">★</span> ' : ''}${esc(u.displayName)}</div><div class="st">${icons[u.live.universeId] ? `<img class="wgi" src="${esc(icons[u.live.universeId])}" alt="">` : ''}${esc(label(u.live))}</div></span>
    </button>`).join('');
}

document.getElementById('wlist').addEventListener('click', (e) => {
  const b = e.target.closest('.person');
  if (b) api.focusUser(Number(b.dataset.id));
});
document.getElementById('wpin').addEventListener('change', (e) => api.widgetPin(e.target.checked));
api.onUpdate(render);
render();
