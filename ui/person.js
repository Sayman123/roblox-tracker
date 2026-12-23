// Person page: game card, tabs (Statistik, Profil, Inventar, Änderungen).
// ---------- Game card ----------
function gameCard(u) {
  const l = u.live || {};
  if (l.type !== 2) return '';
  const others = data.users.filter((x) => x.id !== u.id && l.universeId && x.live?.type === 2 && x.live.universeId === l.universeId && !(l.gameId && x.live.gameId && l.gameId !== x.live.gameId)).map((x) => x.displayName);
  const c = l.universeId && cache.game[l.universeId];
  const info = c && Date.now() - c.t < 5 * 60e3 ? c.d : null;
  if (l.universeId && !info && !c?.loading) {
    cache.game[l.universeId] = { ...c, loading: true };
    api.gameInfo(l.universeId).then((d) => { cache.game[l.universeId] = { d, t: Date.now() }; if (view.sel === u.id) renderMain(); });
  }
  const place = info?.placeId || l.placeId;
  return `<div class="gamecard">
    ${info?.icon ? `<img src="${esc(info.icon)}" alt="">` : '<span class="gicon"></span>'}
    <div class="gtxt">
      <div class="gn">${esc(info?.name || l.gameName)}</div>
      <div class="gs">${info ? T(`${fmtNum(info.playing)} Spieler gerade · ${fmtNum(info.visits)} Besuche`, `${fmtNum(info.playing)} playing now · ${fmtNum(info.visits)} visits`) : l.universeId ? T('Lade Spiel-Infos…', 'Loading game info…') : T('Spiel ist verborgen', 'Game is hidden')}</div>
      ${others.length ? `<div class="gs together">${T('Auch dabei', 'Also there')}: ${esc(others.join(', '))}</div>` : ''}
    </div>
    <div class="gbtns">
      ${l.gameId && l.joinPlaceId ? `<button class="btn primary" data-join="${l.joinPlaceId}" data-server="${esc(l.gameId)}">${T(`Zu ${esc(u.displayName)} in den Server`, `Join ${esc(u.displayName)}'s server`)}</button>` : ''}
      ${place ? `<button class="btn ${l.gameId ? '' : 'primary'}" data-open="game" data-oid="${place}">${T('Spiel öffnen', 'Open game')}</button>` : ''}
    </div>
    ${!l.gameId && place ? `<div class="gs gnote">${T('Server beitreten geht nur bei Freunden, wenn du in der App mit Roblox angemeldet bist.', 'Joining a server only works for friends, when you are logged in to Roblox in the app.')}</div>` : ''}
  </div>`;
}

async function renderTab(u) {
  const body = $('#tabBody');
  const id = u.id;
  const still = () => view.sel === id && document.body.contains(body);
  if (view.tab === 'stats') {
    const s = await api.stats(id, view.days);
    if (still()) body.innerHTML = statsHtml(u, s);
    body.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => { view.days = Number(b.dataset.days); renderTab(u); }));
  } else if (view.tab === 'profile') {
    const c = load('profile', id, api.profile, null);
    if (!('v' in c)) body.innerHTML = `<div class="loading">${T('Lade Profil…', 'Loading profile…')}</div>`;
    const p = await c.p;
    if (!p?.oldNames) delete cache.profile[id]; // rate limited: ask again next time
    if (still()) body.innerHTML = profileHtml(p);
    body.querySelectorAll('.fold').forEach((f) => f.addEventListener('toggle', () => {
      view[f.dataset.fold === 'badges' ? 'badgesOpen' : 'groupsOpen'] = f.open;
      if (f.open && f.dataset.fold === 'badges') showBadges(f, id);
    }));
    const bf = body.querySelector('[data-fold=badges]');
    if (bf?.open) showBadges(bf, id);
    const col = body.querySelector('.profile > div:last-child');
    if (col && still()) {
      const box = document.createElement('div');
      box.className = 'card';
      const mc = load('mutual', id, api.mutual, { error: 'failed' });
      const h2 = `<h2>${T('Gemeinsame Freunde', 'Mutual friends')}</h2>`;
      box.innerHTML = h2 + ('v' in mc ? mutualHtml(mc.v) : `<div class="loading" style="padding:6px 0">${T('Lade…', 'Loading…')}</div>`);
      col.prepend(box);
      if (!('v' in mc)) mc.p.then((m) => { if (box.isConnected) box.innerHTML = h2 + mutualHtml(m); });
    }
  } else if (view.tab === 'inventory') {
    const c = load('inventory', id, api.inventory, { error: true });
    if (!('v' in c)) body.innerHTML = `<div class="loading">${T('Lade Inventar… (kann bis zu einer Minute dauern, wenn Roblox bremst)', 'Loading inventory… (can take up to a minute when Roblox is rate limiting)')}</div>`;
    const inv = await c.p;
    if (still()) body.innerHTML = inventoryHtml(inv);
  } else {
    const [c, gallery] = await Promise.all([api.changes(id), api.avatarHistory(id)]);
    if (still()) body.innerHTML = avatarGalleryHtml(u, gallery) + changesHtml(c);
  }
}

const hourTxt = (h) => T(`${h} Uhr`, `${String(h).padStart(2, '0')}:00`);
const hourRange = (h) => T(`${h}–${h + 1} Uhr`, `${String(h).padStart(2, '0')}–${String(h + 1).padStart(2, '0')}:00`);

// ---------- Statistik ----------
function statsHtml(u, s) {
  const range = T({ 0: 'insgesamt', 1: 'heute', 7: 'in den letzten 7 Tagen', 30: 'in den letzten 30 Tagen' }, { 0: 'in total', 1: 'today', 7: 'in the last 7 days', 30: 'in the last 30 days' })[view.days];
  const max = s.games[0]?.ms || 1;
  const ticks = [0, 6, 12, 18, 24];
  return `
    ${s.predict && !u.gone ? `<div class="predict">🔮 ${predictText(s.predict)}</div>` : ''}
    ${u.trend ? `<div class="trendline ${u.trend.change > 0 ? 'up' : 'down'}">${u.trend.change > 0 ? '📈' : '📉'} ${trendText(u.trend)}</div>` : ''}
    <div class="seg">${[[1, T('Heute', 'Today')], [7, daysTxt(7)], [30, daysTxt(30)], [0, T('Gesamt', 'All time')]].map(([d, t]) => `<button data-days="${d}" class="${view.days === d ? 'active' : ''}">${t}</button>`).join('')}</div>
    <div class="tiles">
      <div class="tile"><div class="k">Online ${range}</div><div class="v">${fmtDur(s.totals.online)}</div></div>
      <div class="tile"><div class="k">${T('Davon im Spiel', 'Of that in game')}</div><div class="v">${fmtDur(s.totals.inGame)}</div></div>
      <div class="tile"><div class="k">${T('Verschiedene Spiele', 'Different games')}</div><div class="v">${s.games.length}</div></div>
      ${s.together ? `<div class="tile"><div class="k">${T('Mit dir zusammen gespielt', 'Played together with you')}</div><div class="v">${fmtDur(s.together.ms)}</div>
        <div class="k">${s.together.top ? T('meist ', 'mostly ') + esc(s.together.top.game) : T('noch nicht zusammen gespielt', 'not played together yet')}</div></div>` : ''}
    </div>
    ${recordsHtml(s.records)}

    <div class="card">
      <h2>${T('Zeitleiste der letzten 7 Tage', 'Timeline of the last 7 days')}</h2>
      <div class="hint">${T(`Gemessen seit ${s.trackedSince ? fmtDate(s.trackedSince) : '–'}, nur solange die App läuft.`, `Measured since ${s.trackedSince ? fmtDate(s.trackedSince) : '–'}, only while the app is running.`)}</div>
      <div class="tl">
        ${s.timeline.map((d, i) => `<div class="lbl">${dayLabel(d.day, i)}</div><div class="track">${d.segments.map((g) => {
          const left = ((g.start - d.day) / DAY) * 100, w = ((g.end - g.start) / DAY) * 100;
          const what = g.type === 2 ? g.gameName : STATUS()[g.type];
          return `<span class="segm" style="left:${left}%;width:${w}%;background:${COLOR[g.type]}" data-tip="${esc(`${what} · ${fmtTime(g.start)}–${fmtTime(g.end)} (${fmtDur(g.end - g.start)})`)}"></span>`;
        }).join('')}</div>`).join('')}
        <div></div><div class="axis">${ticks.map((h) => `<span style="left:${(h / 24) * 100}%">${hourTxt(h)}</span>`).join('')}</div>
      </div>
      <div class="legend"><span><i class="s1"></i>Online</span><span><i class="s2"></i>${T('Im Spiel', 'In game')}</span><span><i class="s3"></i>Roblox Studio</span></div>
    </div>

    <div class="card">
      <h2>${T('Meistgespielte Spiele', 'Most played games')} ${range}</h2>
      <div class="hint">${T('Spielzeit pro Spiel, nur wenn die Person ihr Spiel öffentlich zeigt.', 'Playtime per game, only if the person shows their game publicly.')}</div>
      ${s.games.length ? `<div class="hbars">${s.games.slice(0, 15).map((g) => `
        <div class="name" title="${esc(g.game)}">${gIcon(g.icon, 22)}<span>${esc(g.game)}</span></div>
        <div class="barwrap" data-tip="${esc(`${g.game}: ${fmtDur(g.ms)}`)}"><div class="bar" style="width:${(g.ms / max) * 100}%"></div></div>
        <div class="val">${fmtDur(g.ms)}</div>`).join('')}</div>` : `<div class="none">${T('Noch keine Spielzeit gemessen.', 'No playtime measured yet.')}</div>`}
    </div>

    <div class="card">
      <h2>${T(`Wann ist ${esc(u.displayName)} meistens online?`, `When is ${esc(u.displayName)} usually online?`)}</h2>
      <div class="hint">${T('Durchschnittliche Online-Minuten pro Tag und Uhrzeit, letzte 14 Tage.', 'Average online minutes per day and hour, last 14 days.')}</div>
      ${columnsHtml(s.hours, (v, h) => `${hourRange(h)}: Ø ${Math.round(v * 60)} ${T('Min. online', 'min online')}`)}
    </div>
    ${calendarHtml(s.calendar)}
    ${heatmapHtml(s.heatmap)}
    ${badgesHtml(u, s)}
    ${countsHtml(s.counts)}
    <div class="card"><h2>Export</h2><div class="hint">${T(`Alle gemessenen Sitzungen von ${esc(u.displayName)} als Datei für Excel.`, `All measured sessions of ${esc(u.displayName)} as a file for Excel.`)}</div>
      <button class="btn" data-export="${u.id}">${T('Zeiten als Excel-Datei (CSV) speichern', 'Save times as Excel file (CSV)')}</button></div>`;
}

const WEEKDAYS = () => T(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
// GitHub-style year: one square per day, darker = longer online
function calendarHtml(c) {
  if (!c) return '';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const monday = (t) => { const d = new Date(t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const add = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
  const start = add(monday(today.getTime()), -52 * 7), since = new Date(c.since).setHours(0, 0, 0, 0);
  const lvl = (ms) => (!ms ? 0 : ms < 30 * 60e3 ? 1 : ms < 90 * 60e3 ? 2 : ms < 3 * 3600e3 ? 3 : 4);
  const vals = Object.entries(c.days).filter(([d]) => Number(d) >= since);
  const on = vals.filter(([, ms]) => ms >= 60e3).length, tracked = Math.round((today.getTime() - since) / DAY) + 1;
  let cells = '', months = '', lastM = -1;
  for (let w = 0; w <= 52; w++) {
    const wk = add(start, w * 7), m = new Date(wk).getMonth();
    months += `<span>${m !== lastM && new Date(wk).getDate() <= 7 ? new Date(wk).toLocaleDateString(LOC(), { month: 'short' }) : ''}</span>`;
    if (new Date(wk).getDate() <= 7) lastM = m;
    for (let d = 0; d < 7; d++) {
      const t = add(wk, d);
      if (t > today.getTime()) { cells += '<i class="cz"></i>'; continue; }
      const ms = c.days[t] || 0;
      cells += t < since ? '<i class="cpre"></i>' : `<i class="cl${lvl(ms)}" data-tip="${esc(`${new Date(t).toLocaleDateString(LOC(), { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}: ${ms ? fmtDur(ms) : T('nicht online', 'not online')}`)}"></i>`;
    }
  }
  return `<div class="card"><h2>${T('Online-Kalender', 'Online calendar')}</h2>
    <div class="hint">${T(`Jeder Tag ein Kästchen, je dunkler, desto länger online. An ${on} von ${tracked} beobachteten Tagen online.`, `One square per day, darker = longer online. Online on ${on} of ${tracked} tracked days.`)}</div>
    <div class="cal"><div class="calm">${months}</div><div class="calg">${cells}</div></div>
    <div class="calkey">${T('weniger', 'less')} <i class="cl0"></i><i class="cl1"></i><i class="cl2"></i><i class="cl3"></i><i class="cl4"></i> ${T('mehr', 'more')}<span>· ${T('< 30 Min. · < 1,5 Std. · < 3 Std. · 3 Std.+', '< 30 min · < 1.5 h · < 3 h · 3 h+')}</span></div>
  </div>`;
}

function heatmapHtml(grid) {
  const max = Math.max(...grid.flat(), 1), wd = WEEKDAYS();
  const head = `<h2>${T('Woche auf einen Blick', 'Week at a glance')}</h2><div class="hint">${T('Wann online, nach Wochentag und Uhrzeit. Letzte 4 Wochen, je dunkler, desto öfter.', 'When online, by weekday and hour. Last 4 weeks, the darker, the more often.')}</div>`;
  if (max <= 1) return `<div class="card">${head}<div class="none">${T('Noch keine Daten.', 'No data yet.')}</div></div>`;
  return `<div class="card">${head}<div class="heat">
    ${grid.map((row, d) => `<div class="hl">${wd[d]}</div>${row.map((v, h) => `<i style="background:color-mix(in srgb, var(--s1) ${v ? 15 + Math.round((v / max) * 85) : 0}%, var(--surface-2))" data-tip="${esc(`${wd[d]} ${hourRange(h)}: Ø ${Math.round(v / 4 / 60000)} ${T('Min. pro Woche', 'min per week')}`)}"></i>`).join('')}`).join('')}
    <div></div>${Array.from({ length: 24 }, (_, h) => `<span class="hx">${h % 3 === 0 ? h : ''}</span>`).join('')}
  </div></div>`;
}

function badgesHtml(u, s) {
  const head = `<h2>${T('Neue Badges', 'New badges')}</h2><div class="hint">${T(`Badges, die ${esc(u.displayName)} geholt hat, seit die App mitschaut. Neueste zuerst.`, `Badges ${esc(u.displayName)} earned since the app started watching. Newest first.`)}</div>`;
  if (s.badgesNeedLogin) return `<div class="card">${head}<div class="none">${T('Roblox zeigt Badges nur mit Login. Melde dich unter Einstellungen bei Roblox an.', 'Roblox only shows badges with a login. Log in to Roblox in Settings.')}</div></div>`;
  if (!s.badges.length) return `<div class="card">${head}<div class="none">${T('Noch keine neuen Badges. Die App prüft nach jedem Spielen und meldet neue.', 'No new badges yet. The app checks after every play session and reports new ones.')}</div></div>`;
  return `<div class="card">${head}<div class="badges">${s.badges.map((b) => `<div class="badge">
    ${b.icon ? `<img src="${esc(b.icon)}" alt="">` : '<span class="ph"></span>'}
    <div><b>${esc(b.name)}</b><small>${b.gameName ? esc(b.gameName) + ' · ' : ''}${fmtAgo(b.t)}</small></div></div>`).join('')}</div></div>`;
}

function countsHtml(c) {
  const fr = T('Freunde', 'Friends');
  const head = `<h2>${T('Freunde & Follower', 'Friends & followers')}</h2><div class="hint">${T('Einmal am Tag gemessen.', 'Measured once a day.')}</div>`;
  if (!c.length) return `<div class="card">${head}<div class="none">${T('Wird heute zum ersten Mal gemessen.', 'Measured for the first time today.')}</div></div>`;
  const last = c.at(-1), month = c.find((p) => p.t >= Date.now() - 30 * DAY) || c[0];
  const delta = (a, b) => (a === b || c.length < 2 ? '' : ` <small class="${a > b ? 'up' : 'down'}">${a > b ? '+' : ''}${fmtNum(a - b)}</small>`);
  return `<div class="card">${head}
    <div class="tiles" style="margin:0 0 10px">
      <div class="tile"><div class="k">${fr}</div><div class="v">${fmtNum(last.f)}${delta(last.f, month.f)}</div></div>
      <div class="tile"><div class="k">Follower</div><div class="v">${fmtNum(last.fo)}${delta(last.fo, month.fo)}</div></div>
    </div>
    ${c.length >= 2 ? `<h3>${fr}</h3>${lineChart(c.map((p) => ({ t: p.t, v: p.f })), { label: fr, unit: fr })}
      <h3>Follower</h3>${lineChart(c.map((p) => ({ t: p.t, v: p.fo })), { label: 'Follower', unit: 'Follower' })}` : `<div class="none">${T('Ab morgen erscheint hier eine Linie.', 'A line appears here from tomorrow.')}</div>`}
  </div>`;
}

// ---------- Avatar-Verlauf ----------
function avatarGalleryHtml(u, list) {
  const head = `<h2>${T('Avatar-Verlauf', 'Avatar history')}</h2><div class="hint">${T(`Jeder Avatar, den ${esc(u.displayName)} getragen hat, seit die App mitschaut. Neuester zuerst.`, `Every avatar ${esc(u.displayName)} wore since the app started watching. Newest first.`)}</div>`;
  if (!list.length) return `<div class="card">${head}<div class="none">${T('Das erste Bild wird beim nächsten Durchlauf gespeichert (spätestens in einer Stunde).', 'The first picture is saved on the next check (within an hour).')}</div></div>`;
  return `<div class="card">${head}
    <div class="avgal">${list.map((a, i) => `<figure class="${i === 0 ? 'now' : ''}">
      <img src="${a.src}" alt="${T('Avatar vom', 'Avatar from')} ${fmtDate(a.t)}" loading="lazy">
      <figcaption>${i === 0 ? `<b>${T('Aktuell', 'Current')}</b> · ` : ''}${fmtDate(a.t)}</figcaption></figure>`).join('')}</div>
    ${list.length === 1 ? `<div class="hint" style="margin:8px 0 0">${T('Ändert die Person ihren Avatar, kommt hier ein neues Bild dazu.', 'When the person changes their avatar, a new picture is added here.')}</div>` : ''}
  </div>`;
}

// ---------- Gemeinsame Freunde ----------
function mutualHtml(m) {
  if (m.self) return `<div class="none">${T('Das bist du.', "That's you.")}</div>`;
  if (m.error) {
    delete cache.mutual[view.sel]; // try again next time the tab is opened
    return `<div class="none">${T({
      login: 'Dafür musst du in der App mit Roblox angemeldet sein (Einstellungen → Roblox-Login).',
      private: 'Die Freundesliste dieser Person ist privat, Roblox zeigt sie nicht an.',
      busy: 'Roblox bremst gerade. Öffne den Tab gleich nochmal.',
    }, {
      login: 'For this you need to be logged in to Roblox in the app (Settings → Roblox login).',
      private: "This person's friends list is private, Roblox doesn't show it.",
      busy: 'Roblox is rate limiting. Open the tab again in a moment.',
    })[m.error] || T('Konnte gerade nicht geladen werden. Öffne den Tab gleich nochmal.', "Couldn't load right now. Open the tab again in a moment.")}</div>`;
  }
  if (!m.list.length) return `<div class="none">${T('Ihr habt keine gemeinsamen Freunde.', 'You have no mutual friends.')}</div>`;
  return `<div class="hint">${T(`${m.total} gemeinsame${m.total === 1 ? 'r Freund' : ' Freunde'}${m.more ? `, die ersten ${m.list.length} angezeigt` : ''}. Wen du schon beobachtest, steht vorne.`,
    `${m.total} mutual friend${m.total === 1 ? '' : 's'}${m.more ? `, showing the first ${m.list.length}` : ''}. People you already track come first.`)}</div>
    <div class="mutual">${m.list.map((f) => `<button class="mchip ${f.tracked ? 'tracked' : ''}" ${f.tracked ? `data-person="${f.id}"` : `data-open="user" data-oid="${f.id}"`} data-tip="${esc(f.tracked ? T(`${f.name} öffnen`, `Open ${f.name}`) : T(`@${f.user} auf roblox.com öffnen`, `Open @${f.user} on roblox.com`))}">
      ${f.avatarUrl ? `<img src="${esc(f.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span>${esc(f.name)}</span></button>`).join('')}</div>`;
}

// ---------- Profil ----------
function profileHtml(p) {
  if (!p || !p.user) return `<div class="none">${T('Profil konnte nicht geladen werden. Später nochmal versuchen.', "Couldn't load the profile. Try again later.")}</div>`;
  const age = Math.floor((Date.now() - new Date(p.user.created)) / (365.25 * DAY));
  return `<div class="profile">
    <div>${p.bodyUrl ? `<img class="body" src="${esc(p.bodyUrl)}" alt="Avatar">` : ''}</div>
    <div>
      <div class="tiles">
        <div class="tile"><div class="k">${T('Freunde', 'Friends')}</div><div class="v">${fmtNum(p.friends)}</div></div>
        <div class="tile"><div class="k">Follower</div><div class="v">${fmtNum(p.followers)}</div></div>
        <div class="tile"><div class="k">${T('Folgt', 'Following')}</div><div class="v">${fmtNum(p.following)}</div></div>
        <div class="tile"><div class="k">${T('Dabei seit', 'Member since')}</div><div class="v" style="font-size:18px">${fmtDate(p.user.created)}</div><div class="k">${age} ${T('Jahre', 'years')}</div></div>
      </div>
      <div class="card"><h2>${T('Beschreibung', 'About')}</h2><div class="desc">${p.bio ? esc(p.bio) : `<span class="none">${p.bio == null ? T('Noch nicht geladen. Roblox zeigt die Beschreibung nur mit Login.', 'Not loaded yet. Roblox only shows the description with a login.') : T('Keine Beschreibung.', 'No description.')}</span>`}</div></div>
      <div class="card"><h2>${T('Frühere Namen', 'Former names')}</h2>${p.oldNames?.length ? `<div class="desc">${p.oldNames.map((n) => '@' + esc(n)).join(' · ')}</div>`
        : `<div class="none">${p.oldNames ? T('Hieß schon immer so.', 'Never changed the name.') : T('Roblox bremst gerade. Öffne das Profil gleich nochmal.', 'Roblox is rate limiting. Open the profile again in a moment.')}</div>`}</div>
      <div class="card"><h2>${T('Lieblingsspiele', 'Favourite games')}</h2>
        ${p.favs.length ? `<div class="rows">${p.favs.map((g) => `<button class="row" ${g.placeId ? `data-open="game" data-oid="${g.placeId}"` : ''}><span>${esc(g.name)}</span><span class="r">${esc(g.by)}</span></button>`).join('')}</div>` : `<div class="none">${T('Keine Favoriten, oder sie sind versteckt.', 'No favourites, or they are hidden.')}</div>`}
      </div>
      <details class="card fold" ${view.groupsOpen ? 'open' : ''}><summary><h2>${T('Gruppen', 'Groups')} (${p.groups.length})</h2></summary>
        ${p.groups.length ? `<div class="rows">${p.groups.map((g) => `<button class="row" data-open="group" data-oid="${g.id}"><span>${esc(g.name)}</span><span class="r">${esc(g.role)} · ${fmtNum(g.members)} ${T('Mitglieder', 'members')}</span></button>`).join('')}</div>` : `<div class="none">${T('In keiner Gruppe.', 'Not in any group.')}</div>`}
      </details>
      <details class="card fold" data-fold="badges" ${view.badgesOpen ? 'open' : ''}><summary><h2>Badges <span class="bcount"></span></h2></summary><div class="bbox"></div></details>
      <div class="card"><h2>${T('Selbst erstellte Spiele', 'Own games')} (${p.games.length})</h2>
        ${p.games.length ? `<div class="rows">${p.games.map((g) => `<button class="row" ${g.placeId ? `data-open="game" data-oid="${g.placeId}"` : ''}><span>${esc(g.name)}</span><span class="r">${fmtNum(g.visits)} ${T('Besuche', 'visits')}</span></button>`).join('')}</div>` : `<div class="none">${T('Keine öffentlichen Spiele.', 'No public games.')}</div>`}
      </div>
    </div>
  </div>`;
}

// ---------- All badges (profile tab, loaded when the fold opens) ----------
const rareTxt = (r) => `${(r * 100).toLocaleString(LOC(), { maximumFractionDigits: r < 0.01 ? 2 : 1 })} %`;
function showBadges(fold, id, all = false) {
  if (all || !cache.badges[id]) {
    const c = (cache.badges[id] = { all, p: api.badges(id, all).catch(() => ({ list: [], error: 'failed' })) });
    c.p.then((v) => { c.v = v; });
  }
  const c = cache.badges[id], box = fold.querySelector('.bbox');
  if (!('v' in c)) {
    box.innerHTML = `<div class="loading" style="padding:6px 0">${c.all ? T('Lade alle Badges… Bei sehr vielen dauert das eine Weile.', 'Loading all badges… With very many this takes a while.') : T('Lade Badges…', 'Loading badges…')}</div>`;
    c.p.then(() => { if (fold.isConnected) showBadges(fold, id); });
    return;
  }
  const b = c.v;
  fold.querySelector('.bcount').textContent = b.list.length ? `(${fmtNum(b.list.length)}${b.more ? '+' : ''})` : '';
  const why = { login: T('Roblox zeigt Badges nur mit Login. Melde dich unter Einstellungen bei Roblox an.', 'Roblox only shows badges with a login. Log in to Roblox in Settings.'),
    private: T('Das Inventar ist privat, deshalb zeigt Roblox keine Badges. Die Person kann das in ihren Roblox-Einstellungen unter Privatsphäre ändern.', 'The inventory is private, so Roblox shows no badges. The person can change that in their Roblox privacy settings.'),
    failed: T('Badges konnten nicht geladen werden. Später nochmal versuchen.', "Couldn't load the badges. Try again later.") }[b.error];
  if (why || !b.list.length) { box.innerHTML = `<div class="none">${why || T('Noch keine Badges.', 'No badges yet.')}</div>`; if (b.error === 'failed') delete cache.badges[id]; return; }
  const games = Object.entries(b.list.reduce((m, x) => (x.gameName && (m[x.gameName] = (m[x.gameName] || 0) + 1), m), {})).sort((p, q) => q[1] - p[1]);
  if (view.badgeGame && !games.some(([g]) => g === view.badgeGame)) view.badgeGame = '';
  box.innerHTML = `<div class="bctl">
      <input class="bsearch" type="search" placeholder="${T('Badge suchen…', 'Search badges…')}" value="${esc(view.badgeQ || '')}">
      <select class="bgame"><option value="">${T('Alle Spiele', 'All games')}</option>${games.map(([g, n]) => `<option value="${esc(g)}" ${view.badgeGame === g ? 'selected' : ''}>${esc(g)} (${n})</option>`).join('')}</select>
      <div class="seg">${[['new', T('Neueste', 'Newest')], ['rare', T('Seltenste', 'Rarest')]].map(([k, t]) => `<button data-bsort="${k}" class="${(view.badgeSort || 'new') === k ? 'active' : ''}">${t}</button>`).join('')}</div>
    </div>
    <div class="hint bnum"></div><div class="badges"></div>
    ${b.more ? `<button class="btn ball">${T('Alle Badges laden', 'Load all badges')}</button> <span class="hint">${T(`Gerade die neuesten ${fmtNum(b.list.length)}. Bei sehr vielen dauert es eine Weile.`, `Showing the newest ${fmtNum(b.list.length)}. With very many this takes a while.`)}</span>` : ''}`;
  const grid = box.querySelector('.badges');
  const draw = () => {
    const q = (view.badgeQ || '').toLowerCase();
    let l = b.list.filter((x) => (!view.badgeGame || x.gameName === view.badgeGame) && (!q || x.name.toLowerCase().includes(q) || (x.gameName || '').toLowerCase().includes(q)));
    if (view.badgeSort === 'rare') l = [...l].sort((p, r) => (p.rare ?? 9) - (r.rare ?? 9));
    box.querySelector('.bnum').textContent = l.length === b.list.length ? T('Neueste zuerst. Seltenheit = Anteil der Spieler, die das Badge haben.', 'Newest first. Rarity = share of players who have the badge.') : T(`${fmtNum(l.length)} von ${fmtNum(b.list.length)}`, `${fmtNum(l.length)} of ${fmtNum(b.list.length)}`);
    grid.innerHTML = l.length ? l.map((x) => `<div class="badge${x.rare != null && x.rare < 0.01 ? ' rare' : ''}">
      ${x.icon ? `<img src="${esc(x.icon)}" alt="" loading="lazy">` : '<span class="ph"></span>'}
      <div><b>${esc(x.name)}</b><small>${[x.gameName && esc(x.gameName), x.t && fmtDate(x.t)].filter(Boolean).join(' · ')}</small>
      ${x.rare != null ? `<small class="brare" data-tip="${T('So viele Spieler haben dieses Badge', 'This many players have this badge')}">${x.rare < 0.01 ? '💎 ' : ''}${rareTxt(x.rare)}</small>` : ''}</div></div>`).join('')
      : `<div class="none">${T('Nichts gefunden.', 'Nothing found.')}</div>`;
    grid.scrollTop = view.badgeScroll || 0;
  };
  draw();
  grid.addEventListener('scroll', () => (view.badgeScroll = grid.scrollTop));
  const redraw = () => { view.badgeScroll = 0; draw(); };
  box.querySelector('.bsearch').addEventListener('input', (e) => { view.badgeQ = e.target.value; redraw(); });
  box.querySelector('.bgame').addEventListener('change', (e) => { view.badgeGame = e.target.value; redraw(); });
  box.querySelectorAll('[data-bsort]').forEach((x) => x.addEventListener('click', () => {
    view.badgeSort = x.dataset.bsort;
    box.querySelectorAll('[data-bsort]').forEach((y) => y.classList.toggle('active', y === x));
    redraw();
  }));
  box.querySelector('.ball')?.addEventListener('click', () => showBadges(fold, id, true));
}

// ---------- Inventar ----------
function inventoryHtml(inv) {
  if (!inv || inv.error) return `<div class="none">${T('Inventar konnte nicht geladen werden. Später nochmal versuchen.', "Couldn't load the inventory. Try again later.")}</div>`;
  if (inv.private) return `<div class="none">${T('Das Inventar ist privat. Die Person hat es in ihren Roblox-Einstellungen verborgen.', 'The inventory is private. The person hid it in their Roblox settings.')}</div>`;
  const total = inv.items.reduce((a, i) => a + i.value, 0);
  return `<div class="tiles">
      <div class="tile"><div class="k">${T('Geschätzter Wert der Limiteds', 'Estimated value of limiteds')}</div><div class="v">${fmtNum(total)} R$</div></div>
      <div class="tile"><div class="k">${T('Anzahl Limiteds', 'Number of limiteds')}</div><div class="v">${fmtNum(inv.items.length)}</div></div>
    </div>
    <div class="hint" style="color:var(--muted);font-size:12px;margin-bottom:12px">${T('Wert: Klassische Limiteds = Durchschnittspreis (RAP), UGC-Limiteds = günstigstes aktuelles Weiterverkaufsangebot.', 'Value: classic limiteds = average price (RAP), UGC limiteds = cheapest current resale offer.')}
      ${inv.ugcChecked ? '' : `<br><b style="color:#e66767">${T('Roblox bremst gerade die Abfragen, deshalb fehlen eventuell UGC-Limiteds. In ein paar Minuten den Tab nochmal öffnen.', 'Roblox is rate limiting right now, so UGC limiteds may be missing. Open the tab again in a few minutes.')}</b>`}</div>
    ${valueChart(inv.history || [])}
    ${inv.items.length ? `<div class="grid">${inv.items.map((i) => `<button class="item" data-open="item" data-oid="${i.assetId}">
      ${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy">` : '<img alt="">'}
      <div class="in">${esc(i.name)}</div><div class="ip">${i.value ? `${fmtNum(i.value)} R$` : T('Kein Angebot', 'No offer')}</div>
      <div class="is">${i.kind}${i.serial ? ` · #${i.serial}` : ''}</div></button>`).join('')}</div>` : `<div class="none">${T('Keine Limiteds.', 'No limiteds.')}</div>`}`;
}

function valueChart(h) {
  const title = `<h2>${T('Wertverlauf', 'Value history')}</h2>`;
  if (h.length < 2) return `<div class="card">${title}<div class="none">${T('Die Kurve erscheint, sobald du das Inventar an mindestens 2 Tagen geöffnet hast.', 'The chart appears once you opened the inventory on at least 2 days.')}</div></div>`;
  const W = 640, Hh = 170, L = 70, R = 16, TP = 12, B = 26;
  const t0 = h[0].time, t1 = h.at(-1).time, max = Math.max(...h.map((p) => p.value)) * 1.1 || 1;
  const x = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = (v) => TP + (1 - v / max) * (Hh - TP - B);
  const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" class="gl"/><text x="${L - 8}" y="${y(max * f) + 4}" class="ax" text-anchor="end">${fmtNum(Math.round(max * f))}</text>`).join('');
  const pts = h.map((p) => `${x(p.time)},${y(p.value)}`).join(' ');
  return `<div class="card">${title}<div class="hint">${T('Gesamtwert der Limiteds in R$, ein Punkt pro Tag, an dem du das Inventar geöffnet hast.', 'Total value of the limiteds in R$, one point per day you opened the inventory.')}</div>
    <svg viewBox="0 0 ${W} ${Hh}" class="vchart" role="img" aria-label="${T('Wertverlauf der Limiteds', 'Value history of the limiteds')}">
      ${grid}
      <polyline points="${pts}" class="vl"/>
      ${h.map((p) => `<g data-tip="${esc(`${fmtDate(p.time)}: ${fmtNum(p.value)} R$ (${p.count} Limiteds)`)}"><circle cx="${x(p.time)}" cy="${y(p.value)}" r="12" class="hit"/><circle cx="${x(p.time)}" cy="${y(p.value)}" r="4" class="vp"/></g>`).join('')}
      <text x="${L}" y="${Hh - 6}" class="ax">${fmtDate(t0)}</text><text x="${W - R}" y="${Hh - 6}" class="ax" text-anchor="end">${fmtDate(t1)}</text>
    </svg></div>`;
}

// ---------- Änderungen ----------
function changesHtml(list) {
  const lbl = T({ name: 'Benutzername', displayName: 'Anzeigename', avatar: 'Avatar', bio: 'Beschreibung' }, { name: 'Username', displayName: 'Display name', avatar: 'Avatar', bio: 'Bio' });
  const gone = `<span class="gone" data-tip="${T('Bild bei Roblox abgelaufen', 'Picture expired on Roblox')}">?</span>`;
  if (!list.length) return `<div class="card"><div class="none">${T('Noch keine Änderungen bemerkt. Die App prüft Name und Anzeigename alle 15 Minuten, den Avatar (getragene Items) und die Beschreibung jede Stunde.', 'No changes noticed yet. The app checks the name and display name every 15 minutes, the avatar (worn items) and bio every hour.')}</div></div>`;
  return `<div class="card">${list.map((c) => `<div class="change"><div class="when">${fmtDate(c.time)} ${fmtTime(c.time)}</div>
    <div><b>${lbl[c.field]}</b> ${T('geändert', 'changed')}</div>
    ${c.field === 'avatar'
      ? `${c.from ? `<img src="${esc(c.from)}" alt="${T('vorher', 'before')}">` : gone} → ${c.to ? `<img src="${esc(c.to)}" alt="${T('nachher', 'after')}">` : gone}`
      : c.field === 'bio' ? `<div class="bio"><div class="old">${esc(c.from) || `<i>${T('leer', 'empty')}</i>`}</div><div>${esc(c.to) || `<i>${T('leer', 'empty')}</i>`}</div></div>`
      : `<span>${esc(c.from)} → <b>${esc(c.to)}</b></span>`}</div>`).join('')}</div>`;
}
