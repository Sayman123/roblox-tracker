// Other pages: Meine Woche, Spiele, Beste Online-Zeit, Freunde importieren.
// ---------- Zusammen gespielt ----------
function togetherHtml(list, when) {
  const head = `<h2>Mit wem ich am meisten spiele</h2><div class="hint">Zeit im selben Spiel zur selben Zeit, ${when}.</div>`;
  if (!list?.length) return `<div class="card">${head}<div class="none">Noch keine gemeinsame Spielzeit gemessen.</div></div>`;
  const max = list[0].ms || 1;
  return `<div class="card">${head}<div class="tog">${list.map((t, i) => `
    <div class="rank">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</div>
    <button class="tname" data-person="${t.id}">${t.avatarUrl ? `<img src="${esc(t.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span>${esc(t.name)}</span></button>
    <div class="barwrap" data-tip="${esc(`Mit ${t.name} ${fmtDur(t.ms)} zusammen gespielt`)}"><div class="bar" style="width:${(t.ms / max) * 100}%"></div></div>
    <div class="val">${fmtDur(t.ms)}</div>
    <div class="ttop" title="${esc(t.top?.game || '')}">${t.top ? gIcon(t.top.icon, 20) + '<span>' + esc(t.top.game) + '</span>' : ''}</div>`).join('')}</div></div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-person]');
  if (b) select(Number(b.dataset.person));
});

// ---------- Spiele ----------
// "🆕 Update vor 3 Std." when the game was updated in the last 3 days
const updBadge = (iso) => { const t = Date.parse(iso || ''); return t && Date.now() - t < 3 * DAY ? `<span class="upd" data-tip="Letztes Update: ${fmtDate(t)} ${fmtTime(t)}">🆕 Update ${fmtAgo(t)}</span>` : ''; };
const gIcon = (url, size) => (url ? `<img class="gico" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy">` : `<span class="gico ph" style="width:${size}px;height:${size}px"></span>`);
async function renderGames(main, err) {
  const days = view.gameDays || 7;
  const g = await api.games(days);
  if (view.sel !== 'games') return;
  const max = g.overview[0]?.ms || 1;
  const trend = (e) => {
    if (!e.prevMs) return '<span class="trend new">neu</span>';
    const p = Math.round(((e.ms - e.prevMs) / e.prevMs) * 100);
    return p >= 10 ? `<span class="trend up">▲ ${p}%</span>` : p <= -10 ? `<span class="trend down">▼ ${-p}%</span>` : '<span class="trend">gleich</span>';
  };
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">Spiele</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:14px">Was deine Leute spielen. Gezählt wird nur, solange die App läuft.</div>
    <div class="card">
      <h2>Gerade gespielt</h2>
      ${g.live.length ? g.live.map((x) => `<div class="liveg">
        <div class="lgname">${gIcon(x.icon, 44)}<span>${esc(x.game)}${updBadge(x.updatedAt)}</span></div>
        <div class="lgpeople">${x.people.map((p) => `<span class="chip">${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : ''}${esc(p.name)}
          ${p.gameId && p.joinPlaceId ? `<button class="mini" data-join="${p.joinPlaceId}" data-server="${esc(p.gameId)}" title="In denselben Server">beitreten</button>` : ''}</span>`).join('')}</div>
        ${x.placeId ? `<button class="btn" data-open="game" data-oid="${x.placeId}">Spiel öffnen</button>` : ''}
      </div>`).join('') : '<div class="none">Gerade spielt niemand.</div>'}
    </div>
    <div class="seg">${[[7, '7 Tage'], [30, '30 Tage']].map(([d, t]) => `<button data-gdays="${d}" class="${days === d ? 'active' : ''}">${t}</button>`).join('')}</div>
    <div class="card">
      <h2>Top-Spiele der letzten ${days} Tage</h2>
      <div class="hint">Spielzeit aller beobachteten Personen zusammen. Der Trend vergleicht mit den ${days} Tagen davor.</div>
      ${g.overview.length ? `<div class="gtable">${g.overview.slice(0, 25).map((e, i) => `
        <div class="rank">${i + 1}</div>
        <div class="gname" title="${esc(e.game)}">${gIcon(e.icon, 36)}<div class="gtxt2">${esc(e.game)}${updBadge(e.updatedAt)}<div class="who">${e.players.length} ${e.players.length === 1 ? 'Person' : 'Leute'} · am meisten: ${esc(e.players[0].name)} (${fmtDur(e.players[0].ms)})</div></div></div>
        <div class="barwrap" data-tip="${esc(`${e.game}: ${fmtDur(e.ms)} — ${e.players.map((p) => `${p.name} ${fmtDur(p.ms)}`).join(', ')}`)}"><div class="bar" style="width:${(e.ms / max) * 100}%"></div></div>
        <div class="val">${fmtDur(e.ms)}</div>
        <div>${trend(e)}</div>`).join('')}</div>` : '<div class="none">Noch keine Spielzeit gemessen.</div>'}
    </div>`;
  main.querySelectorAll('[data-gdays]').forEach((b) => b.addEventListener('click', () => { view.gameDays = Number(b.dataset.gdays); renderGames(main, err); }));
}

// ---------- Meine Woche ----------
async function renderWeek(main, err) {
  const off = view.weekOffset || 0;
  const w = await api.myWeek(off);
  if (view.sel !== 'week') return;
  const title = '<h1 style="margin:0 0 4px;font-size:22px">Meine Woche</h1>';
  if (w.error === 'no-me') {
    main.innerHTML = err + title + `<div class="card" style="margin-top:14px"><div class="none" style="color:var(--text-2)">Die App weiß noch nicht, wer du bist. Entweder unter <b>Einstellungen</b> mit Roblox anmelden,
      oder deinen eigenen Namen links hinzufügen, anklicken und oben auf <b>„Das bin ich“</b> klicken.</div></div>`;
    return;
  }
  if (w.error === 'not-tracked') {
    main.innerHTML = err + title + `<div class="card" style="margin-top:14px"><div class="none" style="color:var(--text-2)">Du bist angemeldet, wirst aber noch nicht beobachtet. Erst ab dann zählt die App deine Spielzeit.</div>
      <button class="btn primary" id="addMe" style="margin-top:10px">Mich hinzufügen</button></div>`;
    $('#addMe').addEventListener('click', async () => { await api.addIds([w.meId]); await refresh(); });
    return;
  }
  if (w.all) return renderAllTime(main, err, w, title, off);
  const end = L_addDays(w.monday, 6);
  const diff = w.totals.online - w.prevTotals.online;
  const max = Math.max(...w.days.map((d) => d.online), 1);
  const gmax = w.games[0]?.ms || 1;
  const dayNames = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  main.innerHTML = err + `
    ${title}
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${esc(w.me.displayName)} · ${fmtDate(w.monday)} – ${fmtDate(end)}</div>
    ${weekSeg(off)}
    <div class="tiles">
      <div class="tile"><div class="k">Online</div><div class="v">${fmtDur(w.totals.online)}</div>
        <div class="k">${w.prevTotals.online || w.totals.online ? `${diff >= 0 ? '▲' : '▼'} ${fmtDur(Math.abs(diff))} ${diff >= 0 ? 'mehr' : 'weniger'} als die Woche davor` : ''}</div></div>
      <div class="tile"><div class="k">Davon im Spiel</div><div class="v">${fmtDur(w.totals.inGame)}</div></div>
      <div class="tile"><div class="k">Gespielte Spiele</div><div class="v">${w.games.length}</div></div>
      <div class="tile"><div class="k">Ø pro Tag</div><div class="v">${fmtDur(w.totals.online / Math.max(1, Math.ceil((Math.min(Date.now(), L_addDays(w.monday, 7)) - w.monday) / DAY)))}</div></div>
    </div>
    ${togetherHtml(w.together, 'in dieser Woche')}
    <div class="card">
      <h2>Pro Tag</h2>
      <div class="hint">Gemessen seit ${fmtDate(w.trackedSince)}, nur solange die App läuft.</div>
      <div class="wk">${w.days.map((d, i) => `
        <div class="wkc" data-tip="${esc(`${dayNames[i]} ${fmtDate(d.day)}: ${fmtDur(d.online)} online, davon ${fmtDur(d.inGame)} im Spiel`)}">
          <div class="wkv">${d.online >= 60000 ? fmtDur(d.online) : ''}</div>
          <div class="wkbar">${[['game', d.inGame], ['on', d.online - d.inGame]].filter(([, v]) => v > 0)
            .map(([k, v], j, a) => `<i class="${k}${j === a.length - 1 ? ' top' : ''}" style="height:${(v / max) * 100}%"></i>`).join('')}</div>
          <div class="wkl">${dayNames[i]}</div>
        </div>`).join('')}</div>
      <div class="legend"><span><i class="s2"></i>Im Spiel</span><span><i class="s1"></i>Nur online</span></div>
    </div>
    <div class="card">
      <h2>Meine Spiele dieser Woche</h2>
      ${w.games.length ? `<div class="hbars">${w.games.slice(0, 20).map((g) => `
        <div class="name" title="${esc(g.game)}">${gIcon(g.icon, 22)}<span>${esc(g.game)}</span></div>
        <div class="barwrap" data-tip="${esc(`${g.game}: ${fmtDur(g.ms)}`)}"><div class="bar" style="width:${(g.ms / gmax) * 100}%"></div></div>
        <div class="val">${fmtDur(g.ms)}</div>`).join('')}</div>` : '<div class="none">In dieser Woche noch nichts gespielt (oder die App lief nicht).</div>'}
    </div>`;
  bindWeekSeg(main, err);
}
const weekSeg = (off) => `<div class="seg">${[[0, 'Diese Woche'], [-1, 'Letzte Woche'], [-2, 'Vor 2 Wochen'], ['all', 'Gesamt']].map(([o, t]) => `<button data-off="${o}" class="${off === o ? 'active' : ''}">${t}</button>`).join('')}</div>`;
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
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${esc(w.me.displayName)} · alles seit ${fmtDate(w.trackedSince)}</div>
    ${weekSeg(off)}
    <div class="tiles">
      <div class="tile"><div class="k">Online insgesamt</div><div class="v">${fmtDur(w.totals.online)}</div></div>
      <div class="tile"><div class="k">Davon im Spiel</div><div class="v">${fmtDur(w.totals.inGame)}</div></div>
      <div class="tile"><div class="k">Gespielte Spiele</div><div class="v">${w.games.length}</div></div>
      <div class="tile"><div class="k">Ø pro Woche</div><div class="v">${fmtDur(w.totals.online / nWeeks)}</div></div>
    </div>
    ${recordsHtml(w.records)}
    ${togetherHtml(w.together, 'insgesamt')}
    <div class="card">
      <h2>Pro Woche</h2>
      <div class="hint">${weeks.length >= 52 ? 'Die letzten 52 Wochen.' : 'Jede Säule ist eine Woche (Mo–So).'}</div>
      <div class="wk weeks" style="grid-template-columns:repeat(${Math.max(weeks.length, 4)}, 1fr)">${weeks.map((d) => `
        <div class="wkc" data-tip="${esc(`Woche ab ${fmtDate(d.monday)}: ${fmtDur(d.online)} online, davon ${fmtDur(d.inGame)} im Spiel`)}">
          <div class="wkv">${weeks.length <= 12 && d.online >= 60000 ? fmtDur(d.online) : ''}</div>
          <div class="wkbar">${[['game', d.inGame], ['on', d.online - d.inGame]].filter(([, v]) => v > 0)
            .map(([k, v], j, a) => `<i class="${k}${j === a.length - 1 ? ' top' : ''}" style="height:${(v / max) * 100}%"></i>`).join('')}</div>
          <div class="wkl">${new Date(d.monday).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</div>
        </div>`).join('')}</div>
      <div class="legend"><span><i class="s2"></i>Im Spiel</span><span><i class="s1"></i>Nur online</span></div>
    </div>
    <div class="card">
      <h2>Meine Spiele insgesamt</h2>
      ${w.games.length ? `<div class="hbars">${w.games.slice(0, 30).map((g) => `
        <div class="name" title="${esc(g.game)}">${gIcon(g.icon, 22)}<span>${esc(g.game)}</span></div>
        <div class="barwrap" data-tip="${esc(`${g.game}: ${fmtDur(g.ms)}`)}"><div class="bar" style="width:${(g.ms / gmax) * 100}%"></div></div>
        <div class="val">${fmtDur(g.ms)}</div>`).join('')}</div>` : '<div class="none">Noch nichts gespielt, seit die App zählt.</div>'}
    </div>`;
  bindWeekSeg(main, err);
}
const L_addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };

// ---------- Friends import ----------
async function renderFriends(main, err) {
  if (!data.authUser) {
    main.innerHTML = err + `<h1 style="margin:0 0 16px;font-size:22px">Freunde importieren</h1>
      <div class="card"><div class="none" style="color:var(--text-2)">Roblox gibt Freundeslisten nur heraus, wenn man eingeloggt ist.
      Melde dich unter <b>Einstellungen → Roblox-Login</b> an, dann erscheint hier deine Freundesliste zum Abhaken.</div>
      <button class="btn primary" id="toSettings" style="margin-top:10px">Zu den Einstellungen</button></div>`;
    $('#toSettings').addEventListener('click', () => select('settings'));
    return;
  }
  if (!cache.friendList) {
    main.innerHTML = err + '<h1 style="margin:0 0 16px;font-size:22px">Freunde importieren</h1><div class="loading">Lade deine Freundesliste…</div>';
    cache.friendList = await api.friends();
    if (view.sel !== 'friends') return;
  }
  const fl = cache.friendList;
  if (fl.error) {
    main.innerHTML = err + `<h1 style="margin:0 0 16px;font-size:22px">Freunde importieren</h1><div class="card"><div class="none">${esc(fl.error === 'login' ? 'Bitte zuerst anmelden.' : fl.error)}</div></div>`;
    delete cache.friendList;
    return;
  }
  const open = fl.friends.filter((f) => !f.tracked);
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">Freunde importieren</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${fl.friends.length} Freunde von ${esc(data.authUser.displayName)}, davon ${open.length} noch nicht in der Liste.</div>
    <div class="whrow" style="margin-bottom:12px;align-items:center">
      <input id="fSearch" type="search" placeholder="Freunde durchsuchen…" aria-label="Freunde durchsuchen" style="flex:1;min-width:200px">
      <label class="check"><input type="checkbox" id="fAll"> Alle auswählen</label>
      <button class="btn primary" id="fAdd" disabled>Ausgewählte hinzufügen</button>
    </div>
    <div id="fMsg" class="msg" role="status" style="padding-left:0"></div>
    <div class="flist">${fl.friends.map((f) => `
      <label class="frow ${f.tracked ? 'done' : ''}" data-q="${esc((f.displayName + ' ' + f.name).toLowerCase())}">
        <input type="checkbox" value="${f.id}" ${f.tracked ? 'disabled checked' : ''}>
        ${f.avatarUrl ? `<img src="${esc(f.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
        <span class="who"><b>${esc(f.displayName)}</b><span>@${esc(f.name)}</span></span>
        ${f.tracked ? '<span class="tag">schon drin</span>' : ''}
      </label>`).join('')}</div>`;
  const boxes = () => [...main.querySelectorAll('.frow:not(.done):not([hidden]) input')];
  const update = () => {
    const n = main.querySelectorAll('.frow:not(.done) input:checked').length;
    $('#fAdd').disabled = !n;
    $('#fAdd').textContent = n ? `${n} hinzufügen` : 'Ausgewählte hinzufügen';
  };
  main.querySelector('.flist').addEventListener('change', update);
  $('#fAll').addEventListener('change', (e) => { boxes().forEach((b) => (b.checked = e.target.checked)); update(); });
  $('#fSearch').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    main.querySelectorAll('.frow').forEach((r) => (r.hidden = !!q && !r.dataset.q.includes(q)));
  });
  $('#fAdd').addEventListener('click', async () => {
    const ids = [...main.querySelectorAll('.frow:not(.done) input:checked')].map((b) => Number(b.value));
    $('#fAdd').disabled = true;
    $('#fMsg').className = 'msg';
    $('#fMsg').textContent = 'Füge hinzu…';
    const r = await api.addIds(ids);
    if (r.error) { $('#fMsg').className = 'msg err'; $('#fMsg').textContent = r.error; update(); return; }
    for (const f of fl.friends) if (ids.includes(f.id)) f.tracked = true;
    data = await api.state();
    renderList();
    await renderFriends(main, err);
    $('#fMsg').textContent = `${r.added.length} hinzugefügt. Die App beobachtet sie ab jetzt.`;
  });
}

// ---------- Beste Online-Zeit ----------
const RAMP = ['#262624', '#184f95', '#1c5cab', '#2a78d6', '#5598e7', '#86b6ef', '#cde2fb']; // sequential blue, dark mode
async function renderBest(main, err) {
  const b = await api.bestTime();
  if (view.sel !== 'best') return;
  let best = -1, bestH = 0;
  for (let h = 0; h < 24; h++) { const v = b.all[h] + b.all[(h + 1) % 24] + b.all[(h + 2) % 24]; if (v > best) { best = v; bestH = h; } }
  const max = Math.max(...b.people.flatMap((p) => p.hours), 0.0001);
  const cell = (v) => RAMP[v <= 0 ? 0 : Math.min(RAMP.length - 1, 1 + Math.floor((v / max) * (RAMP.length - 1.001)))];
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">Beste Online-Zeit</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:16px">Wann deine Leute in den letzten 14 Tagen meistens online waren.</div>
    ${best > 0 ? `<div class="tiles"><div class="tile"><div class="k">Die meisten sind online zwischen</div><div class="v">${bestH}–${(bestH + 3) % 24} Uhr</div></div></div>` : ''}
    <div class="card">
      <h2>Alle zusammen</h2>
      <div class="hint">Wie viele Personen im Schnitt gleichzeitig online sind.</div>
      ${columnsHtml(b.all, (v, h) => `${h}–${h + 1} Uhr: Ø ${v.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Personen online`)}
    </div>
    ${b.people.length ? `<div class="card">
      <h2>Pro Person</h2>
      <div class="hint">Je heller das Feld, desto öfter ist die Person zu dieser Uhrzeit online. Die Aktivsten stehen oben.${b.hidden ? ` ${b.hidden} ${b.hidden === 1 ? 'Person war' : 'Personen waren'} in den letzten 14 Tagen nie online und ${b.hidden === 1 ? 'ist' : 'sind'} ausgeblendet.` : ''}</div>
      <div class="heat">
        <div></div>${Array.from({ length: 24 }, (_, h) => `<div class="hh">${h % 3 === 0 ? h : ''}</div>`).join('')}
        ${b.people.map((p) => `<div class="who">${esc(p.name)}</div>${p.hours.map((v, h) => `<div class="cell" style="background:${cell(v)}" data-tip="${esc(`${p.name}, ${h}–${h + 1} Uhr: Ø ${Math.round(v * 60)} Min. online`)}"></div>`).join('')}`).join('')}
      </div>
    </div>` : ''}`;
}

