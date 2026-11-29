// Server-Finder page: pick a game, see its public servers rated by ping and stability, join the best one.
const QUALITY = { 'Sehr gut': 'q-good', Gut: 'q-ok', Mittel: 'q-mid', Schlecht: 'q-bad' };
const srv = { picks: null, results: null, data: null, loading: false, tried: new Set(), last: null };

const gameChip = (g) => `<button class="gchip" data-pick="${g.placeId}" data-name="${esc(g.name)}" data-icon="${esc(g.icon || '')}">
  ${gIcon(g.icon, 28)}<span>${esc(g.name)}</span>${g.playing != null ? `<small>${fmtNum(g.playing)}</small>` : ''}</button>`;

function serverRow(s, i) {
  const tried = srv.tried.has(s.id);
  return `<div class="srow ${i === 0 ? 'best' : ''} ${tried ? 'tried' : ''} ${srv.last === i ? 'current' : ''}">
    <div class="rank">${srv.last === i ? '▶' : i + 1}</div>
    <div><span class="qual ${QUALITY[s.label]}">${s.label}</span></div>
    <div class="num" data-tip="Durchschnittlicher Ping der Spieler auf diesem Server">${s.ping != null ? s.ping + ' ms' : '–'}</div>
    <div class="num" data-tip="Server-FPS: 60 = läuft flüssig, darunter ruckelt der Server">${s.fps != null ? fmtNum(s.fps) + ' FPS' : '–'}</div>
    <div class="fill" data-tip="${s.playing} von ${s.maxPlayers} Spielern"><i style="width:${(s.playing / s.maxPlayers) * 100}%"></i><span>${s.playing}/${s.maxPlayers}</span></div>
    <div class="sfr">${srv.last === i ? '<b>Hier bist du gerade</b> ' : tried ? '✓ probiert ' : ''}${s.friends.length ? '👥 ' + esc(s.friends.join(', ')) : ''}</div>
    <button class="btn ${i === 0 && !tried ? 'primary' : ''}" data-join="${view.serverGame.placeId}" data-server="${esc(s.id)}" data-idx="${i}">${tried ? 'Nochmal' : 'Beitreten'}</button>
  </div>`;
}

async function renderServers(main, err) {
  if (srv.picks == null) { srv.picks = []; api.serverGames().then((p) => { srv.picks = Array.isArray(p) ? p : []; if (view.sel === 'servers') renderServers(main, err); }); }
  const g = view.serverGame;
  const d = srv.data;
  const best = d?.servers?.[0];
  main.innerHTML = err + `
    <h1 style="margin:0 0 4px;font-size:22px">Server-Finder</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:14px">Spiel aussuchen, und die App sucht unter den öffentlichen Servern den mit dem besten Ping und dem stabilsten Lauf.</div>
    <form id="gsearch" class="whrow" style="margin-bottom:10px" autocomplete="off">
      <input id="gq" type="search" placeholder="Spiel suchen, z. B. Blox Fruits" value="${esc(srv.q || '')}" aria-label="Spiel suchen" style="flex:1">
      <button class="btn primary" type="submit">Suchen</button>
    </form>
    ${srv.results ? `<div class="glabel">Suchergebnisse</div><div class="gchips">${srv.results.error ? `<span class="none">${esc(srv.results.error)}</span>` : srv.results.length ? srv.results.map(gameChip).join('') : '<span class="none">Nichts gefunden.</span>'}</div>` : ''}
    ${srv.picks.length ? `<div class="glabel">Zuletzt von dir und deinen Leuten gespielt</div><div class="gchips">${srv.picks.map(gameChip).join('')}</div>` : ''}
    ${g ? `
      <div class="card" style="margin-top:16px">
        <div class="shead">${gIcon(g.icon, 48)}<div><h2 style="margin:0">${esc(g.name)}</h2>
          <div class="hint" style="margin:2px 0 0">${srv.loading ? 'Suche Server…' : d?.error ? '' : d ? `${fmtNum(d.checked)} Server geprüft · Stand ${fmtTime(d.time)}` : ''}</div></div>
          <button class="btn" id="sreload" ${srv.loading ? 'disabled' : ''}>Neu laden</button></div>
        ${d?.error ? `<div class="none">${esc(d.error)}</div>` : ''}
        ${best ? `
          <div class="bestsrv">
            <div><div class="k">Bester Server</div>
              <div class="bigq"><span class="qual ${QUALITY[best.label]}">${best.label}</span> ${best.ping != null ? best.ping + ' ms' : '–'} · ${best.fps != null ? fmtNum(best.fps) + ' FPS' : '–'} · ${best.playing}/${best.maxPlayers} Spieler</div>
              ${best.friends.length ? `<div class="k">👥 Dort ist: ${esc(best.friends.join(', '))}</div>` : ''}</div>
            ${srv.last == null
              ? `<button class="btn primary big" data-join="${g.placeId}" data-server="${esc(best.id)}" data-idx="0">Bestem Server beitreten</button>`
              : `<div class="nextbox"><button class="btn primary big" id="nextSrv">Nächster Server ▶</button>
                 <div class="k">Du bist auf Server ${srv.last + 1}. Ping im Spiel zu hoch? Einfach weiter.</div></div>`}
          </div>
          <div class="pingtip">🎯 <b>Deinen echten Ping siehst du im Spiel</b> mit <kbd>Strg</kbd> + <kbd>Umschalt</kbd> + <kbd>F3</kbd> (oder Roblox-Einstellungen → „Leistungsstatistiken“). Passt er nicht, klick hier auf <b>„Nächster Server“</b>.</div>
          <div class="qsum">${Object.keys(QUALITY).map((q) => `<span><span class="qual ${QUALITY[q]}">${q}</span> ${d.counts[q] || 0}</span>`).join('')}</div>
          <div class="hint" style="margin:10px 0">Ping = Durchschnitt der Spieler, die schon auf dem Server sind. Deinen eigenen Ping kennt Roblox erst nach dem Beitreten, er ist aber meist ähnlich, wenn du in derselben Region wie die Mitspieler bist. Volle Server sind ausgeblendet.</div>
          <div class="stable">
            <div class="sh">#</div><div class="sh">Qualität</div><div class="sh num">Ping</div><div class="sh num">FPS</div><div class="sh">Spieler</div><div class="sh">Freunde</div><div></div>
            ${d.servers.slice(0, 40).map(serverRow).join('')}
          </div>` : d && !d.error && !srv.loading ? '<div class="none">Gerade kein freier Server gefunden.</div>' : ''}
      </div>` : '<div class="card" style="margin-top:16px"><div class="none">Wähle oben ein Spiel aus.</div></div>'}`;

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
  // joining itself is handled by the global [data-join] handler; here we only remember which servers were tried
  main.querySelectorAll('[data-idx]').forEach((b) => b.addEventListener('click', () => {
    srv.last = Number(b.dataset.idx);
    srv.tried.add(srv.data.servers[srv.last].id);
    setTimeout(() => renderServers(main, err), 0);
  }));
  $('#nextSrv')?.addEventListener('click', () => {
    const list = srv.data.servers;
    const next = list.findIndex((s, i) => i > srv.last && !srv.tried.has(s.id));
    if (next < 0) { $('#nextSrv').textContent = 'Alle Server probiert, bitte neu laden'; return; }
    api.joinServer(view.serverGame.placeId, list[next].id);
    srv.last = next;
    srv.tried.add(list[next].id);
    renderServers(main, err);
  });
}

async function loadServers(main, err) {
  srv.tried = new Set();
  srv.last = null;
  srv.loading = true;
  srv.data = null;
  renderServers(main, err);
  srv.data = await api.servers(view.serverGame.placeId);
  srv.loading = false;
  if (view.sel === 'servers') renderServers(main, err);
}
