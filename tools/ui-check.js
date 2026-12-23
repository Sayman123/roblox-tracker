// Clicks through the real app with made-up people: `npm run test:ui` (part of every release).
// No network, no real data, no notifications, nothing started: all of that is replaced below before main.js loads.
// Set SHOTS=<folder> to also save pictures.
const electron = require('electron');
const { app, BrowserWindow, Notification, shell, session } = electron;
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), assert = require('assert');
const proj = path.join(__dirname, '..'), shots = process.env.SHOTS;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-ui-'));
const ud = path.join(tmp, 'ud'), rlogs = path.join(tmp, 'local', 'Roblox', 'logs');
fs.mkdirSync(ud); fs.mkdirSync(rlogs, { recursive: true });

// ---------- replaced: clock, network, Roblox client, notifications ----------
let offset = 0;
const realNow = Date.now, realInterval = global.setInterval;
Date.now = () => realNow() + offset;
global.setInterval = (f, ms, ...a) => realInterval(f, ms === 60000 ? 500 : ms, ...a); // the minute poll
const outside = [], toasts = [], opened = [];
global.fetch = async (u) => { outside.push(String(u)); throw new TypeError('fetch failed'); };
cp.spawn = () => { throw new Error('nothing may be started'); };
process.env.LOCALAPPDATA = path.join(tmp, 'local');
app.setPath('userData', ud);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); // keep drawing when other windows cover the test
app.setLoginItemSettings = () => {};
process.argv.push('--hidden');
Notification.prototype.show = function () { toasts.push({ title: this.title, body: this.body, click: () => this.emit('click') }); };
const uuid = (n) => '10000000-0000-0000-0000-' + String(n).padStart(12, '0');
const joinLog = (id, octet) => fs.appendFileSync(path.join(rlogs, 'player_last.log'), `! Joining game '${id}' place 1100 at 10.0.0.1\nConnection accepted from 128.116.${octet}.33|5000\n`);
const hopOctets = [86, 54, 40]; // Brazil, USA, Frankfurt
shell.openExternal = async (u) => {
  opened.push(u);
  const id = /gameInstanceId=([0-9a-f-]+)/.exec(u)?.[1];
  if (id && hopOctets.length) setTimeout(() => joinLog(id, hopOctets.shift()), 100);
};

// ---------- made-up world ----------
const NAMES = ['NovaBlitz', 'PixelPanda', 'SkyRunner', 'LunaFox', 'TurboTaco'];
const GAMES = { 11: 'Sky Parkour', 12: 'Pet Tycoon' };
const now = realNow(), DAY = 864e5, users = {}, sessions = [];
NAMES.forEach((n, i) => { users[i + 1] = { id: i + 1, name: n.toLowerCase(), displayName: n, added: now - 40 * DAY, live: { type: 0 } }; });
for (let d = 1; d < 20; d++) for (const id of [1, 2, 3]) sessions.push({ userId: id, type: 2, universeId: 11, placeId: 1100, gameName: GAMES[11], start: now - d * DAY - 36e5, end: now - d * DAY });
fs.writeFileSync(path.join(ud, 'data.json'), JSON.stringify({ users, sessions, updateCount: { day: 'yesterday', n: 7 }, ownGames: { 2: { at: now - DAY, known: { 21: '2026-01-01T00:00:00Z' } } }, settings: { lang: 'en', autostart: false, meId: 1, discordNotify: false } }));

let myServer = uuid(901), fps = 60, status = { 4: 'banned', 5: 'deleted' };
const R = require(path.join(proj, 'roblox.js'));
for (const k of Object.keys(R)) if (k !== 'setAuth') R[k] = async () => { throw new Error('no answer in the test: ' + k); };
const basic = (id) => ({ id, name: users[id].name, displayName: users[id].displayName });
Object.assign(R, {
  getPresence: async (ids) => ids.map((id) => (id <= 2 ? { userId: id, userPresenceType: 2, universeId: 11, placeId: 1100, rootPlaceId: 1100, gameId: id === 1 ? myServer : uuid(777) } : { userId: id, userPresenceType: 0 })),
  getUsers: async (ids) => ids.filter((i) => status[i] !== 'deleted').map(basic),
  getActiveIds: async (ids) => new Set(ids.filter((i) => !status[i])),
  getAccountProblem: async (id) => status[id] || null,
  getGameNames: async (ids) => Object.fromEntries(ids.map((i) => [i, GAMES[i]])),
  getGamesBasic: async (ids) => ids.map((i) => ({ universeId: i, placeId: i * 100, name: GAMES[i], playing: 5000 })),
  getThumbs: async () => ({}), getAvatars: async () => ({}), getGameIcons: async () => ({}), getUserBadgeIds: async () => [],
  getOwnGames: async (id) => ({ more: false, games: id === 2 ? [{ universeId: 21, name: 'Old Obby', updated: '2026-01-02T00:00:00Z' }, { universeId: 22, name: 'Panda Obby', updated: '2026-01-02T00:00:00Z' }] : [] }),
  getOldNames: async (id) => { if (id === 3) throw new Error('HTTP 429'); return ['panda_2019', 'pixelpanda', 'xX_panda_Xx']; },
  getProfile: async (id) => ({ user: { ...basic(id), created: '2019-05-01T00:00:00Z' }, friends: 10, followers: 20, following: 5, groups: [], games: [{ name: 'Panda Obby', visits: 120, placeId: 2200 }], favs: [{ name: 'Pet Tycoon', by: 'Tycoon Studio', placeId: 1200 }], bodyUrl: null }),
  getBios: async (ids) => Object.fromEntries(ids.map((i) => [i, 'hi'])),
  getSocialCounts: async () => ({ friends: 10, followers: 20 }),
  findServer: async (_p, id) => ({ id, playing: 10, maxPlayers: 15, ping: 80, fps }),
  getServers: async () => [{ id: uuid(777), playing: 9, maxPlayers: 15, ping: 30, fps: 60 }, { id: uuid(50), playing: 13, maxPlayers: 15, ping: 30, fps: 60 }, // friend on it / nearly full
    ...Array.from({ length: 12 }, (_, i) => ({ id: uuid(i), playing: 4, maxPlayers: 15, ping: 40 + i, fps: 60 }))],
});

// ---------- the checks ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, f, ms = 15000) {
  for (const end = realNow() + ms; realNow() < end; await wait(100)) { const r = await f(); if (r) return r; }
  throw new Error('waited in vain for: ' + what);
}
require(path.join(proj, 'main.js'));
app.whenReady().then(async () => {
  const problems = [];
  let win;
  const js = (s) => win.webContents.executeJavaScript(s);
  const text = (sel) => js(`(document.querySelector(${JSON.stringify(sel)})?.innerText || '').replace(/\\s+/g, ' ')`);
  const click = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const shot = async (name) => { if (shots) { await wait(400); fs.writeFileSync(path.join(shots, name + '.png'), (await win.webContents.capturePage()).toPNG()); } };
  const check = async (name, f) => { try { await f(); console.log('ok   ' + name); } catch (e) { problems.push(name); console.log(`FAIL ${name}\n     ${e.message}`); } };
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => { outside.push(d.url); cb({ cancel: true }); });
  win = await until('window', () => BrowserWindow.getAllWindows()[0]);
  if (shots) { fs.mkdirSync(shots, { recursive: true }); win.setContentSize(1280, 860); win.show(); }
  win.webContents.on('console-message', (e) => { if (e.level === 'error') problems.push('window: ' + e.message); });
  await until('people in the sidebar', async () => (await text('#list')).includes('Sky Parkour'));

  await check('banned and deleted accounts', async () => {
    await until('both alerts', () => toasts.filter((t) => t.title.startsWith('🚫')).length === 2);
    await until('sidebar', async () => /LunaFox 🚫 Account banned/.test(await text('#list')) && /TurboTaco 🚫 Account deleted/.test(await text('#list')));
    await until('activity', async () => /was banned by Roblox/.test(await text('#main')));
    await shot('home');
    await click('.person[data-id="4"]');
    assert.match(await until('profile', () => text('.status')), /Account banned · noticed/);
    await shot('banned');
  });
  await check('own games of people: new and updated', async () => {
    await until('both alerts', () => toasts.some((t) => /PixelPanda published a new game/.test(t.title) && t.body === 'Panda Obby') && toasts.some((t) => /PixelPanda updated their own game/.test(t.title) && t.body === 'Old Obby'));
    assert.strictEqual(toasts.filter((t) => t.title.startsWith('🛠️')).length, 2);
    await click('[data-nav="home"]');
    await until('activity', async () => /published a new game: Panda Obby/.test(await text('#main')));
  });
  await check('profile: bio, former names, favourite games', async () => {
    await js("select(2); view.tab = 'profile'; renderMain()");
    await until('profile', async () => /About hi Former names @panda_2019 · @xX_panda_Xx Favourite games Pet Tycoon Tycoon Studio/.test(await text('#tabBody')));
    await shot('profile');
    await js("select(3); view.tab = 'profile'; renderMain()");
    await until('rate limit note', async () => /Former names Roblox is rate limiting/.test(await text('#tabBody')));
  });
  for (const lang of ['de', 'en']) await check('all pages open, ' + lang, async () => {
    await js(`api.setSettings({ lang: '${lang}' })`);
    for (const p of ['home', 'week', 'games', 'servers', 'market', 'circle', 'best', 'settings']) { await click(`[data-nav="${p}"]`); await wait(300); assert.ok((await text('#main')).length > 20, p + ' is empty'); }
  });
  await check('my last servers with location', async () => {
    joinLog(uuid(902), 123); // Frankfurt
    myServer = uuid(902);
    await click('[data-nav="servers"]');
    await until('second server', () => js('api.state().then((s) => s.recentServers.length === 2)'));
    await js('refresh().then(loadMyServer)');
    assert.match(await text('#recent'), /Sky Parkour · 📍 Frankfurt, Germany · you're here.*Sky Parkour · .*Rejoin/);
    await click('#recent [data-rejoin]');
    await until('rejoin', () => opened.at(-1)?.includes(uuid(901)));
  });
  await check('alert when my server lags', async () => {
    const n = () => toasts.filter((t) => /lagging/.test(t.title)).length;
    fps = 30;
    for (let i = 0; i < 3; i++) { offset += 60000; await wait(800); }
    assert.strictEqual(n(), 0, 'too early');
    for (let i = 0; i < 4; i++) { offset += 60000; await wait(800); }
    assert.strictEqual(n(), 1, 'exactly one alert');
    await click('[data-nav="home"]');
    toasts.findLast((t) => /lagging/.test(t.title)).click();
    if (!shots) win.hide();
    await until('click opens the server finder', async () => /Server is lagging/.test(await text('#myserv')));
    await shot('servers');
  });
  await check('server without friends: anywhere takes the first', async () => {
    hopOctets.splice(0, 9, 86);
    opened.length = 0;
    await click('[data-pick]');
    await until('button', () => js("!!document.querySelector('#regionHop')"));
    await js("const r = document.querySelector('#hopRegion'); r.value = 'ANY'; r.dispatchEvent(new Event('change')); 0");
    await click('#regionHop');
    await until('Brazil', async () => /without friends · 📍 Barueri, Brazil/.test(await text('#hop')));
    assert.strictEqual(opened.length, 1);
    await js("localStorage.setItem('hopRegion', 'EU')");
  });
  await check('server without friends: Europe', async () => {
    hopOctets.splice(0, 9, 86, 54, 40);
    opened.length = 0;
    await click('[data-pick]');
    await until('button', () => js("!!document.querySelector('#regionHop')"));
    await click('#regionHop');
    await until('Frankfurt', async () => /without friends · 📍 Frankfurt/.test(await text('#hop')), 30000);
    assert.strictEqual(opened.length, 3);
    assert.ok(!opened.some((u) => u.includes(uuid(777)) || u.includes(uuid(50))), 'skips servers with friends and full ones');
    await until('server stats', async () => /Where your last 5 servers here were: 2× (Brazil|Germany), 2× (Brazil|Germany), 1× United States · 2 of 5 in Europe · 1 of 1 lagged/.test(await text('#srvstats')));
    await shot('hop');
  });
  await check('widget', async () => {
    await js('api.openWidget()');
    const w = await until('widget', () => BrowserWindow.getAllWindows().find((x) => x !== win && x.webContents.getURL() && !x.webContents.isLoading()));
    await until('people', () => w.webContents.executeJavaScript("document.querySelector('#wlist').innerText.includes('PixelPanda')"));
    if (!shots) w.hide();
  });
  await check('nothing left the PC, no errors in the log', async () => {
    const other = outside.filter((u) => !/rolimons\.com|api\.github\.com/.test(u)); // tried by main.js itself, blocked above
    assert.deepStrictEqual(other, []);
    const bad = fs.readFileSync(path.join(ud, 'logs', 'app.log'), 'utf8').split('\n').filter((l) => / ERROR /.test(l));
    assert.deepStrictEqual(bad, []);
    const log = fs.readFileSync(path.join(ud, 'logs', 'app.log'), 'utf8');
    assert.match(log, /game updates on yesterday: 7/);
    assert.match(log, /server search \(ANY\): 1 tries.*found Barueri \(BR\)/);
    assert.match(log, /server search \(EU\): 3 tries.*found Frankfurt \(DE\)/);
  });
  console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.join('\n')}` : '\nall good');
  app.exit(problems.length ? 1 : 0);
}).catch((e) => { console.log('FAIL ' + e.stack); app.exit(1); });
setTimeout(() => { console.log('FAIL took longer than 2 minutes'); app.exit(1); }, 120000);
app.on('quit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* still in use: Windows cleans temp */ } });
