// Icon rail (pages) + sidebar: grouped person list, add form, tray icon with counter.
// ---------- Sidebar ----------
const GROUPS = [
  ['ingame', 'Im Spiel', (u) => u.live?.type === 2],
  ['online', 'Online', (u) => u.live?.type === 1 || u.live?.type === 3],
  ['offline', 'Offline', (u) => !u.live?.type],
];
const collapsed = new Set(JSON.parse(localStorage.getItem('collapsedGroups') || '[]'));

function personBtn(u) {
  return `<button class="person ${view.sel == u.id ? 'active' : ''}" data-id="${u.id}">
    ${avatar(u)}<span class="who"><div class="n">${u.fav ? '<span class="star" aria-label="Favorit">★</span> ' : ''}${esc(u.displayName)}${trendArrow(u.trend)}</div><div class="st">${esc(statusText(u))}</div></span></button>`;
}

function renderList() {
  const q = search.toLowerCase();
  const users = data.users
    .filter((u) => !q || u.displayName.toLowerCase().includes(q) || u.name.toLowerCase().includes(q))
    .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0)
      || (!a.live?.type && !b.live?.type ? (b.lastSeen || 0) - (a.lastSeen || 0) : 0) // offline: recently seen first
      || a.displayName.localeCompare(b.displayName));
  $('#list').innerHTML = !users.length
    ? `<div class="empty-list">${data.users.length ? 'Niemand gefunden.' : 'Noch niemand in der Liste. Gib oben Roblox-Namen ein, mehrere mit Komma getrennt.'}</div>`
    : GROUPS.map(([key, title, test]) => {
      const list = users.filter(test);
      if (!list.length) return '';
      const closed = collapsed.has(key) && !q; // while searching everything stays open
      return `<div class="grp"><button class="grp-h" data-group="${key}" aria-expanded="${!closed}"><span class="chev">${closed ? '▸' : '▾'}</span>${title}<span class="cnt">${list.length}</span></button>
        ${closed ? '' : list.map(personBtn).join('')}</div>`;
    }).join('');
  $('#search').hidden = data.users.length < 2;
  document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', (view.sel ?? 'home') === b.dataset.nav));
  $('#friendsBtn').classList.toggle('active', view.sel === 'friends');
}

$('#list').addEventListener('click', (e) => {
  const g = e.target.closest('[data-group]');
  if (g) {
    const k = g.dataset.group;
    collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k);
    localStorage.setItem('collapsedGroups', JSON.stringify([...collapsed]));
    return renderList();
  }
  const b = e.target.closest('.person');
  if (b) select(Number(b.dataset.id));
});
$('#rail').addEventListener('click', (e) => {
  const b = e.target.closest('[data-nav]');
  if (!b) return;
  if (b.dataset.nav === 'week') view.weekOffset = 0;
  if (b.dataset.nav === 'market') view.mitem = null; // the Markt icon always leads back to the overview
  select(b.dataset.nav === 'home' ? null : b.dataset.nav);
});
$('#widgetBtn').addEventListener('click', () => api.openWidget());
$('#friendsBtn').addEventListener('click', () => { delete cache.friendList; select('friends'); });
$('#search').addEventListener('input', (e) => { search = e.target.value; renderList(); });

$('#add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#addInput'), btn = $('#add button'), msg = $('#addMsg');
  if (!input.value.trim()) return;
  btn.disabled = true;
  msg.className = 'msg';
  msg.textContent = 'Suche…';
  const r = await api.addUser(input.value);
  btn.disabled = false;
  if (r.error) { msg.className = 'msg err'; msg.textContent = r.error; return; }
  const parts = [];
  if (r.added.length) parts.push(`Hinzugefügt: ${r.added.join(', ')}`);
  if (r.already.length) parts.push(`Schon in der Liste: ${r.already.join(', ')}`);
  if (r.missing.length) parts.push(`Gibt es nicht: ${r.missing.join(', ')}`);
  msg.className = r.missing.length ? 'msg err' : 'msg';
  msg.textContent = parts.join(' · ');
  if (!r.missing.length) input.value = '';
  await refresh();
  if (r.id) select(r.id);
});

// ---------- Tray icon with counter ----------
const trayBase = new Image();
trayBase.src = 'assets/icon.png';
let trayKey = '';
function updateTray() {
  const on = data.users.filter((u) => u.live?.type);
  const tip = on.length ? `Roblox Tracker – ${on.length} online: ${on.map((u) => u.displayName).join(', ')}` : 'Roblox Tracker – niemand online';
  const key = on.length + tip;
  if (key === trayKey || !trayBase.complete) return;
  trayKey = key;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.drawImage(trayBase, 0, 0, 32, 32);
  if (on.length) {
    const t = on.length > 9 ? '9+' : String(on.length);
    g.fillStyle = '#121211'; g.beginPath(); g.arc(22, 22, 10, 0, 7); g.fill();
    g.fillStyle = '#0ca30c'; g.beginPath(); g.arc(22, 22, 8.5, 0, 7); g.fill();
    g.fillStyle = '#ffffff'; g.font = `bold ${t.length > 1 ? 10 : 13}px Segoe UI, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, 22, 22.5);
  }
  api.setTray(c.toDataURL('image/png'), tip);
}
trayBase.onload = () => updateTray();

