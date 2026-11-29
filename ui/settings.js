// Einstellungen page.
// ---------- Settings ----------
function renderSettings(main, err) {
  const st = data.settings;
  main.innerHTML = err + `
    <h1 style="margin:0 0 16px;font-size:22px">Einstellungen</h1>
    <div class="card">
      <h2>Benachrichtigungen</h2>
      <div class="opts">
        <label class="check"><input type="checkbox" data-set="winNotify" ${st.winNotify !== false ? 'checked' : ''}> <span><b>Windows-Benachrichtigungen anzeigen</b><br><small>Hauptschalter für alle Pop-ups unten rechts. Auch per Rechtsklick auf das Symbol neben der Uhr.</small></span></label>
        <label class="check"><input type="checkbox" data-set="onceDaily" ${st.onceDaily !== false ? 'checked' : ''}> <span><b>Nur beim ersten Mal am Tag melden</b><br><small>Pro Person einmal „ist online“, pro Spiel einmal „spielt jetzt“. Wechselt jemand in ein anderes Spiel, kommt eine Meldung.</small></span></label>
        <label class="check"><input type="checkbox" data-set="together" ${st.together !== false ? 'checked' : ''}> <span><b>Melden, wenn mehrere zusammen spielen</b></span></label>
        <label class="check"><input type="checkbox" data-set="gameUpdates" ${st.gameUpdates !== false ? 'checked' : ''}> <span><b>Spiel-Updates melden</b><br><small>Wenn ein Spiel, das du oder deine Leute spielen, ein Update bekommt. Pro Spiel höchstens einmal am Tag.</small></span></label>
        <label class="check"><input type="checkbox" data-set="badges" ${st.badges !== false ? 'checked' : ''}> <span><b>Neue Badges melden</b><br><small>Wenn jemand ein Badge in einem Spiel holt. Pro Person höchstens einmal am Tag. Braucht den Roblox-Login.</small></span></label>
        <label class="check"><input type="checkbox" data-set="itemAlerts" ${st.itemAlerts !== false ? 'checked' : ''}> <span><b>Neuigkeiten zu meinen Limiteds</b><br><small>Wenn Rolimons den Wert ändert, ein Item „projected“ wird oder der RAP um 15 %+ fällt. Stündlich geprüft.</small></span></label>
        <label class="check"><input type="checkbox" data-set="discordNotify" ${st.discordNotify !== false ? 'checked' : ''}> <span><b>Meldungen auch an Discord schicken</b><br><small>Nur wenn unten ein Webhook eingetragen ist. Der Wochenrückblick hat einen eigenen Schalter.</small></span></label>
      </div>
      <div class="hint" style="margin:10px 0 0">Was pro Person gemeldet wird (online, Spielwechsel, offline), stellst du bei der Person selbst ein.</div>
    </div>
    <div class="card">
      <h2>Updates</h2>
      <div class="whrow" style="align-items:center">
        <span style="flex:1">Installiert: <b>Version ${esc(data.version)}</b>${data.update ? ` · Neu verfügbar: <b>Version ${esc(data.update)}</b>` : ''}</span>
        ${data.update ? '<button class="btn primary" data-update>Jetzt updaten</button>' : ''}
        <button class="btn" id="checkUpd">Nach Updates suchen</button>
      </div>
      <div id="updMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>Backups</h2>
      <div class="hint">Die App sichert deine Daten einmal am Tag automatisch (die letzten 14 Tage bleiben).</div>
      <div class="whrow" style="margin-bottom:8px">
        <button class="btn" id="bkNow">Jetzt sichern</button>
        <button class="btn" id="bkOpen">Ordner öffnen</button>
        <button class="btn" data-export="">Alle Zeiten als Excel-Datei (CSV)</button>
      </div>
      <div id="bkList" class="rows"><div class="loading" style="padding:4px 0">Lade…</div></div>
      <div id="bkMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>Problem melden</h2>
      <div class="hint">Wenn etwas nicht klappt: Protokoll kopieren und mir im Chat schicken. Webhook-Links und dein Roblox-Login werden vorher automatisch entfernt.</div>
      <div class="whrow">
        <button class="btn primary" id="copyLog">Protokoll kopieren</button>
        <button class="btn" id="openLogs">Ordner öffnen</button>
      </div>
      <div id="logMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>Allgemein</h2>
      <label class="check" style="margin-top:10px"><input type="checkbox" id="setAuto" ${st.autostart ? 'checked' : ''}> Mit Windows starten</label>
    </div>
    <div class="card">
      <h2>Roblox-Login (optional)</h2>
      <div class="hint">Damit kannst du deine Freundesliste importieren, das Inventar wird seltener gebremst, und du siehst den Status von Freunden, die ihn nur für Freunde freigegeben haben.
        Die App <b>liest</b> damit nur, schickt ihn ausschließlich an roblox.com und speichert ihn mit der Windows-Verschlüsselung.</div>
      ${data.authUser ? `
        <div class="whrow" style="align-items:center"><span style="flex:1">Angemeldet als <b>${esc(data.authUser.displayName)}</b> (@${esc(data.authUser.name)})</span>
        <button class="btn danger" id="logoutBtn">Abmelden und Login löschen</button></div>` : `
        <div class="whrow" style="align-items:center;margin-bottom:6px">
          <button class="btn primary" id="loginWinBtn">Mit Roblox anmelden</button>
          <span class="hint" style="margin:0">Öffnet die echte Login-Seite von roblox.com. Dein Passwort tippst du direkt bei Roblox ein.</span>
        </div>
        <details class="alt"><summary>Klappt nicht? Login-Cookie stattdessen manuell einfügen</summary>
        <ol class="steps">
          <li>In Chrome oder Edge auf <b>roblox.com</b> einloggen.</li>
          <li><b>Strg + Umschalt + I</b> drücken (oder Rechtsklick → „Untersuchen“) → Reiter <b>Application</b> (bzw. „Anwendung“, evtl. hinter <b>»</b>) → links <b>Cookies</b> → <b>https://www.roblox.com</b>.</li>
          <li>Die Zeile <b>.ROBLOSECURITY</b> anklicken und den Wert unten <b>komplett</b> kopieren.</li>
          <li>Hier einfügen und auf „Anmelden“ klicken.</li>
        </ol>
        <div class="warn">⚠ Dieser Wert ist wie dein Passwort. Gib ihn niemals jemand anderem, auch nicht Leuten, die „helfen“ wollen, und füge ihn nirgendwo sonst ein.</div>
        <div class="whrow">
          <input id="cookieIn" type="password" placeholder=".ROBLOSECURITY-Wert" aria-label=".ROBLOSECURITY-Wert" spellcheck="false" autocomplete="off">
          <button class="btn" id="loginBtn">Anmelden</button>
        </div></details>`}
      <div id="loginMsg" class="msg" role="status" style="padding-left:0"></div>
    </div>
    <div class="card">
      <h2>Meldungen aufs Handy (Discord)</h2>
      <div class="hint">Füge den Webhook-Link eines Kanals aus deinem eigenen Discord-Server ein. Dann landet jede Meldung der App auch dort, und du bekommst sie per Discord aufs Handy.<br>
        Discord: Servereinstellungen → Integrationen → Webhooks → Neuer Webhook → „Webhook-URL kopieren“. Behandle den Link wie ein Passwort.</div>
      <div class="whrow">
        <input id="setHook" type="password" placeholder="https://discord.com/api/webhooks/…" value="${esc(st.webhook || '')}" aria-label="Discord-Webhook-Link" spellcheck="false">
        <button class="btn" id="showHook" type="button">Zeigen</button>
        <button class="btn primary" id="saveHook">Speichern</button>
        <button class="btn" id="testHook" ${st.webhook ? '' : 'disabled'}>Test senden</button>
      </div>
      <div id="hookMsg" class="msg" role="status" style="padding-left:0"></div>
      <div class="whrow" style="align-items:center;margin-top:6px">
        <label class="check"><input type="checkbox" id="setRecap" ${st.recap !== false ? 'checked' : ''}> Jeden Sonntag ab 20 Uhr einen Wochenrückblick schicken</label>
        <button class="btn" id="recapNow" ${st.webhook ? '' : 'disabled'}>Rückblick jetzt senden</button>
      </div>
    </div>`;
  $('#setAuto').addEventListener('change', (e) => api.setSettings({ autostart: e.target.checked }));
  $('#copyLog').addEventListener('click', async () => { const n = await api.copyLog(); $('#logMsg').textContent = `${n} Zeilen kopiert. Jetzt im Chat mit Strg + V einfügen.`; });
  $('#openLogs').addEventListener('click', () => api.openLogs());
  const bkMsg = (t, bad) => { $('#bkMsg').className = bad ? 'msg err' : 'msg'; $('#bkMsg').textContent = t; };
  const loadBackups = async () => {
    const b = await api.backups();
    if (!$('#bkList')) return;
    $('#bkList').innerHTML = b.list.length ? b.list.slice(0, 20).map((x) => `<div class="row bk">
      <span>${x.name.startsWith('before-restore') ? 'Stand vor Wiederherstellung' : 'Backup'} · ${fmtDate(x.time)} ${fmtTime(x.time)}</span>
      <span class="r">${(x.size / 1024).toFixed(0)} KB <button class="btn" data-restore="${esc(x.name)}">Wiederherstellen</button></span></div>`).join('')
      : '<div class="none">Noch kein Backup.</div>';
  };
  loadBackups();
  $('#bkNow').addEventListener('click', async () => { bkMsg((await api.backupNow()) ? 'Gesichert.' : 'Sichern hat nicht geklappt.', false); loadBackups(); });
  $('#bkOpen').addEventListener('click', () => api.openBackups());
  $('#bkList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-restore]');
    if (!b) return;
    if (!confirm('Dieses Backup wiederherstellen? Der jetzige Stand wird vorher automatisch gesichert, du kannst also zurück.')) return;
    const r = await api.restoreBackup(b.dataset.restore);
    if (r.error) return bkMsg(r.error, true);
    cache.profile = {}; cache.inventory = {};
    data = await api.state();
    renderList();
    bkMsg('Wiederhergestellt!');
    loadBackups();
  });
  $('#checkUpd').addEventListener('click', async () => {
    const v = await api.checkUpdate();
    data = await api.state();
    renderSettings(main, updateBar() + errorBars());
    $('#updMsg').textContent = v ? `Version ${v} ist bereit. Klick auf „Jetzt updaten“.` : 'Du hast schon die neueste Version. 👍';
  });
  const lmsg = (t, bad) => { $('#loginMsg').className = bad ? 'msg err' : 'msg'; $('#loginMsg').textContent = t; };
  $('#loginWinBtn')?.addEventListener('click', async () => {
    lmsg('Login-Fenster ist offen. Melde dich dort bei Roblox an…');
    const r = await api.loginWindow();
    if (r.cancelled) return lmsg('Login-Fenster geschlossen, nicht angemeldet.', true);
    if (r.error) return lmsg(r.error, true);
    data = await api.state();
    renderSettings(main, err);
    lmsg('Angemeldet! Unter „Freunde importieren“ findest du jetzt deine Freundesliste.');
  });
  $('#loginBtn')?.addEventListener('click', async () => {
    const input = $('#cookieIn');
    lmsg('Prüfe bei Roblox…');
    const r = await api.login(input.value);
    if (r.error) return lmsg(r.error, true);
    input.value = '';
    data = await api.state();
    renderSettings(main, err);
    lmsg(`Angemeldet! Unter „Freunde importieren“ findest du jetzt deine Freundesliste.`);
  });
  $('#logoutBtn')?.addEventListener('click', async () => {
    await api.logout();
    data = await api.state();
    delete cache.friendList;
    renderSettings(main, err);
    lmsg('Abgemeldet, der Login wurde gelöscht.');
  });
  main.querySelectorAll('[data-set]').forEach((c) => c.addEventListener('change', () => { data.settings[c.dataset.set] = c.checked; api.setSettings({ [c.dataset.set]: c.checked }); }));
  $('#setRecap').addEventListener('change', (e) => api.setSettings({ recap: e.target.checked }));
  $('#recapNow').addEventListener('click', async () => {
    msg('Sende Rückblick…');
    const ok = await api.sendRecap();
    msg(ok ? 'Rückblick gesendet! Schau in deinen Discord-Kanal.' : 'Hat nicht geklappt. Stimmt der Webhook-Link?', !ok);
  });
  $('#showHook').addEventListener('click', () => { const i = $('#setHook'); i.type = i.type === 'password' ? 'text' : 'password'; $('#showHook').textContent = i.type === 'password' ? 'Zeigen' : 'Verbergen'; });
  const msg = (t, bad) => { $('#hookMsg').className = bad ? 'msg err' : 'msg'; $('#hookMsg').textContent = t; };
  $('#saveHook').addEventListener('click', async () => {
    const r = await api.setSettings({ webhook: $('#setHook').value });
    if (r?.error) return msg(r.error, true);
    data.settings.webhook = $('#setHook').value.trim();
    $('#testHook').disabled = !data.settings.webhook;
    $('#recapNow').disabled = !data.settings.webhook;
    msg(data.settings.webhook ? 'Gespeichert. Klick auf „Test senden“, um es auszuprobieren.' : 'Webhook entfernt.');
  });
  $('#testHook').addEventListener('click', async () => {
    msg('Sende…');
    const ok = await api.testWebhook();
    msg(ok ? 'Gesendet! Schau in deinen Discord-Kanal.' : 'Hat nicht geklappt. Stimmt der Link und gibt es den Webhook noch?', !ok);
  });
}

