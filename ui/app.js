// Page routing and the refresh loop. Loaded last, starts the UI.
// ---------- Main ----------
function select(id) {
  if (view.sel !== id) { view.tab = 'stats'; view.mitem = null; $('#main').scrollTop = 0; }
  view.sel = id;
  renderList();
  renderMain();
}

async function renderMain() {
  const main = $('#main');
  const err = updateBar() + (data.lastError ? `<div class="error-bar">${esc(data.lastError)}</div>` : '');
  if (view.sel == null) return renderHome(main, err);
  if (view.sel === 'best') return renderBest(main, err);
  if (view.sel === 'settings') return renderSettings(main, err);
  if (view.sel === 'friends') return renderFriends(main, err);
  if (view.sel === 'week') return renderWeek(main, err);
  if (view.sel === 'games') return renderGames(main, err);
  if (view.sel === 'servers') return renderServers(main, err);
  if (view.sel === 'circle') return renderGraph(main, err);
  if (view.sel === 'market') return renderMarket(main, err);
  const u = data.users.find((x) => x.id === view.sel);
  if (!u) { view.sel = null; return renderHome(main, err); }
  const l = u.live || { type: 0 };
  const n = u.notify || {};
  const isMe = data.authUser ? data.authUser.id === u.id : data.settings.meId === u.id;
  const muted = n.online === false && n.game === false && !n.offline;
  main.innerHTML = err + `
    <div class="head">
      ${avatar(u)}
      <div class="hname">
        <h1>${esc(u.displayName)}
          <button class="starbtn ${u.fav ? 'on' : ''}" id="fav" aria-pressed="${!!u.fav}" data-tip="${u.fav ? 'Favorit entfernen' : 'Als Favorit oben anpinnen'}">${u.fav ? '★' : '☆'}</button>
          ${isMe ? '<span class="me-tag">Du</span>' : ''}</h1>
        <div class="sub">@${esc(u.name)}</div>
        <div class="status"><span class="dot s${l.type}"></span> ${esc(statusText(u))}${l.type ? ` · seit ${fmtTime(l.since)}` : ''}</div>
      </div>
      <div class="actions">
        <div class="pop-wrap">
          <button class="btn icon ${muted ? 'muted' : ''}" data-pop="bellPop" data-tip="Benachrichtigungen für ${esc(u.displayName)}" aria-label="Benachrichtigungen">
            <svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0"/>${muted ? '<path d="M3 3l18 18"/>' : ''}</svg></button>
          <div class="pop" id="bellPop" hidden>
            <div class="pop-title">Melden, wenn ${esc(u.displayName)} …</div>
            <label class="check"><input type="checkbox" data-n="online" ${n.online !== false ? 'checked' : ''}> online kommt</label>
            <label class="check"><input type="checkbox" data-n="game" ${n.game !== false ? 'checked' : ''}> ein neues Spiel startet</label>
            <label class="check"><input type="checkbox" data-n="offline" ${n.offline ? 'checked' : ''}> offline geht</label>
          </div>
        </div>
        <div class="pop-wrap">
          <button class="btn icon" data-pop="morePop" aria-label="Mehr" data-tip="Mehr">⋯</button>
          <div class="pop" id="morePop" hidden>
            <button class="pop-item" data-open="user" data-oid="${u.id}">Roblox-Profil öffnen</button>
            ${data.authUser ? '' : `<button class="pop-item" id="meBtn">${isMe ? '✓ Das bin ich (zurücknehmen)' : 'Das bin ich'}</button>`}
            <button class="pop-item danger" id="remove">Aus der Liste entfernen</button>
          </div>
        </div>
      </div>
    </div>
    ${gameCard(u)}
    <div class="tabs" role="tablist">
      ${[['stats', 'Statistik'], ['profile', 'Profil'], ['inventory', 'Inventar'], ['changes', 'Änderungen']]
        .map(([k, t]) => `<button class="tab ${view.tab === k ? 'active' : ''}" data-tab="${k}" role="tab">${t}</button>`).join('')}
    </div>
    <div id="tabBody"></div>`;

  main.querySelectorAll('[data-n]').forEach((c) => c.addEventListener('change', () => {
    const o = {};
    main.querySelectorAll('[data-n]').forEach((x) => (o[x.dataset.n] = x.checked));
    u.notify = o;
    api.setNotify(u.id, o);
  }));
  main.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    const inv = cache.inventory[u.id]?.v;
    if (b.dataset.tab === 'inventory' && inv && (inv.error || (!inv.private && !inv.ugcChecked))) delete cache.inventory[u.id]; // incomplete: retry on click only
    view.tab = b.dataset.tab;
    renderMain();
  }));
  $('#fav').addEventListener('click', () => api.setFav(u.id, !u.fav));
  $('#meBtn')?.addEventListener('click', () => api.setMe(data.settings.meId === u.id ? null : u.id));
  $('#remove').addEventListener('click', async () => {
    if (!confirm(`${u.displayName} aus der Liste entfernen? Der Verlauf bleibt gespeichert.`)) return;
    await api.removeUser(u.id);
    view.sel = null;
    await refresh();
  });
  await renderTab(u);
}

// small pop-up menus (bell, ⋯): toggle on click, close when clicking elsewhere
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-pop]');
  const keep = t ? document.getElementById(t.dataset.pop) : e.target.closest('.pop');
  document.querySelectorAll('.pop').forEach((p) => { if (p !== keep) p.hidden = true; });
  if (t) keep.hidden = !keep.hidden;
});

// ---------- Refresh ----------
async function refresh() {
  data = await api.state();
  renderList();
  updateTray();
  if (['settings', 'friends', 'servers', 'market'].includes(view.sel)) return; // don't reset forms/lists while the user works in them
  const main = $('#main'), y = main.scrollTop;
  await renderMain();
  main.scrollTop = y; // keep scroll position on the minute refresh
}

api.onUpdate(refresh);
api.onSelect((id) => { refresh().then(() => select(id)); });
refresh();
