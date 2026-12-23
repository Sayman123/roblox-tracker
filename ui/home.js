// Übersicht (start page): who is online, popular games right now, your day, latest events.
function eventText(e) {
  const g = (name) => `<b>${esc(name)}</b>`;
  switch (e.kind) {
    case 'online': if (e.comeback) return T(`ist nach ${e.comeback} Tagen wieder da 👋`, `is back after ${e.comeback} days 👋`) + (e.type === 2 && e.gameName ? T(` und spielt ${g(e.gameName)}`, ` and playing ${g(e.gameName)}`) : '');
      return e.type === 2 && e.gameName ? (e.newGame ? T(`ist online und spielt 🆕 zum ersten Mal ${g(e.gameName)}`, `is online and playing ${g(e.gameName)} 🆕 for the first time`) : T(`ist online und spielt ${g(e.gameName)}`, `is online and playing ${g(e.gameName)}`)) : e.type === 3 ? T('ist in Roblox Studio', 'is in Roblox Studio') : T('ist online', 'is online');
    case 'offline': return T('ist offline', 'is offline');
    case 'game': return e.newGame ? T(`spielt 🆕 zum ersten Mal ${g(e.gameName)}`, `is playing ${g(e.gameName)} 🆕 for the first time`) : T(`spielt jetzt ${g(e.gameName)}`, `is now playing ${g(e.gameName)}`);
    case 'together': return T(`spielen zusammen ${g(e.gameName)}`, `are playing ${g(e.gameName)} together`) + (e.sameServer ? T(' · gleicher Server', ' · same server') : '');
    case 'update': return T(`hat ein Update bekommen${e.n ? ` · ${e.n} deiner Leute ${e.n === 1 ? 'war' : 'waren'} drin` : ''}`,
      `got an update${e.n ? ` · ${e.n} of your people ${e.n === 1 ? 'was' : 'were'} in it` : ''}`);
    case 'deal': return T(`ist jetzt für <b>${fmtNum(e.price)} R$</b> zu haben (dein Wunschpreis: ${fmtNum(e.target)} R$)`, `is now <b>${fmtNum(e.price)} R$</b> (your target price: ${fmtNum(e.target)} R$)`);
    case 'item': return esc(e.text);
    case 'badge': return T(`hat das Badge ${g(e.badge)} geholt${e.gameName ? ` in ${g(e.gameName)}` : ''}${e.n > 1 ? ` (+${e.n - 1} weitere)` : ''}`,
      `earned the badge ${g(e.badge)}${e.gameName ? ` in ${g(e.gameName)}` : ''}${e.n > 1 ? ` (+${e.n - 1} more)` : ''}`);
    case 'friends': return T(`hat ${e.n === 1 ? 'einen neuen Freund' : `${e.n} neue Freunde`}`, `has ${e.n === 1 ? 'a new friend' : `${e.n} new friends`}`) + `: ${(e.names || []).map(esc).join(', ')}${e.n > (e.names || []).length ? ' …' : ''}`;
    case 'myFriends': return [e.removed?.length && T(`nicht mehr dabei: ${e.removed.map(esc).join(', ')}`, `gone: ${e.removed.map(esc).join(', ')}`),
      e.added?.length && T(`neu: ${e.added.map(esc).join(', ')}`, `new: ${e.added.map(esc).join(', ')}`)].filter(Boolean).join(' · ');
    case 'ownGame': return e.isNew ? T(`hat ein neues Spiel veröffentlicht: ${g(e.gameName)} 🛠️`, `published a new game: ${g(e.gameName)} 🛠️`) : T(`hat das eigene Spiel ${g(e.gameName)} aktualisiert 🛠️`, `updated their own game ${g(e.gameName)} 🛠️`);
    case 'gone': return !e.why ? T('ist wieder da, das Konto ist nicht mehr gesperrt', 'is back, the account is no longer banned') : e.why === 'deleted' ? T('hat kein Konto mehr: gelöscht 🚫', 'no longer has an account: deleted 🚫') : T('wurde von Roblox gesperrt 🚫', 'was banned by Roblox 🚫');
    case 'outage': return T(`Roblox hatte eine Störung (ab ${fmtTime(e.since)})`, `Roblox had an outage (from ${fmtTime(e.since)})`);
    case 'profile': return T(`hat ${e.fields.map((f) => ({ name: 'den Benutzernamen', displayName: 'den Anzeigenamen', avatar: 'den Avatar', bio: 'die Beschreibung' })[f]).join(' und ')} geändert`,
      `changed their ${e.fields.map((f) => ({ name: 'username', displayName: 'display name', avatar: 'avatar', bio: 'bio' })[f]).join(' and ')}`);
    default: return '';
  }
}

const whenText = (t) => (new Date(t).toDateString() === new Date().toDateString() ? fmtTime(t) : `${new Date(t).toLocaleDateString(LOC(), { weekday: 'short' })} ${fmtTime(t)}`);
const pplTxt = (n) => `${n} ${n === 1 ? T('Person', 'person') : T('Leute', 'people')}`;

async function renderHome(main, err) {
  if (!data.users.length) {
    main.innerHTML = err + `<div class="welcome"><h1>${T('Willkommen 👋', 'Welcome 👋')}</h1>
      <p>${T('Füge links Roblox-Namen hinzu (mehrere mit Komma) oder importiere deine Freunde über das Symbol neben dem Plus. Die App prüft jede Minute, wer online ist, und zählt mit, wie lange in welchem Spiel gespielt wird.',
        'Add Roblox names on the left (several separated by commas) or import your friends with the icon next to the plus. The app checks every minute who is online and keeps track of how long each game is played.')}</p>
      <p>${T('Wenn du das Fenster schließt, läuft sie neben der Uhr in der Taskleiste weiter.', 'When you close the window, it keeps running next to the clock in the taskbar.')}</p></div>`;
    return;
  }
  const h = await api.home(view.evFilter);
  if (view.sel != null) return; // user navigated away meanwhile
  const inGame = h.online.filter((o) => o.type === 2).length;
  const today = new Date().toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' });
  main.innerHTML = err + `
    <h1 style="margin:0 0 2px;font-size:22px">${T('Übersicht', 'Overview')}</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:14px">${today}</div>
    <div class="tiles">
      <div class="tile"><div class="k">${T('Gerade online', 'Online now')}</div><div class="v">${h.online.length} <small class="of">${T('von', 'of')} ${h.total}</small></div></div>
      <div class="tile"><div class="k">${T('Davon im Spiel', 'Of those in game')}</div><div class="v">${inGame}</div></div>
      ${h.mine ? `
        <div class="tile"><div class="k">${T('Deine Zeit heute', 'Your time today')}</div><div class="v">${fmtDur(h.mine.today.online)}</div><div class="k">${h.mine.top ? T('meist ', 'mostly ') + esc(h.mine.top.game) : h.mine.today.online >= 60000 ? T('nur online, noch kein Spiel', 'only online, no game yet') : h.mine.live ? T('gerade online gekommen', 'just came online') : T('heute noch nicht online', 'not online yet today')}</div></div>
        <div class="tile"><div class="k">${T('Deine Serie', 'Your streak')}</div><div class="v">${daysTxt(h.mine.records.currentStreak)}${h.mine.records.currentStreak ? ' 🔥' : ''}</div><div class="k">${T('Rekord', 'Record')}: ${daysTxt(h.mine.records.bestStreak)}</div></div>` : ''}
    </div>

    <div class="home-grid">
      <div class="card">
        <h2>${T('Gerade online', 'Online now')}</h2>
        ${h.online.length ? `<div class="olist">${h.online.map((o) => `
          <button class="ocard" data-person="${o.id}">
            <span class="avatar">${o.avatarUrl ? `<img src="${esc(o.avatarUrl)}" alt="">` : '<span class="ph"></span>'}<span class="dot s${o.type}"></span></span>
            <span class="who"><span class="n">${o.fav ? '<span class="star">★</span> ' : ''}${esc(o.name)}</span>
              <span class="st">${o.type === 2 ? `${o.icon ? `<img class="wgi" src="${esc(o.icon)}" alt="">` : ''}${esc(o.gameName)}` : o.type === 3 ? 'Roblox Studio' : 'Online'} · ${T('seit', 'since')} ${fmtTime(o.since)}</span></span>
          </button>`).join('')}</div>` : `<div class="none">${T('Gerade ist niemand online.', 'Nobody is online right now.')}</div>`}
      </div>

      <div class="card">
        <h2>${T('Beliebt gerade', 'Popular now')}</h2>
        ${h.liveGames.length ? h.liveGames.map((g) => `
          <div class="hgame">
            ${gIcon(g.icon, 40)}
            <div class="hgtxt"><div class="gn">${g.universeId ? `<button class="linkish" data-game="${g.universeId}">${esc(g.game)}</button>` : esc(g.game)}</div>
              <div class="stack">${g.people.slice(0, 6).map((p) => p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="${esc(p.name)}" data-tip="${esc(p.name)}">` : '').join('')}
                <span>${pplTxt(g.people.length)}</span></div></div>
            ${g.placeId ? `<button class="btn" data-findsrv="${g.placeId}" data-name="${esc(g.game)}" data-icon="${esc(g.icon || '')}">${T('Server finden', 'Find server')}</button>` : ''}
          </div>`).join('') : `<div class="none">${T('Gerade spielt niemand.', 'Nobody is playing right now.')}</div>`}
      </div>
    </div>

    ${h.soon.length ? `<div class="card">
      <h2>${T('Gleich erwartet', 'Expected soon')}</h2>
      <div class="hint">${T('Wer in den nächsten 3 Stunden wahrscheinlich online kommt, nach den letzten 4 Wochen.', 'Who will probably come online in the next 3 hours, based on the last 4 weeks.')}</div>
      <div class="soon">${h.soon.map((x) => `
        <button class="srow2" data-person="${x.id}">
          ${x.avatarUrl ? `<img src="${esc(x.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
          <span class="n">${x.fav ? '<span class="star">★</span> ' : ''}${esc(x.name)}</span>
          <span class="when">${x.p.kind === 'later' ? T('vielleicht ', 'maybe ') : T('ca. ', 'about ')}${fmtTime(x.p.at)} · ${fmtIn(x.p.at)}</span>
          <span class="pc">${pct(x.p.chance)}</span>
        </button>`).join('')}</div>
    </div>` : ''}

    ${h.missing.length ? `<div class="card">
      <h2>${T('Wer fehlt?', 'Who is missing?')}</h2>
      <div class="hint">${T('Leute, die sonst fast jeden Tag online sind und seit ein paar Tagen weg sind.', 'People who are usually online almost every day and have been gone for a few days.')}</div>
      <div class="soon">${h.missing.map((x) => `
        <button class="srow2" data-person="${x.id}">
          ${x.avatarUrl ? `<img src="${esc(x.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
          <span class="n">${x.fav ? '<span class="star">★</span> ' : ''}${esc(x.name)}</span>
          <span class="when">${T(`seit ${x.m.daysAway} Tagen weg · zuletzt ${fmtAgo(x.m.lastSeen)}`, `gone for ${x.m.daysAway} days · last seen ${fmtAgo(x.m.lastSeen)}`)}</span>
          <span class="pc" data-tip="${T(`Vorher an ${pct(x.m.share)} der Tage online`, `Before: online on ${pct(x.m.share)} of days`)}">${pct(x.m.share)}</span>
        </button>`).join('')}</div>
    </div>` : ''}

    ${h.badgeTop?.length ? `<div class="card">
      <h2>${T('Badge-Rangliste', 'Badge ranking')}</h2>
      <div class="hint">${T('Wer in den letzten 7 Tagen die meisten neuen Badges geholt hat.', 'Who earned the most new badges in the last 7 days.')}</div>
      <div class="soon">${h.badgeTop.map((x, i) => `
        <button class="srow2" data-person="${x.id}">
          ${x.avatarUrl ? `<img src="${esc(x.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
          <span class="n">${['🥇', '🥈', '🥉'][i] || ''} ${esc(x.name)}</span>
          <span class="when"></span>
          <span class="pc">${x.n} Badge${x.n === 1 ? '' : 's'}</span>
        </button>`).join('')}</div>
    </div>` : ''}

    <div class="card">
      <h2>${T('Letzte Ereignisse', 'Latest events')}</h2>
      <div class="seg evf">${[['', T('Alle', 'All')], ['online', 'Online'], ['badge', 'Badges'], ['update', T('Spiel-Updates', 'Game updates')], ['friends', T('Freunde & Profil', 'Friends & profile')], ['market', T('Markt', 'Market')]]
        .map(([k, t]) => `<button data-evf="${k}" class="${(view.evFilter || '') === k ? 'active' : ''}">${t}</button>`).join('')}</div>
      ${h.events.length ? `<div class="events">${h.events.map((e) => `
        <div class="ev">
          <span class="evt">${whenText(e.t)}</span>
          ${e.avatarUrl ? `<img src="${esc(e.avatarUrl)}" alt="">` : '<span class="ph"></span>'}
          <span>${e.kind === 'update' ? `🆕 <b>${esc(e.gameName)}</b>` : e.kind === 'deal' ? `🏷️ <b>${esc(e.gameName)}</b>` : e.kind === 'item' ? `💎 <b>${esc(e.gameName)}</b>:` : e.kind === 'together' ? esc(e.names.join(T(' und ', ' and '))) : e.kind === 'myFriends' ? `👥 <b>${T('Deine Freundesliste', 'Your friends list')}</b>:` : `<button class="linkish" data-person="${e.userId}">${esc(e.name)}</button>`} ${eventText(e)}</span>
        </div>`).join('')}</div>` : view.evFilter ? `<div class="none">${T('Keine passenden Ereignisse.', 'No matching events.')}</div>` : `<div class="none">${T('Noch keine Ereignisse. Sie erscheinen, sobald jemand online kommt oder das Spiel wechselt.', 'No events yet. They show up as soon as someone comes online or switches games.')}</div>`}
    </div>`;

  main.querySelectorAll('[data-evf]').forEach((b) => b.addEventListener('click', async () => {
    view.evFilter = b.dataset.evf || null;
    const y = main.scrollTop; await renderHome(main, err); main.scrollTop = y;
  }));
  main.querySelectorAll('[data-findsrv]').forEach((b) => b.addEventListener('click', () => {
    view.serverGame = { placeId: Number(b.dataset.findsrv), name: b.dataset.name, icon: b.dataset.icon || null };
    select('servers');
    loadServers($('#main'), err);
  }));
}
