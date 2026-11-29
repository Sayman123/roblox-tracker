// Person page: game card, tabs (Statistik, Profil, Inventar, Änderungen).
// ---------- Game card ----------
function gameCard(u) {
  const l = u.live || {};
  if (l.type !== 2) return '';
  const others = data.users.filter((x) => x.id !== u.id && l.universeId && x.live?.type === 2 && x.live.universeId === l.universeId).map((x) => x.displayName);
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
      <div class="gs">${info ? `${fmtNum(info.playing)} Spieler gerade · ${fmtNum(info.visits)} Besuche` : l.universeId ? 'Lade Spiel-Infos…' : 'Spiel ist verborgen'}</div>
      ${others.length ? `<div class="gs together">Auch dabei: ${esc(others.join(', '))}</div>` : ''}
    </div>
    <div class="gbtns">
      ${l.gameId && l.joinPlaceId ? `<button class="btn primary" data-join="${l.joinPlaceId}" data-server="${esc(l.gameId)}">Zu ${esc(u.displayName)} in den Server</button>` : ''}
      ${place ? `<button class="btn ${l.gameId ? '' : 'primary'}" data-open="game" data-oid="${place}">Spiel öffnen</button>` : ''}
    </div>
    ${!l.gameId && place ? '<div class="gs gnote">Server beitreten geht nur bei Freunden, wenn du in der App mit Roblox angemeldet bist.</div>' : ''}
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
    if (!('v' in c)) body.innerHTML = '<div class="loading">Lade Profil…</div>';
    const p = await c.p;
    if (still()) body.innerHTML = profileHtml(p);
    body.querySelector('.fold')?.addEventListener('toggle', (e) => (view.groupsOpen = e.target.open));
    const col = body.querySelector('.profile > div:last-child');
    if (col && still()) {
      const box = document.createElement('div');
      box.className = 'card';
      const mc = load('mutual', id, api.mutual, { error: 'failed' });
      box.innerHTML = '<h2>Gemeinsame Freunde</h2>' + ('v' in mc ? mutualHtml(mc.v) : '<div class="loading" style="padding:6px 0">Lade…</div>');
      col.prepend(box);
      if (!('v' in mc)) mc.p.then((m) => { if (box.isConnected) box.innerHTML = '<h2>Gemeinsame Freunde</h2>' + mutualHtml(m); });
    }
  } else if (view.tab === 'inventory') {
    const c = load('inventory', id, api.inventory, { error: true });
    if (!('v' in c)) body.innerHTML = '<div class="loading">Lade Inventar… (kann bis zu einer Minute dauern, wenn Roblox bremst)</div>';
    const inv = await c.p;
    if (still()) body.innerHTML = inventoryHtml(inv);
  } else {
    const [c, gallery] = await Promise.all([api.changes(id), api.avatarHistory(id)]);
    if (still()) body.innerHTML = avatarGalleryHtml(u, gallery) + changesHtml(c);
  }
}

// ---------- Statistik ----------
function statsHtml(u, s) {
  const range = { 0: 'insgesamt', 1: 'heute', 7: 'in den letzten 7 Tagen', 30: 'in den letzten 30 Tagen' }[view.days];
  const max = s.games[0]?.ms || 1;
  const ticks = [0, 6, 12, 18, 24];
  return `
    ${s.predict ? `<div class="predict">🔮 ${predictText(s.predict)}</div>` : ''}
    ${u.trend ? `<div class="trendline ${u.trend.change > 0 ? 'up' : 'down'}">${u.trend.change > 0 ? '📈' : '📉'} ${trendText(u.trend)}</div>` : ''}
    <div class="seg">${[[1, 'Heute'], [7, '7 Tage'], [30, '30 Tage'], [0, 'Gesamt']].map(([d, t]) => `<button data-days="${d}" class="${view.days === d ? 'active' : ''}">${t}</button>`).join('')}</div>
    <div class="tiles">
      <div class="tile"><div class="k">Online ${range}</div><div class="v">${fmtDur(s.totals.online)}</div></div>
      <div class="tile"><div class="k">Davon im Spiel</div><div class="v">${fmtDur(s.totals.inGame)}</div></div>
      <div class="tile"><div class="k">Verschiedene Spiele</div><div class="v">${s.games.length}</div></div>
      ${s.together ? `<div class="tile"><div class="k">Mit dir zusammen gespielt</div><div class="v">${fmtDur(s.together.ms)}</div>
        <div class="k">${s.together.top ? 'meist ' + esc(s.together.top.game) : 'noch nicht zusammen gespielt'}</div></div>` : ''}
    </div>
    ${recordsHtml(s.records)}

    <div class="card">
      <h2>Zeitleiste der letzten 7 Tage</h2>
      <div class="hint">Gemessen seit ${s.trackedSince ? fmtDate(s.trackedSince) : '–'}, nur solange die App läuft.</div>
      <div class="tl">
        ${s.timeline.map((d, i) => `<div class="lbl">${dayLabel(d.day, i)}</div><div class="track">${d.segments.map((g) => {
          const left = ((g.start - d.day) / DAY) * 100, w = ((g.end - g.start) / DAY) * 100;
          const what = g.type === 2 ? g.gameName : STATUS[g.type];
          return `<span class="segm" style="left:${left}%;width:${w}%;background:${COLOR[g.type]}" data-tip="${esc(`${what} · ${fmtTime(g.start)}–${fmtTime(g.end)} (${fmtDur(g.end - g.start)})`)}"></span>`;
        }).join('')}</div>`).join('')}
        <div></div><div class="axis">${ticks.map((h) => `<span style="left:${(h / 24) * 100}%">${h} Uhr</span>`).join('')}</div>
      </div>
      <div class="legend"><span><i class="s1"></i>Online</span><span><i class="s2"></i>Im Spiel</span><span><i class="s3"></i>Roblox Studio</span></div>
    </div>

    <div class="card">
      <h2>Meistgespielte Spiele ${range}</h2>
      <div class="hint">Spielzeit pro Spiel, nur wenn die Person ihr Spiel öffentlich zeigt.</div>
      ${s.games.length ? `<div class="hbars">${s.games.slice(0, 15).map((g) => `
        <div class="name" title="${esc(g.game)}">${gIcon(g.icon, 22)}<span>${esc(g.game)}</span></div>
        <div class="barwrap" data-tip="${esc(`${g.game}: ${fmtDur(g.ms)}`)}"><div class="bar" style="width:${(g.ms / max) * 100}%"></div></div>
        <div class="val">${fmtDur(g.ms)}</div>`).join('')}</div>` : '<div class="none">Noch keine Spielzeit gemessen.</div>'}
    </div>

    <div class="card">
      <h2>Wann ist ${esc(u.displayName)} meistens online?</h2>
      <div class="hint">Durchschnittliche Online-Minuten pro Tag und Uhrzeit, letzte 14 Tage.</div>
      ${columnsHtml(s.hours, (v, h) => `${h}–${h + 1} Uhr: Ø ${Math.round(v * 60)} Min. online`)}
    </div>
    ${heatmapHtml(s.heatmap)}
    ${badgesHtml(u, s)}
    ${countsHtml(s.counts)}
    <div class="card"><h2>Export</h2><div class="hint">Alle gemessenen Sitzungen von ${esc(u.displayName)} als Datei für Excel.</div>
      <button class="btn" data-export="${u.id}">Zeiten als Excel-Datei (CSV) speichern</button></div>`;
}

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
function heatmapHtml(grid) {
  const max = Math.max(...grid.flat(), 1);
  const head = '<h2>Woche auf einen Blick</h2><div class="hint">Wann online, nach Wochentag und Uhrzeit. Letzte 4 Wochen, je dunkler, desto öfter.</div>';
  if (max <= 1) return `<div class="card">${head}<div class="none">Noch keine Daten.</div></div>`;
  return `<div class="card">${head}<div class="heat">
    ${grid.map((row, d) => `<div class="hl">${WEEKDAYS[d]}</div>${row.map((v, h) => `<i style="background:color-mix(in srgb, var(--s1) ${v ? 15 + Math.round((v / max) * 85) : 0}%, var(--surface-2))" data-tip="${esc(`${WEEKDAYS[d]} ${h}–${h + 1} Uhr: Ø ${Math.round(v / 4 / 60000)} Min. pro Woche`)}"></i>`).join('')}`).join('')}
    <div></div>${Array.from({ length: 24 }, (_, h) => `<span class="hx">${h % 3 === 0 ? h : ''}</span>`).join('')}
  </div></div>`;
}

function badgesHtml(u, s) {
  const head = `<h2>Neue Badges</h2><div class="hint">Badges, die ${esc(u.displayName)} geholt hat, seit die App mitschaut. Neueste zuerst.</div>`;
  if (s.badgesNeedLogin) return `<div class="card">${head}<div class="none">Roblox zeigt Badges nur mit Login. Melde dich unter Einstellungen bei Roblox an.</div></div>`;
  if (!s.badges.length) return `<div class="card">${head}<div class="none">Noch keine neuen Badges. Die App prüft nach jedem Spielen und meldet neue.</div></div>`;
  return `<div class="card">${head}<div class="badges">${s.badges.map((b) => `<div class="badge">
    ${b.icon ? `<img src="${esc(b.icon)}" alt="">` : '<span class="ph"></span>'}
    <div><b>${esc(b.name)}</b><small>${b.gameName ? esc(b.gameName) + ' · ' : ''}${fmtAgo(b.t)}</small></div></div>`).join('')}</div></div>`;
}

function countsHtml(c) {
  const head = '<h2>Freunde & Follower</h2><div class="hint">Einmal am Tag gemessen.</div>';
  if (!c.length) return `<div class="card">${head}<div class="none">Wird heute zum ersten Mal gemessen.</div></div>`;
  const last = c.at(-1), month = c.find((p) => p.t >= Date.now() - 30 * DAY) || c[0];
  const delta = (a, b) => (a === b || c.length < 2 ? '' : ` <small class="${a > b ? 'up' : 'down'}">${a > b ? '+' : ''}${fmtNum(a - b)}</small>`);
  return `<div class="card">${head}
    <div class="tiles" style="margin:0 0 10px">
      <div class="tile"><div class="k">Freunde</div><div class="v">${fmtNum(last.f)}${delta(last.f, month.f)}</div></div>
      <div class="tile"><div class="k">Follower</div><div class="v">${fmtNum(last.fo)}${delta(last.fo, month.fo)}</div></div>
    </div>
    ${c.length >= 2 ? `<h3>Freunde</h3>${lineChart(c.map((p) => ({ t: p.t, v: p.f })), { label: 'Freunde', unit: 'Freunde' })}
      <h3>Follower</h3>${lineChart(c.map((p) => ({ t: p.t, v: p.fo })), { label: 'Follower', unit: 'Follower' })}` : '<div class="none">Ab morgen erscheint hier eine Linie.</div>'}
  </div>`;
}

// ---------- Avatar-Verlauf ----------
function avatarGalleryHtml(u, list) {
  const head = `<h2>Avatar-Verlauf</h2><div class="hint">Jeder Avatar, den ${esc(u.displayName)} getragen hat, seit die App mitschaut. Neuester zuerst.</div>`;
  if (!list.length) return `<div class="card">${head}<div class="none">Das erste Bild wird beim nächsten Durchlauf gespeichert (spätestens in einer Stunde).</div></div>`;
  return `<div class="card">${head}
    <div class="avgal">${list.map((a, i) => `<figure class="${i === 0 ? 'now' : ''}">
      <img src="${a.src}" alt="Avatar vom ${fmtDate(a.t)}" loading="lazy">
      <figcaption>${i === 0 ? '<b>Aktuell</b> · ' : ''}${fmtDate(a.t)}</figcaption></figure>`).join('')}</div>
    ${list.length === 1 ? '<div class="hint" style="margin:8px 0 0">Ändert die Person ihren Avatar, kommt hier ein neues Bild dazu.</div>' : ''}
  </div>`;
}

// ---------- Gemeinsame Freunde ----------
function mutualHtml(m) {
  if (m.self) return '<div class="none">Das bist du.</div>';
  if (m.error) {
    delete cache.mutual[view.sel]; // try again next time the tab is opened
    return `<div class="none">${{
      login: 'Dafür musst du in der App mit Roblox angemeldet sein (Einstellungen → Roblox-Login).',
      private: 'Die Freundesliste dieser Person ist privat, Roblox zeigt sie nicht an.',
      busy: 'Roblox bremst gerade. Öffne den Tab gleich nochmal.',
    }[m.error] || 'Konnte gerade nicht geladen werden. Öffne den Tab gleich nochmal.'}</div>`;
  }
  if (!m.list.length) return '<div class="none">Ihr habt keine gemeinsamen Freunde.</div>';
  return `<div class="hint">${m.total} gemeinsame${m.total === 1 ? 'r Freund' : ' Freunde'}${m.more ? `, die ersten ${m.list.length} angezeigt` : ''}. Wen du schon beobachtest, steht vorne.</div>
    <div class="mutual">${m.list.map((f) => `<button class="mchip ${f.tracked ? 'tracked' : ''}" ${f.tracked ? `data-person="${f.id}"` : `data-open="user" data-oid="${f.id}"`} data-tip="${esc(f.tracked ? `${f.name} öffnen` : `@${f.user} auf roblox.com öffnen`)}">
      ${f.avatarUrl ? `<img src="${esc(f.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span>${esc(f.name)}</span></button>`).join('')}</div>`;
}

// ---------- Profil ----------
function profileHtml(p) {
  if (!p || !p.user) return '<div class="none">Profil konnte nicht geladen werden. Später nochmal versuchen.</div>';
  const age = Math.floor((Date.now() - new Date(p.user.created)) / (365.25 * DAY));
  return `<div class="profile">
    <div>${p.bodyUrl ? `<img class="body" src="${esc(p.bodyUrl)}" alt="Avatar">` : ''}</div>
    <div>
      <div class="tiles">
        <div class="tile"><div class="k">Freunde</div><div class="v">${fmtNum(p.friends)}</div></div>
        <div class="tile"><div class="k">Follower</div><div class="v">${fmtNum(p.followers)}</div></div>
        <div class="tile"><div class="k">Folgt</div><div class="v">${fmtNum(p.following)}</div></div>
        <div class="tile"><div class="k">Dabei seit</div><div class="v" style="font-size:18px">${fmtDate(p.user.created)}</div><div class="k">${age} Jahre</div></div>
      </div>
      <div class="card"><h2>Beschreibung</h2><div class="desc">${p.user.description ? esc(p.user.description) : '<span class="none">Keine Beschreibung.</span>'}</div></div>
      <details class="card fold" ${view.groupsOpen ? 'open' : ''}><summary><h2>Gruppen (${p.groups.length})</h2></summary>
        ${p.groups.length ? `<div class="rows">${p.groups.map((g) => `<button class="row" data-open="group" data-oid="${g.id}"><span>${esc(g.name)}</span><span class="r">${esc(g.role)} · ${fmtNum(g.members)} Mitglieder</span></button>`).join('')}</div>` : '<div class="none">In keiner Gruppe.</div>'}
      </details>
      <div class="card"><h2>Selbst erstellte Spiele (${p.games.length})</h2>
        ${p.games.length ? `<div class="rows">${p.games.map((g) => `<button class="row" ${g.placeId ? `data-open="game" data-oid="${g.placeId}"` : ''}><span>${esc(g.name)}</span><span class="r">${fmtNum(g.visits)} Besuche</span></button>`).join('')}</div>` : '<div class="none">Keine öffentlichen Spiele.</div>'}
      </div>
    </div>
  </div>`;
}

// ---------- Inventar ----------
function inventoryHtml(inv) {
  if (!inv || inv.error) return '<div class="none">Inventar konnte nicht geladen werden. Später nochmal versuchen.</div>';
  if (inv.private) return '<div class="none">Das Inventar ist privat. Die Person hat es in ihren Roblox-Einstellungen verborgen.</div>';
  const total = inv.items.reduce((a, i) => a + i.value, 0);
  return `<div class="tiles">
      <div class="tile"><div class="k">Geschätzter Wert der Limiteds</div><div class="v">${fmtNum(total)} R$</div></div>
      <div class="tile"><div class="k">Anzahl Limiteds</div><div class="v">${fmtNum(inv.items.length)}</div></div>
    </div>
    <div class="hint" style="color:var(--muted);font-size:12px;margin-bottom:12px">Wert: Klassische Limiteds = Durchschnittspreis (RAP), UGC-Limiteds = günstigstes aktuelles Weiterverkaufsangebot.
      ${inv.ugcChecked ? '' : '<br><b style="color:#e66767">Roblox bremst gerade die Abfragen, deshalb fehlen eventuell UGC-Limiteds. In ein paar Minuten den Tab nochmal öffnen.</b>'}</div>
    ${valueChart(inv.history || [])}
    ${inv.items.length ? `<div class="grid">${inv.items.map((i) => `<button class="item" data-open="item" data-oid="${i.assetId}">
      ${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy">` : '<img alt="">'}
      <div class="in">${esc(i.name)}</div><div class="ip">${i.value ? `${fmtNum(i.value)} R$` : 'Kein Angebot'}</div>
      <div class="is">${i.kind}${i.serial ? ` · #${i.serial}` : ''}</div></button>`).join('')}</div>` : '<div class="none">Keine Limiteds.</div>'}`;
}

function valueChart(h) {
  if (h.length < 2) return `<div class="card"><h2>Wertverlauf</h2><div class="none">Die Kurve erscheint, sobald du das Inventar an mindestens 2 Tagen geöffnet hast.</div></div>`;
  const W = 640, Hh = 170, L = 70, R = 16, T = 12, B = 26;
  const t0 = h[0].time, t1 = h.at(-1).time, max = Math.max(...h.map((p) => p.value)) * 1.1 || 1;
  const x = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (Hh - T - B);
  const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" class="gl"/><text x="${L - 8}" y="${y(max * f) + 4}" class="ax" text-anchor="end">${fmtNum(Math.round(max * f))}</text>`).join('');
  const pts = h.map((p) => `${x(p.time)},${y(p.value)}`).join(' ');
  return `<div class="card"><h2>Wertverlauf</h2><div class="hint">Gesamtwert der Limiteds in R$, ein Punkt pro Tag, an dem du das Inventar geöffnet hast.</div>
    <svg viewBox="0 0 ${W} ${Hh}" class="vchart" role="img" aria-label="Wertverlauf der Limiteds">
      ${grid}
      <polyline points="${pts}" class="vl"/>
      ${h.map((p) => `<g data-tip="${esc(`${fmtDate(p.time)}: ${fmtNum(p.value)} R$ (${p.count} Limiteds)`)}"><circle cx="${x(p.time)}" cy="${y(p.value)}" r="12" class="hit"/><circle cx="${x(p.time)}" cy="${y(p.value)}" r="4" class="vp"/></g>`).join('')}
      <text x="${L}" y="${Hh - 6}" class="ax">${fmtDate(t0)}</text><text x="${W - R}" y="${Hh - 6}" class="ax" text-anchor="end">${fmtDate(t1)}</text>
    </svg></div>`;
}

// ---------- Änderungen ----------
function changesHtml(list) {
  const lbl = { name: 'Benutzername', displayName: 'Anzeigename', avatar: 'Avatar' };
  if (!list.length) return '<div class="card"><div class="none">Noch keine Änderungen bemerkt. Die App prüft Name und Anzeigename alle 15 Minuten, den Avatar (getragene Items) jede Stunde.</div></div>';
  return `<div class="card">${list.map((c) => `<div class="change"><div class="when">${fmtDate(c.time)} ${fmtTime(c.time)}</div>
    <div><b>${lbl[c.field]}</b> geändert</div>
    ${c.field === 'avatar'
      ? `${c.from ? `<img src="${esc(c.from)}" alt="vorher">` : '<span class="gone" data-tip="Bild bei Roblox abgelaufen">?</span>'} → ${c.to ? `<img src="${esc(c.to)}" alt="nachher">` : '<span class="gone" data-tip="Bild bei Roblox abgelaufen">?</span>'}`
      : `<span>${esc(c.from)} → <b>${esc(c.to)}</b></span>`}</div>`).join('')}</div>`;
}

