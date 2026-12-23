const { nativeTheme, app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, shell, safeStorage, session, clipboard, powerMonitor, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const R = require('./roblox');
const L = require('./logic');
const GEO = require('./servergeo');
const { log, tail, dir: logDir, init: initLog } = require('./log');
process.on('uncaughtException', (e) => log('error', 'uncaught', e.stack || e));
process.on('unhandledRejection', (e) => log('error', 'unhandled', e?.stack || e));

const POLL_MS = 60 * 1000;
const PROFILE_MS = 15 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
// updates come from the GitHub releases of this repo ("owner/name" in package.json -> updateRepo)
const UPDATE_REPO = require('./package.json').updateRepo || '';
// the developer's PC keeps backups next to the project; everyone else (and test runs) in the app's own folder
const BACKUP_DIR = app.isPackaged && fs.existsSync('F:\\Roblox_Tracker_App') ? 'F:\\Roblox_Tracker_App\\backups' : null;
const KEEP_BACKUPS = 14;

if (!app.requestSingleInstanceLock()) app.exit(0);
app.setAppUserModelId('local.roblox.tracker');

let win, tray, widget, state, file, quitting = false, firstPoll = true, togetherKeys = [];
let outageHolds = 0, quietUntil = 0; // Roblox outage guess (see poll)

// ---------- Storage ----------
function load() {
  file = path.join(app.getPath('userData'), 'data.json');
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    // a damaged file must not be overwritten by an empty state: keep it aside for a restore
    if (fs.existsSync(file)) { fs.copyFileSync(file, file.replace(/\.json$/, `-damaged-${Date.now()}.json`)); log('error', 'data.json damaged, kept a copy'); }
    state = {};
  }
  prepare();
}

// UI language: 'de' or 'en' (first start: from the Windows language)
const T = (de, en) => (state.settings?.lang === 'en' ? en : de);
const LOC = () => T('de-DE', 'en-GB');

function prepare() {
  // days the app was running (for "back after X days"), seeded once from the recorded sessions
  if (!state.runDays) { state.runDays = {}; for (const s of state.sessions || []) if (!s.c && s.end > Date.now() - 60 * DAY) state.runDays[L.dayKey(s.start)] = 1; }
  // games each person has ever played (for "plays X for the first time"), seeded once from the history
  if (!state.played) { state.played = {}; for (const s of state.sessions || []) if (s.type === 2 && s.universeId) (state.played[s.userId] ??= {})[s.universeId] = 1; }
  // badge counts for the ranking: start from the events once
  if (state.badges && !Object.values(state.badges).some((b) => b.log)) for (const e of state.events || []) if (e.kind === 'badge' && state.badges[e.userId]) (state.badges[e.userId].log ??= []).push({ t: e.t, n: e.n || 1 });
  state.users ??= {};
  state.sessions ??= [];
  state.changes ??= [];
  state.gameNames ??= {};
  state.settings ??= { autostart: true };
  state.valueHistory ??= [];
  state.serverLog ??= []; // every server I was on: { gameId, placeId, rootId, loc, checked, lagged }
  state.servers ??= state.lastServer ? [state.lastServer] : []; // my last servers, newest first
  state.archive ??= { longest: {}, together: {} }; // what compaction would otherwise lose
  if (!state.fixedAvatarChanges) {
    const n = state.changes.length;
    state.changes = state.changes.filter((c) => c.field !== 'avatarUrl');
    state.fixedAvatarChanges = true;
    if (n !== state.changes.length) log('info', 'removed', n - state.changes.length, 'false avatar changes');
  }
  // sessions from the last run already end at their last poll
  for (const u of Object.values(state.users)) { u.live = { type: 0 }; u.openSession = null; }
  state.outage = null;
  state.settings.lang ??= /^de/i.test(app.getLocale() || '') ? 'de' : 'en';
}

async function restoreLogin() {
  if (!state.settings.cookieEnc) return;
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('no encryption');
    const r = await safeStorage.decryptStringAsync(Buffer.from(state.settings.cookieEnc, 'base64'));
    if (r.shouldReEncrypt) state.settings.cookieEnc = (await safeStorage.encryptStringAsync(r.result)).toString('base64');
    R.setAuth(r.result, loginExpired);
  } catch (e) {
    log('warn', 'stored login unreadable, logged out', e);
    logout(); // unreadable (e.g. other Windows user): drop it, the app works without login
    save();
  }
}

// ---------- Backups ----------
function backupDir() {
  for (const d of [BACKUP_DIR, path.join(app.getPath('userData'), 'backups')].filter(Boolean)) {
    try { fs.mkdirSync(d, { recursive: true }); return d; } catch { /* next */ }
  }
  return null;
}

function listBackups() {
  const dir = backupDir();
  if (!dir) return [];
  return fs.readdirSync(dir).filter((f) => /^(data|before-restore)-[\d-]+\.json$/.test(f))
    .map((f) => { const st = fs.statSync(path.join(dir, f)); return { name: f, time: st.mtimeMs, size: st.size }; })
    .sort((a, b) => b.time - a.time);
}

/** One backup per day (or now with force); keeps the newest KEEP_BACKUPS daily files. */
function dailyBackup(force) {
  const dir = backupDir();
  if (!dir) return false;
  const name = `data-${new Date().toLocaleDateString('sv-SE')}.json`; // YYYY-MM-DD
  const target = path.join(dir, name);
  if (fs.existsSync(target) && !force) return true;
  try {
    fs.writeFileSync(target + '.tmp', JSON.stringify(state));
    fs.renameSync(target + '.tmp', target);
  } catch (e) { log('error', 'backup failed', e); return false; }
  const daily = listBackups().filter((b) => b.name.startsWith('data-'));
  for (const b of daily.slice(KEEP_BACKUPS)) fs.unlinkSync(path.join(dir, b.name));
  return true;
}

async function restoreBackup(name) {
  const dir = backupDir();
  if (!dir || typeof name !== 'string' || !/^(data|before-restore)-[\d-]+\.json$/.test(name)) return { error: T('Ungültiges Backup.', 'Invalid backup.') };
  let restored;
  try { restored = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch { return { error: T('Das Backup lässt sich nicht lesen.', 'The backup cannot be read.') }; }
  if (!restored || typeof restored.users !== 'object' || !Array.isArray(restored.sessions)) return { error: T('Das ist kein gültiges Backup.', 'This is not a valid backup.') };
  fs.writeFileSync(path.join(dir, `before-restore-${Date.now()}.json`), JSON.stringify(state)); // so a restore can be undone
  log('info', 'restore backup', name);
  R.setAuth(null);
  state = restored;
  prepare();
  firstPoll = true; // no pop-ups for everyone who is online right now
  togetherKeys = [];
  await restoreLogin();
  save();
  push();
  poll();
  checkProfiles(); // refresh names/avatars right away
  return { ok: true };
}

// ---------- Roblox login (optional) ----------
function logout() {
  R.setAuth(null);
  delete state.settings.cookieEnc;
  delete state.authUser;
}
function loginExpired() {
  if (!state.settings.cookieEnc) return;
  log('warn', 'Roblox login expired');
  logout();
  state.lastError = T('Dein Roblox-Login ist abgelaufen. Trag ihn unter Einstellungen neu ein (die App läuft ohne Login weiter).', 'Your Roblox login has expired. Add it again in Settings (the app keeps working without it).');
  save();
  push();
}
let lastSave = 0;
function save() {
  try {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state)); // write + rename so a crash never leaves a half-written file
    fs.renameSync(tmp, file);
    lastSave = Date.now();
  } catch (e) { log('error', 'saving data failed', e); } // e.g. file briefly locked by a virus scanner: next save retries
}
// the minute poll only moves session end times forward; writing the whole file every 5 min is enough for that
const SAVE_EVERY_MS = 5 * 60 * 1000;
const saveSoon = () => { if (Date.now() - lastSave >= SAVE_EVERY_MS) save(); };

// ---------- Tracking ----------
async function poll() {
  const ids = Object.keys(state.users).map(Number);
  if (!ids.length) return;
  try {
    const pres = await R.getPresence(ids);
    const missing = [...new Set(pres.map((p) => p.universeId).filter((u) => u && !state.gameNames[u]))];
    if (missing.length) Object.assign(state.gameNames, await R.getGameNames(missing).catch(() => ({})));
    // almost everyone offline in the same minute = Roblox outage, not real: wait up to 4 polls (sessions stay open)
    if (L.massDrop(state.users, pres) && outageHolds < 4) {
      if (!outageHolds++) { state.outage = Date.now(); log('warn', 'suspected Roblox outage'); }
      push();
      return;
    }
    if (state.outage) {
      if (outageHolds >= 4) quietUntil = Date.now() + 30 * 60 * 1000; // it was real: no pop-ups while everyone comes back
      addEvent({ kind: 'outage', since: state.outage });
      state.outage = null;
    }
    outageHolds = 0;
    state.runDays ??= {};
    state.runDays[L.dayKey(Date.now())] = 1;
    for (const k of Object.keys(state.runDays)) if (k < L.dayKey(Date.now() - 60 * DAY)) delete state.runDays[k];
    // when did people who come online right now go offline? (for "back after X days")
    const lastEnd = {};
    for (const p of pres) if (p.userPresenceType && !state.users[p.userId]?.live?.type) {
      for (let i = state.sessions.length - 1; i >= 0; i--) if (state.sessions[i].userId === p.userId) { lastEnd[p.userId] = state.sessions[i].end; break; }
    }
    const events = L.applyPresence(state, pres, state.gameNames, Date.now());
    rememberMyServer();
    sampleMyServer(true).catch(() => {});
    for (const e of events) {
      if (e.kind === 'online' && !firstPoll && lastEnd[e.userId] && (state.users[e.userId].added || 0) < lastEnd[e.userId]) {
        const d = L.comebackDays(lastEnd[e.userId], Date.now(), state.runDays);
        if (d) e.comeback = d;
      }
    }
    for (const e of events) {
      const u = state.users[e.userId], l = u?.live;
      if (e.kind === 'offline' || l?.type !== 2 || !l.universeId) continue;
      const p = (state.played[e.userId] ??= {});
      if (p[l.universeId]) continue;
      p[l.universeId] = 1;
      if (!firstPoll && Date.now() - (u.added || 0) > 7 * DAY) e.newGame = true; // people added this week: everything would look new
    }
    const groups = L.togetherGroups(state.users);
    if (!firstPoll) {
      if (Date.now() > quietUntil) events.forEach(notify);
      const together = L.newTogether(groups, togetherKeys);
      if (state.settings.together !== false && Date.now() > quietUntil) together.forEach(notifyTogether);
      for (const e of events) addEvent({ kind: e.kind, userId: e.userId, type: e.type, gameName: e.gameName, ...(e.newGame && { newGame: true }), ...(e.comeback && { comeback: e.comeback }) });
      for (const g of together) addEvent({ kind: 'together', ids: g.ids, gameName: g.gameName, ...(g.sameServer && { sameServer: true }) });
    }
    togetherKeys = groups.map((g) => g.key);
    firstPoll = false;
    state.lastError = null;
    maybeSendRecap();
  } catch (e) {
    log('warn', 'poll failed', e);
    const why = e.status === 429 ? T('Roblox bremst gerade', 'Roblox is rate limiting') : e.status ? T(`Roblox-Fehler ${e.status}`, `Roblox error ${e.status}`) : T('keine Verbindung, Internet prüfen', 'no connection, check your internet');
    state.lastError = e.status >= 500
      ? T(`⚠️ Roblox hat gerade Probleme (Fehler ${e.status}). Die App zählt niemanden als offline und versucht es jede Minute neu.`, `⚠️ Roblox is having problems (error ${e.status}). The app counts nobody as offline and retries every minute.`)
      : T(`Roblox nicht erreichbar (${why}). Neuer Versuch in 1 Minute.`, `Can't reach Roblox (${why}). Trying again in 1 minute.`);
  }
  saveSoon();
  push();
}

// one avatar request per person: spread over the 15-min rounds (12 per round) instead of all at once
const AVATARS_PER_ROUND = 12;
let avatarCursor = 0;

// ---------- Game updates ----------
async function checkGameUpdates() {
  const now = Date.now();
  const ids = new Set(L.gamesOverview(state.sessions, Object.values(state.users), now - 14 * DAY, now).map((g) => g.universeId).filter(Boolean).slice(0, 40));
  for (const u of Object.values(state.users)) if (u.live?.universeId) ids.add(u.live.universeId);
  if (!ids.size) return;
  let games;
  try { games = await R.getGamesBasic([...ids]); } catch (e) { log('warn', 'game update check failed', e); return; }
  state.players ??= {};
  for (const g of games) if (g.playing != null) state.players[g.universeId] = L.addPlayerPoint(state.players[g.universeId] || [], now, g.playing);
  for (const k of Object.keys(state.players)) if (!(state.players[k].at(-1)?.[0] > now - 8 * DAY)) delete state.players[k];
  state.gameUpdated ??= {};
  state.gameUpdateShown ??= {};
  state.gameBumps ??= {};
  for (const g of games) if (g.name) state.gameNames[g.universeId] = g.name; // names change ("[UPD 2]"), keep them fresh
  let n = 0;
  for (const g of L.detectGameUpdates(state.gameUpdated, games, state.gameUpdateShown, now, state.gameBumps)) {
    const inIt = Object.values(state.users).filter((u) => u.live?.universeId === g.universeId).length;
    addEvent({ kind: 'update', universeId: g.universeId, gameName: g.name, n: inIt });
    n++;
    if (state.settings.gameUpdates !== false && firstTime('update:' + g.universeId)) {
      toast(T(`${g.name} hat ein Update bekommen`, `${g.name} got an update`), inIt ? T(`${inIt} deiner Leute ${inIt === 1 ? 'ist' : 'sind'} gerade drin`, `${inIt} of your people ${inIt === 1 ? 'is' : 'are'} in it right now`) : T('Jetzt reinschauen?', 'Take a look?'), null);
    }
  }
  // the log gets one line per finished day instead of one per game (the app itself lists them all)
  const c = state.updateCount, day = L.dayKey(now);
  if (c?.day === day) { c.n += n; return; }
  if (c?.n) log('info', `game updates on ${c.day}:`, c.n);
  state.updateCount = { day, n };
}

// ---------- Badges & friends ----------
const loggedIn = () => !!state.settings.cookieEnc;
const BADGE_CHECKS_PER_ROUND = 10, COUNT_CHECKS_PER_ROUND = 8;

// badges can only be earned in a game: ask only for people who played since their last check
async function checkBadges() {
  if (!loggedIn()) return;
  state.badges ??= {};
  const now = Date.now();
  const played = new Map(); // userId -> last game minute
  for (const s of state.sessions) if (s.type === 2 && s.end > now - 2 * DAY) played.set(s.userId, Math.max(played.get(s.userId) || 0, s.end));
  const due = Object.values(state.users).filter((u) => (played.get(u.id) || 0) > (state.badges[u.id]?.at || 0))
    .sort((a, b) => (state.badges[a.id]?.at || 0) - (state.badges[b.id]?.at || 0)).slice(0, BADGE_CHECKS_PER_ROUND);
  for (const u of due) {
    const b = (state.badges[u.id] ??= { list: [] });
    let ids;
    try { ids = await R.getUserBadgeIds(u.id); } catch (e) { if (e.status !== 403) log('warn', 'badge check failed', e); b.at = now; continue; } // 403 = inventory private
    const r = L.newBadges(b.seen, ids);
    b.seen = r.seen;
    b.at = now;
    if (r.fresh.length) { (b.log ??= []).push({ t: now, n: r.fresh.length }); b.log = b.log.filter((x) => x.t > now - 35 * DAY); }
    const fresh = [];
    for (const id of r.fresh.slice(0, 5)) { // shortcut: max 5 named per round, the rest only counted
      const info = await R.getBadge(id).catch(() => null);
      if (info) fresh.push({ t: now, ...info });
    }
    if (!fresh.length) continue;
    b.list.push(...fresh.reverse());
    if (b.list.length > 50) b.list.splice(0, b.list.length - 50);
    const first = fresh.at(-1); // newest
    addEvent({ kind: 'badge', userId: u.id, badge: first.name, gameName: first.gameName, n: r.fresh.length });
    if (state.settings.badges !== false && firstTime(`${u.id}:badge`)) {
      toast(T(`${u.displayName} hat ein Badge geholt`, `${u.displayName} earned a badge`), `„${first.name}“${first.gameName ? ` in ${first.gameName}` : ''}${r.fresh.length > 1 ? T(` (+${r.fresh.length - 1} weitere)`, ` (+${r.fresh.length - 1} more)`) : ''}`, u.id);
    }
  }
}

// once a day per person: friend and follower count; with login also who the new friends are
async function checkCounts() {
  state.social ??= {};
  const today = L.dayKey(Date.now());
  const due = Object.values(state.users).filter((u) => state.social[u.id]?.counts?.at(-1)?.d !== today && !u.gone && state.social[u.id]?.gone !== today).slice(0, COUNT_CHECKS_PER_ROUND);
  for (const u of due) {
    const so = (state.social[u.id] ??= { counts: [] });
    let c;
    try { c = await R.getSocialCounts(u.id); } catch (e) {
      // 400 = "target user is invalid": banned or deleted account, try again tomorrow
      if (e.status === 400) { so.gone = today; log('info', 'friend count: account banned or deleted, skipped today'); continue; }
      log('warn', 'friend count failed', e); return; // probably rate limited: next round
    }
    delete so.gone;
    const prevFriends = so.counts.at(-1)?.f;
    L.addCount(so.counts, Date.now(), c.friends, c.followers);
    if (!loggedIn() || c.friends === prevFriends && so.friends) continue;
    let ids;
    try { ids = await R.getFriendIds(u.id); } catch { continue; } // friend list hidden
    if (so.friends) {
      const { added } = L.friendDiff(so.friends, ids);
      if (added.length) {
        const names = (await R.getUsers(added.slice(0, 10)).catch(() => [])).map((x) => x.displayName || x.name);
        addEvent({ kind: 'friends', userId: u.id, names, n: added.length });
      }
    }
    so.friends = ids;
  }
}

// games the people made themselves: a new one or an update. Everyone about every 1.5 hours.
async function checkOwnGames() {
  state.ownGames ??= {};
  state.gameUpdateShown ??= {};
  const due = Object.values(state.users).filter((u) => !u.gone && u.id !== meId() && !(Date.now() - state.ownGames[u.id]?.at < 3600e3))
    .sort((a, b) => (state.ownGames[a.id]?.at || 0) - (state.ownGames[b.id]?.at || 0)).slice(0, 10);
  for (const u of due) {
    let r;
    try { r = await R.getOwnGames(u.id); } catch (e) { log('warn', 'own games check failed', e); return; } // probably rate limited: next round
    const { fresh, updated } = L.ownGameNews(state.ownGames[u.id] ??= {}, r, state.gameUpdateShown, Date.now());
    for (const g of [...fresh, ...updated]) {
      const isNew = fresh.includes(g);
      addEvent({ kind: 'ownGame', userId: u.id, gameName: g.name, isNew });
      if (state.settings.ownGames !== false) toast(isNew ? T(`🛠️ ${u.displayName} hat ein neues Spiel`, `🛠️ ${u.displayName} published a new game`) : T(`🛠️ ${u.displayName} hat ein eigenes Spiel aktualisiert`, `🛠️ ${u.displayName} updated their own game`), g.name, u.id);
    }
  }
  saveSoon();
}

/** Own friends list: who is gone (removed you, or account deleted/banned) and who is new. Every 15 min. */
async function checkMyFriends() {
  if (!state.authUser || !loggedIn()) return;
  const ids = await R.getFriendIds(state.authUser.id);
  const prev = state.myFriends;
  if (!ids.length && prev?.ids.length > 5) return; // an empty answer is far more likely a Roblox hiccup
  state.myFriends = { owner: state.authUser.id, ids };
  if (!prev || prev.owner !== state.authUser.id) return; // first run or other account: nothing to compare
  const { added, removed } = L.friendDiff(prev.ids, ids);
  if (!added.length && !removed.length) return;
  const users = await R.getUsers([...removed, ...added].slice(0, 100)).catch(() => []);
  const name = new Map(users.map((x) => [x.id, x.displayName || x.name]));
  const names = (l) => l.map((id) => name.get(id) || state.users[id]?.displayName || `#${id}`);
  addEvent({ kind: 'myFriends', removed: names(removed), added: names(added) });
  log('info', 'own friends list', '+' + added.length, '-' + removed.length);
  if (removed.length && state.settings.myFriends !== false) {
    const n = names(removed);
    toast(T(`💔 Nicht mehr in deiner Freundesliste`, `💔 No longer in your friends list`), n.slice(0, 5).join(', ') + (n.length > 5 ? T(` und ${n.length - 5} weitere`, ` and ${n.length - 5} more`) : ''), removed.length === 1 && state.users[removed[0]] ? removed[0] : null);
  }
  save();
  push();
}

/** Banned or deleted accounts: one batch request finds who is missing, a second one per person says why. */
async function checkGone(ids) {
  const active = await R.getActiveIds(ids);
  let changed = false;
  const told = (u, gone) => {
    addEvent({ kind: 'gone', userId: u.id, why: gone });
    log('info', 'account', gone || 'back again');
    toast(gone === 'deleted' ? T(`🚫 ${u.displayName}: Konto gelöscht`, `🚫 ${u.displayName}: account deleted`)
      : gone ? T(`🚫 ${u.displayName}: Konto gesperrt`, `🚫 ${u.displayName}: account banned`)
      : T(`${u.displayName}: Konto ist wieder da`, `${u.displayName}: account is back`), '@' + u.name, u.id);
    changed = true;
  };
  for (const u of Object.values(state.users)) {
    if (!u.gone || !active.has(u.id)) continue;
    delete u.gone;
    told(u, null);
  }
  for (const id of ids.filter((i) => !active.has(i) && !state.users[i]?.gone).slice(0, 10)) {
    const why = await R.getAccountProblem(id);
    const u = state.users[id]; // may have been removed meanwhile
    if (!why || !u) continue;
    u.gone = { why, t: Date.now() };
    told(u, why);
  }
  if (changed) { save(); push(); }
}

async function checkProfiles() {
  checkGameUpdates();
  checkMyFriends().catch((e) => log('warn', 'own friends check failed', e));
  checkWatch();
  checkBadges().then(checkCounts).then(checkOwnGames).catch((e) => log('warn', 'social check failed', e));
  const ids = Object.keys(state.users).map(Number);
  if (!ids.length) return;
  checkGone(ids).catch((e) => log('warn', 'account check failed', e));
  try {
    // three independent lookups: one being rate limited must not stop the others
    const [users, thumbs] = await Promise.all([
      R.getUsers(ids).catch((e) => { log('warn', 'name check failed', e); return []; }),
      R.getThumbs(ids).catch((e) => { log('warn', 'avatar images failed', e); return {}; }),
    ]);
    const pick = Array.from({ length: Math.min(AVATARS_PER_ROUND, ids.length) }, (_, i) => ids[(avatarCursor + i) % ids.length]);
    avatarCursor = (avatarCursor + pick.length) % ids.length;
    let offline = false; // the other checks already log the network failure
    const [avatars, bios] = await Promise.all([R.getAvatars(pick).catch(() => ({})), R.getBios(pick).catch((e) => { offline = !e?.status; return {}; })]);
    if (pick.length && !offline && !Object.keys(bios).length) log('warn', 'bio check got nothing for', pick.length, 'people'); // failures are skipped per person, so say it once
    const labels = { name: T('Benutzername', 'username'), displayName: T('Anzeigename', 'display name'), avatar: 'Avatar', bio: T('Beschreibung', 'bio') };
    const freshById = new Map(users.map((x) => [x.id, x]));
    for (const u of Object.values(state.users)) {
      const fresh = freshById.get(u.id);
      const diff = fresh ? L.diffProfile(u, { name: fresh.name, displayName: fresh.displayName }) : [];
      const sig = L.avatarSignature(avatars[u.id]);
      const newUrl = thumbs[u.id] || u.avatarUrl;
      const avatarChanged = sig && u.avatarSig && sig !== u.avatarSig;
      // some people change outfits every hour: changes within 6 h become one entry (one event, one picture)
      const prev = avatarChanged ? state.changes.findLast((c) => c.userId === u.id && c.field === 'avatar') : null;
      const merge = prev && Date.now() - prev.time < 6 * 3600e3;
      // remember the local gallery pictures for before/after: Roblox image links expire after ~30 days
      if (avatarChanged && !merge) diff.push({ field: 'avatar', from: u.avatarUrl, to: newUrl, fromFile: state.avatarHistory?.[u.id]?.at(-1)?.file || null });
      if (u.id in bios) {
        if (typeof u.bio === 'string' && bios[u.id] !== u.bio) diff.push({ field: 'bio', from: u.bio, to: bios[u.id] }); // first look only remembers
        u.bio = bios[u.id];
      }
      for (const d of diff) state.changes.push({ userId: u.id, time: Date.now(), ...d });
      if (avatarChanged) {
        const entry = merge ? prev : state.changes.at(-1);
        if (merge) { entry.to = newUrl; entry.time = Date.now(); entry.n = (entry.n || 1) + 1; }
        // Roblox renders the new picture with a delay; right away we would often save the old one again
        setTimeout(() => saveAvatarSnapshot(u.id, merge ? entry.toFile : null).then((ok) => { if (ok) entry.toFile = state.avatarHistory[u.id].at(-1).file; }), 90e3);
      } else if (sig && !state.avatarHistory?.[u.id]?.length) saveAvatarSnapshot(u.id); // first picture for the gallery
      if (diff.length) addEvent({ kind: 'profile', userId: u.id, fields: diff.map((d) => d.field) });
      if (diff.length && firstTime(`${u.id}:profile`)) {
        toast(T(`${u.displayName} hat das Profil geändert`, `${u.displayName} changed their profile`), T('', 'Changed ') + diff.map((d) => labels[d.field]).join(', ') + T(' geändert', ''), u.id);
      }
      if (fresh) Object.assign(u, { name: fresh.name, displayName: fresh.displayName });
      u.avatarUrl = newUrl; // image URL kept fresh for display, never compared
      if (sig) u.avatarSig = sig;
    }
    save();
    push();
  } catch (e) { log('warn', 'profile check failed', e); /* try again next round */ }
}

// ---------- Avatar history ----------
// Images are saved locally: Roblox deletes its avatar image URLs after about 30 days.
const MAX_AVATARS_PER_PERSON = 60;
const avatarDir = (id) => path.join(app.getPath('userData'), 'avatars', String(Number(id)));
const snapshotting = new Set();
// gallery pictures at 250 px instead of 420: about a third of the space, still sharp in the app
function shrinkPng(buf) {
  const img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty() || img.getSize().width <= 260) return buf;
  const out = img.resize({ width: 250, quality: 'best' }).toPNG();
  return out.length && out.length < buf.length ? out : buf;
}
function shrinkOldAvatars() { // once, for pictures saved before 1.26
  const root = path.join(app.getPath('userData'), 'avatars');
  let saved = 0;
  try {
    for (const d of fs.readdirSync(root)) for (const f of fs.readdirSync(path.join(root, d))) {
      const p = path.join(root, d, f), b = fs.readFileSync(p), s = shrinkPng(b);
      if (s !== b) { fs.writeFileSync(p, s); saved += b.length - s.length; }
    }
  } catch (e) { if (e.code !== 'ENOENT') { log('warn', 'shrinking avatars failed', e); return; } }
  state.avatarsShrunk = true;
  log('info', 'avatar pictures shrunk, saved', Math.round(saved / 1e6), 'MB');
  save();
}
const dirSize = (d) => { let n = 0, c = 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) { const x = dirSize(path.join(d, e.name)); n += x.n; c += x.c; } else { n += fs.statSync(path.join(d, e.name)).size; c++; } } } catch { /* missing */ } return { n, c }; };
ipcMain.handle('storage', () => {
  const ud = app.getPath('userData');
  let data = 0; try { data = fs.statSync(path.join(ud, 'data.json')).size; } catch { /* not saved yet */ }
  return { data, avatars: dirSize(path.join(ud, 'avatars')), backups: backupDir() ? dirSize(backupDir()) : { n: 0, c: 0 }, logs: dirSize(path.join(ud, 'logs')),
    sessions: state.sessions.length, compacted: state.sessions.filter((x) => x.c).length, events: state.events?.length || 0, since: state.sessions[0]?.start || null };
});
/** replace: file name of an in-between outfit picture to drop (merged quick changes). */
async function saveAvatarSnapshot(id, replace = null) {
  if (snapshotting.has(id)) return false;
  snapshotting.add(id);
  try {
    const url = (await R.getThumbs([id], 'avatar', '420x420'))[id];
    if (!url || new URL(url).hostname !== 'tr.rbxcdn.com') return false; // image not ready yet, or unexpected host
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok || !/^image\/png$/i.test(r.headers.get('content-type') || '')) return false;
    const raw = Buffer.from(await r.arrayBuffer());
    if (!raw.length || raw.length > 2e6) return false;
    const buf = shrinkPng(raw);
    const dir = avatarDir(id);
    fs.mkdirSync(dir, { recursive: true });
    const file = `${Date.now()}.png`;
    fs.writeFileSync(path.join(dir, file), buf);
    state.avatarHistory ??= {};
    const list = (state.avatarHistory[id] ??= []);
    if (replace && list.at(-1)?.file === replace && list.length > 1) fs.rmSync(path.join(dir, path.basename(list.pop().file)), { force: true });
    list.push({ t: Date.now(), file });
    while (list.length > MAX_AVATARS_PER_PERSON) fs.rmSync(path.join(dir, list.shift().file), { force: true });
    return true;
  } catch (e) {
    log('warn', 'avatar snapshot failed', e);
    return false;
  } finally { snapshotting.delete(id); }
}

function addEvent(e) {
  state.events ??= [];
  state.events.push({ t: Date.now(), ...e });
  if (state.events.length > 1000) state.events.splice(0, state.events.length - 1000); // enough that rare kinds survive the event filter
}

// "first time today" filter: with onceDaily on (default) each person's online/game/offline is reported once per day
function firstTime(key) {
  if (state.settings.onceDaily === false) return true;
  state.notified ??= {};
  return L.firstToday(state.notified, key, Date.now());
}

function notify(ev) {
  const u = state.users[ev.userId];
  const n = u.notify || {};
  const name = u.displayName || u.name;
  const gameKey = ev.gameName && `${u.id}:game:${ev.gameName}`;
  if (ev.comeback && state.settings.comeback !== false && n.online !== false) {
    firstTime(`${u.id}:online`);
    if (gameKey) firstTime(gameKey);
    toast(T(`👋 ${name} ist wieder da`, `👋 ${name} is back`), T(`Nach ${ev.comeback} Tagen wieder online`, `Online again after ${ev.comeback} days`) + (ev.type === 2 && ev.gameName ? T(` · spielt ${ev.gameName}`, ` · playing ${ev.gameName}`) : ''), u.id);
    return;
  }
  if (ev.newGame && state.settings.newGames !== false && n.game !== false) {
    if (ev.kind === 'online') firstTime(`${u.id}:online`);
    firstTime(gameKey);
    toast(T(`🆕 ${name} spielt zum ersten Mal`, `🆕 ${name} is playing for the first time`), ev.gameName, u.id);
    return;
  }
  if (ev.kind === 'online') {
    const newOnline = firstTime(`${u.id}:online`);
    const newGame = ev.type === 2 && gameKey ? firstTime(gameKey) : false;
    if (n.online !== false && newOnline)
      toast(T(`${name} ist online`, `${name} is online`), ev.type === 2 ? T(`Spielt ${ev.gameName}`, `Playing ${ev.gameName}`) : ev.type === 3 ? 'In Roblox Studio' : T('Auf Roblox', 'On Roblox'), u.id);
    else if (n.game !== false && newGame) toast(T(`${name} spielt jetzt`, `${name} is now playing`), ev.gameName, u.id);
  } else if (ev.kind === 'game') {
    if (firstTime(gameKey) && n.game !== false) toast(T(`${name} spielt jetzt`, `${name} is now playing`), ev.gameName, u.id);
  } else if (ev.kind === 'offline' && n.offline && firstTime(`${u.id}:offline`)) {
    toast(T(`${name} ist offline`, `${name} is offline`), '', u.id);
  }
}

function notifyTogether(g) {
  if (!firstTime('together:' + g.key)) return;
  const names = g.ids.map((id) => state.users[id].displayName);
  const and = T(' und ', ' and ');
  const who = names.length > 2 ? names.slice(0, -1).join(', ') + and + names.at(-1) : names.join(and);
  // server most of them are in (Roblox only tells us with the login); none known = no button
  const servers = {};
  for (const id of g.ids) { const l = state.users[id].live; if (l?.gameId) (servers[l.gameId] ??= { gameId: l.gameId, placeId: l.joinPlaceId || l.placeId || g.placeId, n: 0 }).n++; }
  const join = Object.values(servers).sort((a, b) => b.n - a.n)[0] || null;
  toast(T('Spielen zusammen', 'Playing together'), T(`${who} spielen gerade ${g.gameName}`, `${who} are playing ${g.gameName}`) + (g.sameServer ? T(' (gleicher Server)', ' (same server)') : ''), g.ids[0], join);
}

const fmtDur = (ms) => { const m = Math.round(ms / 60000), mi = T('Min.', 'min'); return m < 60 ? `${m} ${mi}` : `${Math.floor(m / 60)} ${T('Std.', 'h')}${m % 60 ? ` ${m % 60} ${mi}` : ''}`; };
const fmtDay = (t) => new Date(t).toLocaleDateString(LOC(), { day: '2-digit', month: '2-digit' });

// Sunday from 20:00 on: one recap per week (sent at the first poll after that time)
function maybeSendRecap() {
  if (!state.settings.webhook || state.settings.recap === false) return;
  const monday = L.recapDue(Date.now(), state.lastRecap);
  if (monday == null) return;
  state.lastRecap = Date.now();
  sendRecap(monday);
}

const plain = (t) => String(t).replace(/[*_~`|>]/g, ''); // keep Discord markdown from breaking the layout
async function sendRecap(monday = L.weekStart(Date.now())) {
  const to = Math.min(Date.now(), L.addDays(monday, 7));
  const rows = L.weeklyRecap(state.sessions, Object.values(state.users), monday, to).slice(0, 15);
  const lines = rows.map((r, i) => `${i < 3 ? ['🥇', '🥈', '🥉'][i] : '•'} **${plain(r.name)}**: ${fmtDur(r.online)} online, ${fmtDur(r.inGame)} ${T('im Spiel', 'in game')}${r.top ? ` · ${T('meistgespielt', 'most played')}: ${plain(r.top)}` : ''}`);
  return sendWebhook(`${T('Wochenrückblick', 'Weekly recap')} ${fmtDay(monday)}–${fmtDay(to - 1)}`, lines.length ? lines.join('\n') : T('Diese Woche war niemand online.', 'Nobody was online this week.'));
}

let hookQueue = Promise.resolve();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function sendWebhook(title, body, img) {
  const run = hookQueue.then(() => postWebhook(title, body, img, true));
  hookQueue = run.then(() => sleep(1100), () => sleep(1100));
  return run;
}

async function postWebhook(title, body, img, retry) {
  const url = state.settings.webhook;
  if (!url || !L.WEBHOOK_RE.test(url)) return false;
  try {
    const r = await fetch(url, {
      method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Roblox Tracker', allowed_mentions: { parse: [] }, embeds: [{ title, description: body ? body.slice(0, 4000) : undefined, color: 0x3987e5, thumbnail: img ? { url: img } : undefined, timestamp: new Date().toISOString() }] }),
    });
    if (r.status === 429 && retry) {
      const wait = Math.min(30, Number((await r.json().catch(() => ({}))).retry_after) || 2);
      await sleep(wait * 1000);
      return postWebhook(title, body, img, false);
    }
    if (r.status >= 500 && retry) { await sleep(5000); return postWebhook(title, body, img, false); } // Discord hiccup: one more try
    if (!r.ok) log('warn', 'Discord webhook answered', r.status);
    return r.ok;
  } catch (e) { log('warn', 'Discord webhook failed', e); return false; }
}

// userId: what a click opens, a person or a page name
function toast(title, body, userId, join = null, discord = true) {
  if (discord && state.settings.discordNotify !== false) sendWebhook(title, body, state.users[userId]?.avatarUrl);
  if (state.settings.winNotify === false || !Notification.isSupported()) return;
  const t = new Notification({ title, body, icon: icon(64), silent: false, ...(join && { actions: [{ type: 'button', text: T('Beitreten', 'Join') }] }) });
  t.on('click', () => { show(); win.webContents.send('select', userId); });
  if (join) t.on('action', () => { log('info', 'join from notification'); joinServer(join.placeId, join.gameId); });
  t.show();
}

// ---------- Window & tray ----------
const iconImg = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
const icon = (size) => iconImg.resize({ width: size, height: size, quality: 'best' });

function createWindow(hidden) {
  win = new BrowserWindow({
    width: 1180, height: 780, minWidth: 900, minHeight: 600, show: !hidden,
    backgroundColor: winBg(), icon: icon(64), title: 'Roblox Tracker', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}
function show() { win.show(); win.focus(); }

function createTray() {
  tray = new Tray(icon(16));
  tray.setToolTip('Roblox Tracker');
  trayMenu();
  tray.on('click', show);
}
// own last public server (Roblox only tells the server with the login): for "back to my last server"
function rememberMyServer() {
  const l = state.users[meId()]?.live;
  if (l?.type !== 2 || !l.gameId || !l.joinPlaceId) return;
  const changed = state.lastServer?.gameId !== l.gameId;
  state.servers = L.rememberServer(state.servers, { placeId: l.joinPlaceId, gameId: l.gameId, gameName: l.gameName, universeId: l.universeId, t: Date.now() });
  const s = state.lastServer = state.servers[0];
  if (!s.loc && (s.tries || 0) < 5) { // not in the log = joined on another device, stop looking
    const loc = serverLocation(s.gameId);
    if (loc && !loc.pending) s.loc = loc; else s.tries = (s.tries || 0) + 1;
  }
  L.noteServer(state.serverLog, { gameId: l.gameId, placeId: l.joinPlaceId, rootId: l.placeId, ...(s.loc && { loc: s.loc }) });
  if (changed && tray) trayMenu();
}

function trayMenu() {
  const ls = state.lastServer && Date.now() - state.lastServer.t < 6 * 3600e3 ? state.lastServer : null;
  const hm = (t) => new Date(t).toLocaleTimeString(state.settings.lang === 'en' ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit' });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: T('Öffnen', 'Open'), click: show },
    { label: 'Mini-Widget', click: openWidget },
    ...(ls ? [{ label: T(`↩ Zurück in ${ls.gameName} (zuletzt ${hm(ls.t)})`, `↩ Back to ${ls.gameName} (last ${hm(ls.t)})`).slice(0, 80), click: () => joinServer(ls.placeId, ls.gameId) }] : []),
    { type: 'separator' },
    { label: T('Windows-Benachrichtigungen', 'Windows notifications'), type: 'checkbox', checked: state.settings.winNotify !== false, click: (i) => { state.settings.winNotify = i.checked; save(); push(); } },
    { type: 'separator' },
    { label: T('Beenden', 'Quit'), click: () => { quitting = true; app.quit(); } },
  ]));
}

function applyAutostart() {
  if (!app.isPackaged) return; // never register the dev electron.exe
  app.setLoginItemSettings({
    openAtLogin: !!state.settings.autostart,
    path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
    args: ['--hidden'],
  });
}

const winBg = () => (state.settings.theme === 'light' || (state.settings.theme === 'system' && !nativeTheme.shouldUseDarkColors) ? '#f4f4f1'
  : ({ black: '#000000', midnight: '#0d1220', purple: '#130f1c' })[state.settings.theme] || '#121211');

function openWidget() {
  if (widget && !widget.isDestroyed()) { widget.show(); widget.focus(); return; }
  const b = state.settings.widgetBounds;
  widget = new BrowserWindow({
    width: b?.width || 300, height: b?.height || 420, x: b?.x, y: b?.y, minWidth: 150, minHeight: 90,
    alwaysOnTop: state.settings.widgetPin !== false, backgroundColor: winBg(), icon: icon(64),
    title: 'Roblox Tracker – Online', autoHideMenuBar: true, skipTaskbar: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  widget.loadFile(path.join(__dirname, 'widget.html'));
  widget.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  widget.webContents.on('will-navigate', (e) => e.preventDefault());
  widget.on('close', () => { state.settings.widgetBounds = widget.getBounds(); save(); });
}

// ---------- Updates from GitHub releases ----------
let update = null; // { version, url, sha256 } when a newer version is waiting
const GH_HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'roblox-tracker-app' };
const githubFile = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'github.com'; } catch { return false; } };

/** Looks at the latest release (on start, hourly, and on "Nach Updates suchen"). GitHub allows 60 such calls per hour. */
async function checkUpdate() {
  if (!UPDATE_REPO) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, { headers: GH_HEADERS, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`GitHub ${r.status}`);
    const rel = await r.json();
    const version = String(rel.tag_name || '').replace(/^v/, '');
    const exe = rel.assets?.find((a) => /\.exe$/i.test(a.name));
    const info = rel.assets?.find((a) => a.name === 'latest.json');
    if (L.isNewer(version, app.getVersion()) && exe && info && githubFile(exe.browser_download_url) && githubFile(info.browser_download_url)) {
      const meta = await (await fetch(info.browser_download_url, { signal: AbortSignal.timeout(15000) })).json();
      // only the "what's new" part of the release page in the app's language, not the app overview above it
      const notes = L.releaseNotes(String(rel.body || ''), state.settings.lang);
      update = /^[0-9a-f]{64}$/.test(meta.sha256) ? { version, url: exe.browser_download_url, sha256: meta.sha256, notes, size: exe.size } : null;
    } else update = null;
  } catch (e) { log('warn', 'update check failed', e); } // keep what we knew; try again next hour
  push();
  return update ? update.version : null;
}

/** At start: if this version is newer than last time (also after a manual install), show "Aktualisiert auf X" once. */
async function noticeIfUpdated() {
  const now = app.getVersion(), last = state.lastVersion;
  state.lastVersion = now;
  if (!last || !L.isNewer(now, last) || state.updatedNotice?.to === now) return save();
  state.updatedNotice = { from: last, to: now, notes: '' };
  save();
  if (!UPDATE_REPO) return;
  try {
    const r = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/tags/v${now}`, { headers: GH_HEADERS, signal: AbortSignal.timeout(15000) });
    if (r.ok) { state.updatedNotice.notes = String((await r.json()).body || '').replace(/\r/g, '').trim().slice(0, 1200); save(); push(); }
  } catch { /* notice without notes is fine */ }
}

async function installUpdate() {
  if (!update) return { error: T('Kein Update gefunden.', 'No update found.') };
  if (!app.isPackaged) return { error: T('Updates gehen nur in der installierten App, nicht im Entwicklungsmodus.', 'Updates only work in the installed app, not in development mode.') };
  let buf;
  try {
    const r = await fetch(update.url, { signal: AbortSignal.timeout(10 * 60 * 1000) }); // ~120 MB
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const total = Number(r.headers.get('content-length')) || update.size || 0;
    const parts = [];
    let got = 0, lastPct = -1;
    for await (const chunk of r.body) { // stream, so the button can show how far it is
      parts.push(chunk);
      got += chunk.length;
      const pct = total ? Math.floor((got / total) * 100) : -1;
      if (pct !== lastPct) { lastPct = pct; for (const w of [win, widget]) if (w && !w.isDestroyed()) w.webContents.send('update-progress', pct); }
    }
    buf = Buffer.concat(parts);
  } catch (e) { log('warn', 'update download failed', e); return { error: T('Download hat nicht geklappt. Internet prüfen und nochmal versuchen.', 'The download failed. Check your internet and try again.') }; }
  const hash = require('crypto').createHash('sha256').update(buf).digest('hex');
  if (hash !== update.sha256) { log('error', 'update file hash mismatch', update.version); return { error: T('Die Update-Datei ist beschädigt oder unvollständig. Bitte später nochmal versuchen.', 'The update file is damaged or incomplete. Please try again later.') }; }
  const file = path.join(app.getPath('temp'), `Roblox-Tracker-Setup-${update.version}.exe`);
  fs.writeFileSync(file, buf);
  state.updatedNotice = { from: app.getVersion(), to: update.version, notes: update.notes || '' };
  save();
  log('info', 'installing update', app.getVersion(), '->', update.version);
  // silent install, then the installer starts the new version again
  require('child_process').spawn(file, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  quitting = true;
  setTimeout(() => app.quit(), 300);
  return { ok: true };
}

const push = () => {
  for (const w of [win, widget]) if (w && !w.isDestroyed()) w.webContents.send('update');
};

// ---------- IPC for the UI ----------
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

ipcMain.handle('state', () => {
  const { cookieEnc, ...settings } = state.settings; // never hand the cookie to the window
  const seen = L.lastSeen(state.sessions);
  const now = Date.now(), recent = recentForPrediction(now); // trends only need the last 4 weeks
  const old = {};
  for (const c of state.changes) if (c.field === 'name' || c.field === 'displayName') (old[c.userId] ??= new Set()).add(c.from);
  const oldNames = (u) => [...(old[u.id] || [])].filter((n) => n && n !== u.name && n !== u.displayName);
  return { users: Object.values(state.users).map(({ openSession, ...u }) => ({ ...u, oldNames: oldNames(u), lastSeen: seen[u.id] || null, trend: L.activityTrend(recent, u.id, now, u.added) })), lastError: state.lastError, outage: state.outage || null, settings, authUser: state.authUser || null, lastServer: state.lastServer || null, recentServers: state.servers, version: app.getVersion(), update: update ? update.version : null, updateNotes: update?.notes || '', updated: state.updatedNotice?.to === app.getVersion() ? state.updatedNotice : null };
});

async function doLogin(raw) {
  let c = typeof raw === 'string' ? raw.trim().replace(/^\.ROBLOSECURITY=/, '') : '';
  // a real cookie is one long token; anything with spaces, ; or line breaks is a wrong paste (and would break the header)
  if (c.length < 100 || c.length > 4000 || /[\s;,]/.test(c)) return { error: T('Das sieht nicht wie der .ROBLOSECURITY-Wert aus. Bitte den kompletten Wert kopieren.', "That doesn't look like the .ROBLOSECURITY value. Please copy the whole value.") };
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return { error: T('Windows-Verschlüsselung ist nicht verfügbar, deshalb speichere ich den Login nicht.', "Windows encryption isn't available, so the login is not saved.") };
  R.setAuth(c, () => {});
  let me;
  try { me = await R.getAuthUser(); } catch (e) {
    log('warn', 'login check failed', e);
    R.setAuth(null);
    return { error: e.status === 401 ? T('Roblox kennt diesen Login nicht (abgelaufen oder falsch kopiert).', "Roblox doesn't accept this login (expired or copied wrong).") : T(`Roblox nicht erreichbar (${e.message})`, `Can't reach Roblox (${e.message})`) };
  }
  R.setAuth(c, loginExpired);
  state.settings.cookieEnc = (await safeStorage.encryptStringAsync(c)).toString('base64');
  state.authUser = { id: me.id, name: me.name, displayName: me.displayName };
  if (state.lastError?.includes('Login')) state.lastError = null;
  save();
  push();
  return { user: state.authUser };
}
ipcMain.handle('login', (_e, raw) => doLogin(raw));

// Login window: the real roblox.com login page; we only pick up the cookie Roblox sets afterwards.
const LOGIN_PARTITION = 'roblox-login'; // no "persist:" = kept in memory only, nothing left on disk
let loginWin = null;
const robloxPage = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && (u.hostname === 'roblox.com' || u.hostname.endsWith('.roblox.com')); } catch { return false; } };

ipcMain.handle('login-window', () => {
  if (loginWin) { loginWin.focus(); return { error: T('Das Login-Fenster ist schon offen.', 'The login window is already open.') }; }
  const ses = session.fromPartition(LOGIN_PARTITION);
  return new Promise((resolve) => {
    let done = false;
    loginWin = new BrowserWindow({
      width: 520, height: 760, parent: win, modal: false, backgroundColor: '#ffffff', autoHideMenuBar: true, icon: icon(64),
      title: 'Roblox-Login – www.roblox.com',
      webPreferences: { partition: LOGIN_PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    // plain Chrome user agent, some login pages refuse "Electron"
    loginWin.webContents.setUserAgent(loginWin.webContents.getUserAgent().replace(/\s(Electron|roblox-tracker|Roblox Tracker)\/\S+/g, ''));
    // only roblox.com in the main frame, so nobody can swap in a fake login page; captcha iframes are fine
    const guard = (e, url) => { if (!robloxPage(url)) { e.preventDefault(); shell.openExternal(url); } };
    loginWin.webContents.on('will-navigate', guard);
    loginWin.webContents.on('will-redirect', guard);
    loginWin.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
    loginWin.webContents.on('page-title-updated', (e) => {
      e.preventDefault();
      loginWin.setTitle('Roblox-Login – ' + new URL(loginWin.webContents.getURL()).hostname);
    });

    const finish = async (result) => {
      if (done) return;
      done = true;
      ses.cookies.removeListener('changed', onCookie);
      if (loginWin && !loginWin.isDestroyed()) loginWin.destroy();
      loginWin = null;
      await ses.clearStorageData().catch(() => {});
      resolve(result);
    };
    let captured = false; // Roblox may set the cookie several times in a row
    const onCookie = (_e, cookie, _cause, removed) => {
      if (captured) return;
      if (!removed && cookie.name === '.ROBLOSECURITY' && cookie.value && robloxPage('https://' + cookie.domain.replace(/^\./, ''))) {
        captured = true;
        doLogin(cookie.value).then(finish);
      }
    };
    ses.cookies.on('changed', onCookie);
    loginWin.on('closed', () => finish({ cancelled: true }));
    loginWin.loadURL('https://www.roblox.com/login');
  });
});

ipcMain.handle('logout', () => { logout(); save(); push(); });

ipcMain.handle('friends', async () => {
  if (!state.authUser) return { error: 'login' };
  try {
    const ids = await R.getFriendIds(state.authUser.id);
    const [users, thumbs] = await Promise.all([R.getUsers(ids), R.getThumbs(ids).catch(() => ({}))]);
    return { friends: users.map((u) => ({ id: u.id, name: u.name, displayName: u.displayName, avatarUrl: thumbs[u.id] || null, tracked: !!state.users[u.id] })).sort((a, b) => a.displayName.localeCompare(b.displayName)) };
  } catch (e) {
    log('warn', 'friends list failed', e);
    return { error: T(`Freundesliste konnte nicht geladen werden (${e.message}).`, `Couldn't load the friends list (${e.message}).`) };
  }
});

// unfriend: only people who really are friends right now, one by one with a pause (Roblox blocks bursts), progress to the window
let unfriending = false;
ipcMain.handle('unfriend', async (_e, ids) => {
  if (!state.authUser || !loggedIn()) return { error: T('Bitte zuerst anmelden.', 'Please log in first.') };
  if (unfriending) return { error: T('Läuft schon.', 'Already running.') };
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every((i) => Number.isInteger(i) && i > 0)) return { error: T('Ungültige Auswahl.', 'Invalid selection.') };
  unfriending = true;
  const done = [], failed = [];
  try {
    const friends = new Set(await R.getFriendIds(state.authUser.id));
    const todo = ids.filter((id) => friends.has(id));
    let errs = 0;
    for (const [i, id] of todo.entries()) {
      try {
        await R.unfriend(id).catch(async (e) => { if (e.status !== 429) throw e; await sleep(10000); return R.unfriend(id); });
        done.push(id); errs = 0;
      } catch (e) {
        failed.push(id); log('warn', 'unfriend failed', e);
        if (++errs >= 3) break; // something is wrong (login gone, Roblox down): stop instead of hammering
      }
      win?.webContents.send('unfriend-progress', i + 1, todo.length);
      if (i < todo.length - 1) await sleep(1200);
    }
    log('info', 'unfriended', done.length, 'failed', failed.length);
    if (state.myFriends) { state.myFriends.ids = state.myFriends.ids.filter((id) => !done.includes(id)); save(); } // removed here: no "💔" later
    return { done, failed, skipped: ids.length - todo.length, stopped: done.length + failed.length < todo.length };
  } catch (e) {
    log('warn', 'unfriend failed', e);
    return { error: T(`Roblox nicht erreichbar (${e.message})`, `Can't reach Roblox (${e.message})`), done, failed };
  } finally { unfriending = false; }
});

ipcMain.handle('add-ids', async (_e, ids) => {
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every((i) => Number.isInteger(i) && i > 0)) return { error: T('Ungültige Auswahl.', 'Invalid selection.') };
  let users;
  try { users = await R.getUsers(ids); } catch (e) { return { error: T(`Roblox nicht erreichbar (${e.message})`, `Can't reach Roblox (${e.message})`) }; }
  return addFound(users, []);
});

ipcMain.handle('add-user', async (_e, text) => {
  if (typeof text === 'string' && text.length > 3000) return { error: T('Das sind zu viele auf einmal. Bitte höchstens 100 Namen pro Mal.', 'Too many at once. Please add at most 100 names at a time.') };
  const list = typeof text === 'string' ? L.parseNames(text) : [];
  if (!list.length) return { error: T('Bitte mindestens einen Namen oder eine ID eingeben.', 'Please enter at least one name or ID.') };
  let res;
  try { res = await R.findUsers(list); } catch (e) { return { error: T(`Roblox nicht erreichbar (${e.message})`, `Can't reach Roblox (${e.message})`) }; }
  return addFound(res.found, res.missing);
});

async function addFound(found, missing) {
  const fresh = found.filter((u) => !state.users[u.id]);
  const thumbs = fresh.length ? await R.getThumbs(fresh.map((u) => u.id)).catch(() => ({})) : {};
  for (const u of fresh) {
    state.users[u.id] = { id: u.id, name: u.name, displayName: u.displayName, avatarUrl: thumbs[u.id] || null, notify: { online: true, offline: false, game: true }, live: { type: 0 }, openSession: null, added: Date.now() };
  }
  save();
  if (fresh.length) await poll();
  return { added: fresh.map((u) => u.displayName), already: found.filter((u) => !fresh.includes(u)).map((u) => u.displayName), missing, id: found[0]?.id };
}

ipcMain.handle('set-fav', (_e, id, fav) => {
  if (!state.users[id]) return;
  state.users[id].fav = !!fav;
  save();
  push();
});

const gameInfoCache = new Map(); // universeId -> { d, t }: the page re-renders every minute, Roblox needs asking only every 10
ipcMain.handle('game-page', async (_e, universeId) => {
  const uid = Number(universeId);
  if (!Number.isInteger(uid) || uid <= 0) return null;
  const now = Date.now();
  let info = gameInfoCache.get(uid);
  if (!(info?.t > now - 10 * 60e3)) { info = { d: await R.getGameInfo(uid).catch(() => info?.d || null), t: now }; gameInfoCache.set(uid, info); }
  const st = L.gameStats(state.sessions, uid, now - 30 * DAY, now);
  const pub = (id) => ({ id, name: state.users[id].displayName, avatarUrl: state.users[id].avatarUrl });
  const pl = state.players?.[uid] || [];
  return {
    universeId: uid, name: info.d?.name || state.gameNames[uid] || `#${uid}`, icon: info.d?.icon || null, placeId: info.d?.placeId || null,
    playing: info.d?.playing ?? null, visits: info.d?.visits ?? null, updatedAt: state.gameUpdated?.[uid] || null,
    live: Object.values(state.users).filter((u) => u.live?.type === 2 && u.live.universeId === uid).map((u) => ({ ...pub(u.id), since: u.live.since })),
    people: st.people.filter((p) => state.users[p.id]).map((p) => ({ ...pub(p.id), ms: p.ms, last: p.last })),
    hours: st.hours, pcount: pl.length >= 2 ? pl : null, busy: L.busyHours(pl),
  };
});
ipcMain.handle('game-info', (_e, universeId) => (Number.isInteger(universeId) ? R.getGameInfo(universeId).catch(() => null) : null));

ipcMain.handle('test-webhook', () => sendWebhook(T('Test von Roblox Tracker', 'Test from Roblox Tracker'), T('Wenn du das siehst, kommen Meldungen auch aufs Handy. 🎉', 'If you see this, alerts reach your phone too. 🎉')));

ipcMain.handle('remove-user', (_e, id) => {
  const u = state.users[id];
  if (!u) return;
  if (u.openSession != null) state.sessions[u.openSession].end = Date.now();
  delete state.users[id]; // history stays, re-adding the person brings it back
  save();
  push();
});

ipcMain.handle('set-notify', (_e, id, n) => {
  if (!state.users[id]) return;
  state.users[id].notify = { online: !!n.online, offline: !!n.offline, game: !!n.game };
  save();
});

ipcMain.handle('set-settings', (_e, s) => {
  if ('webhook' in s) {
    const w = String(s.webhook || '').trim();
    if (w && !L.WEBHOOK_RE.test(w)) return { error: T('Das ist kein gültiger Discord-Webhook-Link.', 'This is not a valid Discord webhook link.') };
    state.settings.webhook = w;
  }
  if ('lang' in s) { state.settings.lang = s.lang === 'en' ? 'en' : 'de'; if (tray) trayMenu(); }
  if (['dark', 'black', 'midnight', 'purple', 'light', 'system'].includes(s.theme)) state.settings.theme = s.theme;
  if (['blue', 'purple', 'pink', 'teal', 'red', 'custom'].includes(s.accent)) state.settings.accent = s.accent;
  if (/^#[0-9a-f]{6}$/i.test(s.accentColor || '')) state.settings.accentColor = s.accentColor.toLowerCase();
  if ('theme' in s || 'accent' in s || 'accentColor' in s) push(); // the widget follows
  if ('together' in s) state.settings.together = !!s.together;
  if ('recap' in s) state.settings.recap = !!s.recap;
  for (const k of ['winNotify', 'discordNotify', 'onceDaily', 'gameUpdates', 'itemAlerts', 'badges', 'newGames', 'comeback', 'myFriends', 'lagAlert', 'ownGames']) if (k in s) state.settings[k] = !!s[k];
  if ('winNotify' in s && tray) trayMenu();
  if ('autostart' in s) state.settings.autostart = !!s.autostart;
  applyAutostart();
  save();
  return { ok: true };
});

const gameIcons = new Map(); // universeId -> {url, t}; icons rarely change
async function withIcons(list) {
  const now = Date.now();
  const need = [...new Set(list.map((g) => g.universeId).filter((id) => id && !(gameIcons.get(id)?.t > now - DAY)))];
  if (need.length) {
    const icons = await R.getGameIcons(need).catch(() => ({}));
    for (const id of need) if (icons[id]) gameIcons.set(id, { url: icons[id], t: now });
  }
  return list.map((g) => ({ ...g, icon: gameIcons.get(g.universeId)?.url || null }));
}

const meId = () => state.authUser?.id || state.settings.meId || null;

/** Only the last 29 days of detailed sessions: everything the online prediction needs, much smaller than a year. */
const recentForPrediction = (now) => { const from = L.addDays(startOfDay(now), -29); return state.sessions.filter((x) => !x.c && x.end > from); };

/** Together time with names, for "Mit wem spiele ich am meisten?" (archive only for "all time"). */
async function togetherList(me, from, to, includeArchive) {
  let list = L.togetherTime(state.sessions, me, from, to);
  if (includeArchive) list = L.mergeTogether(list, state.archive.together[me]);
  list = list.filter((t) => state.users[t.id]).slice(0, 15);
  const tops = await withIcons(list.map((t) => t.games[0]));
  return list.map((t, i) => ({ id: t.id, ms: t.ms, name: state.users[t.id].displayName, avatarUrl: state.users[t.id].avatarUrl, top: tops[i] }));
}

// Daily: sessions older than 60 days become day blocks; longest stretches and together time are archived first.
const COMPACT_AFTER_DAYS = 60;
function compact() {
  const cutoff = L.addDays(startOfDay(Date.now()), -COMPACT_AFTER_DAYS);
  const r = L.compactSessions(state.sessions, cutoff);
  if (!r.old.length) return 0;
  for (const [id, b] of Object.entries(L.longestStretches(r.old))) {
    if (!state.archive.longest[id] || b.ms > state.archive.longest[id].ms) state.archive.longest[id] = b;
  }
  const me = meId();
  if (me) L.addTogether((state.archive.together[me] ??= {}), L.togetherTime(r.old, me, 0, Infinity));
  // open sessions are recent and survive; their array index changes, so point at them again
  const open = Object.values(state.users).filter((u) => u.openSession != null).map((u) => [u, state.sessions[u.openSession]]);
  state.sessions = r.sessions;
  const idx = new Map(state.sessions.map((x, i) => [x, i]));
  for (const [u, sess] of open) u.openSession = idx.has(sess) ? idx.get(sess) : null;
  save();
  log('info', 'compacted', r.old.length, 'old sessions into', r.sessions.filter((x) => x.c).length, 'day blocks');
  return r.old.length;
}

ipcMain.handle('stats', async (_e, id, days) => {
  id = Number(id);
  const now = Date.now(), today = startOfDay(now);
  const from = Number(days) === 0 ? 0 : L.addDays(today, -(days - 1)); // 0 = everything since tracking started
  const me = meId();
  const tog = me && me !== id ? (await togetherList(me, from, now, Number(days) === 0)).find((t) => t.id === id) || { ms: 0 } : null;
  const u = state.users[id];
  return {
    together: tog,
    predict: u && !u.live?.type ? L.predictOnline(recentForPrediction(now), id, now, u.added) : null,
    totals: L.totals(state.sessions, id, from, now),
    games: await withIcons(L.timeByGame(state.sessions, id, from, now)),
    timeline: Array.from({ length: 7 }, (_, i) => { const d = L.addDays(today, -i); return { day: d, segments: L.daySegments(state.sessions, id, d) }; }),
    hours: L.hourProfile(state.sessions, [id], L.addDays(today, -13), now),
    trackedSince: state.users[id]?.added || null,
    records: L.records(state.sessions, id, now, state.archive.longest[id]),
    heatmap: L.weekHeatmap(state.sessions, id, L.addDays(today, -27), now),
    calendar: { days: L.dayTotals(state.sessions, id, L.addDays(L.weekStart(today), -52 * 7), now), since: Math.min(state.users[id]?.added || now, ...state.sessions.filter((x) => x.userId === id).slice(0, 1).map((x) => x.start)) },
    counts: state.social?.[id]?.counts || [],
    badges: await withBadgeIcons((state.badges?.[id]?.list || []).slice(-12).reverse()),
    badgesNeedLogin: !loggedIn(),
  };
});

async function withBadgeIcons(list) {
  const icons = list.length ? await R.getBadgeIcons(list.map((b) => b.id)).catch(() => ({})) : {};
  return list.map((b) => ({ ...b, icon: icons[b.id] || null }));
}

// CSV for Excel: every session of one person (id) or of everyone (no id)
ipcMain.handle('export-csv', async (_e, id) => {
  id = id == null ? null : Number(id);
  const who = id ? state.users[id] : null;
  if (id && !who) return false;
  const name = (who ? who.name : T('alle', 'all')).replace(/[^\w-]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: T('Zeiten exportieren', 'Export times'),
    defaultPath: path.join(app.getPath('documents'), `Roblox-Tracker-${name}-${L.dayKey(Date.now())}.csv`),
    filters: [{ name: 'CSV (Excel)', extensions: ['csv'] }],
  });
  if (r.canceled || !r.filePath) return false;
  const dt = (t) => new Date(t).toLocaleString(LOC());
  const rows = [T(['Anzeigename', 'Benutzername', 'Status', 'Spiel', 'Start', 'Ende', 'Dauer (Min.)'], ['Display name', 'Username', 'Status', 'Game', 'Start', 'End', 'Duration (min)'])];
  const types = T(['Offline', 'Online', 'Im Spiel', 'Roblox Studio'], ['Offline', 'Online', 'In game', 'Roblox Studio']);
  for (const x of state.sessions) {
    const u = state.users[x.userId];
    if (!u || (id && x.userId !== id)) continue;
    rows.push([u.displayName, u.name, (x.c ? T('Tagessumme ', 'Daily total ') : '') + types[x.type], x.gameName || '', dt(x.start), dt(x.end), Math.round((x.end - x.start) / 60000)]);
  }
  fs.writeFileSync(r.filePath, L.toCsv(rows));
  shell.showItemInFolder(r.filePath);
  return rows.length - 1;
});

ipcMain.handle('best-time', () => {
  const now = Date.now(), from = L.addDays(startOfDay(now), -13);
  const ids = Object.keys(state.users).map(Number);
  const recent = state.sessions.filter((s) => s.end > from); // 14 days instead of the whole year, once
  const all = ids.map((id) => ({ id, name: state.users[id].displayName, avatarUrl: state.users[id].avatarUrl, hours: L.hourProfile(recent, [id], from, now) }));
  const sum = (p) => p.hours.reduce((a, v) => a + v, 0);
  // only people who were online in these 14 days; most active first
  const people = all.filter((p) => sum(p) > 0).sort((a, b) => sum(b) - sum(a));
  return { all: L.hourProfile(recent, ids, from, now), people, hidden: all.length - people.length };
});

ipcMain.handle('set-tray', (_e, dataUrl, tip) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,') || dataUrl.length > 200000) return;
  tray?.setImage(nativeImage.createFromDataURL(dataUrl));
  tray?.setToolTip(String(tip || 'Roblox Tracker').slice(0, 127));
});
ipcMain.handle('open-widget', () => openWidget());
ipcMain.handle('check-update', () => checkUpdate());
ipcMain.handle('log-error', (_e, msg) => log('error', 'window', String(msg).slice(0, 2000)));
// outcome of the search for a server without friends (no server ids): did it find one, after how many tries
ipcMain.handle('log-hop', (_e, r) => {
  const n = (k) => Math.max(0, Math.min(999, Math.floor(Number(r?.[k]) || 0)));
  const where = r?.found ? ` found ${String(r.found.city || '?').replace(/[\r\n]/g, ' ').slice(0, 40)} (${String(r.found.cc || '?').slice(0, 2)})` : r?.stopped ? ' cancelled' : r?.error ? ' list failed' : ' nothing in that region';
  const region = ['EU', 'US', 'AS', 'ANY'].includes(r?.region) ? r.region : '?';
  log('info', `server search (${region}): ${n('tries')} tries, ${n('noJoin')} without join, ${n('candidates')} candidates,${where}`);
});
ipcMain.handle('copy-log', async () => {
  const text = `Roblox Tracker ${app.getVersion()} · Windows ${require('os').release()} · ${Object.keys(state.users).length} people · login: ${state.authUser ? 'yes' : 'no'} · ${state.settings.lang}\n${tail(200) || '(Protokoll ist leer)'}`;
  await clipboard.writeText(text); // may be async in newer Electron
  return text.split('\n').length - 1;
});
ipcMain.handle('open-logs', () => { const d = logDir(); if (d) shell.openPath(d); });
ipcMain.handle('backups', () => ({ list: listBackups(), dir: backupDir() }));
ipcMain.handle('backup-now', () => dailyBackup(true));
ipcMain.handle('restore-backup', (_e, name) => restoreBackup(name));
ipcMain.handle('open-backups', () => { const d = backupDir(); if (d) shell.openPath(d); });
ipcMain.handle('game-icons', async (_e, ids) => {
  if (!Array.isArray(ids)) return {};
  const list = await withIcons(ids.filter((i) => Number.isInteger(i) && i > 0).slice(0, 100).map((universeId) => ({ universeId })));
  return Object.fromEntries(list.map((g) => [g.universeId, g.icon]));
});
// ---------- Mutual friends (needs login) ----------
let myFriends = { t: 0, ids: null }; // own friend list, cached 10 min
ipcMain.handle('mutual', async (_e, id) => {
  id = Number(id);
  if (!state.authUser) return { error: 'login' };
  if (id === state.authUser.id) return { self: true };
  try {
    if (!myFriends.ids || Date.now() - myFriends.t > 10 * 60 * 1000) myFriends = { t: Date.now(), ids: await R.getFriendIds(state.authUser.id) };
    let theirs;
    try { theirs = await R.getFriendIds(id); } catch (e) {
      if (e.status === 403 || e.status === 401) return { error: 'private' };
      throw e;
    }
    const mine = new Set(myFriends.ids);
    const ids = theirs.filter((x) => mine.has(x));
    if (!ids.length) return { total: 0, list: [] };
    const shown = ids.slice(0, 100);
    const [users, thumbs] = await Promise.all([R.getUsers(shown), R.getThumbs(shown).catch(() => ({}))]);
    const list = users.map((u) => ({ id: u.id, name: u.displayName, user: u.name, avatarUrl: thumbs[u.id] || null, tracked: !!state.users[u.id] }))
      .sort((a, b) => b.tracked - a.tracked || a.name.localeCompare(b.name));
    const more = ids.length > shown.length;
    return { total: more ? ids.length : list.length, more, list }; // deleted accounts drop out of the list and the count
  } catch (e) {
    log('warn', 'mutual friends failed', e);
    return { error: e.status === 429 ? 'busy' : 'failed' };
  }
});

// ---------- Markt (limiteds, prices, watchlist) ----------
// Daily RAP snapshots of all limiteds live in their own file, so data.json stays small.
const marketFile = () => path.join(app.getPath('userData'), 'market.json');
let market = { snaps: {} };
function loadMarket() {
  try { market = JSON.parse(fs.readFileSync(marketFile(), 'utf8')); } catch { market = {}; }
  market.snaps ??= {};
}
function saveMarket() {
  try { fs.writeFileSync(marketFile() + '.tmp', JSON.stringify(market)); fs.renameSync(marketFile() + '.tmp', marketFile()); }
  catch (e) { log('warn', 'market save failed', e); }
}

let roli = { t: 0, items: null }; // Rolimons, at most every 10 minutes
async function rolimons() {
  if (roli.items && Date.now() - roli.t < 10 * 60 * 1000) return roli.items;
  try {
    roli = { t: Date.now(), items: L.parseRolimons(await R.getRolimons()) };
    const key = L.dayKey(Date.now());
    if (!market.snaps[key]) { // one snapshot per day, the last 15 days are kept
      market.snaps[key] = Object.fromEntries(Object.values(roli.items).map((i) => [i.id, i.rap]));
      for (const k of Object.keys(market.snaps).sort().slice(0, -15)) delete market.snaps[k];
      saveMarket();
    }
  } catch (e) {
    log('warn', 'Rolimons failed', e);
    if (!roli.items) throw e;
  }
  return roli.items;
}

/** Current price per asset: cheapest resale offer, otherwise the shop price while it is still for sale. */
async function currentPrices(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 100) {
    if (i) await sleep(1500); // Roblox answers 429 to ~10 quick requests in a row
    let list;
    try { list = await R.getCatalogDetails(ids.slice(i, i + 100)); } catch (e) { if (!i) throw e; log('warn', 'prices partly missing', e); break; }
    for (const d of list) out[d.id] = d.lowestPrice || d.lowestResalePrice || (d.unitsAvailableForConsumption !== 0 && d.price > 0 ? d.price : 0);
  }
  return out;
}

async function thumbsFor(ids) { return ids.length ? R.getAssetThumbs([...new Set(ids)]).catch(() => ({})) : {}; }
const watched = () => new Set((state.watch || []).map((w) => w.assetId));

ipcMain.handle('market-mine', async () => {
  const me = meId();
  if (!me) return { error: 'no-me' };
  let inv, items = {};
  try { inv = await R.getCollectibles(me); } catch (e) { log('warn', 'market inventory failed', e); return { error: 'failed' }; }
  if (inv.private) return { error: 'private' };
  try { items = await rolimons(); } catch { /* still show the inventory without Rolimons signals */ }
  const now = Date.now(), w = watched();
  const list = inv.items.map((i) => {
    const r = items[i.assetId];
    return { assetId: i.assetId, name: i.name, img: i.img, kind: i.kind, serial: i.serial, value: r?.value || i.value, rap: r?.rap ?? i.value,
      signals: r ? { demand: r.demand, trend: r.trend, projected: r.projected, hyped: r.hyped, rare: r.rare } : null,
      change: r ? L.priceChange(market.snaps, r.id, r.rap, now) : null, watched: w.has(i.assetId) };
  }).sort((a, b) => b.value - a.value);
  return { items: list, total: list.reduce((a, i) => a + i.value, 0), complete: inv.ugcChecked, roli: !!roli.items, days: Object.keys(market.snaps).length };
});

let dealCache = { t: 0, lowest: {} };
const DEAL_ITEMS = 1000;
ipcMain.handle('market-deals', async () => {
  let items;
  try { items = await rolimons(); } catch { return { error: T('Rolimons ist gerade nicht erreichbar. Später nochmal versuchen.', "Can't reach Rolimons right now. Try again later.") }; }
  const now = Date.now(), w = watched();
  const drops = L.findDrops(items, market.snaps, now).slice(0, 30);
  if (now - dealCache.t > 15 * 60 * 1000) { // cheapest offers of the 1000 most valuable limiteds, every 15 min (~15 s)
    const top = Object.values(items).filter((i) => i.value > 0).sort((a, b) => b.value - a.value).slice(0, DEAL_ITEMS).map((i) => i.id);
    try { dealCache = { t: now, lowest: await currentPrices(top) }; } catch (e) { log('warn', 'deal prices failed', e); }
  }
  const deals = L.findDeals(items, dealCache.lowest).slice(0, 30);
  const thumbs = await thumbsFor([...drops, ...deals].map((i) => i.id));
  const pack = (i) => ({ ...i, assetId: i.id, img: thumbs[i.id] || null, watched: w.has(i.id) });
  return { drops: drops.map(pack), deals: deals.map(pack), days: Object.keys(market.snaps).length, dealsTime: dealCache.t || null, dealItems: DEAL_ITEMS };
});

let newCache = { t: 0, list: null };
ipcMain.handle('market-new', async () => {
  if (!newCache.list || Date.now() - newCache.t > 10 * 60 * 1000) {
    try {
      // right after the deal check Roblox often answers 429 for a few seconds: try again twice
      const retry = async (fn) => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (e.status !== 429 || i >= 2) throw e; await sleep(8000); } } };
      const ids = await retry(() => R.searchNewCollectibles());
      const details = (await retry(() => R.getCatalogDetails(ids))).filter((d) => d.totalQuantity >= 10); // no one-off items
      const thumbs = await thumbsFor(details.map((d) => d.id));
      details.sort((a, b) => Date.parse(b.itemCreatedUtc || 0) - Date.parse(a.itemCreatedUtc || 0));
      newCache = { t: Date.now(), list: details.map((d) => ({ assetId: d.id, name: d.name, creator: d.creatorName, price: d.price || 0, left: d.unitsAvailableForConsumption ?? null, total: d.totalQuantity || null, created: d.itemCreatedUtc, resale: d.lowestResalePrice || 0, img: thumbs[d.id] || null })) };
    } catch (e) { log('warn', 'new items failed', e); if (!newCache.list) return { error: T('Der Katalog ist gerade nicht erreichbar.', "Can't reach the catalog right now.") }; }
  }
  const w = watched();
  return { items: newCache.list.map((i) => ({ ...i, watched: w.has(i.assetId) })), time: newCache.t };
});

ipcMain.handle('market-item', async (_e, id) => {
  id = Number(id);
  if (!Number.isInteger(id) || id <= 0) return { error: T('Ungültiges Item.', 'Invalid item.') };
  let items = {};
  try { items = await rolimons(); } catch { /* without Rolimons: no signals */ }
  const r = items[id] || null;
  const [details, thumbs, resale] = await Promise.all([
    R.getCatalogDetails([id]).then((d) => d[0] || null).catch(() => null),
    thumbsFor([id]),
    r ? R.getResaleData(id).catch(() => null) : Promise.resolve(null), // only classic limiteds have a sales history
  ]);
  const ours = Object.entries(market.snaps).sort().map(([day, m]) => (m[id] > 0 ? { t: Date.parse(day + 'T12:00:00'), v: m[id] } : null)).filter(Boolean);
  const pts = (list) => (list || []).map((p) => ({ t: Date.parse(p.date), v: p.value })).filter((p) => p.v > 0).sort((a, b) => a.t - b.t);
  return {
    assetId: id, name: r?.name || details?.name || 'Item', acronym: r?.acronym || '', img: thumbs[id] || null,
    value: r?.value || 0, rap: r?.rap || 0, signals: r ? { demand: r.demand, trend: r.trend, projected: r.projected, hyped: r.hyped, rare: r.rare } : null,
    lowest: details ? details.lowestPrice || details.lowestResalePrice || 0 : 0, classic: !!r,
    ugc: details?.itemRestrictions?.includes('Collectible') || false,
    left: details?.unitsAvailableForConsumption ?? null, total: details?.totalQuantity ?? null,
    ours, history: resale ? { prices: pts(resale.priceDataPoints), volumes: pts(resale.volumeDataPoints), sales: resale.sales } : null,
    watched: watched().has(id), change: r ? L.priceChange(market.snaps, id, r.rap, Date.now()) : null,
  };
});

// watchlist: { assetId, name, target }
ipcMain.handle('watch-list', async () => {
  const list = state.watch || [];
  if (!list.length) return { items: [] };
  let prices = {};
  try { prices = await currentPrices(list.map((w) => w.assetId)); } catch (e) { log('warn', 'watch prices failed', e); }
  const thumbs = await thumbsFor(list.map((w) => w.assetId));
  return { items: list.map((w) => ({ ...w, price: prices[w.assetId] || 0, img: thumbs[w.assetId] || null })) };
});
ipcMain.handle('watch-add', (_e, item) => {
  const id = Number(item?.assetId), target = Math.max(0, Math.round(Number(item?.target) || 0));
  if (!Number.isInteger(id) || id <= 0) return;
  state.watch ??= [];
  if (!state.watch.some((w) => w.assetId === id)) state.watch.push({ assetId: id, name: String(item.name || 'Item').slice(0, 100), target, added: Date.now() });
  save();
});
ipcMain.handle('watch-remove', (_e, id) => { state.watch = (state.watch || []).filter((w) => w.assetId !== Number(id)); save(); });
ipcMain.handle('watch-target', (_e, id, target) => {
  const w = (state.watch || []).find((x) => x.assetId === Number(id));
  if (w) { w.target = Math.max(0, Math.round(Number(target) || 0)); save(); }
});

/** Hourly: news about your own classic limiteds (value change, projected, RAP drop). */
async function checkMyItems() {
  const me = meId();
  if (!me) return;
  let ids, items;
  try { [ids, items] = await Promise.all([R.getClassicCollectibleIds(me), rolimons()]); } catch (e) { log('warn', 'own item check failed', e); return; }
  const { alerts, next } = L.ownItemAlerts(state.myItems || {}, items, ids);
  state.myItems = next;
  const rsTxt = (n) => `${Math.round(n).toLocaleString(LOC())} R$`;
  for (const a of alerts) {
    const text = a.kind === 'value' ? T(`Rolimons hat den Wert geändert: ${rsTxt(a.from)} → ${rsTxt(a.to)}`, `Rolimons changed the value: ${rsTxt(a.from)} → ${rsTxt(a.to)}`) + ` (${a.to > a.from ? '+' : ''}${Math.round(((a.to - a.from) / a.from) * 100)} %)`
      : a.kind === 'projected' ? T('ist jetzt als „projected“ markiert: der Preis ist wohl künstlich hochgetrieben', 'is now marked "projected": the price is probably pushed up artificially')
      : T(`RAP ist um ${Math.round((1 - a.to / a.from) * 100)} % gefallen: ${rsTxt(a.from)} → ${rsTxt(a.to)}`, `RAP dropped ${Math.round((1 - a.to / a.from) * 100)} %: ${rsTxt(a.from)} → ${rsTxt(a.to)}`);
    addEvent({ kind: 'item', gameName: a.name, text });
    if (state.settings.itemAlerts !== false && firstTime(`item:${a.id}:${a.kind}`)) toast(T(`Dein Limited: ${a.name}`, `Your limited: ${a.name}`), text, null);
  }
  save();
}

/** Every 15 min: tell when something on the watchlist is at or below the wish price (once a day per item). */
async function checkWatch() {
  const list = state.watch || [];
  if (!list.length) return;
  let prices;
  try { prices = await currentPrices(list.map((w) => w.assetId)); } catch (e) { log('warn', 'watch check failed', e); return; }
  for (const a of L.watchAlerts(list, prices)) {
    if (!firstTime('watch:' + a.assetId)) continue;
    addEvent({ kind: 'deal', gameName: a.name, price: a.price, target: a.target });
    toast(T(`${a.name} für ${a.price.toLocaleString('de-DE')} R$`, `${a.name} for ${a.price.toLocaleString('en-GB')} R$`), T(`Dein Wunschpreis: ${a.target.toLocaleString('de-DE')} R$. Auf Roblox ansehen?`, `Your target price: ${a.target.toLocaleString('en-GB')} R$. View on Roblox?`), null);
  }
}

// ---------- Freundeskreis (who plays with whom) ----------
ipcMain.handle('graph', (_e, days, k) => {
  const now = Date.now(), from = now - (Number(days) || 30) * DAY;
  const edges = L.pairTogether(state.sessions.filter((x) => x.end > from), from, now)
    .filter((p) => state.users[p.a] && state.users[p.b] && p.ms >= 15 * 60 * 1000)
    .slice(0, 400);
  const total = {};
  for (const e of edges) { total[e.a] = (total[e.a] || 0) + e.ms; total[e.b] = (total[e.b] || 0) + e.ms; }
  const nodes = Object.keys(total).map(Number).map((id) => ({ id, name: state.users[id].displayName, avatarUrl: state.users[id].avatarUrl, total: total[id], fav: !!state.users[id].fav }));
  const strong = new Set(L.strongEdges(edges, Number(k) || 3));
  for (const e of edges) e.strong = strong.has(e);
  const groups = L.findGroups(nodes.map((n) => n.id), [...strong]);
  const alone = Object.values(state.users).filter((u) => !total[u.id]).map((u) => ({ id: u.id, name: u.displayName, avatarUrl: u.avatarUrl }));
  return { nodes, edges, groups, alone };
});

// ---------- Home ----------
const EVENT_KINDS = { online: ['online', 'offline', 'game', 'together'], badge: ['badge'], update: ['update', 'ownGame'], friends: ['friends', 'profile', 'myFriends', 'gone'], market: ['deal', 'item'] };
ipcMain.handle('home', async (_e, filter) => {
  const now = Date.now(), today = startOfDay(now);
  const users = Object.values(state.users);
  const pub = (u) => ({ id: u.id, name: u.displayName, avatarUrl: u.avatarUrl, fav: !!u.fav });
  const online = users.filter((u) => u.live?.type)
    .map((u) => ({ ...pub(u), type: u.live.type, gameName: u.live.gameName, universeId: u.live.universeId, placeId: u.live.placeId, since: u.live.since }))
    .sort((a, b) => (b.type === 2) - (a.type === 2) || (b.fav - a.fav) || a.since - b.since);
  const games = {};
  for (const o of online) if (o.type === 2) (games[o.universeId || o.gameName] ??= { game: o.gameName, universeId: o.universeId, placeId: o.placeId, people: [] }).people.push(o);
  const liveGames = Object.values(games).sort((a, b) => b.people.length - a.people.length).slice(0, 6);
  const me = meId();
  const mine = me && state.users[me] ? {
    name: state.users[me].displayName,
    live: state.users[me].live?.type || 0,
    today: L.totals(state.sessions, me, today, now),
    top: L.timeByGame(state.sessions, me, today, now)[0] || null,
    records: L.records(state.sessions, me, now, state.archive.longest[me]),
  } : null;
  const events = (state.events || []).filter((e) => !EVENT_KINDS[filter] || EVENT_KINDS[filter].includes(e.kind)).slice(-25).reverse()
    .map((e) => ({ ...e, name: state.users[e.userId]?.displayName, avatarUrl: state.users[e.userId]?.avatarUrl, names: e.ids ? e.ids.map((id) => state.users[id]?.displayName).filter(Boolean) : e.names }))
    .filter((e) => e.name || e.names?.length || ['update', 'deal', 'item', 'myFriends'].includes(e.kind));
  // offline people who will probably come online within the next 3 hours
  const recent = recentForPrediction(now);
  const soon = users.filter((u) => !u.live?.type && !u.gone)
    .map((u) => ({ ...pub(u), p: L.predictOnline(recent, u.id, now, u.added) }))
    .filter((x) => (x.p.kind === 'first' || x.p.kind === 'later') && x.p.at - now <= 3 * 3600e3 && x.p.chance >= 0.4)
    .sort((a, b) => a.p.at - b.p.at)
    .slice(0, 8);
  // regulars who have been away for days (sessions of the last ~7 weeks are enough to judge that)
  const from7w = L.addDays(startOfDay(now), -50);
  const recent50 = state.sessions.filter((x) => x.end > from7w);
  const missing = users.filter((u) => !u.live?.type)
    .map((u) => ({ ...pub(u), m: L.missingPerson(recent50, u.id, now, u.added) }))
    .filter((x) => x.m)
    .sort((a, b) => a.m.daysAway - b.m.daysAway);
  const [onlineI, gamesI] = await Promise.all([withIcons(online), withIcons(liveGames)]);
  const badgeTop = L.badgeRanking(state.badges, now - 7 * DAY).filter((x) => state.users[x.id]).slice(0, 5).map((x) => ({ ...pub(state.users[x.id]), n: x.n }));
  return { total: users.length, online: onlineI, liveGames: gamesI, mine, events, soon, missing, badgeTop };
});

// ---------- Server browser ----------
ipcMain.handle('server-games', async () => {
  // quick picks: what you and your people played in the last 14 days
  const now = Date.now();
  const top = L.gamesOverview(state.sessions, Object.values(state.users), now - 14 * DAY, now).filter((g) => g.universeId).slice(0, 12);
  if (!top.length) return [];
  const info = await R.getGamesBasic(top.map((g) => g.universeId)).catch(() => []);
  return withIcons(info);
});
ipcMain.handle('search-games', async (_e, q) => {
  q = String(q || '').trim();
  if (!q || q.length > 60) return [];
  try { return await withIcons(await R.searchGames(q)); } catch (e) { log('warn', 'game search failed', e); return { error: T('Suche gerade nicht möglich.', "Search isn't possible right now.") }; }
});
ipcMain.handle('servers', async (_e, placeId) => {
  const p = Number(placeId);
  if (!Number.isInteger(p) || p <= 0) return { error: T('Ungültiges Spiel.', 'Invalid game.') };
  let raw;
  serverSearchUntil = Date.now() + 120000;
  try { raw = await R.getServers(p); } catch (e) {
    log('warn', 'server list failed', e);
    return { error: e.status === 429 ? T('Roblox bremst gerade. In einer Minute nochmal versuchen.', 'Roblox is rate limiting. Try again in a minute.') : T('Serverliste konnte nicht geladen werden.', "Couldn't load the server list.") };
  }
  const rated = L.rateServers(raw);
  const friends = {};
  for (const u of Object.values(state.users)) if (u.live?.gameId) (friends[u.live.gameId] ??= []).push(u.displayName);
  const counts = rated.reduce((m, s) => ((m[s.label] = (m[s.label] || 0) + 1), m), {});
  return { checked: raw.length, counts, servers: rated.slice(0, 60).map((s) => ({ ...s, friends: friends[s.id] || [] })), time: Date.now() };
});

// stats of the public server I'm on right now (Roblox lists server FPS + the players' average ping),
// sampled every poll while I'm in game so the Server-Finder can draw how the server was and is
let serverSearchUntil = 0;
let myServ = null; // { gameId, points: [{ t, fps, ping, playing }], max, found, last, busy, notFound }
async function sampleMyServer(background) {
  const l = state.users[meId()]?.live;
  if (l?.type !== 2 || !l.gameId || !l.joinPlaceId) return null;
  if (myServ?.gameId !== l.gameId) myServ = { gameId: l.gameId, points: [] };
  if (background && Date.now() < serverSearchUntil) return null; // the user is searching servers: leave Roblox's rate limit to that
  if (background && myServ.notFound && !myServ.found) return null; // never found = private server: don't search every minute
  if (myServ.last && Date.now() - myServ.last.time < (myServ.notFound ? 110000 : 25000)) return myServ.last; // missed: every 2nd minute
  if (myServ.busy) return myServ.busy;
  const m = myServ;
  m.busy = (async () => {
    const base = { gameName: l.gameName, placeId: l.joinPlaceId, universeId: l.universeId, time: Date.now() };
    try {
      // search from the end where the server was last seen: emptier servers sit at the end of the fullest-first list
      const lp = m.points.at(-1);
      const s = await R.findServer(l.joinPlaceId, l.gameId, lp && m.max && lp.playing < m.max / 2 ? 'Asc' : 'Desc');
      m.notFound = !s;
      if (!s) return { ...base, notFound: true, seen: !!m.found };
      m.found = true; m.max = s.maxPlayers;
      const r = { ...base, ...L.rateServer(s) };
      m.points.push({ t: base.time, fps: r.fps, ping: r.ping, playing: r.playing });
      if (m.points.length > 240) m.points.shift(); // ~4 h at one point a minute
      const lag = L.lagging(m.points);
      if (m.points.length >= 4) L.noteServer(state.serverLog, { gameId: l.gameId, checked: true, ...(lag != null && { lagged: true }) }); // 4 points = 3 minutes
      if (lag != null && state.settings.lagAlert !== false && !(Date.now() - m.lagTold < 30 * 60000)) {
        m.lagTold = Date.now();
        log('info', 'own server lags,', lag, 'fps');
        toast(T('⚠️ Dein Server laggt', '⚠️ Your server is lagging'), T(`${l.gameName}: seit 3 Minuten nur etwa ${lag} von 60 FPS. Klick für einen besseren Server.`, `${l.gameName}: only about ${lag} of 60 FPS for 3 minutes. Click to find a better server.`), 'servers', null, false);
      }
      return r;
    } catch (e) {
      log('warn', 'own server stats failed', e);
      return { ...base, error: e.status === 429 ? T('Roblox bremst gerade, gleich nochmal.', 'Roblox is rate limiting, trying again soon.') : T('Server-Daten gerade nicht abrufbar.', "Couldn't get the server data right now.") };
    }
  })();
  try { m.last = await m.busy; } finally { m.busy = null; }
  return m.last;
}
ipcMain.handle('my-server', async () => {
  const r = await sampleMyServer(false);
  return r && { ...r, history: myServ.points, loc: serverLocation(myServ.gameId) };
});

// Where a server stands: Roblox's own client log on this PC notes the public address it connected to after
// "Joining game '<server id>'". Read only, newest logs first; resolved locations are kept for the session.
const locCache = new Map();
function serverLocation(gameId) {
  if (locCache.has(gameId)) return locCache.get(gameId);
  const dir = path.join(process.env.LOCALAPPDATA || '', 'Roblox', 'logs');
  let files;
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.log')).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, 4); } catch { return null; }
  for (const { f } of files) {
    let text;
    try { text = fs.readFileSync(path.join(dir, f), 'latin1'); } catch { continue; }
    const i = text.lastIndexOf(`Joining game '${gameId}'`);
    if (i < 0) continue;
    const m = /Connection accepted from (\d+\.\d+\.\d+\.\d+)\|/.exec(text.slice(i, i + 30000));
    if (!m) return { pending: true }; // joining right now
    const loc = GEO.lookup(m[1]) || { unknown: true };
    locCache.set(gameId, loc);
    return loc;
  }
  return null;
}
// all servers in Roblox's logs, so servers joined while the app was closed or skipped by the search count too
async function readJoinLogs() {
  const dir = path.join(process.env.LOCALAPPDATA || '', 'Roblox', 'logs');
  for (const f of (await fs.promises.readdir(dir).catch(() => [])).filter((x) => x.endsWith('.log'))) {
    const text = await fs.promises.readFile(path.join(dir, f), 'latin1').catch(() => '');
    for (const part of text.split("Joining game '").slice(1)) {
      const j = /^([0-9a-f-]{36})' place (\d+)/.exec(part), ip = /Connection accepted from (\d+\.\d+\.\d+\.\d+)\|/.exec(part);
      const loc = j && ip && GEO.lookup(ip[1]);
      if (loc) L.noteServer(state.serverLog, { gameId: j[1], placeId: Number(j[2]), loc });
    }
  }
}
ipcMain.handle('server-stats', async (_e, placeId) => { await readJoinLogs(); return L.serverStats(state.serverLog, Number(placeId)); });
ipcMain.handle('server-location', (_e, gameId) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(gameId)) ? serverLocation(String(gameId).toLowerCase()) : null));

// candidates for a server without friends: the fullest-first list of a huge game only has servers with 1-3
// free slots, so take the emptier end (at least 3 free, someone on it) and leave out servers with friends
ipcMain.handle('hop-servers', async (_e, placeId) => {
  const p = Number(placeId);
  if (!Number.isInteger(p) || p <= 0) return { error: T('Ungültiges Spiel.', 'Invalid game.') };
  serverSearchUntil = Date.now() + 120000;
  let raw;
  try { raw = await R.getServers(p, 2, 'Asc'); } catch (e) {
    log('warn', 'hop server list failed', e);
    return { error: e.status === 429 ? T('Roblox bremst gerade. In einer Minute nochmal versuchen.', 'Roblox is rate limiting. Try again in a minute.') : T('Serverliste konnte nicht geladen werden.', "Couldn't load the server list.") };
  }
  const withFriends = new Set(Object.values(state.users).map((u) => u.live?.gameId).filter(Boolean));
  const servers = raw.filter((s) => s.playing >= 2 && s.maxPlayers - s.playing >= 3 && !withFriends.has(s.id)).map(L.rateServer)
    .filter((s) => s.label !== 'Schlecht').sort((a, b) => b.playing - a.playing); // fuller first: less likely to close soon
  return { servers };
});

ipcMain.handle('games', async (_e, days) => {
  const now = Date.now(), from = now - (Number(days) || 7) * DAY;
  const users = Object.values(state.users);
  const live = {};
  for (const u of users) if (u.live?.type === 2) (live[u.live.universeId || u.live.gameName] ??= { game: u.live.gameName, universeId: u.live.universeId, placeId: u.live.placeId, people: [] }).people.push({ id: u.id, name: u.displayName, avatarUrl: u.avatarUrl, gameId: u.live.gameId, joinPlaceId: u.live.joinPlaceId });
  const liveList = Object.values(live).sort((a, b) => b.people.length - a.people.length);
  const overview = L.gamesOverview(state.sessions, users, from, now).slice(0, 25);
  const all = (await withIcons([...liveList, ...overview])).map((g) => {
    const pl = state.players?.[g.universeId] || [];
    return { ...g, updatedAt: state.gameUpdated?.[g.universeId] || null, pcount: pl.length >= 2 ? pl : null, busy: L.busyHours(pl) };
  });
  return { live: all.slice(0, liveList.length), overview: all.slice(liveList.length) };
});
ipcMain.handle('install-update', () => installUpdate());
ipcMain.handle('dismiss-updated', () => { delete state.updatedNotice; save(); });
ipcMain.handle('widget-pin', (_e, pin) => {
  state.settings.widgetPin = !!pin;
  widget?.setAlwaysOnTop(!!pin);
  save();
});
// compact = a strip of pictures: shrink the window, and give the list its old height back afterwards
ipcMain.handle('widget-compact', (_e, on) => {
  state.settings.widgetCompact = !!on;
  if (widget && !widget.isDestroyed()) {
    const [w, h] = widget.getSize();
    if (on) { state.settings.widgetListHeight = h; widget.setSize(w, 150); } else widget.setSize(w, Math.max(state.settings.widgetListHeight || 420, 200));
  }
  save();
});
// last few events as plain text for the widget ticker
ipcMain.handle('widget-events', () => {
  const nm = (id) => state.users[id]?.displayName;
  const text = (e) => {
    switch (e.kind) {
      case 'online': return nm(e.userId) && (e.type === 2 && e.gameName ? T(`${nm(e.userId)} ist online · ${e.gameName}`, `${nm(e.userId)} is online · ${e.gameName}`) : T(`${nm(e.userId)} ist online`, `${nm(e.userId)} is online`));
      case 'game': return nm(e.userId) && T(`${nm(e.userId)} spielt ${e.gameName}`, `${nm(e.userId)} plays ${e.gameName}`);
      case 'together': { const n = (e.ids || []).map(nm).filter(Boolean); return n.length > 1 && T(`${n.join(' & ')} zusammen in ${e.gameName}`, `${n.join(' & ')} together in ${e.gameName}`); }
      case 'update': return `🆕 Update: ${e.gameName}`;
      case 'badge': return nm(e.userId) && `${nm(e.userId)} 🏅 ${e.badge}`;
      default: return null;
    }
  };
  const out = [];
  for (let i = (state.events || []).length - 1; i >= 0 && out.length < 3; i--) { const t = text(state.events[i]); if (t) out.push({ t: state.events[i].t, text: t }); }
  return out;
});
ipcMain.handle('focus-user', (_e, id) => { show(); win.webContents.send('select', Number(id)); });
ipcMain.handle('send-recap', () => sendRecap());
ipcMain.handle('set-me', (_e, id) => {
  state.settings.meId = id ? Number(id) : null;
  save();
  push();
});

ipcMain.handle('my-week', async (_e, offset) => {
  const meId = state.authUser?.id || state.settings.meId;
  if (!meId) return { error: 'no-me' };
  if (!state.users[meId]) return { error: 'not-tracked', meId };
  if (offset === 'all') {
    const now = Date.now(), since = state.users[meId].added || now;
    return {
      all: true,
      me: state.users[meId],
      totals: L.totals(state.sessions, meId, 0, now),
      games: await withIcons(L.timeByGame(state.sessions, meId, 0, now)),
      weeks: L.weekTotals(state.sessions, meId, since, now),
      records: L.records(state.sessions, meId, now, state.archive.longest[meId]),
      together: await togetherList(meId, 0, now, true),
      trackedSince: since,
    };
  }
  const monday = L.addDays(L.weekStart(Date.now()), 7 * (Number(offset) || 0));
  const end = Math.min(Date.now(), L.addDays(monday, 7));
  const prev = L.addDays(monday, -7);
  return {
    me: state.users[meId],
    monday,
    days: L.weekDays(state.sessions, meId, monday),
    totals: L.totals(state.sessions, meId, monday, end),
    prevTotals: L.totals(state.sessions, meId, prev, monday),
    games: await withIcons(L.timeByGame(state.sessions, meId, monday, end)),
    together: await togetherList(meId, monday, end, false),
    trackedSince: state.users[meId].added,
  };
});

ipcMain.handle('profile', async (_e, id) => {
  const u = state.users[Number(id)];
  // former names only change together with the name, so one answer is good until then
  const names = async () => {
    const c = (state.oldNames ??= {})[u.id];
    if (c?.name === u.name) return c.list;
    const list = (await R.getOldNames(u.id)).filter((n) => n !== u.name);
    state.oldNames[u.id] = { name: u.name, list };
    saveSoon();
    return list;
  };
  const [p, oldNames] = await Promise.all([R.getProfile(Number(id)), u ? names().catch(() => null) : null]);
  return { ...p, oldNames, bio: u?.bio ?? null }; // Roblox no longer sends the bio with the profile, checkProfiles keeps it
});
ipcMain.handle('badges', async (_e, id, all) => {
  if (!loggedIn()) return { list: [], error: 'login' };
  try { return await R.getUserBadges(Number(id), all ? 200 : 5); } // shortcut: "all" = up to 20,000 badges
  catch (e) { return { list: [], error: e.status === 403 ? 'private' : e.status === 401 ? 'login' : 'failed' }; }
});
ipcMain.handle('inventory', async (_e, id) => {
  id = Number(id);
  const inv = await R.getCollectibles(id);
  if (!inv.private && inv.ugcChecked) { // only complete results go into the value history
    L.addValuePoint(state.valueHistory, id, Date.now(), inv.items.reduce((a, i) => a + i.value, 0), inv.items.length);
    save();
  }
  return { ...inv, history: state.valueHistory.filter((p) => p.userId === id) };
});
ipcMain.handle('changes', (_e, id) => {
  id = Number(id);
  const dir = avatarDir(id);
  // local picture if we have one, the Roblox link only while it still works (~30 days), otherwise nothing
  const pic = (file, url, t) => {
    if (file) { try { return 'data:image/png;base64,' + fs.readFileSync(path.join(dir, path.basename(file))).toString('base64'); } catch { /* fall through */ } }
    return url && Date.now() - t < 25 * DAY ? url : null;
  };
  return state.changes.filter((c) => c.userId === id).reverse()
    .map((c) => (c.field === 'avatar' ? { ...c, from: pic(c.fromFile, c.from, c.time), to: pic(c.toFile, c.to, c.time) } : c));
});
ipcMain.handle('avatar-history', (_e, id) => {
  id = Number(id);
  const dir = avatarDir(id);
  return (state.avatarHistory?.[id] || []).slice().reverse().map((a) => {
    try { return { t: a.t, src: 'data:image/png;base64,' + fs.readFileSync(path.join(dir, path.basename(a.file))).toString('base64') }; } catch { return null; }
  }).filter(Boolean);
});

function joinServer(placeId, gameId) {
  const p = Number(placeId);
  if (!Number.isInteger(p) || p <= 0 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(gameId))) return false;
  shell.openExternal(`roblox://experiences/start?placeId=${p}&gameInstanceId=${gameId}`);
  return true;
}
ipcMain.handle('join-server', (_e, placeId, gameId) => joinServer(placeId, gameId));
// no server id: Roblox's own matchmaking picks the server, which prefers one near you (best real ping)
ipcMain.handle('join-game', (_e, placeId) => {
  const p = Number(placeId);
  if (!Number.isInteger(p) || p <= 0) return false;
  shell.openExternal(`roblox://experiences/start?placeId=${p}`);
  return true;
});
ipcMain.handle('rejoin', (_e, gameId) => { const ls = gameId ? state.servers.find((s) => s.gameId === gameId) : state.lastServer; log('info', 'rejoin', ls === state.lastServer ? 'last' : 'earlier', 'server'); return ls ? joinServer(ls.placeId, ls.gameId) : false; });

ipcMain.handle('open-url', (_e, kind, id) => {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return;
  const urls = { game: `https://www.roblox.com/games/${n}`, user: `https://www.roblox.com/users/${n}/profile`, group: `https://www.roblox.com/communities/${n}`, item: `https://www.roblox.com/catalog/${n}` };
  if (urls[kind]) shell.openExternal(urls[kind]);
});

// ---------- Start ----------
app.on('second-instance', show);
app.whenReady().then(() => {
  initLog(path.join(app.getPath('userData'), 'logs'));
  log('info', 'start', app.getVersion());
  load();
  loadMarket();
  createWindow(process.argv.includes('--hidden'));
  createTray();
  applyAutostart();
  restoreLogin().then(() => { poll(); checkProfiles(); }); // after the login: else the first round runs without it (badge 401, other-language game names)
  checkUpdate();
  noticeIfUpdated();
  if (dailyBackup()) compact(); // compact only when today's backup exists
  setInterval(() => { checkUpdate(); if (dailyBackup()) compact(); rolimons().catch(() => {}); checkMyItems(); }, 60 * 60 * 1000); // daily price snapshot even without opening the market
  setTimeout(checkMyItems, 30 * 1000);
  if (!state.avatarsShrunk) setTimeout(shrinkOldAvatars, 60 * 1000);
  rolimons().catch(() => {});
  setInterval(poll, POLL_MS);
  setInterval(checkProfiles, PROFILE_MS);
});
app.on('before-quit', () => { quitting = true; if (state) save(); });
app.whenReady().then(() => {
  // the PC going to sleep or shutting down must not lose the last minutes
  for (const ev of ['suspend', 'shutdown', 'lock-screen']) powerMonitor.on(ev, () => state && save());
});
app.on('window-all-closed', (e) => e.preventDefault());
