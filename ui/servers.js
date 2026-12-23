// Server-Finder page: pick a game, see its public servers rated by ping and stability, join the best one.
const QUALITY = { 'Sehr gut': 'q-good', Gut: 'q-ok', Mittel: 'q-mid', Schlecht: 'q-bad' };
const qName = (q) => T(q, { 'Sehr gut': 'Very good', Gut: 'Good', Mittel: 'OK', Schlecht: 'Bad' }[q]); // labels come from logic.js in German
const srv = { picks: null, results: null, data: null, loading: false, tried: new Set(), last: null };

const gameChip = (g) => `<button class="gchip" data-pick="${g.placeId}" data-name="${esc(g.name)}" data-icon="${esc(g.icon || '')}">
  ${gIcon(g.icon, 28)}<span>${esc(g.name)}</span>${g.playing != null ? `<small>${fmtNum(g.playing)}</small>` : ''}</button>`;

function serverRow(s, i) {
  const tried = srv.tried.has(s.id);
  return `<div class="srow ${i === 0 ? 'best' : ''} ${tried ? 'tried' : ''} ${srv.last === i ? 'current' : ''}">
    <div class="rank">${srv.last === i ? '▶' : i + 1}</div>
    <div><span class="qual ${QUALITY[s.label]}">${qName(s.label)}</span></div>
    <div class="num" data-tip="${T('Durchschnittlicher Ping der Spieler auf diesem Server', 'Average ping of the players on this server')}">${s.ping != null ? s.ping + ' ms' : '–'}</div>
    <div class="num" data-tip="${T('Server-FPS: 60 = läuft flüssig, darunter ruckelt der Server', 'Server FPS: 60 = runs smoothly, below that the server stutters')}">${s.fps != null ? fmtNum(s.fps) + ' FPS' : '–'}</div>
    <div class="fill" data-tip="${s.playing} ${T('von', 'of')} ${s.maxPlayers} ${T('Spielern', 'players')}"><i style="width:${(s.playing / s.maxPlayers) * 100}%"></i><span>${s.playing}/${s.maxPlayers}</span></div>
    <div class="sfr">${srv.last === i ? `<b>${T('Hier bist du gerade', "You're here now")}</b> ` : tried ? T('✓ probiert ', '✓ tried ') : ''}${s.friends.length ? '👥 ' + esc(s.friends.join(', ')) : ''}</div>
    <button class="btn ${i === 0 && !tried ? 'primary' : ''}" data-join="${view.serverGame.placeId}" data-server="${esc(s.id)}" data-idx="${i}">${tried ? T('Nochmal', 'Again') : T('Beitreten', 'Join')}</button>
  </div>`;
}

const regionName = (cc) => { try { return new Intl.DisplayNames([data.settings.lang === 'en' ? 'en' : 'de'], { type: 'region' }).of(cc); } catch { return cc; } };
const locText = (l) => (!l ? '' : l.pending ? T('Standort wird ermittelt…', 'Finding location…') : l.unknown ? T('Standort unbekannt', 'Location unknown') : `${esc(l.city)}, ${esc(regionName(l.cc))}`);

// "Server without friends" in a chosen region: join servers from the list one by one and read where each stands from Roblox's log
const REGIONS = { EU: ['Europa', 'Europe'], US: ['USA', 'USA'], AS: ['Asien', 'Asia'], ANY: ['Egal wo', 'Anywhere'] };
const hopRegion = () => (REGIONS[localStorage.getItem('hopRegion')] ? localStorage.getItem('hopRegion') : 'EU');
const inRegion = (loc, r) => !!loc && !loc.pending && (r === 'ANY' || (r === 'US' ? loc.cc === 'US' : loc.continent === r));
const HOP_MAX = 8;
function hopHtml() {
  const h = srv.hop;
  if (!h) return '';
  const rows = h.steps.map((st) => `<div>${T('Versuch', 'Try')} ${st.n}: ${st.loc && !st.loc.pending ? `${inRegion(st.loc, h.region) ? '✓' : '✗'} ${locText(st.loc)}` : st.failed ? T('✗ kein Beitritt erkannt', '✗ no join detected') : T('tritt bei…', 'joining…')}</div>`).join('');
  const end = h.running ? `<button class="btn" id="hopStop">${T('Abbrechen', 'Cancel')}</button>`
    : h.found ? `<b>${T(`✓ Du bist auf einem Server ohne Freunde · 📍 ${locText(h.found)}`, `✓ You're on a server without friends · 📍 ${locText(h.found)}`)}</b>`
    : h.stopped ? T('Abgebrochen.', 'Cancelled.')
    : `${h.loading ? T('Lade Serverliste…', 'Loading the server list…') : h.error ? esc(h.error) : h.steps.length ? h.region === 'ANY' ? T('Kein Beitritt hat geklappt.', 'No join worked.') : T(`Kein Server in dieser Region gefunden (${REGIONS[h.region][0]}).`, `No server found in this region (${REGIONS[h.region][1]}).`) : T('Gerade kein passender Server gefunden (ohne Freunde, mindestens 3 Plätze frei, läuft flüssig).', 'No suitable server found right now (no friends, at least 3 free slots, runs smoothly).')}
       <button class="btn primary" id="hopMore" style="margin-left:8px" ${h.loading ? 'disabled' : ''}>${T(`Weitere ${HOP_MAX} versuchen`, `Try ${HOP_MAX} more`)}</button>`;
  return `<div class="hopbox">${rows}<div style="margin-top:6px">${end}</div></div>`;
}
function renderHop() {
  const box = $('#hop');
  if (!box) return;
  box.innerHTML = hopHtml();
  for (const s of ['#regionHop', '#hopRegion']) if ($(s)) $(s).disabled = !!(srv.hop?.running || srv.hop?.loading);
  $('#hopStop')?.addEventListener('click', () => { srv.hop.running = false; srv.hop.stopped = true; renderHop(); });
  $('#hopMore')?.addEventListener('click', () => regionHop(true));
}
async function regionHop(more) {
  const placeId = view.serverGame.placeId;
  let h = srv.hop;
  if (!more || !h) h = srv.hop = { steps: [] };
  // always a fresh candidate list: servers fill up and close while we hop; already tried ones stay skipped
  Object.assign(h, { loading: true, stopped: false, error: null, region: hopRegion() });
  renderHop();
  const list = await api.hopServers(placeId);
  if (srv.hop !== h) return; // another game was picked meanwhile
  h.loading = false;
  h.stepsBefore = h.steps.length;
  h.error = list?.error || null;
  h.running = !h.error;
  const cands = (list?.servers || []).filter((s) => !srv.tried.has(s.id)).slice(0, HOP_MAX);
  for (const s of cands) {
    if (!h.running) break;
    const st = { n: h.steps.length + 1, loc: null };
    h.steps.push(st);
    srv.tried.add(s.id);
    renderHop();
    api.joinServer(placeId, s.id);
    for (let w = 0; w < 10 && h.running; w++) { // Roblox needs a few seconds to start and connect; give up after 30 s
      await new Promise((r) => setTimeout(r, 3000));
      st.loc = await api.serverLocation(s.id);
      if (st.loc && !st.loc.pending) break;
    }
    if (!st.loc || st.loc.pending) st.failed = true;
    renderHop();
    if (inRegion(st.loc, h.region)) { h.found = st.loc; break; }
  }
  h.running = false;
  renderHop();
  loadStats();
  const mine = h.steps.slice(h.stepsBefore);
  api.logHop({ region: h.region, tries: mine.length, noJoin: mine.filter((st) => st.failed).length, candidates: cands.length, found: h.found || null, stopped: h.stopped, error: h.error });
}

// where my earlier servers of this game stood and how many lagged: is the region search worth it here?
function statsLine() {
  const s = srv.stats;
  if (!s) return '';
  const r = hopRegion(), n = s.places.filter((p) => inRegion(p, r)).reduce((a, p) => a + p.n, 0);
  return `<div class="hint" style="margin:0 0 10px">📊 ${[
    s.located && `${T(`Standorte deiner letzten ${s.located} Server hier`, `Where your last ${s.located} servers here were`)}: ${s.places.slice(0, 5).map((p) => `${p.n}× ${esc(regionName(p.cc))}`).join(', ')}${s.places.length > 5 ? ', …' : ''}`,
    s.located && r !== 'ANY' && `<b>${T(`${n} von ${s.located} in ${REGIONS[r][0] === 'USA' ? 'den USA' : REGIONS[r][0]}`, `${n} of ${s.located} in ${REGIONS[r][1] === 'USA' ? 'the USA' : REGIONS[r][1]}`)}</b>`,
    s.checked && T(`${s.lagged} von ${s.checked} haben gelaggt`, `${s.lagged} of ${s.checked} lagged`)].filter(Boolean).join(' · ')}</div>`;
}
async function loadStats() {
  const p = view.serverGame?.placeId;
  const s = await api.serverStats(p);
  if (view.serverGame?.placeId !== p) return; // another game was picked meanwhile
  srv.stats = s;
  if ($('#srvstats')) $('#srvstats').innerHTML = statsLine();
}

// live stats of the server I'm on (refreshed every 30 s while this page is open)
function myServHtml() {
  const m = srv.mine;
  if (!m) return '';
  const head = `<div class="k">🎮 ${T('Dein Server gerade', 'Your server right now')} · <b>${esc(m.gameName)}</b>${m.loc ? ` · 📍 <b>${locText(m.loc)}</b>` : ''}${m.time ? ` · ${T('Stand', 'as of')} ${fmtTime(m.time)}` : ''}</div>`;
  if (m.error) return `<div class="mysrv">${head}<div class="none">${esc(m.error)}</div></div>`;
  if (m.notFound) return `<div class="mysrv">${head}<div class="hint" style="margin:4px 0 0">${m.seen
    ? T('Dein Server ist gerade nicht auffindbar. Roblox gibt die Server nur als Liste nach Spielerzahl heraus und bremst nach ein paar Seiten. Bei Spielen mit tausenden Servern findet die App deinen nur, wenn er sehr voll oder sehr leer ist. Sie sucht alle 2 Minuten weiter.',
      "Your server can't be found right now. Roblox only gives out the servers as a list sorted by player count and blocks after a few pages. In games with thousands of servers the app only finds yours when it is very full or very empty. It keeps looking every 2 minutes.")
    : T('Dein Server steht nicht in der öffentlichen Liste: privater/VIP-Server, oder das Spiel hat so viele Server, dass die App ihn nicht findet.', "Your server isn't in the public list: a private/VIP server, or the game has so many servers that the app can't find it.")}</div>
    ${m.history?.length ? servChart(m.history) : ''}</div>`;
  const say = m.problems.length ? m.problems.map((p) => p === 'fps'
      ? T(`⚠ <b>Server laggt:</b> nur ${fmtNum(m.fps)} FPS (60 = flüssig). Das liegt am Server, nicht an deinem PC.`, `⚠ <b>Server is lagging:</b> only ${fmtNum(m.fps)} FPS (60 = smooth). That's the server, not your PC.`)
      : T(`⚠ <b>Hoher Ping:</b> die Spieler dort haben im Schnitt ${m.ping} ms.`, `⚠ <b>High ping:</b> players there average ${m.ping} ms.`)).join('<br>')
    : m.label === 'Mittel' ? T('Server läuft okay, aber nicht ganz rund.', 'Server runs OK, but not perfectly smooth.')
    : m.fps == null && m.ping == null ? T('Roblox meldet für diesen Server gerade keine Werte.', 'Roblox reports no values for this server right now.')
    : T('✓ Server läuft flüssig.', '✓ Server runs smoothly.');
  const bad = m.label === 'Schlecht' || m.problems.length;
  return `<div class="mysrv ${bad ? 'bad' : ''}">${head}
    <div class="bigq"><span class="qual ${QUALITY[m.label]}">${qName(m.label)}</span>
      <span data-tip="${T('Server-FPS: 60 = läuft flüssig, darunter ruckelt der Server', 'Server FPS: 60 = runs smoothly, below that the server stutters')}">${m.fps != null ? fmtNum(m.fps) + ' FPS' : '– FPS'}</span> ·
      <span data-tip="${T('Durchschnittlicher Ping der Spieler auf diesem Server', 'Average ping of the players on this server')}">${m.ping != null ? m.ping + ' ms' : '– ms'}</span> ·
      ${m.playing}/${m.maxPlayers} ${T('Spieler', 'players')}</div>
    <div class="k">${say}</div>
    ${servChart(m.history)}
    ${bad || m.label === 'Mittel' ? `<button class="btn primary" data-better style="margin-top:8px">${T('Besseren Server suchen', 'Find a better server')}</button>` : ''}</div>`;
}

function servChart(h = []) {
  const pts = (k) => h.filter((p) => p[k] != null).map((p) => ({ t: p.t, v: p[k] }));
  const fps = pts('fps'), ping = pts('ping');
  if (fps.length < 2 && ping.length < 2) return `<div class="hint" style="margin:8px 0 0">${T('📈 Der Verlauf erscheint nach ein paar Minuten (die App misst jede Minute).', '📈 The history shows up after a few minutes (the app measures every minute).')}</div>`;
  const hm = (t) => new Date(t).toLocaleTimeString(data.settings.lang === 'en' ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit' });
  return `<div class="srvcharts">
    ${fps.length >= 2 ? `<div><h3>${T('Server-FPS (60 = flüssig)', 'Server FPS (60 = smooth)')}</h3>${lineChart(fps, { label: 'FPS', unit: 'FPS', fmt: hm, lo: 0, hi: 60, w: 400, h: 150 })}</div>` : ''}
    ${ping.length >= 2 ? `<div><h3>${T('Ping der Spieler', "Players' ping")}</h3>${lineChart(ping, { label: 'Ping', unit: 'ms', fmt: hm, lo: 0, w: 400, h: 150 })}</div>` : ''}
  </div>`;
}

function recentHtml() {
  const list = data.recentServers || [];
  if (!list.length) return '';
  const now = data.users.find((u) => u.id === (data.authUser?.id || data.settings.meId))?.live?.gameId;
  return `<div class="card" style="margin-top:16px"><h2>${T('Deine letzten Server', 'Your last servers')}</h2>
    <div class="hint">${T('Ein Server schließt, sobald alle weg sind. Je länger es her ist, desto eher gibt es ihn nicht mehr.', 'A server closes once everyone has left. The longer ago, the more likely it is gone.')}</div>
    ${list.map((s) => `<div class="recsrv"><span><b>${esc(s.gameName)}</b>${s.loc && !s.loc.unknown ? ` · 📍 ${locText(s.loc)}` : ''} · <small>${s.gameId === now ? T('gerade hier', "you're here") : fmtAgo(s.t)}</small></span>
      ${s.gameId === now ? '' : `<button class="btn" data-rejoin="${esc(s.gameId)}">${T('Zurück', 'Rejoin')}</button>`}</div>`).join('')}</div>`;
}

async function loadMyServer() {
  if (srv.mineBusy) return;
  srv.mineBusy = true;
  try { srv.mine = await api.myServer(); } finally { srv.mineBusy = false; }
  const box = $('#myserv');
  if (box) box.innerHTML = myServHtml();
  if ($('#recent')) $('#recent').innerHTML = recentHtml();
}

async function renderServers(main, err) {
  if (srv.picks == null) { srv.picks = []; api.serverGames().then((p) => { srv.picks = Array.isArray(p) ? p : []; if (view.sel === 'servers') renderServers(main, err); }); }
  const g = view.serverGame;
  const d = srv.data;
  const best = d?.servers?.[0];
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">Server-Finder</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${T('Spiel aussuchen: „Schnell beitreten“ bringt dich auf einen Server in deiner Nähe, die Liste zeigt, welche Server flüssig laufen und wo deine Freunde sind.', 'Pick a game: "Quick join" puts you on a server near you, the list shows which servers run smoothly and where your friends are.')}</div>
    <div id="myserv">${myServHtml()}</div>
    <form id="gsearch" class="whrow" style="margin-bottom:10px" autocomplete="off">
      <input id="gq" type="search" placeholder="${T('Spiel suchen, z. B. Blox Fruits', 'Search a game, e.g. Blox Fruits')}" value="${esc(srv.q || '')}" aria-label="${T('Spiel suchen', 'Search a game')}" style="flex:1">
      <button class="btn primary" type="submit">${T('Suchen', 'Search')}</button>
    </form>
    ${srv.results ? `<div class="glabel">${T('Suchergebnisse', 'Search results')}</div><div class="gchips">${srv.results.error ? `<span class="none">${esc(srv.results.error)}</span>` : srv.results.length ? srv.results.map(gameChip).join('') : `<span class="none">${T('Nichts gefunden.', 'Nothing found.')}</span>`}</div>` : ''}
    ${srv.picks.length ? `<div class="glabel">${T('Zuletzt von dir und deinen Leuten gespielt', 'Recently played by you and your people')}</div><div class="gchips">${srv.picks.map(gameChip).join('')}</div>` : ''}
    ${g ? `
      <div class="card" style="margin-top:16px">
        <div class="shead">${gIcon(g.icon, 48)}<div><h2 style="margin:0">${esc(g.name)}</h2>
          <div class="hint" style="margin:2px 0 0">${srv.loading ? T('Suche Server…', 'Searching servers…') : d?.error ? '' : d ? T(`${fmtNum(d.checked)} Server geprüft · Stand ${fmtTime(d.time)}`, `${fmtNum(d.checked)} servers checked · as of ${fmtTime(d.time)}`) : ''}</div></div>
          <button class="btn" id="sreload" ${srv.loading ? 'disabled' : ''}>${T('Neu laden', 'Reload')}</button></div>
        <div class="quickjoin">
          <div><b>${T('⚡ Bester Ping für dich', '⚡ Best ping for you')}</b>
            <div class="k">${T('Roblox sucht selbst einen Server in deiner Nähe aus (z. B. Europa), schickt dich aber gern zu Freunden. Der Ping in der Liste unten ist der Ping der Spieler dort, nicht deiner: Ein US-Server voller Amerikaner sieht dort gut aus, du hast aber 200 ms+.', "Roblox itself picks a server near you (e.g. Europe), but often puts you with friends. The ping in the list below is the ping of the players there, not yours: a US server full of Americans looks good there, but you get 200 ms+.")}</div></div>
          <div class="qjbtns"><button class="btn primary" id="quickJoin">${T('Schnell beitreten', 'Quick join')}</button>
            <select id="hopRegion" aria-label="${T('Region', 'Region')}" ${srv.hop?.running || srv.hop?.loading ? 'disabled' : ''}>${Object.entries(REGIONS).map(([k, n]) => `<option value="${k}" ${k === hopRegion() ? 'selected' : ''}>${T(...n)}</option>`).join('')}</select>
            <button class="btn" id="regionHop" ${srv.hop?.running || srv.hop?.loading ? 'disabled' : ''} data-tip="${T(`Tritt Servern ohne deine Freunde nacheinander bei (höchstens ${HOP_MAX}) und hört auf, sobald einer in der gewählten Region steht. Bei „Egal wo“ reicht der erste, der klappt. Nur Server mit mindestens 3 freien Plätzen, damit du nicht in eine Warteschlange kommst. Jeder Versuch dauert bis zu 30 Sekunden.`, `Joins servers without your friends one after another (at most ${HOP_MAX}) and stops as soon as one is in the chosen region. With "Anywhere" the first one that works is enough. Only servers with at least 3 free slots, so you don't end up in a queue. Each try takes up to 30 seconds.`)}">${T('Server ohne Freunde', 'Server without friends')}</button></div>
        </div>
        <div id="srvstats">${statsLine()}</div>
        <div id="hop">${hopHtml()}</div>
        ${d?.error ? `<div class="none">${esc(d.error)}</div>` : ''}
        ${best ? `
          <div class="bestsrv">
            <div><div class="k">${T('Flüssigster Server laut Liste', 'Smoothest server by the list')}</div>
              <div class="bigq"><span class="qual ${QUALITY[best.label]}">${qName(best.label)}</span> ${best.ping != null ? best.ping + ' ms' : '–'} · ${best.fps != null ? fmtNum(best.fps) + ' FPS' : '–'} · ${best.playing}/${best.maxPlayers} ${T('Spieler', 'players')}</div>
              ${best.friends.length ? `<div class="k">👥 ${T('Dort ist', 'There')}: ${esc(best.friends.join(', '))}</div>` : ''}</div>
            ${srv.last == null
              ? `<button class="btn big" data-join="${g.placeId}" data-server="${esc(best.id)}" data-idx="0">${T('Diesem Server beitreten', 'Join this server')}</button>`
              : `<div class="nextbox"><button class="btn primary big" id="nextSrv">${T('Nächster Server ▶', 'Next server ▶')}</button>
                 <div class="k">${T(`Du bist auf Server ${srv.last + 1}. Ping im Spiel zu hoch? Einfach weiter.`, `You are on server ${srv.last + 1}. Ping in game too high? Just go next.`)}</div></div>`}
          </div>
          <div class="pingtip">${T('🎯 <b>Deinen echten Ping siehst du im Spiel</b> mit <kbd>Strg</kbd> + <kbd>Umschalt</kbd> + <kbd>F3</kbd> (oder Roblox-Einstellungen → „Leistungsstatistiken“). Passt er nicht, klick hier auf <b>„Nächster Server“</b>.',
            '🎯 <b>You see your real ping in game</b> with <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F3</kbd> (or Roblox settings → "Performance Stats"). If it\'s not good, click <b>"Next server"</b> here.')}</div>
          <div class="qsum">${Object.keys(QUALITY).map((q) => `<span><span class="qual ${QUALITY[q]}">${qName(q)}</span> ${d.counts[q] || 0}</span>`).join('')}</div>
          <div class="hint" style="margin:10px 0">${T('Ping = Durchschnitt der Spieler, die schon auf dem Server sind. Deinen eigenen Ping kennt Roblox erst nach dem Beitreten, er ist aber meist ähnlich, wenn du in derselben Region wie die Mitspieler bist. Volle Server sind ausgeblendet.',
            "Ping = average of the players already on the server. Roblox only knows your own ping after joining, but it's usually similar if you are in the same region as the other players. Full servers are hidden.")}</div>
          <div class="stable">
            <div class="sh">#</div><div class="sh">${T('Qualität', 'Quality')}</div><div class="sh num">Ping</div><div class="sh num">FPS</div><div class="sh">${T('Spieler', 'Players')}</div><div class="sh">${T('Freunde', 'Friends')}</div><div></div>
            ${d.servers.slice(0, 40).map(serverRow).join('')}
          </div>` : d && !d.error && !srv.loading ? `<div class="none">${T('Gerade kein freier Server gefunden.', 'No free server found right now.')}</div>` : ''}
      </div>` : `<div class="card" style="margin-top:16px"><div class="none">${T('Wähle oben ein Spiel aus.', 'Pick a game above.')}</div></div>`}
    <div id="recent">${recentHtml()}</div>`;

  $('#myserv').onclick = (e) => {
    if (!e.target.closest('[data-better]') || !srv.mine) return;
    view.serverGame = { placeId: srv.mine.placeId, name: srv.mine.gameName, icon: null };
    loadServers(main, err);
  };
  loadMyServer(); // every visit: the timer may still run from the last one, with old values on the card
  if (!srv.mineTimer) {
    srv.mineTimer = setInterval(() => { if (view.sel !== 'servers') { clearInterval(srv.mineTimer); srv.mineTimer = null; return; } loadMyServer(); }, 30000);
  }
  $('#gsearch').addEventListener('submit', async (e) => {
    e.preventDefault();
    srv.q = $('#gq').value.trim();
    if (!srv.q) return;
    srv.results = await api.searchGames(srv.q);
    renderServers(main, err);
  });
  main.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    view.serverGame = { placeId: Number(b.dataset.pick), name: b.dataset.name, icon: b.dataset.icon || null };
    loadServers(main, err);
  }));
  $('#sreload')?.addEventListener('click', () => loadServers(main, err));
  $('#quickJoin')?.addEventListener('click', () => api.joinGame(view.serverGame.placeId));
  $('#regionHop')?.addEventListener('click', () => { $('#regionHop').disabled = true; regionHop(); });
  $('#hopRegion')?.addEventListener('change', (e) => { localStorage.setItem('hopRegion', e.target.value); $('#srvstats').innerHTML = statsLine(); });
  $('#hopMore')?.addEventListener('click', () => regionHop(true));
  $('#hopStop')?.addEventListener('click', () => { srv.hop.running = false; srv.hop.stopped = true; renderHop(); });
  // joining itself is handled by the global [data-join] handler; here we only remember which servers were tried
  main.querySelectorAll('[data-idx]').forEach((b) => b.addEventListener('click', () => {
    srv.last = Number(b.dataset.idx);
    srv.tried.add(srv.data.servers[srv.last].id);
    setTimeout(() => renderServers(main, err), 0);
  }));
  $('#nextSrv')?.addEventListener('click', () => {
    const list = srv.data.servers;
    const next = list.findIndex((s, i) => i > srv.last && !srv.tried.has(s.id));
    if (next < 0) { $('#nextSrv').textContent = T('Alle Server probiert, bitte neu laden', 'All servers tried, please reload'); return; }
    api.joinServer(view.serverGame.placeId, list[next].id);
    srv.last = next;
    srv.tried.add(list[next].id);
    renderServers(main, err);
  });
}

async function loadServers(main, err) {
  if (srv.hop) srv.hop.running = false;
  srv.hop = null;
  srv.tried = new Set();
  srv.last = null;
  srv.loading = true;
  srv.data = null;
  srv.stats = null;
  loadStats();
  renderServers(main, err);
  srv.data = await api.servers(view.serverGame.placeId);
  srv.loading = false;
  if (view.sel === 'servers') renderServers(main, err);
}
