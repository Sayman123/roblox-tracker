// Other pages: Meine Woche, Spiele, Beste Online-Zeit, Freunde importieren.
// ---------- Zusammen gespielt ----------
function togetherHtml(list, when) {
  const head = `<h2>${T('Mit wem ich am meisten spiele', 'Who I play with the most')}</h2><div class="hint">${T('Zeit im selben Spiel zur selben Zeit', 'Time in the same game at the same time')}, ${when}.</div>`;
  if (!list?.length) return `<div class="card">${head}<div class="none">${T('Noch keine gemeinsame Spielzeit gemessen.', 'No time together measured yet.')}</div></div>`;
  const max = list[0].ms || 1;
  return `<div class="card">${head}<div class="tog">${list.map((t, i) => `
    <div class="rank">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</div>
    <button class="tname" data-person="${t.id}">${t.avatarUrl ? `<img src="${esc(t.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span>${esc(t.name)}</span></button>
    <div class="barwrap" data-tip="${esc(T(`Mit ${t.name} ${fmtDur(t.ms)} zusammen gespielt`, `Played ${fmtDur(t.ms)} together with ${t.name}`))}"><div class="bar" style="width:${(t.ms / max) * 100}%"></div></div>
    <div class="val">${fmtDur(t.ms)}</div>
    <div class="ttop" title="${esc(t.top?.game || '')}">${t.top ? gIcon(t.top.icon, 20) + '<span>' + esc(t.top.game) + '</span>' : ''}</div>`).join('')}</div></div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-person]');
  if (b) select(Number(b.dataset.person));
  const g = e.target.closest('[data-game]');
  if (g) { view.gameId = Number(g.dataset.game); view.gameBack = view.sel; select('game'); }
});

// ---------- Spiele ----------
// "🆕 Update vor 3 Std." when the game was updated in the last 3 days
const updBadge = (iso) => { const t = Date.parse(iso || ''); return t && Date.now() - t < 3 * DAY ? `<span class="upd" data-tip="${T('Letztes Update', 'Last update')}: ${fmtDate(t)} ${fmtTime(t)}">🆕 Update ${fmtAgo(t)}</span>` : ''; };
const gIcon = (url, size) => (url ? `<img class="gico" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy">` : `<span class="gico ph" style="width:${size}px;height:${size}px"></span>`);
async function renderGames(main, err) {
  const days = view.gameDays || 7;
  const g = await api.games(days);
  if (view.sel !== 'games') return;
  const max = g.overview[0]?.ms || 1;
  const trend = (e) => {
    if (!e.prevMs) return `<span class="trend new">${T('neu', 'new')}</span>`;
    const p = Math.round(((e.ms - e.prevMs) / e.prevMs) * 100);
    return p >= 10 ? `<span class="trend up">▲ ${p}%</span>` : p <= -10 ? `<span class="trend down">▼ ${-p}%</span>` : `<span class="trend">${T('gleich', 'same')}</span>`;
  };
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">${T('Spiele', 'Games')}</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${T('Was deine Leute spielen. Gezählt wird nur, solange die App läuft.', 'What your people play. Only counted while the app is running.')}</div>
    <div class="card">
      <h2>${T('Gerade gespielt', 'Playing now')}</h2>
      ${g.live.length ? g.live.map((x) => `<div class="liveg">
        <div class="lgname">${gIcon(x.icon, 44)}<span>${x.universeId ? `<button class="linkish" data-game="${x.universeId}">${esc(x.game)}</button>` : esc(x.game)}${updBadge(x.updatedAt)}</span></div>
        <div class="lgpeople">${x.people.map((p) => `<span class="chip">${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : ''}${esc(p.name)}
          ${p.gameId && p.joinPlaceId ? `<button class="mini" data-join="${p.joinPlaceId}" data-server="${esc(p.gameId)}" title="${T('In denselben Server', 'Into the same server')}">${T('beitreten', 'join')}</button>` : ''}</span>`).join('')}</div>
        ${x.placeId ? `<button class="btn" data-open="game" data-oid="${x.placeId}">${T('Spiel öffnen', 'Open game')}</button>` : ''}
      </div>`).join('') : `<div class="none">${T('Gerade spielt niemand.', 'Nobody is playing right now.')}</div>`}
    </div>
    <div class="seg">${[[7, daysTxt(7)], [30, daysTxt(30)]].map(([d, t]) => `<button data-gdays="${d}" class="${days === d ? 'active' : ''}">${t}</button>`).join('')}</div>
    <div class="card">
      <h2>${T(`Top-Spiele der letzten ${days} Tage`, `Top games of the last ${days} days`)}</h2>
      <div class="hint">${T(`Spielzeit aller beobachteten Personen zusammen. Der Trend vergleicht mit den ${days} Tagen davor.`, `Playtime of all tracked people together. The trend compares with the ${days} days before.`)}</div>
      ${g.overview.length ? `<div class="gtable">${g.overview.slice(0, 25).map((e, i) => `
        <div class="rank">${i + 1}</div>
        <div class="gname" title="${esc(e.game)}">${gIcon(e.icon, 36)}<div class="gtxt2">${e.universeId ? `<button class="linkish" data-game="${e.universeId}">${esc(e.game)}</button>` : esc(e.game)}${updBadge(e.updatedAt)}<div class="who">${pplTxt(e.players.length)} · ${T('am meisten', 'most')}: ${esc(e.players[0].name)} (${fmtDur(e.players[0].ms)})</div></div></div>
        <div class="barwrap" data-tip="${esc(`${e.game}: ${fmtDur(e.ms)} — ${e.players.map((p) => `${p.name} ${fmtDur(p.ms)}`).join(', ')}`)}"><div class="bar" style="width:${(e.ms / max) * 100}%"></div></div>
        <div class="val">${fmtDur(e.ms)}</div>
        <div>${trend(e)}</div>`).join('')}</div>` : `<div class="none">${T('Noch keine Spielzeit gemessen.', 'No playtime measured yet.')}</div>`}
    </div>
    ${playersHtml([...g.live, ...g.overview])}`;
  main.querySelectorAll('[data-gdays]').forEach((b) => b.addEventListener('click', () => { view.gameDays = Number(b.dataset.gdays); renderGames(main, err); }));
  main.querySelector('.pgame')?.addEventListener('change', (e) => { view.pgame = Number(e.target.value); const y = main.scrollTop; renderGames(main, err).then(() => (main.scrollTop = y)); });
}

// player count curve of one game (the app notes the count every 15 minutes, one point per hour)
function playersHtml(games) {
  const withData = games.filter((x, i, a) => x.pcount && a.findIndex((y) => y.universeId === x.universeId) === i);
  const head = `<h2>${T('Spielerzahlen', 'Player counts')}</h2><div class="hint">${T('Wie viele Leute weltweit online sind, die letzten 8 Tage. Die App schaut alle 15 Minuten nach, solange sie läuft.', 'How many people play worldwide, the last 8 days. The app checks every 15 minutes while it runs.')}</div>`;
  if (!withData.length) return `<div class="card">${head}<div class="none">${T('Noch keine Werte. Die erste Linie erscheint nach etwa einer Stunde.', 'No values yet. The first line appears after about an hour.')}</div></div>`;
  const x = withData.find((y) => y.universeId === view.pgame) || withData[0];
  const b = x.busy;
  return `<div class="card">${head}
    <select class="pgame">${withData.map((y) => `<option value="${y.universeId}" ${y === x ? 'selected' : ''}>${esc(y.game)}</option>`).join('')}</select>
    <div class="ptxt">${T('Gerade', 'Now')}: <b>${fmtNum(x.pcount.at(-1)[1])}</b> ${T('Spieler', 'players')}${b ? ` · ${T('am vollsten meist um', 'usually fullest at')} <b>${hourTxt(b.peak)}</b> (Ø ${fmtNum(Math.round(b.avg[b.peak]))}) · ${T('am leersten um', 'emptiest at')} <b>${hourTxt(b.low)}</b> (Ø ${fmtNum(Math.round(b.avg[b.low]))})` : ` · ${T('Nach einem Tag steht hier, wann am meisten los ist.', 'After one day, this shows when it is busiest.')}`}</div>
    ${lineChart(x.pcount.map(([t, v]) => ({ t, v })), { label: T('Spieler', 'Players'), unit: T('Spieler', 'players') })}
  </div>`;
}

// ---------- Spiel-Seite ----------
async function renderGamePage(main, err) {
  const g = await api.gamePage(view.gameId);
  if (view.sel !== 'game') return;
  const backTo = ['games', null, 'week', 'circle'].includes(view.gameBack) ? view.gameBack : 'games';
  const back = `<button class="btn" id="gback">← ${backTo === null ? T('Übersicht', 'Overview') : T('Zurück', 'Back')}</button>`;
  if (!g) { main.innerHTML = err + back + `<div class="none">${T('Spiel nicht gefunden.', 'Game not found.')}</div>`; $('#gback').addEventListener('click', () => select(backTo)); return; }
  const maxH = Math.max(...g.hours, 1), maxP = g.people[0]?.ms || 1, total = g.people.reduce((a, p) => a + p.ms, 0);
  const topHour = g.hours.indexOf(Math.max(...g.hours));
  main.innerHTML = err + back + `
    <div class="gphead">${gIcon(g.icon, 72)}<div><h1>${esc(g.name)}</h1>${updBadge(g.updatedAt)}
      <div class="whrow" style="margin-top:8px">
        ${g.placeId ? `<button class="btn primary" id="gpsrv">${T('Server finden', 'Find server')}</button><button class="btn" data-open="game" data-oid="${g.placeId}">${T('Auf Roblox öffnen', 'Open on Roblox')}</button>` : ''}
      </div></div></div>
    <div class="tiles">
      <div class="tile"><div class="k">${T('Spielen gerade weltweit', 'Playing worldwide now')}</div><div class="v">${fmtNum(g.playing)}</div></div>
      <div class="tile"><div class="k">${T('Besuche insgesamt', 'Total visits')}</div><div class="v">${fmtNum(g.visits)}</div></div>
      <div class="tile"><div class="k">${T('Deine Leute, 30 Tage', 'Your people, 30 days')}</div><div class="v">${fmtDur(total)}</div><div class="k">${pplTxt(g.people.filter((p) => p.ms).length)}</div></div>
      <div class="tile"><div class="k">${T('Gerade drin', 'In it now')}</div><div class="v">${g.live.length}</div></div>
    </div>
    ${g.live.length ? `<div class="card"><h2>${T('Gerade drin', 'In it now')}</h2><div class="galone">${g.live.map((p) => `<button class="chip" data-person="${p.id}">${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : ''}${esc(p.name)} · ${T('seit', 'since')} ${fmtTime(p.since)}</button>`).join('')}</div></div>` : ''}
    <div class="home-grid">
      <div class="card"><h2>${T('Wer es spielt', 'Who plays it')}</h2><div class="hint">${T('Spielzeit der letzten 30 Tage.', 'Playtime of the last 30 days.')}</div>
        ${g.people.length ? `<div class="gpartners">${g.people.slice(0, 15).map((p) => `<button class="gpart" data-person="${p.id}">
          ${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span class="gpn">${esc(p.name)}<small>${p.ms ? T('zuletzt ', 'last ') + fmtAgo(p.last) : T('länger her', 'a while ago')}</small></span>
          <span class="gpv">${fmtDur(p.ms)}</span><span class="gpbar"><i style="width:${(p.ms / maxP) * 100}%"></i></span></button>`).join('')}</div>`
          : `<div class="none">${T('Noch hat keiner deiner Leute das gespielt.', 'None of your people played this yet.')}</div>`}
      </div>
      <div class="card"><h2>${T('Wann deine Leute spielen', 'When your people play')}</h2>
        <div class="hint">${total ? T(`Meistens um ${hourTxt(topHour)}. Summe der letzten 30 Tage pro Uhrzeit.`, `Mostly at ${hourTxt(topHour)}. Sum of the last 30 days per hour.`) : T('Noch keine Zeiten.', 'No times yet.')}</div>
        <div class="hbars">${g.hours.map((ms, h) => `<div class="hb" data-tip="${esc(`${hourRange(h)}: ${fmtDur(ms)}`)}"><i style="height:${Math.max(2, (ms / maxH) * 100)}%" class="${h === topHour && ms ? 'top' : ''}"></i><span>${h % 3 ? '' : h}</span></div>`).join('')}</div>
      </div>
    </div>
    ${playersHtml([{ ...g, game: g.name }]).replace(/<select class="pgame">[\s\S]*?<\/select>/, '')}`;
  $('#gback').addEventListener('click', () => select(backTo));
  $('#gpsrv')?.addEventListener('click', () => { view.serverGame = { placeId: g.placeId, name: g.name, icon: g.icon }; select('servers'); loadServers($('#main'), err); });
}

// ---------- Meine Woche ----------
async function renderWeek(main, err) {
  const off = view.weekOffset || 0;
  const w = await api.myWeek(off);
  if (view.sel !== 'week') return;
  const title = `<h1 style="margin:0 0 4px;font-size:22px">${T('Meine Woche', 'My week')}</h1>`;
  if (w.error === 'no-me') {
    main.innerHTML = err + title + `<div class="card" style="margin-top:14px"><div class="none" style="color:var(--text-2)">${T(`Die App weiß noch nicht, wer du bist. Entweder unter <b>Einstellungen</b> mit Roblox anmelden,
      oder deinen eigenen Namen links hinzufügen, anklicken und oben auf <b>„Das bin ich“</b> klicken.`, `The app doesn't know who you are yet. Either log in to Roblox in <b>Settings</b>,
      or add your own name on the left, click it and choose <b>"This is me"</b> at the top.`)}</div></div>`;
    return;
  }
  if (w.error === 'not-tracked') {
    main.innerHTML = err + title + `<div class="card" style="margin-top:14px"><div class="none" style="color:var(--text-2)">${T('Du bist angemeldet, wirst aber noch nicht beobachtet. Erst ab dann zählt die App deine Spielzeit.', "You are logged in but not tracked yet. The app only counts your playtime from then on.")}</div>
      <button class="btn primary" id="addMe" style="margin-top:10px">${T('Mich hinzufügen', 'Add me')}</button></div>`;
    $('#addMe').addEventListener('click', async () => { await api.addIds([w.meId]); await refresh(); });
    return;
  }
  if (w.all) return renderAllTime(main, err, w, title, off);
  const end = L_addDays(w.monday, 6);
  const diff = w.totals.online - w.prevTotals.online;
  const max = Math.max(...w.days.map((d) => d.online), 1);
  const gmax = w.games[0]?.ms || 1;
  const dayNames = WEEKDAYS();
  main.innerHTML = err + `
    ${title}
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${esc(w.me.displayName)} · ${fmtDate(w.monday)} – ${fmtDate(end)}</div>
    ${weekSeg(off)}
    <div class="tiles">
      <div class="tile"><div class="k">Online</div><div class="v">${fmtDur(w.totals.online)}</div>
        <div class="k">${w.prevTotals.online || w.totals.online ? `${diff >= 0 ? '▲' : '▼'} ${fmtDur(Math.abs(diff))} ${diff >= 0 ? T('mehr', 'more') : T('weniger', 'less')} ${T('als die Woche davor', 'than the week before')}` : ''}</div></div>
      <div class="tile"><div class="k">${T('Davon im Spiel', 'Of that in game')}</div><div class="v">${fmtDur(w.totals.inGame)}</div></div>
      <div class="tile"><div class="k">${T('Gespielte Spiele', 'Games played')}</div><div class="v">${w.games.length}</div></div>
      <div class="tile"><div class="k">${T('Ø pro Tag', 'Ø per day')}</div><div class="v">${fmtDur(w.totals.online / Math.max(1, Math.ceil((Math.min(Date.now(), L_addDays(w.monday, 7)) - w.monday) / DAY)))}</div></div>
    </div>
    ${togetherHtml(w.together, T('in dieser Woche', 'this week'))}
    <div class="card">
      <h2>${T('Pro Tag', 'Per day')}</h2>
      <div class="hint">${T(`Gemessen seit ${fmtDate(w.trackedSince)}, nur solange die App läuft.`, `Measured since ${fmtDate(w.trackedSince)}, only while the app is running.`)}</div>
      <div class="wk">${w.days.map((d, i) => `
        <div class="wkc" data-tip="${esc(T(`${dayNames[i]} ${fmtDate(d.day)}: ${fmtDur(d.online)} online, davon ${fmtDur(d.inGame)} im Spiel`, `${dayNames[i]} ${fmtDate(d.day)}: ${fmtDur(d.online)} online, ${fmtDur(d.inGame)} of that in game`))}">
          <div class="wkv">${d.online >= 60000 ? fmtDur(d.online) : ''}</div>
          <div class="wkbar">${[['game', d.inGame], ['on', d.online - d.inGame]].filter(([, v]) => v > 0)
            .map(([k, v], j, a) => `<i class="${k}${j === a.length - 1 ? ' top' : ''}" style="height:${(v / max) * 100}%"></i>`).join('')}</div>
          <div class="wkl">${dayNames[i]}</div>
        </div>`).join('')}</div>
      ${weekLegend()}
    </div>
    <div class="card">
      <h2>${T('Meine Spiele dieser Woche', 'My games this week')}</h2>
      ${w.games.length ? `<div class="hbars">${w.games.slice(0, 20).map((g) => `
        <div class="name" title="${esc(g.game)}">${gIcon(g.icon, 22)}<span>${esc(g.game)}</span></div>
        <div class="barwrap" data-tip="${esc(`${g.game}: ${fmtDur(g.ms)}`)}"><div class="bar" style="width:${(g.ms / gmax) * 100}%"></div></div>
        <div class="val">${fmtDur(g.ms)}</div>`).join('')}</div>` : `<div class="none">${T('In dieser Woche noch nichts gespielt (oder die App lief nicht).', "Nothing played this week yet (or the app wasn't running).")}</div>`}
    </div>`;
  bindWeekSeg(main, err);
}
const weekLegend = () => `<div class="legend"><span><i class="s2"></i>${T('Im Spiel', 'In game')}</span><span><i class="s1"></i>${T('Nur online', 'Online only')}</span></div>`;
const weekSeg = (off) => `<div class="seg">${[[0, T('Diese Woche', 'This week')], [-1, T('Letzte Woche', 'Last week')], [-2, T('Vor 2 Wochen', '2 weeks ago')], ['all', T('Gesamt', 'All time')]].map(([o, t]) => `<button data-off="${o}" class="${off === o ? 'active' : ''}">${t}</button>`).join('')}</div>`;
const bindWeekSeg = (main, err) => main.querySelectorAll('[data-off]').forEach((b) => b.addEventListener('click', () => {
  view.weekOffset = b.dataset.off === 'all' ? 'all' : Number(b.dataset.off);
  renderWeek(main, err);
}));

function renderAllTime(main, err, w, title, off) {
  const weeks = w.weeks;
  const max = Math.max(...weeks.map((x) => x.online), 1);
  const gmax = w.games[0]?.ms || 1;
  const nWeeks = Math.max(1, weeks.length);
  main.innerHTML = err + `
    ${title}
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${esc(w.me.displayName)} · ${T('alles seit', 'everything since')} ${fmtDate(w.trackedSince)}</div>
    ${weekSeg(off)}
    <div class="tiles">
      <div class="tile"><div class="k">${T('Online insgesamt', 'Online in total')}</div><div class="v">${fmtDur(w.totals.online)}</div></div>
      <div class="tile"><div class="k">${T('Davon im Spiel', 'Of that in game')}</div><div class="v">${fmtDur(w.totals.inGame)}</div></div>
      <div class="tile"><div class="k">${T('Gespielte Spiele', 'Games played')}</div><div class="v">${w.games.length}</div></div>
      <div class="tile"><div class="k">${T('Ø pro Woche', 'Ø per week')}</div><div class="v">${fmtDur(w.totals.online / nWeeks)}</div></div>
    </div>
    ${recordsHtml(w.records)}
    ${togetherHtml(w.together, T('insgesamt', 'in total'))}
    <div class="card">
      <h2>${T('Pro Woche', 'Per week')}</h2>
      <div class="hint">${weeks.length >= 52 ? T('Die letzten 52 Wochen.', 'The last 52 weeks.') : T('Jede Säule ist eine Woche (Mo–So).', 'Each bar is one week (Mon–Sun).')}</div>
      <div class="wk weeks" style="grid-template-columns:repeat(${Math.max(weeks.length, 4)}, 1fr)">${weeks.map((d) => `
        <div class="wkc" data-tip="${esc(T(`Woche ab ${fmtDate(d.monday)}: ${fmtDur(d.online)} online, davon ${fmtDur(d.inGame)} im Spiel`, `Week from ${fmtDate(d.monday)}: ${fmtDur(d.online)} online, ${fmtDur(d.inGame)} of that in game`))}">
          <div class="wkv">${weeks.length <= 12 && d.online >= 60000 ? fmtDur(d.online) : ''}</div>
          <div class="wkbar">${[['game', d.inGame], ['on', d.online - d.inGame]].filter(([, v]) => v > 0)
            .map(([k, v], j, a) => `<i class="${k}${j === a.length - 1 ? ' top' : ''}" style="height:${(v / max) * 100}%"></i>`).join('')}</div>
          <div class="wkl">${new Date(d.monday).toLocaleDateString(LOC(), { day: '2-digit', month: '2-digit' })}</div>
        </div>`).join('')}</div>
      ${weekLegend()}
    </div>
    <div class="card">
      <h2>${T('Meine Spiele insgesamt', 'My games in total')}</h2>
      ${w.games.length ? `<div class="hbars">${w.games.slice(0, 30).map((g) => `
        <div class="name" title="${esc(g.game)}">${gIcon(g.icon, 22)}<span>${esc(g.game)}</span></div>
        <div class="barwrap" data-tip="${esc(`${g.game}: ${fmtDur(g.ms)}`)}"><div class="bar" style="width:${(g.ms / gmax) * 100}%"></div></div>
        <div class="val">${fmtDur(g.ms)}</div>`).join('')}</div>` : `<div class="none">${T('Noch nichts gespielt, seit die App zählt.', 'Nothing played since the app started counting.')}</div>`}
    </div>`;
  bindWeekSeg(main, err);
}
const L_addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };

// ---------- Friends import ----------
async function renderFriends(main, err) {
  const title = `<h1 style="margin:0 0 16px;font-size:22px">${T('Freunde importieren', 'Import friends')}</h1>`;
  if (!data.authUser) {
    main.innerHTML = err + title + `
      <div class="card"><div class="none" style="color:var(--text-2)">${T(`Roblox gibt Freundeslisten nur heraus, wenn man eingeloggt ist.
      Melde dich unter <b>Einstellungen → Roblox-Login</b> an, dann erscheint hier deine Freundesliste zum Abhaken.`, `Roblox only hands out friends lists when you are logged in.
      Log in under <b>Settings → Roblox login</b>, then your friends list shows up here to tick.`)}</div>
      <button class="btn primary" id="toSettings" style="margin-top:10px">${T('Zu den Einstellungen', 'Go to settings')}</button></div>`;
    $('#toSettings').addEventListener('click', () => select('settings'));
    return;
  }
  if (!cache.friendList) {
    main.innerHTML = err + title + `<div class="loading">${T('Lade deine Freundesliste…', 'Loading your friends list…')}</div>`;
    cache.friendList = await api.friends();
    if (view.sel !== 'friends') return;
  }
  const fl = cache.friendList;
  if (fl.error) {
    main.innerHTML = err + title + `<div class="card"><div class="none">${esc(fl.error === 'login' ? T('Bitte zuerst anmelden.', 'Please log in first.') : fl.error)}</div></div>`;
    delete cache.friendList;
    return;
  }
  const open = fl.friends.filter((f) => !f.tracked);
  const rm = view.friendMode === 'remove';
  const seen = Object.fromEntries(data.users.map((u) => [u.id, u.lastSeen]));
  const added = Object.fromEntries(data.users.map((u) => [u.id, u.added])); // never seen: count from when they were added
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">${rm ? T('Freunde entfernen', 'Remove friends') : T('Freunde importieren', 'Import friends')}</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:10px">${rm
      ? T(`Abhaken, wen du auf Roblox als Freund entfernen willst. ${fl.friends.length} Freunde.`, `Tick who you want to remove as a friend on Roblox. ${fl.friends.length} friends.`)
      : T(`${fl.friends.length} Freunde von ${esc(data.authUser.displayName)}, davon ${open.length} noch nicht in der Liste.`, `${fl.friends.length} friends of ${esc(data.authUser.displayName)}, ${open.length} of them not in the list yet.`)}</div>
    <div class="seg">${[['add', T('Zur App hinzufügen', 'Add to the app')], ['remove', T('Auf Roblox entfernen', 'Remove on Roblox')]].map(([k, t]) => `<button data-fmode="${k}" class="${(rm ? 'remove' : 'add') === k ? 'active' : ''}">${t}</button>`).join('')}</div>
    <div class="whrow" style="margin-bottom:12px;align-items:center">
      <input id="fSearch" type="search" placeholder="${T('Freunde durchsuchen…', 'Search friends…')}" aria-label="${T('Freunde durchsuchen', 'Search friends')}" style="flex:1;min-width:200px">
      ${rm ? `<select id="fIdle" aria-label="${T('Filter', 'Filter')}">${[[0, T('Alle Freunde', 'All friends')], [14, T('Nicht gesehen seit 14 Tagen', 'Not seen for 14 days')], [30, T('Nicht gesehen seit 30 Tagen', 'Not seen for 30 days')], [90, T('Nicht gesehen seit 90 Tagen', 'Not seen for 90 days')]]
        .map(([d, t]) => `<option value="${d}" ${(view.friendIdle || 0) === d ? 'selected' : ''}>${t}</option>`).join('')}</select>` : `<label class="check"><input type="checkbox" id="fAll"> ${T('Alle auswählen', 'Select all')}</label>`}
      <button class="btn ${rm ? 'danger' : 'primary'}" id="fAdd" disabled>${rm ? T('Ausgewählte entfernen', 'Remove selected') : T('Ausgewählte hinzufügen', 'Add selected')}</button>
    </div>
    <div id="fMsg" class="msg" role="status" style="padding-left:0"></div>
    ${rm && view.friendIdle ? `<div class="hint" style="margin:-4px 0 8px;color:var(--muted)">${T('Zeigt nur Leute, die die App beobachtet: Roblox verrät bei anderen nicht, wann sie zuletzt online waren.', "Only shows people the app is watching: Roblox doesn't tell when others were last online.")}</div>` : ''}
    <div class="flist">${fl.friends.map((f) => `
      <label class="frow ${!rm && f.tracked ? 'done' : ''}" data-q="${esc((f.displayName + ' ' + f.name).toLowerCase())}" data-seen="${f.tracked ? seen[f.id] || added[f.id] || 0 : ''}">
        <input type="checkbox" value="${f.id}" ${!rm && f.tracked ? 'disabled checked' : ''}>
        ${f.avatarUrl ? `<img src="${esc(f.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
        <span class="who"><b>${esc(f.displayName)}</b><span>@${esc(f.name)}</span></span>
        ${f.tracked ? `<span class="tag">${rm ? (seen[f.id] ? T(`zuletzt ${fmtAgo(seen[f.id])}`, `last ${fmtAgo(seen[f.id])}`) : T('nie online gesehen', 'never seen online')) : T('schon drin', 'already in')}</span>` : ''}
      </label>`).join('')}</div>`;
  const boxes = () => [...main.querySelectorAll('.frow:not(.done):not([hidden]) input')];
  const picked = () => [...main.querySelectorAll('.frow:not(.done) input:checked')].map((b) => Number(b.value));
  const update = () => {
    const n = picked().length;
    $('#fAdd').disabled = !n;
    $('#fAdd').textContent = rm ? (n ? T(`${n} entfernen`, `Remove ${n}`) : T('Ausgewählte entfernen', 'Remove selected')) : (n ? T(`${n} hinzufügen`, `Add ${n}`) : T('Ausgewählte hinzufügen', 'Add selected'));
  };
  main.querySelectorAll('[data-fmode]').forEach((b) => b.addEventListener('click', () => { view.friendMode = b.dataset.fmode; renderFriends(main, err); }));
  main.querySelector('.flist').addEventListener('change', update);
  $('#fAll')?.addEventListener('change', (e) => { boxes().forEach((b) => (b.checked = e.target.checked)); update(); });
  const filter = () => {
    const q = $('#fSearch').value.toLowerCase(), idle = rm ? view.friendIdle || 0 : 0;
    const cut = Date.now() - idle * 86400e3;
    main.querySelectorAll('.frow').forEach((r) => (r.hidden = (!!q && !r.dataset.q.includes(q)) || (idle > 0 && !(r.dataset.seen !== '' && Number(r.dataset.seen) < cut))));
  };
  $('#fSearch').addEventListener('input', filter);
  $('#fIdle')?.addEventListener('change', (e) => { view.friendIdle = Number(e.target.value); renderFriends(main, err); });
  filter();
  const msg = (t, bad) => { $('#fMsg').className = bad ? 'msg err' : 'msg'; $('#fMsg').textContent = t; };
  $('#fAdd').addEventListener('click', async () => {
    const ids = picked();
    if (rm) {
      const names = fl.friends.filter((f) => ids.includes(f.id)).map((f) => f.displayName);
      const list = names.slice(0, 15).join(', ') + (names.length > 15 ? T(` und ${names.length - 15} weitere`, ` and ${names.length - 15} more`) : '');
      if (!confirm(T(`${names.length} ${names.length === 1 ? 'Freund' : 'Freunde'} auf Roblox entfernen?\n\n${list}\n\nDas lässt sich nicht rückgängig machen. Um wieder befreundet zu sein, müsstest du neue Anfragen schicken.`,
        `Remove ${names.length} ${names.length === 1 ? 'friend' : 'friends'} on Roblox?\n\n${list}\n\nThis can't be undone. To be friends again you would have to send new requests.`))) return;
      $('#fAdd').disabled = true;
      main.querySelectorAll('.frow input').forEach((b) => (b.disabled = true));
      msg(T(`Entferne… 0 von ${ids.length}`, `Removing… 0 of ${ids.length}`));
      const r = await api.unfriend(ids);
      const gone = new Set(r.done || []);
      fl.friends = fl.friends.filter((f) => !gone.has(f.id));
      await renderFriends(main, err);
      if (r.error && !gone.size) return msg(r.error, true);
      msg(T(`${gone.size} entfernt.`, `${gone.size} removed.`)
        + (r.failed?.length ? T(` ${r.failed.length} hat nicht geklappt.`, ` ${r.failed.length} failed.`) : '')
        + (r.stopped ? T(' Abgebrochen, weil Roblox mehrmals Fehler gemeldet hat. Später nochmal versuchen.', ' Stopped because Roblox reported errors several times. Try again later.') : '')
        + (r.skipped ? T(` ${r.skipped} waren schon keine Freunde mehr.`, ` ${r.skipped} were no longer friends.`) : ''), !!(r.failed?.length || r.error));
      return;
    }
    $('#fAdd').disabled = true;
    msg(T('Füge hinzu…', 'Adding…'));
    const r = await api.addIds(ids);
    if (r.error) { msg(r.error, true); update(); return; }
    for (const f of fl.friends) if (ids.includes(f.id)) f.tracked = true;
    data = await api.state();
    renderList();
    await renderFriends(main, err);
    $('#fMsg').textContent = T(`${r.added.length} hinzugefügt. Die App beobachtet sie ab jetzt.`, `${r.added.length} added. The app tracks them from now on.`);
  });
}
api.onUnfriendProgress((n, total) => { const m = $('#fMsg'); if (m && view.sel === 'friends') m.textContent = T(`Entferne… ${n} von ${total}`, `Removing… ${n} of ${total}`); });

// ---------- Beste Online-Zeit ----------
const RAMP = ['var(--surface-2)', '#184f95', '#1c5cab', '#2a78d6', '#5598e7', '#86b6ef', '#cde2fb']; // sequential blue, dark mode
async function renderBest(main, err) {
  const b = await api.bestTime();
  if (view.sel !== 'best') return;
  let best = -1, bestH = 0;
  for (let h = 0; h < 24; h++) { const v = b.all[h] + b.all[(h + 1) % 24] + b.all[(h + 2) % 24]; if (v > best) { best = v; bestH = h; } }
  const max = Math.max(...b.people.flatMap((p) => p.hours), 0.0001);
  // each person's best 3-hour window; "by time" starts the day at 6:00 so night owls come last
  const peakOf = (h3) => { let bi = 0, bv = -1; for (let h = 0; h < 24; h++) { const v = h3[h] + h3[(h + 1) % 24] + h3[(h + 2) % 24]; if (v > bv) { bv = v; bi = h; } } return bi; };
  const win = (h) => T(`${h}–${(h + 3) % 24} Uhr`, `${String(h).padStart(2, '0')}–${String((h + 3) % 24).padStart(2, '0')}h`);
  const sort = view.bestSort || 'time', LIMIT = 15, nowH = new Date().getHours();
  const people = b.people.map((p) => ({ ...p, peak: peakOf(p.hours) })); // most active first (from main)
  const shown = view.bestAll ? people.slice() : people.slice(0, LIMIT); // short list = the most active, in either order
  if (sort === 'time') shown.sort((p, q) => (p.peak - 6 + 24) % 24 - (q.peak - 6 + 24) % 24);
  const cell = (v) => RAMP[v <= 0 ? 0 : Math.min(RAMP.length - 1, 1 + Math.floor((v / max) * (RAMP.length - 1.001)))];
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">${T('Beste Online-Zeit', 'Best online time')}</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:16px">${T('Wann deine Leute in den letzten 14 Tagen meistens online waren.', 'When your people were online most in the last 14 days.')}</div>
    ${best > 0 ? `<div class="tiles"><div class="tile"><div class="k">${T('Die meisten sind online zwischen', 'Most people are online between')}</div><div class="v">${T(`${bestH}–${(bestH + 3) % 24} Uhr`, `${String(bestH).padStart(2, '0')}:00–${String((bestH + 3) % 24).padStart(2, '0')}:00`)}</div></div></div>` : ''}
    <div class="card">
      <h2>${T('Alle zusammen', 'Everyone together')}</h2>
      <div class="hint">${T('Wie viele Personen im Schnitt gleichzeitig online sind.', 'How many people are online at the same time on average.')}</div>
      ${columnsHtml(b.all, (v, h) => `${hourRange(h)}: Ø ${v.toLocaleString(LOC(), { maximumFractionDigits: 1 })} ${T('Personen online', 'people online')}`)}
    </div>
    ${b.people.length ? `<div class="card">
      <div class="bhead">
        <h2>${T('Pro Person', 'Per person')}</h2>
        <div class="seg">${[['time', T('Nach Uhrzeit', 'By time')], ['active', T('Am aktivsten', 'Most active')]].map(([k, t]) => `<button data-bsort="${k}" class="${sort === k ? 'active' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="hint">${T('Je heller, desto öfter ist die Person zu der Uhrzeit online. Rechts die Zeit, zu der sie meistens da ist. Der Rahmen markiert die aktuelle Stunde.', 'The brighter, the more often the person is online at that hour. On the right the time they are usually around. The outline marks the current hour.')}${b.hidden ? ' ' + T(`${b.hidden} ${b.hidden === 1 ? 'Person war' : 'Personen waren'} in den letzten 14 Tagen nie online und ${b.hidden === 1 ? 'ist' : 'sind'} ausgeblendet.`, `${pplTxt(b.hidden)} ${b.hidden === 1 ? 'was' : 'were'} never online in the last 14 days and ${b.hidden === 1 ? 'is' : 'are'} hidden.`) : ''}</div>
      <div class="bheat">
        <div></div>${Array.from({ length: 24 }, (_, h) => `<div class="hh ${h === nowH ? 'now' : ''}">${h % 3 === 0 ? h : ''}</div>`).join('')}<div></div>
        ${shown.map((p) => `<button class="who" data-person="${p.id}">${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span>${esc(p.name)}</span></button>${p.hours.map((v, h) => `<div class="cell ${h === nowH ? 'now' : ''}" style="background:${cell(v)}" data-tip="${esc(`${p.name}, ${hourRange(h)}: Ø ${Math.round(v * 60)} ${T('Min. online', 'min online')}`)}"></div>`).join('')}<div class="usual">${T('meist', 'usually')} ${win(p.peak)}</div>`).join('')}
      </div>
      ${people.length > LIMIT ? `<button class="btn" id="bMore" style="margin-top:12px">${view.bestAll ? T('Weniger anzeigen', 'Show less') : T(`Alle ${people.length} anzeigen`, `Show all ${people.length}`)}</button>` : ''}
    </div>` : ''}`;
  main.querySelectorAll('[data-bsort]').forEach((x) => x.addEventListener('click', () => { view.bestSort = x.dataset.bsort; renderBest(main, err); }));
  $('#bMore')?.addEventListener('click', () => { view.bestAll = !view.bestAll; renderBest(main, err); });
}
