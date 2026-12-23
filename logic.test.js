const test = require('node:test');
const assert = require('node:assert');
const L = require('./logic');
const M = L.MIN;

const fresh = () => ({ users: { 7: { id: 7 } }, sessions: [] });
const pres = (type, universeId) => [{ userId: 7, userPresenceType: type, universeId, rootPlaceId: universeId ? 99 : null }];

test('online -> game -> game switch -> offline', () => {
  const s = fresh(), g = { 1: 'Blox', 2: 'Adopt' };
  assert.deepStrictEqual(L.applyPresence(s, pres(0), g, 0), []);
  assert.strictEqual(L.applyPresence(s, pres(1), g, 1 * M)[0].kind, 'online');
  assert.deepStrictEqual(L.applyPresence(s, pres(1), g, 2 * M), []);
  assert.strictEqual(L.applyPresence(s, pres(2, 1), g, 3 * M)[0].gameName, 'Blox');
  L.applyPresence(s, pres(2, 1), g, 8 * M);
  L.applyPresence(s, pres(2, 1), g, 13 * M);
  assert.strictEqual(L.applyPresence(s, pres(2, 2), g, 14 * M)[0].gameName, 'Adopt');
  assert.strictEqual(L.applyPresence(s, pres(0), g, 18 * M)[0].kind, 'offline');
  assert.strictEqual(s.sessions.length, 3);
  const games = L.timeByGame(s.sessions, 7, 0, 100 * M);
  assert.deepStrictEqual(games.map(({ game, ms }) => ({ game, ms })), [{ game: 'Blox', ms: 11 * M }, { game: 'Adopt', ms: 4 * M }]);
  assert.strictEqual(games[0].universeId, 1);
  assert.deepStrictEqual(L.totals(s.sessions, 7, 0, 100 * M), { online: 17 * M, inGame: 15 * M });
});

test('invisible counts as offline, sleep gap starts a new session without event', () => {
  const s = fresh(), g = {};
  L.applyPresence(s, pres(1), g, 0);
  assert.deepStrictEqual(L.applyPresence(s, pres(1), g, 60 * M), []);
  assert.strictEqual(s.sessions.length, 2);
  assert.strictEqual(s.sessions[0].end, 5 * M);
  assert.strictEqual(L.applyPresence(s, pres(4), g, 61 * M)[0].kind, 'offline');
});

test('hourProfile splits sessions across hours', () => {
  const day = new Date(2026, 0, 1).getTime();
  const sessions = [{ userId: 7, type: 1, start: day + 9.5 * 60 * M, end: day + 11 * 60 * M }];
  const h = L.hourProfile(sessions, [7], day, day + 24 * 60 * M);
  assert.strictEqual(h[9], 0.5);
  assert.strictEqual(h[10], 1);
  assert.strictEqual(h[11], 0);
});

test('diffProfile reports only real changes', () => {
  assert.deepStrictEqual(L.diffProfile({ name: 'a', displayName: 'A' }, { name: 'a', displayName: 'B' }), [{ field: 'displayName', from: 'A', to: 'B' }]);
  assert.deepStrictEqual(L.diffProfile({}, { name: 'x' }), []);
});

test('togetherGroups finds people in the same game and newTogether only reports new groups', () => {
  const users = {
    1: { id: 1, live: { type: 2, universeId: 5, gameName: 'Blox', placeId: 9 } },
    2: { id: 2, live: { type: 2, universeId: 5, gameName: 'Blox', placeId: 9 } },
    3: { id: 3, live: { type: 2, universeId: 6, gameName: 'Adopt' } },
    4: { id: 4, live: { type: 1 } },
  };
  const g = L.togetherGroups(users);
  assert.strictEqual(g.length, 1);
  assert.deepStrictEqual(g[0].ids, [1, 2]);
  assert.strictEqual(L.newTogether(g, []).length, 1);
  assert.strictEqual(L.newTogether(g, [g[0].key]).length, 0);
  users[3].live.universeId = 5;
  assert.strictEqual(L.newTogether(L.togetherGroups(users), [g[0].key]).length, 1); // a third person joins
});

test('addValuePoint keeps one point per day', () => {
  const h = [];
  const d = new Date(2026, 0, 1, 10).getTime();
  L.addValuePoint(h, 1, d, 100, 2);
  L.addValuePoint(h, 1, d + 3600e3, 150, 3);
  L.addValuePoint(h, 2, d, 7, 1);
  L.addValuePoint(h, 1, d + 86400e3, 200, 3);
  assert.deepStrictEqual(h.map((p) => [p.userId, p.value]), [[1, 150], [2, 7], [1, 200]]);
});

test('parseNames and webhook check', () => {
  assert.deepStrictEqual(L.parseNames(' Max, Tim\nLena;Max '), ['Max', 'Tim', 'Lena']);
  assert.ok(L.WEBHOOK_RE.test('https://discord.com/api/webhooks/123/abc-DEF_9'));
  assert.ok(!L.WEBHOOK_RE.test('https://evil.com/api/webhooks/123/abc'));
  assert.ok(!L.WEBHOOK_RE.test('https://discord.com/api/webhooks/123/abc?x=1'));
});

test('weekStart is monday 00:00 and weekDays splits per day', () => {
  const thu = new Date(2026, 10, 26, 15).getTime(); // Thursday 26.11.2026
  const mon = L.weekStart(thu);
  assert.strictEqual(new Date(mon).getDay(), 1);
  assert.strictEqual(new Date(mon).getDate(), 23);
  const s = [{ userId: 7, type: 2, gameName: 'Blox', start: new Date(2026, 10, 24, 23).getTime(), end: new Date(2026, 10, 25, 1).getTime() }];
  const w = L.weekDays(s, 7, mon);
  assert.strictEqual(w[1].online, 60 * M); // Tuesday 23-24h
  assert.strictEqual(w[2].inGame, 60 * M); // Wednesday 0-1h
});

test('records: longest stretch merges short gaps, streaks count days', () => {
  const d = (day, h) => new Date(2026, 0, day, h).getTime();
  const s = [
    { userId: 7, type: 1, start: d(1, 10), end: d(1, 11) },
    { userId: 7, type: 2, gameName: 'Blox', start: d(1, 11) + 2 * M, end: d(1, 13) }, // 2 min gap -> same stretch
    { userId: 7, type: 2, gameName: 'Adopt', start: d(2, 10), end: d(2, 10) + 30 * M },
    { userId: 7, type: 1, start: d(3, 9), end: d(3, 9) + 10 * M },
    { userId: 7, type: 1, start: d(5, 9), end: d(5, 9) + 10 * M },
  ];
  const r = L.records(s, 7, d(5, 20));
  assert.strictEqual(r.longest.ms, 3 * 60 * M);
  assert.strictEqual(r.bestStreak, 3);
  assert.strictEqual(r.currentStreak, 1);
  assert.strictEqual(r.favGame.game, 'Blox');
  assert.deepStrictEqual(L.records([], 7, d(5, 20)), { longest: null, bestStreak: 0, currentStreak: 0, favGame: null });
});

test('weeklyRecap sorts by online time and drops inactive people', () => {
  const s = [
    { userId: 1, type: 2, gameName: 'Blox', start: 0, end: 60 * M },
    { userId: 2, type: 1, start: 0, end: 120 * M },
  ];
  const r = L.weeklyRecap(s, [{ id: 1, displayName: 'A' }, { id: 2, displayName: 'B' }, { id: 3, displayName: 'C' }], 0, 1e9);
  assert.deepStrictEqual(r.map((x) => [x.name, x.top]), [['B', null], ['A', 'Blox']]);
});

test('firstToday: once per key and day, new day starts fresh', () => {
  const seen = {};
  const d1 = new Date(2026, 0, 1, 10).getTime(), d2 = new Date(2026, 0, 2, 9).getTime();
  assert.strictEqual(L.firstToday(seen, '7:online', d1), true);
  assert.strictEqual(L.firstToday(seen, '7:online', d1 + 3600e3), false);
  assert.strictEqual(L.firstToday(seen, '8:online', d1), true);
  assert.strictEqual(L.firstToday(seen, '7:online', d2), true);
  assert.deepStrictEqual(Object.keys(seen), ['7:online']); // yesterday's keys are dropped
});


test('isNewer compares versions numerically', () => {
  assert.ok(L.isNewer('1.3.0', '1.2.0'));
  assert.ok(L.isNewer('1.10.0', '1.9.9'));
  assert.ok(!L.isNewer('1.2.0', '1.2.0'));
  assert.ok(!L.isNewer('1.1.9', '1.2.0'));
});

test('applyPresence keeps the server id up to date', () => {
  const s = { users: { 7: { id: 7 } }, sessions: [] };
  L.applyPresence(s, [{ userId: 7, userPresenceType: 2, universeId: 1, placeId: 50, rootPlaceId: 40, gameId: 'aaa' }], { 1: 'Blox' }, 0);
  assert.deepStrictEqual([s.users[7].live.placeId, s.users[7].live.joinPlaceId, s.users[7].live.gameId], [40, 50, 'aaa']);
  L.applyPresence(s, [{ userId: 7, userPresenceType: 2, universeId: 1, placeId: 50, rootPlaceId: 40, gameId: 'bbb' }], { 1: 'Blox' }, M);
  assert.strictEqual(s.users[7].live.gameId, 'bbb'); // new server, same game
  L.applyPresence(s, [{ userId: 7, userPresenceType: 2, universeId: 1, placeId: 50, rootPlaceId: 40, gameId: null }], { 1: 'Blox' }, 2 * M);
  assert.strictEqual(s.users[7].live.gameId, null); // hidden again
});

test('gamesOverview sums per game with players and previous span', () => {
  const users = [{ id: 1, displayName: 'A' }, { id: 2, displayName: 'B' }];
  const s = [
    { userId: 1, type: 2, gameName: 'Blox', start: 100 * M, end: 160 * M },
    { userId: 2, type: 2, gameName: 'Blox', start: 110 * M, end: 130 * M },
    { userId: 2, type: 2, gameName: 'Adopt', start: 120 * M, end: 125 * M },
    { userId: 1, type: 2, gameName: 'Blox', start: 10 * M, end: 40 * M }, // previous span
    { userId: 9, type: 2, gameName: 'Blox', start: 100 * M, end: 200 * M }, // not tracked
    { userId: 1, type: 1, start: 100 * M, end: 200 * M }, // only online
  ];
  const o = L.gamesOverview(s, users, 100 * M, 200 * M);
  assert.deepStrictEqual(o.map((g) => [g.game, g.ms / M, g.prevMs / M, g.players.map((p) => p.name).join()]), [['Blox', 80, 30, 'A,B'], ['Adopt', 5, 0, 'B']]);
});

test('weekTotals gives one entry per week since tracking started', () => {
  const since = new Date(2026, 10, 4, 12).getTime(); // Wed 4.11.
  const now = new Date(2026, 10, 26, 12).getTime(); // Thu 26.11.
  const s = [{ userId: 7, type: 2, gameName: 'Blox', start: new Date(2026, 10, 10, 10).getTime(), end: new Date(2026, 10, 10, 12).getTime() }];
  const w = L.weekTotals(s, 7, since, now);
  assert.deepStrictEqual(w.map((x) => new Date(x.monday).getDate()), [2, 9, 16, 23]);
  assert.strictEqual(w[1].inGame, 120 * M);
  assert.strictEqual(L.weekTotals(s, 7, since, now, 2).length, 2);
});

test('lastSeen picks the latest session end per person', () => {
  assert.deepStrictEqual(L.lastSeen([{ userId: 1, end: 5 }, { userId: 1, end: 9 }, { userId: 2, end: 3 }, { userId: 1, end: 7 }]), { 1: 9, 2: 3 });
});

test('compactSessions keeps totals per day and game but shrinks the list', () => {
  const d = (day, h) => new Date(2026, 0, day, h).getTime();
  const s = [
    { userId: 1, type: 2, universeId: 5, gameName: 'Blox', start: d(1, 10), end: d(1, 11) },
    { userId: 1, type: 2, universeId: 5, gameName: 'Blox', start: d(1, 15), end: d(1, 17) },
    { userId: 1, type: 1, start: d(1, 17), end: d(1, 18) },
    { userId: 1, type: 2, universeId: 5, gameName: 'Blox', start: d(2, 23), end: d(3, 1) }, // over midnight
    { userId: 1, type: 2, universeId: 5, gameName: 'Blox', start: d(20, 10), end: d(20, 11) }, // recent, kept
  ];
  const before = [L.totals(s, 1, d(1, 0), d(2, 0)), L.totals(s, 1, d(2, 0), d(4, 0)), L.timeByGame(s, 1, 0, Infinity)[0].ms];
  const r = L.compactSessions(s, d(10, 0));
  assert.strictEqual(r.old.length, 4);
  assert.strictEqual(r.sessions.length, 5); // day1 game, day1 online, day2 game, day3 game, recent
  assert.deepStrictEqual([L.totals(r.sessions, 1, d(1, 0), d(2, 0)), L.totals(r.sessions, 1, d(2, 0), d(4, 0)), L.timeByGame(r.sessions, 1, 0, Infinity)[0].ms], before);
  assert.strictEqual(L.compactSessions(r.sessions, d(10, 0)).sessions.length, 5); // running again changes nothing
  // longest stretch ignores compacted blocks, archived value is used instead
  const arch = L.longestStretches(r.old)[1];
  assert.strictEqual(arch.ms, 3 * 3600e3); // 15-18h incl. the online part
  assert.strictEqual(L.records(r.sessions, 1, d(20, 12), arch).longest.ms, 3 * 3600e3);
});

test('togetherTime counts overlap in the same game only', () => {
  const s = [
    { userId: 1, type: 2, universeId: 5, gameName: 'Blox', start: 0, end: 60 * M },
    { userId: 2, type: 2, universeId: 5, gameName: 'Blox', start: 30 * M, end: 90 * M }, // 30 min together
    { userId: 3, type: 2, universeId: 6, gameName: 'Adopt', start: 0, end: 60 * M }, // other game
    { userId: 2, type: 1, start: 0, end: 30 * M }, // only online
  ];
  const t = L.togetherTime(s, 1, 0, 1e9);
  assert.deepStrictEqual(t.map((x) => [x.id, x.ms / M, x.games[0].game]), [[2, 30, 'Blox']]);
  const all = L.mergeTogether(t, L.addTogether({}, [{ id: 2, ms: 10 * M, games: [{ game: 'Blox', universeId: 5, ms: 10 * M }] }, { id: 4, ms: 5 * M, games: [{ game: 'Doors', universeId: 7, ms: 5 * M }] }]));
  assert.deepStrictEqual(all.map((x) => [x.id, x.ms / M]), [[2, 40], [4, 5]]);
});

test('log scrub removes webhook links and Roblox cookies', () => {
  const { scrub } = require('./log');
  const out = scrub('POST https://discord.com/api/webhooks/123/abc-DEF failed; cookie .ROBLOSECURITY=_|WARNING:-DO-NOT-SHARE-THIS.--xyz123|_ABC end');
  assert.ok(!out.includes('abc-DEF') && !out.includes('xyz123'));
  assert.ok(out.startsWith('POST ') && out.includes(' failed; cookie ')); // normal text stays
  assert.ok(out.includes('[webhook]') && out.includes('[cookie]'));
  assert.ok(!scrub('token _|WARNING:-DO-NOT-SHARE-THIS.--secret').includes('secret'));
});

test('avatarSignature ignores order, changes with items or colours; diffProfile ignores avatar URLs', () => {
  const a = { playerAvatarType: 'R15', assets: [{ id: 3 }, { id: 1 }], bodyColors: { headColorId: 1, torsoColorId: 2 } };
  const b = { playerAvatarType: 'R15', assets: [{ id: 1 }, { id: 3 }], bodyColors: { torsoColorId: 2, headColorId: 1 } };
  assert.strictEqual(L.avatarSignature(a), L.avatarSignature(b));
  assert.notStrictEqual(L.avatarSignature(a), L.avatarSignature({ ...a, assets: [{ id: 1 }] }));
  assert.notStrictEqual(L.avatarSignature(a), L.avatarSignature({ ...a, bodyColors: { headColorId: 9, torsoColorId: 2 } }));
  assert.deepStrictEqual(L.diffProfile({ name: 'a', avatarUrl: 'x' }, { name: 'a', avatarUrl: 'y' }), []);
});

test('rateServers: low ping + smooth fps wins, full servers dropped, missing values rank low', () => {
  const r = L.rateServers([
    { id: 'lag', playing: 5, maxPlayers: 12, ping: 40, fps: 30 },
    { id: 'full', playing: 12, maxPlayers: 12, ping: 20, fps: 60 },
    { id: 'best', playing: 8, maxPlayers: 12, ping: 45, fps: 59.9 },
    { id: 'far', playing: 3, maxPlayers: 12, ping: 260, fps: 60 },
    { id: 'empty', playing: 0, maxPlayers: 12 },
  ]);
  assert.deepStrictEqual(r.map((s) => s.id), ['best', 'far', 'empty', 'lag']);
  assert.deepStrictEqual(r.map((s) => s.label), ['Sehr gut', 'Schlecht', 'Schlecht', 'Schlecht']);
  assert.strictEqual(r[0].fps, 59.9);
});

test('recapDue: Sunday 20:00, caught up later if the PC was off, sent once', () => {
  const at = (d, h) => new Date(2026, 10, d, h).getTime(); // Nov 2026: Mon 23, Sun 29, Mon 30
  assert.strictEqual(L.recapDue(at(29, 19), 0), null); // Sun 19:00: this week not due, last week older than 2 days
  assert.strictEqual(L.recapDue(at(29, 20), 0), L.weekStart(at(29, 20))); // Sun 20:00: due
  assert.strictEqual(L.recapDue(at(30, 10), 0), L.weekStart(at(29, 12))); // PC was off Sunday: Monday sends last week
  assert.strictEqual(L.recapDue(at(30, 10), at(29, 21)), null); // already sent Sunday 21:00
  assert.strictEqual(L.recapDue(at(25, 10), at(22, 21)), null); // mid-week after last Sunday's recap: nothing
  assert.strictEqual(L.recapDue(at(25, 10), 0), null); // never sent before, mid-week: no old recap after an update
});

test('daySegments: a 25-hour DST day keeps its last hour', () => {
  const day = new Date(2026, 9, 25).getTime(); // Oct 25 2026: clocks go back in central Europe
  const next = new Date(2026, 9, 26).getTime();
  if (next - day === 24 * 3600e3) return; // this machine has no DST, nothing to check
  const s = [{ userId: 1, type: 1, start: next - 30 * M, end: next + 30 * M }];
  const seg = L.daySegments(s, 1, day);
  assert.strictEqual(seg[0].end, next); // ends at midnight, not at 23:00
});

test('predictOnline: typical start, later hour, unlikely, too little data', () => {
  const at = (d, h, m = 0) => new Date(2026, 10, d, h, m).getTime(); // November 2026
  // weekdays Nov 2-27 (Mon-Fri): online 16:30-18:00, plus 20:00-21:00 on 3 of 5 days
  const s = [];
  for (let d = 2; d <= 27; d++) {
    if ([0, 6].includes(new Date(2026, 10, d).getDay())) continue;
    s.push({ userId: 7, type: 1, start: at(d, 16, 30), end: at(d, 18) });
    if (d % 5 < 3) s.push({ userId: 7, type: 2, gameName: 'Blox', start: at(d, 20), end: at(d, 21) });
  }
  const since = at(1, 0);
  const mon = (h, m) => at(30, h, m); // Monday Nov 30
  const p1 = L.predictOnline(s, 7, mon(15, 50), since);
  assert.strictEqual(p1.kind, 'first');
  assert.strictEqual(new Date(p1.at).getHours() * 60 + new Date(p1.at).getMinutes(), 16 * 60 + 30);
  assert.ok(p1.chance > 0.95);
  const p2 = L.predictOnline(s, 7, mon(18, 30), since);
  assert.strictEqual(p2.kind, 'later');
  assert.strictEqual(new Date(p2.at).getHours(), 20);
  assert.ok(p2.chance > 0.5 && p2.chance < 0.7);
  assert.strictEqual(L.predictOnline(s, 7, mon(21, 30), since).kind, 'unlikely');
  assert.strictEqual(L.predictOnline(s, 7, mon(15, 0), at(27, 0)).kind, 'unknown'); // only 3 days of data
});

test('activityTrend: less than usual, more than usual, normal, too new', () => {
  const at = (d, h) => new Date(2026, 10, d, h).getTime(); // November 2026
  const mk = (perDayEarly, perDayLate) => {
    const s = [];
    for (let d = 1; d <= 29; d++) {
      const hours = d >= 23 ? perDayLate : perDayEarly; // Nov 23-29 = "this week"
      if (hours) s.push({ userId: 7, type: 2, gameName: 'Blox', start: at(d, 15), end: at(d, 15) + hours * 3600e3 });
    }
    return s;
  };
  const now = at(29, 23), since = at(1, 0);
  const less = L.activityTrend(mk(2, 1), 7, now, since);
  assert.ok(less && less.change < -0.45 && less.change > -0.55); // 7 h vs usual 14 h
  assert.ok(L.activityTrend(mk(1, 2), 7, now, since).change > 0.9);
  assert.strictEqual(L.activityTrend(mk(2, 2), 7, now, since), null); // same as usual
  assert.strictEqual(L.activityTrend(mk(2, 1), 7, now, at(20, 0)), null); // tracked for only 9 days
});

test('missingPerson: daily player gone 4 days, occasional player not flagged', () => {
  const at = (d, h) => new Date(2026, 10, d, h).getTime();
  const daily = [], rare = [];
  for (let d = 1; d <= 25; d++) daily.push({ userId: 7, type: 1, start: at(d, 16), end: at(d, 17) });
  for (let d = 1; d <= 25; d += 4) rare.push({ userId: 8, type: 1, start: at(d, 16), end: at(d, 17) });
  const m = L.missingPerson(daily, 7, at(29, 12), at(1, 0));
  assert.strictEqual(m.daysAway, 4);
  assert.ok(m.share > 0.95);
  assert.strictEqual(L.missingPerson(rare, 8, at(29, 12), at(1, 0)), null);
  assert.strictEqual(L.missingPerson(daily, 7, at(27, 12), at(1, 0)), null); // only 2 days away
});

test('same game under two language names counts once', () => {
  const s = [{ userId: 1, type: 2, universeId: 9, gameName: 'Cold War', start: 0, end: 1000 }, { userId: 1, type: 2, universeId: 9, gameName: 'Kalter Krieg', start: 2000, end: 3000 }];
  assert.deepStrictEqual(L.timeByGame(s, 1, 0, 5000), [{ game: 'Kalter Krieg', ms: 2000, universeId: 9 }]);
  const o = L.gamesOverview(s, [{ id: 1, displayName: 'A' }], 0, 5000);
  assert.strictEqual(o.length, 1); assert.strictEqual(o[0].ms, 2000);
});

test('addPlayerPoint keeps one point per hour and 8 days', () => {
  const H = 3600e3, l = [];
  L.addPlayerPoint(l, 10 * H + 60e3, 5); L.addPlayerPoint(l, 10 * H + 900e3, 7); L.addPlayerPoint(l, 11 * H, 9);
  assert.deepStrictEqual(l, [[10 * H, 7], [11 * H, 9]]);
  L.addPlayerPoint(l, 11 * H + 8 * 864e5, 1);
  assert.deepStrictEqual(l, [[11 * H, 9], [11 * H + 8 * 864e5, 1]]);
});

test('busyHours finds the fullest and emptiest hour', () => {
  const day = new Date(2026, 11, 1).getTime(), l = [];
  for (let h = 0; h < 24; h++) l.push([day + h * 3600e3, h === 19 ? 900 : h === 5 ? 10 : 100]);
  const b = L.busyHours(l);
  assert.strictEqual(b.peak, 19); assert.strictEqual(b.low, 5);
  assert.strictEqual(L.busyHours(l.slice(0, 20)), null);
});

test('badgeRanking counts only the time window', () => {
  const b = { 1: { log: [{ t: 10, n: 2 }, { t: 50, n: 3 }] }, 2: { log: [{ t: 60, n: 4 }] }, 3: { log: [{ t: 5, n: 9 }] }, 4: {} };
  assert.deepStrictEqual(L.badgeRanking(b, 20), [{ id: 2, n: 4 }, { id: 1, n: 3 }]);
});

test('detectGameUpdates: games that bump all the time are ignored', () => {
  const known = {}, shown = {}, bumps = {}, H = 3600e3, t0 = Date.parse('2026-12-01T00:00:00Z');
  L.detectGameUpdates(known, [{ universeId: 3, updated: new Date(t0).toISOString() }], shown, t0, bumps);
  let n = 0;
  for (let i = 1; i <= 60; i++) n += L.detectGameUpdates(known, [{ universeId: 3, updated: new Date(t0 + i * H).toISOString() }], shown, t0 + i * H, bumps).length;
  assert.strictEqual(n, 1); // only the very first bump, then it counts as noisy
});

test('detectGameUpdates: at most once a day per game', () => {
  const known = {}, shown = {}, t0 = Date.parse('2026-12-01T12:00:00Z'), H = 3600e3;
  L.detectGameUpdates(known, [{ universeId: 7, updated: '2026-12-01T10:00:00Z' }], shown, t0);
  assert.strictEqual(L.detectGameUpdates(known, [{ universeId: 7, updated: '2026-12-01T11:50:00Z' }], shown, t0).length, 1);
  assert.strictEqual(L.detectGameUpdates(known, [{ universeId: 7, updated: '2026-12-01T12:10:00Z' }], shown, t0 + H).length, 0);
  assert.strictEqual(L.detectGameUpdates(known, [{ universeId: 7, updated: '2026-12-02T12:30:00Z' }], shown, t0 + 25 * H).length, 1);
});

test('detectGameUpdates: first sight is silent, newer time reports once', () => {
  const known = {};
  assert.deepStrictEqual(L.detectGameUpdates(known, [{ universeId: 5, name: 'Blox', updated: '2026-11-26T07:00:00Z' }]), []);
  assert.deepStrictEqual(L.detectGameUpdates(known, [{ universeId: 5, name: 'Blox', updated: '2026-11-26T07:00:00Z' }]), []);
  const u = L.detectGameUpdates(known, [{ universeId: 5, name: 'Blox', updated: '2026-11-29T10:00:00Z' }, { universeId: 6, name: 'New', updated: '2026-11-29T10:00:00Z' }]);
  assert.deepStrictEqual(u.map((g) => g.name), ['Blox']);
});

test('pairTogether: overlap per pair in the same game, matches togetherTime', () => {
  const s = [
    { userId: 1, type: 2, universeId: 5, gameName: 'Blox', start: 0, end: 60 * M },
    { userId: 2, type: 2, universeId: 5, gameName: 'Blox', start: 30 * M, end: 90 * M },
    { userId: 3, type: 2, universeId: 5, gameName: 'Blox', start: 50 * M, end: 70 * M },
    { userId: 4, type: 2, universeId: 6, gameName: 'Adopt', start: 0, end: 90 * M },
    { userId: 2, type: 1, start: 0, end: 30 * M },
  ];
  const p = L.pairTogether(s, 0, 1e9);
  assert.deepStrictEqual(p.map((x) => [x.a, x.b, x.ms / M]), [[1, 2, 30], [1, 3, 10], [2, 3, 20]].sort((x, y) => y[2] - x[2]));
  assert.strictEqual(p.find((x) => x.a === 1 && x.b === 2).ms, L.togetherTime(s, 1, 0, 1e9).find((t) => t.id === 2).ms);
  assert.strictEqual(p[0].game, 'Blox');
});

test('comebackDays needs 5+ days away while the app was running', () => {
  const now = new Date(2026, 11, 20, 18).getTime(), last = new Date(2026, 11, 12, 20).getTime(), run = {};
  assert.strictEqual(L.comebackDays(last, now, run), 0); // app was off: unknown
  for (let d = 13; d < 20; d++) run[L.dayKey(new Date(2026, 11, d).getTime())] = 1;
  assert.strictEqual(L.comebackDays(last, now, run), 8);
  assert.strictEqual(L.comebackDays(new Date(2026, 11, 17).getTime(), now, run), 0);
});

test('gameStats: time per person and per hour of day', () => {
  const d = new Date(2026, 11, 1, 18, 30).getTime(), H = 3600e3;
  const s = [{ userId: 1, type: 2, universeId: 7, start: d, end: d + H }, { userId: 2, type: 2, universeId: 7, start: d, end: d + 2 * H }, { userId: 1, type: 2, universeId: 8, start: d, end: d + H }];
  const g = L.gameStats(s, 7, 0, d + 10 * H);
  assert.deepStrictEqual(g.people.map((p) => [p.id, p.ms / H]), [[2, 2], [1, 1]]);
  assert.deepStrictEqual([g.hours[18], g.hours[19], g.hours[20]].map((x) => x / 60000), [60, 90, 30]);
});

test('dayTotals splits over midnight', () => {
  const d = new Date(2026, 11, 1, 23, 0).getTime(), H = 3600e3;
  const m = L.dayTotals([{ userId: 1, type: 1, start: d, end: d + 2 * H }, { userId: 2, type: 1, start: d, end: d + H }], 1, 0, d + 9 * H);
  assert.deepStrictEqual(Object.values(m).map((x) => x / H), [1, 1]);
});

test('strongEdges keeps the top k per person', () => {
  const e = [{ a: 1, b: 2, ms: 9 }, { a: 1, b: 3, ms: 8 }, { a: 2, b: 3, ms: 7 }, { a: 1, b: 4, ms: 1 }];
  assert.deepStrictEqual(L.strongEdges(e, 1).map((x) => x.a + '-' + x.b), ['1-2', '1-3', '1-4']); // 1-4 kept: it is 4's strongest
  assert.strictEqual(L.strongEdges(e, 5).length, 4);
});

test('findGroups splits two cliques with a weak bridge', () => {
  const e = [{ a: 1, b: 2, ms: 10 }, { a: 2, b: 3, ms: 10 }, { a: 1, b: 3, ms: 10 }, { a: 4, b: 5, ms: 10 }, { a: 5, b: 6, ms: 10 }, { a: 4, b: 6, ms: 10 }, { a: 3, b: 4, ms: 1 }];
  const g = L.findGroups([1, 2, 3, 4, 5, 6, 7], e).map((x) => x.sort());
  assert.deepStrictEqual(g.sort(), [[1, 2, 3], [4, 5, 6]]);
});

test('market: parse Rolimons, 7-day change, drops, deals, alarms', () => {
  const items = L.parseRolimons({ items: {
    1: ['Fedora', 'CF', 400000, 460000, 460000, 4, 2, -1, -1, 1],
    2: ['Cheap Hat', '', 500, -1, 500, -1, -1, -1, -1, -1],
    3: ['Falling Crown', 'FC', 8000, -1, 9000, 2, 0, 1, -1, -1],
  } });
  assert.strictEqual(items[1].value, 460000);
  assert.strictEqual(items[3].value, 9000); // no own value -> default value
  assert.ok(items[3].projected && items[1].rare && !items[1].projected);
  const now = new Date(2026, 10, 29, 12).getTime();
  const weekAgo = L.dayKey(L.addDays(new Date(2026, 10, 29).getTime(), -7));
  const snaps = { [weekAgo]: { 1: 400000, 2: 1000, 3: 12000 } };
  assert.ok(Math.abs(L.priceChange(snaps, 3, 8000, now).pct + 1 / 3) < 1e-9);
  assert.strictEqual(L.priceChange({}, 3, 8000, now), null);
  assert.deepStrictEqual(L.findDrops(items, snaps, now).map((i) => i.id), [3]); // Cheap Hat ignored (worth < 1000)
  const deals = L.findDeals(items, { 1: 380000, 3: 8800 });
  assert.deepStrictEqual(deals.map((d) => d.id), [1]); // 380k vs 460k = 17 % off; 8800 vs 9000 is not a deal
  assert.deepStrictEqual(L.watchAlerts([{ assetId: 1, target: 390000 }, { assetId: 3, target: 5000 }], { 1: 380000, 3: 8800 }).map((w) => w.price), [380000]);
});

test('ownItemAlerts: silent first sight, value change, projected, RAP drop from the recent high', () => {
  const it = (value, rap, projected = false) => ({ 1: { id: 1, name: 'Crown', value, rap, projected } });
  let r = L.ownItemAlerts({}, it(1000, 1000), [1]);
  assert.deepStrictEqual(r.alerts, []);
  r = L.ownItemAlerts(r.next, it(1000, 1200), [1]); // RAP rises: new reference, no alert
  assert.deepStrictEqual(r.alerts, []);
  assert.strictEqual(r.next[1].rapRef, 1200);
  r = L.ownItemAlerts(r.next, it(900, 1000, true), [1]); // value changed, projected, RAP -16.7 % from 1200
  assert.deepStrictEqual(r.alerts.map((a) => a.kind).sort(), ['projected', 'rap', 'value']);
  r = L.ownItemAlerts(r.next, it(900, 990, true), [1]); // nothing new
  assert.deepStrictEqual(r.alerts, []);
  assert.deepStrictEqual(L.ownItemAlerts(r.next, {}, [1]).alerts, []); // item unknown to Rolimons: skipped
});

test('badges: first look remembers, later only new ones', () => {
  let r = L.newBadges(undefined, [5, 4, 3]);
  assert.deepStrictEqual(r.fresh, []);
  r = L.newBadges(r.seen, [7, 6, 5, 4]);
  assert.deepStrictEqual(r.fresh, [7, 6]);
  assert.deepStrictEqual(r.seen.slice(0, 3), [7, 6, 5]);
});

test('friend counts: one point per day, diff of friend lists', () => {
  const day = new Date(2026, 10, 30, 10).getTime();
  const list = [];
  L.addCount(list, day, 10, 50); L.addCount(list, day + 3600e3, 11, 50); L.addCount(list, day + 86400e3, 12, 51);
  assert.deepStrictEqual(list.map((p) => p.f), [11, 12]);
  assert.deepStrictEqual(L.friendDiff([1, 2, 3], [2, 3, 4]), { added: [4], removed: [1] });
});

test('week heatmap puts time on weekday and hour', () => {
  const mon = new Date(2026, 10, 30, 18, 30).getTime(); // a Monday
  const g = L.weekHeatmap([{ userId: 7, start: mon, end: mon + 60 * M }], 7, 0, Infinity);
  assert.strictEqual(g[0][18], 30 * M);
  assert.strictEqual(g[0][19], 30 * M);
  assert.strictEqual(g[1].reduce((a, b) => a + b), 0);
});

test('mass drop = outage guess, single people going offline is normal', () => {
  const users = { 1: { live: { type: 2 } }, 2: { live: { type: 1 } }, 3: { live: { type: 2 } }, 4: { live: { type: 1 } }, 5: { live: { type: 0 } } };
  const p = (ids) => [1, 2, 3, 4, 5].map((id) => ({ userId: id, userPresenceType: ids.includes(id) ? 0 : 2 }));
  assert.strictEqual(L.massDrop(users, p([1, 2, 3, 4, 5])), true);
  assert.strictEqual(L.massDrop(users, p([1, 5])), false);
  assert.strictEqual(L.massDrop({ 1: { live: { type: 2 } }, 2: { live: { type: 2 } } }, p([1, 2])), false); // too few to tell
});

test('csv escapes and defuses formulas', () => {
  const c = L.toCsv([['a;b', '=HYPERLINK("x")', 'ok']]);
  assert.strictEqual(c, '﻿"a;b";"\'=HYPERLINK(""x"")";ok\r\n');
});

test('release notes in the app language', () => {
  const body = 'Overview\r\n## 🆕 New in version 2.0\r\n- **A:** new\r\n\r\n## 🆕 Neu in Version 2.0\r\n- **A:** neu\r\n';
  assert.strictEqual(L.releaseNotes(body, 'en'), '- **A:** new');
  assert.strictEqual(L.releaseNotes(body, 'de'), '- **A:** neu');
  assert.strictEqual(L.releaseNotes('x\n## 🆕 Neu in Version 1\nalt', 'en'), 'alt'); // old pages: German only
  assert.strictEqual(L.releaseNotes('x\n## 🆕 New in version 1\nonly en', 'en'), 'only en');
});

test('together: different known servers are not together', () => {
  const live = (gameId) => ({ type: 2, universeId: 5, gameName: 'G', gameId });
  const users = { 1: { id: 1, live: live('a') }, 2: { id: 2, live: live('a') }, 3: { id: 3, live: live('b') }, 4: { id: 4, live: live(null) }, 5: { id: 5, live: live(null) } };
  const g = L.togetherGroups(users).map((x) => [x.ids.join(','), x.sameServer]);
  assert.deepStrictEqual(g, [['1,2', true], ['4,5', false]]); // 3 alone on server b
  assert.deepStrictEqual(L.togetherGroups({ 1: users[1], 4: users[4] }).map((x) => [x.ids.join(','), x.sameServer]), [['1,4', false]]); // one known: still counts
  // history: a server hop splits the session; overlap only counts on the same (or unknown) server
  const s = { users: { 7: { id: 7 } }, sessions: [] }, p = (srv) => [{ userId: 7, userPresenceType: 2, universeId: 5, placeId: 9, gameId: srv }];
  L.applyPresence(s, p('a'), {}, 0); L.applyPresence(s, p('a'), {}, 5 * M); L.applyPresence(s, p('b'), {}, 10 * M); L.applyPresence(s, p('b'), {}, 14 * M);
  assert.deepStrictEqual(s.sessions.map((x) => [x.srv, x.start, x.end]), [['a', 0, 10 * M], ['b', 10 * M, 14 * M]]);
  const other = { userId: 8, type: 2, universeId: 5, gameName: 'G', srv: 'a', start: 0, end: 20 * M };
  assert.strictEqual(L.pairTogether([...s.sessions, other], 0, 20 * M)[0].ms, 10 * M);
  assert.strictEqual(L.togetherTime([...s.sessions, other], 8, 0, 20 * M)[0].ms, 10 * M);
});

test('rateServer: names fps and ping problems, keeps full servers', () => {
  const r = L.rateServer({ id: 'x', playing: 12, maxPlayers: 12, ping: 300, fps: 30 });
  assert.deepStrictEqual(r.problems, ['fps', 'ping']);
  assert.strictEqual(r.label, 'Schlecht');
  assert.deepStrictEqual(L.rateServer({ id: 'y', playing: 5, maxPlayers: 12, ping: 50, fps: 60 }).problems, []);
});

test('lagging: 3 minutes under 45 fps, no gaps', () => {
  const at = (...fps) => fps.map((f, i) => ({ t: i * M, fps: f }));
  assert.strictEqual(L.lagging(at(60, 40, 30, 30, 40)), 35);
  assert.strictEqual(L.lagging(at(60, 40, 30, 30)), null); // only 2 minutes
  assert.strictEqual(L.lagging(at(30, 30, 30, 30, 50)), null); // recovered
  assert.strictEqual(L.lagging(at(30, 30, null, 30, 30)), null);
  assert.strictEqual(L.lagging([{ t: 0, fps: 30 }, { t: 9 * M, fps: 30 }, { t: 10 * M, fps: 30 }]), null); // gap
});

test('rememberServer: newest first, one entry per server, keeps the location', () => {
  let l = [];
  for (const id of ['a', 'b', 'c']) l = L.rememberServer(l, { gameId: id, t: 1 }, 2);
  assert.deepStrictEqual(l.map((s) => s.gameId), ['c', 'b']);
  l[1].loc = { city: 'Paris' };
  l = L.rememberServer(l, { gameId: 'b', t: 2 }, 2);
  assert.deepStrictEqual(l, [{ gameId: 'b', t: 2, loc: { city: 'Paris' } }, { gameId: 'c', t: 1 }]);
});

test('serverStats: places and lag per game, one entry per server', () => {
  const l = [], br = { cc: 'BR', continent: 'SA' }, de = { cc: 'DE', continent: 'EU' };
  L.noteServer(l, { gameId: 'a', placeId: 1, loc: br });
  L.noteServer(l, { gameId: 'b', placeId: 2, rootId: 1, loc: br });
  L.noteServer(l, { gameId: 'c', placeId: 1, loc: de });
  L.noteServer(l, { gameId: 'd', placeId: 9, loc: de }); // other game
  L.noteServer(l, { gameId: 'c', checked: true, lagged: true });
  L.noteServer(l, { gameId: 'a', checked: true });
  assert.deepStrictEqual(L.serverStats(l, 1), { places: [{ ...br, n: 2 }, { ...de, n: 1 }], checked: 2, lagged: 1, located: 3 });
  assert.strictEqual(L.serverStats(l, 5), null);
  L.noteServer(l, { gameId: 'e', placeId: 1 }, 3);
  assert.deepStrictEqual(l.map((s) => s.gameId), ['c', 'd', 'e']);
});

test('ownGameNews: first look is silent, then new games and updates', () => {
  const day = (n) => new Date(Date.UTC(2026, 0, n)).toISOString(), at = (n) => Date.UTC(2026, 0, n);
  const g = (universeId, created, updated) => ({ universeId, name: 'G' + universeId, created: day(created), updated: day(updated) });
  const rec = {}, shown = {};
  const ids = (r) => [r.fresh.map((x) => x.universeId), r.updated.map((x) => x.universeId)];
  assert.deepStrictEqual(ids(L.ownGameNews(rec, { games: [g(1, 1, 1)] }, shown, at(5))), [[], []]);
  assert.deepStrictEqual(ids(L.ownGameNews(rec, { games: [g(1, 1, 6), g(2, 6, 6)] }, shown, at(7))), [[2], [1]]);
  assert.deepStrictEqual(ids(L.ownGameNews(rec, { games: [g(1, 1, 6), g(2, 6, 6)] }, shown, at(8))), [[], []]);
  assert.deepStrictEqual(ids(L.ownGameNews(rec, { more: true, games: [g(3, 2, 2), g(4, 9, 9)] }, shown, at(10))), [[4], []]); // 3 is old, just moved up
});
