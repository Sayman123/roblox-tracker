// Einstellungen page.
// ---------- Settings ----------
function renderSettings(main, err) {
  const st = data.settings;
  const opt = (key, on, title, small) => `<label class="check"><input type="checkbox" data-set="${key}" ${on ? 'checked' : ''}> <span><b>${title}</b>${small ? `<br><small>${small}</small>` : ''}</span></label>`;
  main.innerHTML = err + `
    <h1 style="margin:0 0 16px;font-size:22px">${T('Einstellungen', 'Settings')}</h1>
    <div class="card">
      <h2>${T('Sprache', 'Language')} / ${T('Language', 'Sprache')}</h2>
      <div class="seg" style="margin:0">${[['en', '🇬🇧 English'], ['de', '🇩🇪 Deutsch']].map(([k, t]) => `<button data-lang="${k}" class="${(st.lang || 'de') === k ? 'active' : ''}">${t}</button>`).join('')}</div>
    </div>
    <div class="card">
      <h2>${T('Aussehen', 'Appearance')}</h2>
      <div class="appear">
        <div class="seg" style="margin:0">${[['dark', T('🌙 Dunkel', '🌙 Dark')], ['black', T('⚫ Schwarz', '⚫ Black')], ['midnight', T('🌌 Mitternacht', '🌌 Midnight')], ['purple', T('🔮 Lila-Nacht', '🔮 Purple night')], ['light', T('☀️ Hell', '☀️ Light')], ['system', T('💻 Wie Windows', '💻 Like Windows')]].map(([k, t]) => `<button data-theme-set="${k}" class="${(st.theme || 'dark') === k ? 'active' : ''}">${t}</button>`).join('')}</div>
        <div class="swatches" role="radiogroup" aria-label="${T('Akzentfarbe', 'Accent colour')}">${Object.entries(ACCENTS).map(([k, c]) => `<button class="swatch ${(st.accent || 'blue') === k ? 'on' : ''}" data-accent="${k}" role="radio" aria-checked="${(st.accent || 'blue') === k}" style="background:${c}" data-tip="${({ blue: T('Blau', 'Blue'), purple: T('Lila', 'Purple'), pink: 'Pink', teal: T('Türkis', 'Teal'), red: T('Rot', 'Red') })[k]}"></button>`).join('')}
          <label class="swatch custom ${st.accent === 'custom' ? 'on' : ''}" data-tip="${T('Eigene Farbe', 'Own colour')}" style="${st.accent === 'custom' && st.accentColor ? `background:${st.accentColor}` : ''}"><input type="color" id="accentPick" value="${st.accentColor || '#3987e5'}" aria-label="${T('Eigene Farbe', 'Own colour')}"></label></div>
      </div>
      <div class="hint" style="margin-top:8px">${T('Die Akzentfarbe gilt für Knöpfe, Tabs und Diagramme. Die Status-Farben (online blau, im Spiel grün, Studio orange) bleiben immer gleich.', 'The accent colour is used for buttons, tabs and charts. The status colours (online blue, in game green, Studio orange) always stay the same.')}</div>
    </div>
    <div class="card">
      <h2>${T('Benachrichtigungen', 'Notifications')}</h2>
      <div class="opts">
        ${opt('winNotify', st.winNotify !== false, T('Windows-Benachrichtigungen anzeigen', 'Show Windows notifications'), T('Hauptschalter für alle Pop-ups unten rechts. Auch per Rechtsklick auf das Symbol neben der Uhr.', 'Main switch for all pop-ups in the bottom right. Also via right-click on the icon next to the clock.'))}
        ${opt('onceDaily', st.onceDaily !== false, T('Nur beim ersten Mal am Tag melden', 'Only alert the first time each day'), T('Pro Person einmal „ist online“, pro Spiel einmal „spielt jetzt“. Wechselt jemand in ein anderes Spiel, kommt eine Meldung.', 'Once "is online" per person, once "is now playing" per game. When someone switches to another game, you get an alert.'))}
        ${opt('together', st.together !== false, T('Melden, wenn mehrere zusammen spielen', 'Alert when several people play together'))}
        ${opt('myFriends', st.myFriends !== false, T('Melden, wenn jemand nicht mehr in deiner Freundesliste ist', 'Alert when someone is no longer in your friends list'), T('„💔 …“, wenn dich jemand entfernt hat oder das Konto weg ist. Alle 15 Minuten geprüft, nur mit Roblox-Login.', '"💔 …" when someone removed you or the account is gone. Checked every 15 minutes, only with the Roblox login.'))}
        ${opt('ownGames', st.ownGames !== false, T('Eigene Spiele deiner Leute melden', "Alert about your people's own games"), T('Wenn jemand aus deiner Liste ein eigenes Spiel veröffentlicht oder aktualisiert. Spiele von Gruppen zählen nicht.', 'When someone on your list publishes or updates a game of their own. Group games do not count.'))}
        ${opt('lagAlert', st.lagAlert !== false, T('Melden, wenn mein Server laggt', 'Alert when my server lags'), T('Wenn dein Server 3 Minuten lang unter 45 FPS läuft, höchstens alle 30 Minuten. Nur Windows, nicht Discord. Braucht den Roblox-Login und einen öffentlichen Server.', 'When your server runs below 45 FPS for 3 minutes, at most every 30 minutes. Windows only, not Discord. Needs the Roblox login and a public server.'))}
        ${opt('comeback', st.comeback !== false, T('Melden, wenn jemand nach längerer Pause wieder da ist', 'Alert when someone is back after a long break'), T('„👋 … ist nach 9 Tagen wieder da“, ab 5 Tagen Pause. Zählt nur Tage, an denen die App lief.', '"👋 … is back after 9 days", from a 5-day break. Only counts days the app was running.'))}
        ${opt('newGames', st.newGames !== false, T('Melden, wenn jemand ein Spiel zum ersten Mal spielt', 'Alert when someone plays a game for the first time'), T('Statt „spielt jetzt“ kommt dann „🆕 spielt zum ersten Mal“. Zählt ab einer Woche nach dem Hinzufügen der Person.', 'Instead of "is now playing" you get "🆕 is playing for the first time". Starts one week after the person was added.'))}
        ${opt('gameUpdates', st.gameUpdates !== false, T('Spiel-Updates melden', 'Alert about game updates'), T('Wenn ein Spiel, das du oder deine Leute spielen, ein Update bekommt. Pro Spiel höchstens einmal am Tag.', 'When a game you or your people play gets an update. At most once a day per game.'))}
        ${opt('badges', st.badges !== false, T('Neue Badges melden', 'Alert about new badges'), T('Wenn jemand ein Badge in einem Spiel holt. Pro Person höchstens einmal am Tag. Braucht den Roblox-Login.', 'When someone earns a badge in a game. At most once a day per person. Needs the Roblox login.'))}
        ${opt('itemAlerts', st.itemAlerts !== false, T('Neuigkeiten zu meinen Limiteds', 'News about my limiteds'), T('Wenn Rolimons den Wert ändert, ein Item „projected“ wird oder der RAP um 15 %+ fällt. Stündlich geprüft.', 'When Rolimons changes the value, an item becomes "projected" or the RAP drops by 15 %+. Checked hourly.'))}
        ${opt('discordNotify', st.discordNotify !== false, T('Meldungen auch an Discord schicken', 'Also send alerts to Discord'), T('Nur wenn unten ein Webhook eingetragen ist. Der Wochenrückblick hat einen eigenen Schalter.', 'Only if a webhook is set below. The weekly recap has its own switch.'))}
      </div>
      <div class="hint" style="margin:10px 0 0">${T('Was pro Person gemeldet wird (online, Spielwechsel, offline), stellst du bei der Person selbst ein.', 'What is reported per person (online, game change, offline) is set on the person\'s page.')}</div>
    </div>
    <div class="card">
      <h2>Updates</h2>
      <div class="whrow" style="align-items:center">
        <span style="flex:1">${T('Installiert', 'Installed')}: <b>Version ${esc(data.version)}</b>${data.update ? ` · ${T('Neu verfügbar', 'New available')}: <b>Version ${esc(data.update)}</b>` : ''}</span>
        ${data.update ? `<button class="btn primary" data-update>${T('Jetzt updaten', 'Update now')}</button>` : ''}
        <button class="btn" id="checkUpd">${T('Nach Updates suchen', 'Check for updates')}</button>
      </div>
      <div id="updMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>Backups</h2>
      <div class="hint">${T('Die App sichert deine Daten einmal am Tag automatisch (die letzten 14 Tage bleiben).', 'The app backs up your data automatically once a day (the last 14 days are kept).')}</div>
      <div class="whrow" style="margin-bottom:8px">
        <button class="btn" id="bkNow">${T('Jetzt sichern', 'Back up now')}</button>
        <button class="btn" id="bkOpen">${T('Ordner öffnen', 'Open folder')}</button>
        <button class="btn" data-export="">${T('Alle Zeiten als Excel-Datei (CSV)', 'All times as Excel file (CSV)')}</button>
      </div>
      <div id="bkList" class="rows"><div class="loading" style="padding:4px 0">${T('Lade…', 'Loading…')}</div></div>
      <div id="bkMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>${T('Speicher', 'Storage')}</h2>
      <div class="hint">${T('Was die App auf deinem PC belegt. Einzelne Sitzungen älter als 60 Tage fasst sie automatisch zu Tagen zusammen, die Statistiken bleiben gleich. Avatar-Bilder: höchstens 60 pro Person.', 'What the app uses on your PC. Single sessions older than 60 days are merged into days automatically, the stats stay the same. Avatar pictures: at most 60 per person.')}</div>
      <div id="stor" class="rows"><div class="loading" style="padding:4px 0">${T('Lade…', 'Loading…')}</div></div>
    </div>
    <div class="card">
      <h2>${T('Problem melden', 'Report a problem')}</h2>
      <div class="hint">${T('Wenn etwas nicht klappt: Protokoll kopieren und mir im Chat schicken. Webhook-Links und dein Roblox-Login werden vorher automatisch entfernt.', "If something doesn't work: copy the log and send it to me in chat. Webhook links and your Roblox login are removed automatically first.")}</div>
      <div class="whrow">
        <button class="btn primary" id="copyLog">${T('Protokoll kopieren', 'Copy log')}</button>
        <button class="btn" id="openLogs">${T('Ordner öffnen', 'Open folder')}</button>
      </div>
      <div id="logMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>${T('Allgemein', 'General')}</h2>
      <label class="check" style="margin-top:10px"><input type="checkbox" id="setAuto" ${st.autostart ? 'checked' : ''}> ${T('Mit Windows starten', 'Start with Windows')}</label>
    </div>
    <div class="card">
      <h2>${T('Roblox-Login (optional)', 'Roblox login (optional)')}</h2>
      <div class="hint">${T(`Damit kannst du deine Freundesliste importieren, das Inventar wird seltener gebremst, und du siehst den Status von Freunden, die ihn nur für Freunde freigegeben haben.
        Die App <b>liest</b> damit nur (einzige Ausnahme: Freunde entfernen, wenn du es selbst auswählst und bestätigst), schickt ihn ausschließlich an roblox.com und speichert ihn mit der Windows-Verschlüsselung.`, `With it you can import your friends list, the inventory is rate limited less often, and you see the status of friends who only share it with friends.
        The app only <b>reads</b> with it (only exception: removing friends, when you pick and confirm it yourself), sends it only to roblox.com and stores it with Windows encryption.`)}</div>
      ${data.authUser ? `
        <div class="whrow" style="align-items:center"><span style="flex:1">${T('Angemeldet als', 'Logged in as')} <b>${esc(data.authUser.displayName)}</b> (@${esc(data.authUser.name)})</span>
        <button class="btn danger" id="logoutBtn">${T('Abmelden und Login löschen', 'Log out and delete login')}</button></div>` : `
        <div class="whrow" style="align-items:center;margin-bottom:6px">
          <button class="btn primary" id="loginWinBtn">${T('Mit Roblox anmelden', 'Log in with Roblox')}</button>
          <span class="hint" style="margin:0">${T('Öffnet die echte Login-Seite von roblox.com. Dein Passwort tippst du direkt bei Roblox ein.', 'Opens the real login page of roblox.com. You type your password directly on Roblox.')}</span>
        </div>
        <details class="alt"><summary>${T('Klappt nicht? Login-Cookie stattdessen manuell einfügen', "Doesn't work? Paste the login cookie manually instead")}</summary>
        <ol class="steps">${T(`
          <li>In Chrome oder Edge auf <b>roblox.com</b> einloggen.</li>
          <li><b>Strg + Umschalt + I</b> drücken (oder Rechtsklick → „Untersuchen“) → Reiter <b>Application</b> (bzw. „Anwendung“, evtl. hinter <b>»</b>) → links <b>Cookies</b> → <b>https://www.roblox.com</b>.</li>
          <li>Die Zeile <b>.ROBLOSECURITY</b> anklicken und den Wert unten <b>komplett</b> kopieren.</li>
          <li>Hier einfügen und auf „Anmelden“ klicken.</li>`, `
          <li>Log in to <b>roblox.com</b> in Chrome or Edge.</li>
          <li>Press <b>Ctrl + Shift + I</b> (or right-click → "Inspect") → tab <b>Application</b> (maybe behind <b>»</b>) → on the left <b>Cookies</b> → <b>https://www.roblox.com</b>.</li>
          <li>Click the row <b>.ROBLOSECURITY</b> and copy the value below <b>completely</b>.</li>
          <li>Paste it here and click "Log in".</li>`)}
        </ol>
        <div class="warn">${T('⚠ Dieser Wert ist wie dein Passwort. Gib ihn niemals jemand anderem, auch nicht Leuten, die „helfen“ wollen, und füge ihn nirgendwo sonst ein.', '⚠ This value is like your password. Never give it to anyone, not even people who want to "help", and never paste it anywhere else.')}</div>
        <div class="whrow">
          <input id="cookieIn" type="password" placeholder="${T('.ROBLOSECURITY-Wert', '.ROBLOSECURITY value')}" aria-label="${T('.ROBLOSECURITY-Wert', '.ROBLOSECURITY value')}" spellcheck="false" autocomplete="off">
          <button class="btn" id="loginBtn">${T('Anmelden', 'Log in')}</button>
        </div></details>`}
      <div id="loginMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>${T('Meldungen aufs Handy (Discord)', 'Alerts on your phone (Discord)')}</h2>
      <div class="hint">${T(`Füge den Webhook-Link eines Kanals aus deinem eigenen Discord-Server ein. Dann landet jede Meldung der App auch dort, und du bekommst sie per Discord aufs Handy.<br>
        Discord: Servereinstellungen → Integrationen → Webhooks → Neuer Webhook → „Webhook-URL kopieren“. Behandle den Link wie ein Passwort.`, `Paste the webhook link of a channel on your own Discord server. Then every alert of the app also lands there, and you get it on your phone via Discord.<br>
        Discord: Server settings → Integrations → Webhooks → New webhook → "Copy webhook URL". Treat the link like a password.`)}</div>
      <div class="whrow">
        <input id="setHook" type="password" placeholder="https://discord.com/api/webhooks/…" value="${esc(st.webhook || '')}" aria-label="${T('Discord-Webhook-Link', 'Discord webhook link')}" spellcheck="false">
        <button class="btn" id="showHook" type="button">${T('Zeigen', 'Show')}</button>
        <button class="btn primary" id="saveHook">${T('Speichern', 'Save')}</button>
        <button class="btn" id="testHook" ${st.webhook ? '' : 'disabled'}>${T('Test senden', 'Send test')}</button>
      </div>
      <div id="hookMsg" class="msg" role="status" style="padding-left:0"></div>
      <div class="whrow" style="align-items:center;margin-top:6px">
        <label class="check"><input type="checkbox" id="setRecap" ${st.recap !== false ? 'checked' : ''}> ${T('Jeden Sonntag ab 20 Uhr einen Wochenrückblick schicken', 'Send a weekly recap every Sunday from 8 pm')}</label>
        <button class="btn" id="recapNow" ${st.webhook ? '' : 'disabled'}>${T('Rückblick jetzt senden', 'Send recap now')}</button>
      </div>
    </div>`;
  const look = async (s) => { Object.assign(data.settings, s); applyTheme(data.settings); await api.setSettings(s); renderSettings(main, err); };
  main.querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => look({ theme: b.dataset.themeSet })));
  main.querySelectorAll('[data-accent]').forEach((b) => b.addEventListener('click', () => look({ accent: b.dataset.accent })));
  const pick = $('#accentPick');
  pick.addEventListener('input', () => { Object.assign(data.settings, { accent: 'custom', accentColor: pick.value }); applyTheme(data.settings); }); // live preview while dragging
  pick.addEventListener('change', () => look({ accent: 'custom', accentColor: pick.value }));
  main.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', async () => {
    await api.setSettings({ lang: b.dataset.lang });
    data = await api.state();
    applyLang();
    renderList();
    updateTray();
    renderSettings(main, updateBar() + errorBars());
  }));
  $('#setAuto').addEventListener('change', (e) => api.setSettings({ autostart: e.target.checked }));
  $('#copyLog').addEventListener('click', async () => { const n = await api.copyLog(); $('#logMsg').textContent = T(`${n} Zeilen kopiert. Jetzt im Chat mit Strg + V einfügen.`, `${n} lines copied. Now paste them in the chat with Ctrl + V.`); });
  $('#openLogs').addEventListener('click', () => api.openLogs());
  const bkMsg = (t, bad) => { $('#bkMsg').className = bad ? 'msg err' : 'msg'; $('#bkMsg').textContent = t; };
  const loadBackups = async () => {
    const b = await api.backups();
    if (!$('#bkList')) return;
    $('#bkList').innerHTML = b.list.length ? b.list.slice(0, 20).map((x) => `<div class="row bk">
      <span>${x.name.startsWith('before-restore') ? T('Stand vor Wiederherstellung', 'State before restore') : 'Backup'} · ${fmtDate(x.time)} ${fmtTime(x.time)}</span>
      <span class="r">${(x.size / 1024).toFixed(0)} KB <button class="btn" data-restore="${esc(x.name)}">${T('Wiederherstellen', 'Restore')}</button></span></div>`).join('')
      : `<div class="none">${T('Noch kein Backup.', 'No backup yet.')}</div>`;
  };
  loadBackups();
  api.storage().then((s) => {
    const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString(LOC(), { maximumFractionDigits: 1 })} MB` : `${Math.ceil(n / 1e3)} KB`);
    const row = (a, b) => `<div class="row"><span>${a}</span><span class="r">${b}</span></div>`;
    const el = $('#stor'); if (!el) return;
    el.innerHTML = row(T('Daten (Zeiten, Ereignisse, Einstellungen)', 'Data (times, events, settings)'), `${mb(s.data)} · ${fmtNum(s.sessions)} ${T('Sitzungen', 'sessions')}${s.compacted ? ` (${fmtNum(s.compacted)} ${T('zusammengefasst', 'merged')})` : ''}`)
      + row(T('Avatar-Bilder', 'Avatar pictures'), `${mb(s.avatars.n)} · ${fmtNum(s.avatars.c)} ${T('Bilder', 'pictures')}`)
      + row('Backups', `${mb(s.backups.n)} · ${fmtNum(s.backups.c)} ${T('Dateien', 'files')}`)
      + row(T('Protokoll', 'Log'), mb(s.logs.n))
      + row(T('Gesamt', 'Total'), `<b>${mb(s.data + s.avatars.n + s.backups.n + s.logs.n)}</b>${s.since ? ` · ${T('seit', 'since')} ${fmtDate(s.since)}` : ''}`);
  });
  $('#bkNow').addEventListener('click', async () => { bkMsg((await api.backupNow()) ? T('Gesichert.', 'Backed up.') : T('Sichern hat nicht geklappt.', 'The backup failed.'), false); loadBackups(); });
  $('#bkOpen').addEventListener('click', () => api.openBackups());
  $('#bkList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-restore]');
    if (!b) return;
    if (!confirm(T('Dieses Backup wiederherstellen? Der jetzige Stand wird vorher automatisch gesichert, du kannst also zurück.', 'Restore this backup? The current state is backed up automatically first, so you can go back.'))) return;
    const r = await api.restoreBackup(b.dataset.restore);
    if (r.error) return bkMsg(r.error, true);
    cache.profile = {}; cache.inventory = {};
    data = await api.state();
    renderList();
    bkMsg(T('Wiederhergestellt!', 'Restored!'));
    loadBackups();
  });
  $('#checkUpd').addEventListener('click', async () => {
    const v = await api.checkUpdate();
    data = await api.state();
    renderSettings(main, updateBar() + errorBars());
    $('#updMsg').textContent = v ? T(`Version ${v} ist bereit. Klick auf „Jetzt updaten“.`, `Version ${v} is ready. Click "Update now".`) : T('Du hast schon die neueste Version. 👍', 'You already have the latest version. 👍');
  });
  const loggedInMsg = () => T('Angemeldet! Unter „Freunde importieren“ findest du jetzt deine Freundesliste.', 'Logged in! You now find your friends list under "Import friends".');
  const lmsg = (t, bad) => { $('#loginMsg').className = bad ? 'msg err' : 'msg'; $('#loginMsg').textContent = t; };
  $('#loginWinBtn')?.addEventListener('click', async () => {
    lmsg(T('Login-Fenster ist offen. Melde dich dort bei Roblox an…', 'The login window is open. Log in to Roblox there…'));
    const r = await api.loginWindow();
    if (r.cancelled) return lmsg(T('Login-Fenster geschlossen, nicht angemeldet.', 'Login window closed, not logged in.'), true);
    if (r.error) return lmsg(r.error, true);
    data = await api.state();
    renderSettings(main, err);
    lmsg(loggedInMsg());
  });
  $('#loginBtn')?.addEventListener('click', async () => {
    const input = $('#cookieIn');
    lmsg(T('Prüfe bei Roblox…', 'Checking with Roblox…'));
    const r = await api.login(input.value);
    if (r.error) return lmsg(r.error, true);
    input.value = '';
    data = await api.state();
    renderSettings(main, err);
    lmsg(loggedInMsg());
  });
  $('#logoutBtn')?.addEventListener('click', async () => {
    await api.logout();
    data = await api.state();
    delete cache.friendList;
    renderSettings(main, err);
    lmsg(T('Abgemeldet, der Login wurde gelöscht.', 'Logged out, the login was deleted.'));
  });
  main.querySelectorAll('[data-set]').forEach((c) => c.addEventListener('change', () => { data.settings[c.dataset.set] = c.checked; api.setSettings({ [c.dataset.set]: c.checked }); }));
  $('#setRecap').addEventListener('change', (e) => api.setSettings({ recap: e.target.checked }));
  $('#recapNow').addEventListener('click', async () => {
    msg(T('Sende Rückblick…', 'Sending recap…'));
    const ok = await api.sendRecap();
    msg(ok ? T('Rückblick gesendet! Schau in deinen Discord-Kanal.', 'Recap sent! Check your Discord channel.') : T('Hat nicht geklappt. Stimmt der Webhook-Link?', "Didn't work. Is the webhook link right?"), !ok);
  });
  $('#showHook').addEventListener('click', () => { const i = $('#setHook'); i.type = i.type === 'password' ? 'text' : 'password'; $('#showHook').textContent = i.type === 'password' ? T('Zeigen', 'Show') : T('Verbergen', 'Hide'); });
  const msg = (t, bad) => { $('#hookMsg').className = bad ? 'msg err' : 'msg'; $('#hookMsg').textContent = t; };
  $('#saveHook').addEventListener('click', async () => {
    const r = await api.setSettings({ webhook: $('#setHook').value });
    if (r?.error) return msg(r.error, true);
    data.settings.webhook = $('#setHook').value.trim();
    $('#testHook').disabled = !data.settings.webhook;
    $('#recapNow').disabled = !data.settings.webhook;
    msg(data.settings.webhook ? T('Gespeichert. Klick auf „Test senden“, um es auszuprobieren.', 'Saved. Click "Send test" to try it.') : T('Webhook entfernt.', 'Webhook removed.'));
  });
  $('#testHook').addEventListener('click', async () => {
    msg(T('Sende…', 'Sending…'));
    const ok = await api.testWebhook();
    msg(ok ? T('Gesendet! Schau in deinen Discord-Kanal.', 'Sent! Check your Discord channel.') : T('Hat nicht geklappt. Stimmt der Link und gibt es den Webhook noch?', "Didn't work. Is the link right and does the webhook still exist?"), !ok);
  });
}
