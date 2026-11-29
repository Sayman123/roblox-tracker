// Übersicht (start page): who is online, popular games right now, your day, latest events.
function eventText(e) {
  const g = (name) => `<b>${esc(name)}</b>`;
  switch (e.kind) {
    case 'online': return e.type === 2 && e.gameName ? `ist online und spielt ${g(e.gameName)}` : e.type === 3 ? 'ist in Roblox Studio' : 'ist online';
    case 'offline': return 'ist offline';
    case 'game': return `spielt jetzt ${g(e.gameName)}`;
    case 'together': return `spielen zusammen ${g(e.gameName)}`;
    case 'update': return `hat ein Update bekommen${e.n ? ` · ${e.n} deiner Leute ${e.n === 1 ? 'war' : 'waren'} drin` : ''}`;
    case 'deal': return `ist jetzt für <b>${fmtNum(e.price)} R$</b> zu haben (dein Wunschpreis: ${fmtNum(e.target)} R$)`;
    case 'item': return esc(e.text);
    case 'badge': return `hat das Badge ${g(e.badge)} geholt${e.gameName ? ` in ${g(e.gameName)}` : ''}${e.n > 1 ? ` (+${e.n - 1} weitere)` : ''}`;
    case 'friends': return `hat ${e.n === 1 ? 'einen neuen Freund' : `${e.n} neue Freunde`}: ${e.names.map(esc).join(', ')}${e.n > e.names.length ? ' …' : ''}`;
    case 'outage': return `Roblox hatte eine Störung (ab ${fmtTime(e.since)})`;
    case 'profile': return `hat ${e.fields.map((f) => ({ name: 'den Benutzernamen', displayName: 'den Anzeigenamen', avatar: 'den Avatar' })[f]).join(' und ')} geändert`;
    default: return '';
  }
}

const whenText = (t) => (new Date(t).toDateString() === new Date().toDateString() ? fmtTime(t) : `${new Date(t).toLocaleDateString('de-DE', { weekday: 'short' })} ${fmtTime(t)}`);

async function renderHome(main, err) {
  if (!data.users.length) {
    main.innerHTML = err + `<div class="welcome"><h1>Willkommen 👋</h1>
      <p>Füge links Roblox-Namen hinzu (mehrere mit Komma) oder importiere deine Freunde über das Symbol neben dem Plus. Die App prüft jede Minute, wer online ist, und zählt mit, wie lange in welchem Spiel gespielt wird.</p>
      <p>Wenn du das Fenster schließt, läuft sie neben der Uhr in der Taskleiste weiter.</p></div>`;
    return;
  }
  const h = await api.home();
  if (view.sel != null) return; // user navigated away meanwhile
  const inGame = h.online.filter((o) => o.type === 2).length;
  const today = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  main.innerHTML = err + `
    <h1 style="margin:0 0 2px;font-size:22px">Übersicht</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${today}</div>
    <div class="tiles">
      <div class="tile"><div class="k">Gerade online</div><div class="v">${h.online.length} <small class="of">von ${h.total}</small></div></div>
      <div class="tile"><div class="k">Davon im Spiel</div><div class="v">${inGame}</div></div>
      ${h.mine ? `
        <div class="tile"><div class="k">Deine Zeit heute</div><div class="v">${fmtDur(h.mine.today.online)}</div><div class="k">${h.mine.top ? 'meist ' + esc(h.mine.top.game) : h.mine.today.online >= 60000 ? 'nur online, noch kein Spiel' : h.mine.live ? 'gerade online gekommen' : 'heute noch nicht online'}</div></div>
        <div class="tile"><div class="k">Deine Serie</div><div class="v">${h.mine.records.currentStreak} ${h.mine.records.currentStreak === 1 ? 'Tag' : 'Tage'}${h.mine.records.currentStreak ? ' 🔥' : ''}</div><div class="k">Rekord: ${h.mine.records.bestStreak} Tage</div></div>` : ''}
    </div>

    <div class="home-grid">
      <div class="card">
        <h2>Gerade online</h2>
        ${h.online.length ? `<div class="olist">${h.online.map((o) => `
          <button class="ocard" data-person="${o.id}">
            <span class="avatar">${o.avatarUrl ? `<img src="${esc(o.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span class="dot s${o.type}"></span></span>
            <span class="who"><span class="n">${o.fav ? '<span class="star">★</span> ' : ''}${esc(o.name)}</span>
              <span class="st">${o.type === 2 ? `${o.icon ? `<img class="wgi" src="${esc(o.icon)}" alt="">` : ''}${esc(o.gameName)}` : o.type === 3 ? 'Roblox Studio' : 'Online'} · seit ${fmtTime(o.since)}</span></span>
          </button>`).join('')}</div>` : '<div class="none">Gerade ist niemand online.</div>'}
      </div>

      <div class="card">
        <h2>Beliebt gerade</h2>
        ${h.liveGames.length ? h.liveGames.map((g) => `
          <div class="hgame">
            ${gIcon(g.icon, 40)}
            <div class="hgtxt"><div class="gn">${esc(g.game)}</div>
              <div class="stack">${g.people.slice(0, 6).map((p) => p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="${esc(p.name)}" data-tip="${esc(p.name)}">` : '').join('')}
                <span>${g.people.length} ${g.people.length === 1 ? 'Person' : 'Leute'}</span></div></div>
            ${g.placeId ? `<button class="btn" data-findsrv="${g.placeId}" data-name="${esc(g.game)}" data-icon="${esc(g.icon || '')}">Server finden</button>` : ''}
          </div>`).join('') : '<div class="none">Gerade spielt niemand.</div>'}
      </div>
    </div>

    ${h.soon.length ? `<div class="card">
      <h2>Gleich erwartet</h2>
      <div class="hint">Wer in den nächsten 3 Stunden wahrscheinlich online kommt, nach den letzten 4 Wochen.</div>
      <div class="soon">${h.soon.map((x) => `
        <button class="srow2" data-person="${x.id}">
          ${x.avatarUrl ? `<img src="${esc(x.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
          <span class="n">${x.fav ? '<span class="star">★</span> ' : ''}${esc(x.name)}</span>
          <span class="when">${x.p.kind === 'later' ? 'vielleicht ' : 'ca. '}${fmtTime(x.p.at)} · ${fmtIn(x.p.at)}</span>
          <span class="pc">${pct(x.p.chance)}</span>
        </button>`).join('')}</div>
    </div>` : ''}

    ${h.missing.length ? `<div class="card">
      <h2>Wer fehlt?</h2>
      <div class="hint">Leute, die sonst fast jeden Tag online sind und seit ein paar Tagen weg sind.</div>
      <div class="soon">${h.missing.map((x) => `
        <button class="srow2" data-person="${x.id}">
          ${x.avatarUrl ? `<img src="${esc(x.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
          <span class="n">${x.fav ? '<span class="star">★</span> ' : ''}${esc(x.name)}</span>
          <span class="when">seit ${x.m.daysAway} Tagen weg · zuletzt ${fmtAgo(x.m.lastSeen)}</span>
          <span class="pc" data-tip="Vorher an ${pct(x.m.share)} der Tage online">${pct(x.m.share)}</span>
        </button>`).join('')}</div>
    </div>` : ''}

    <div class="card">
      <h2>Letzte Ereignisse</h2>
      ${h.events.length ? `<div class="events">${h.events.map((e) => `
        <div class="ev">
          <span class="evt">${whenText(e.t)}</span>
          ${e.avatarUrl ? `<img src="${esc(e.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
          <span>${e.kind === 'update' ? `🆕 <b>${esc(e.gameName)}</b>` : e.kind === 'deal' ? `🏷️ <b>${esc(e.gameName)}</b>` : e.kind === 'item' ? `💎 <b>${esc(e.gameName)}</b>:` : e.kind === 'together' ? esc(e.names.join(' und ')) : `<button class="linkish" data-person="${e.userId}">${esc(e.name)}</button>`} ${eventText(e)}</span>
        </div>`).join('')}</div>` : '<div class="none">Noch keine Ereignisse. Sie erscheinen, sobald jemand online kommt oder das Spiel wechselt.</div>'}
    </div>`;

  main.querySelectorAll('[data-findsrv]').forEach((b) => b.addEventListener('click', () => {
    view.serverGame = { placeId: Number(b.dataset.findsrv), name: b.dataset.name, icon: b.dataset.icon || null };
    select('servers');
    loadServers($('#main'), err);
  }));
}
