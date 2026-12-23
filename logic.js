// Pure logic without Electron, tested in logic.test.js
const MIN = 60000;
const GAP = 5 * MIN; // longer than this without a poll (PC asleep) = new session

// Roblox: 0 offline, 1 online, 2 in game, 3 studio, 4 invisible -> treated as offline
const normType = (t) => (t === 1 || t === 2 || t === 3 ? t : 0);

/** Updates users[].live and sessions in state, returns events for notifications. */
function applyPresence(state, presences, gameNames, now) {
  const events = [];
  for (const p of presences) {
    const u = state.users[p.userId];
    if (!u) continue;
    const type = normType(p.userPresenceType);
    const universeId = type === 2 ? p.universeId || null : null;
    const gameName = type === 2 ? (universeId ? gameNames[universeId] || `Spiel ${universeId}` : 'Unbekanntes Spiel') : null;
    const prev = u.live || { type: 0 };
    const open = u.openSession != null ? state.sessions[u.openSession] : null;
    const same = prev.type === type && (prev.universeId || null) === universeId;

    // server instance (only visible to friends when logged in) can change without a game change
    const server = type === 2 && p.gameId && p.placeId ? { gameId: p.gameId, joinPlaceId: p.placeId } : { gameId: null, joinPlaceId: null };
    if (same && open && now - open.end <= GAP) {
      open.end = now;
      if (server.gameId && open.srv && open.srv !== server.gameId) { // server hop: new session, so "together" can compare servers
        state.sessions.push({ userId: p.userId, type, universeId, gameName, srv: server.gameId, start: now, end: now });
        u.openSession = state.sessions.length - 1;
      } else if (server.gameId && type === 2) open.srv = server.gameId;
      Object.assign(u.live, server);
      continue;
    }
    if (same && !open && type === 0) continue;
    if (open) open.end = Math.min(now, open.end + GAP);
    u.openSession = null;
    if (type !== 0) {
      state.sessions.push({ userId: p.userId, type, universeId, gameName, ...(server.gameId && { srv: server.gameId }), start: now, end: now });
      u.openSession = state.sessions.length - 1;
    }
    u.live = { type, universeId, gameName, placeId: p.rootPlaceId || p.placeId || null, since: same ? prev.since : now, ...server };
    if (same) continue; // only a gap, no real change
    if (prev.type === 0) events.push({ userId: p.userId, kind: 'online', type, gameName });
    else if (type === 0) events.push({ userId: p.userId, kind: 'offline' });
    else if (type === 2) events.push({ userId: p.userId, kind: 'game', gameName });
  }
  return events;
}

const clip = (s, from, to) => Math.max(0, Math.min(s.end, to) - Math.max(s.start, from));
const mine = (sessions, userId) => sessions.filter((s) => s.userId === userId);

/** Time per game (ms), largest first. */
function timeByGame(sessions, userId, from, to) {
  const m = {};
  for (const s of mine(sessions, userId)) {
    if (s.type !== 2) continue;
    const d = clip(s, from, to);
    if (d > 0) { const e = (m[s.universeId || s.gameName] ??= { game: s.gameName, ms: 0, universeId: s.universeId || null }); e.ms += d; e.game = s.gameName; } // by id: Roblox names flip between languages
  }
  return Object.values(m).sort((a, b) => b.ms - a.ms);
}

function totals(sessions, userId, from, to) {
  let online = 0, inGame = 0;
  for (const s of mine(sessions, userId)) {
    const d = clip(s, from, to);
    online += d;
    if (s.type === 2) inGame += d;
  }
  return { online, inGame };
}

/** Segments of one day (local time) for the timeline. */
function daySegments(sessions, userId, dayStart) {
  const dayEnd = addDays(dayStart, 1); // 23 or 25 hours on DST days
  return mine(sessions, userId)
    .filter((s) => clip(s, dayStart, dayEnd) > 0)
    .map((s) => ({ start: Math.max(s.start, dayStart), end: Math.min(s.end, dayEnd), type: s.type, gameName: s.gameName }));
}

/** Average number of people online per hour of day (0-23) over `days` days. */
function hourProfile(sessions, userIds, from, to) {
  const ms = new Array(24).fill(0);
  const ids = new Set(userIds);
  for (const s of sessions) {
    if (!ids.has(s.userId)) continue;
    let t = Math.max(s.start, from);
    const end = Math.min(s.end, to);
    while (t < end) {
      const d = new Date(t);
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
      const stop = Math.min(next, end);
      ms[d.getHours()] += stop - t;
      t = stop;
    }
  }
  const days = Math.max(1, (to - from) / (24 * 60 * MIN));
  return ms.map((v) => v / (60 * MIN) / days);
}

/** Compares stored and fresh names, returns the changes. (Avatar: see avatarSignature, image URLs change randomly.) */
function diffProfile(old, fresh) {
  const out = [];
  for (const f of ['name', 'displayName']) {
    if (old[f] && fresh[f] && old[f] !== fresh[f]) out.push({ field: f, from: old[f], to: fresh[f] });
  }
  return out;
}

/** What someone wears: items, body colours, rig. Only changes when the avatar really changes. */
function avatarSignature(a) {
  if (!a) return null;
  const ids = (a.assets || []).map((x) => x.id).sort((x, y) => x - y).join(',');
  const colors = Object.entries(a.bodyColors || {}).sort().map(([k, v]) => `${k}=${v}`).join(',');
  return `${a.playerAvatarType}|${ids}|${colors}`;
}

/** Groups of 2+ tracked people in the same game. */
/** Both servers known and different: same game, but not together. */
const apart = (a, b) => !!(a.srv && b.srv && a.srv !== b.srv);

/**
 * People in the same game right now. Roblox only tells the server for friends with the login:
 * known different servers are split up; with just one known server (or none) everyone in the game counts.
 */
function togetherGroups(users) {
  const m = {};
  for (const u of Object.values(users)) {
    const l = u.live;
    if (l?.type !== 2 || !l.universeId) continue;
    (m[l.universeId] ??= { universeId: l.universeId, gameName: l.gameName, placeId: l.placeId, people: [] }).people.push(u);
  }
  const out = [];
  for (const { people, ...g } of Object.values(m)) {
    const srvs = [...new Set(people.map((u) => u.live.gameId).filter(Boolean))];
    const parts = srvs.length > 1
      ? [...srvs.map((s) => people.filter((u) => u.live.gameId === s)), people.filter((u) => !u.live.gameId)]
      : [people];
    for (const p of parts) {
      if (p.length < 2) continue;
      const ids = p.map((u) => u.id).sort((a, b) => a - b);
      const sameServer = p.every((u) => u.live.gameId && u.live.gameId === p[0].live.gameId);
      out.push({ ...g, ids, sameServer, key: `${g.universeId}:${ids.join(',')}` });
    }
  }
  return out;
}

/** Together-groups that were not there at the last poll. */
const newTogether = (groups, prevKeys) => groups.filter((g) => !prevKeys.includes(g.key));

/** One value point per person and day, the latest wins. */
function addValuePoint(history, userId, time, value, count) {
  const day = new Date(time).toDateString();
  const i = history.findIndex((p) => p.userId === userId && new Date(p.time).toDateString() === day);
  const point = { userId, time, value, count };
  if (i >= 0) history[i] = point; else history.push(point);
  return history;
}

/** "Max, Tim\nLena" -> ['Max', 'Tim', 'Lena'] (unique, max 100) */
const parseNames = (text) => [...new Set(String(text).split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean))].slice(0, 100);

const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }; // DST-safe
/** Monday 00:00 (local) of the week containing t */
const weekStart = (t) => { const d = new Date(dayStart(t)); return addDays(d.getTime(), -((d.getDay() + 6) % 7)); };

/** Online / in-game time for each of the 7 days starting at monday. */
function weekDays(sessions, userId, monday) {
  return Array.from({ length: 7 }, (_, i) => {
    const from = addDays(monday, i), to = addDays(monday, i + 1);
    return { day: from, ...totals(sessions, userId, from, to) };
  });
}

/** Longest continuous online stretch, longest/current day streak, favourite game ever. */
function records(sessions, userId, now, archivedLongest = null) {
  const own = mine(sessions, userId).sort((a, b) => a.start - b.start);
  let longest = archivedLongest ? { start: archivedLongest.start, end: archivedLongest.start + archivedLongest.ms } : null, cur = null;
  for (const s of own) {
    if (s.c) continue; // compacted day totals are not real stretches
    if (cur && s.start - cur.end <= GAP) cur.end = Math.max(cur.end, s.end);
    else { cur = { start: s.start, end: s.end }; }
    if (!longest || cur.end - cur.start > longest.end - longest.start) longest = { ...cur };
  }
  const days = new Set();
  for (const s of own) for (let d = dayStart(s.start); d < s.end; d = addDays(d, 1)) if (clip(s, d, addDays(d, 1)) >= MIN) days.add(d);
  const sorted = [...days].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const d of sorted) { run = prev != null && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  let current = 0;
  for (let d = days.has(dayStart(now)) ? dayStart(now) : addDays(dayStart(now), -1); days.has(d); d = addDays(d, -1)) current++;
  const fav = timeByGame(sessions, userId, 0, Infinity)[0] || null;
  return { longest: longest && longest.end > longest.start ? { start: longest.start, ms: longest.end - longest.start } : null, bestStreak: best, currentStreak: current, favGame: fav };
}

/** Weekly summary lines for Discord, most active first. */
function weeklyRecap(sessions, users, from, to) {
  return users
    .map((u) => {
      const t = totals(sessions, u.id, from, to);
      const top = timeByGame(sessions, u.id, from, to)[0];
      return { name: u.displayName, online: t.online, inGame: t.inGame, top: top?.game || null };
    })
    .filter((r) => r.online >= MIN)
    .sort((a, b) => b.online - a.online);
}

/** True the first time a key is seen on a (local) day; remembers it in `seen` and forgets older days. */
function firstToday(seen, key, now) {
  const today = new Date(now).toDateString();
  for (const k of Object.keys(seen)) if (seen[k] !== today) delete seen[k];
  if (seen[key] === today) return false;
  seen[key] = today;
  return true;
}

/** Games of all tracked people in [from, to): hours, who plays, and the same span before for the trend. */
function gamesOverview(sessions, users, from, to) {
  const prevFrom = from - (to - from);
  const names = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
  const g = {};
  for (const s of sessions) {
    if (s.type !== 2 || !(s.userId in names)) continue;
    const cur = clip(s, from, to), prev = clip(s, prevFrom, from);
    if (!cur && !prev) continue;
    const e = (g[s.universeId || s.gameName] ??= { game: s.gameName, ms: 0, prevMs: 0, by: {} });
    e.game = s.gameName; // newest name wins
    e.universeId ??= s.universeId || null;
    e.ms += cur;
    e.prevMs += prev;
    if (cur) e.by[s.userId] = (e.by[s.userId] || 0) + cur;
  }
  return Object.values(g)
    .filter((e) => e.ms > 0)
    .map(({ by, ...e }) => ({ ...e, players: Object.entries(by).map(([id, ms]) => ({ id: Number(id), name: names[id], ms })).sort((a, b) => b.ms - a.ms) }))
    .sort((a, b) => b.ms - a.ms);
}

/** Online / in-game per week, from the week of `since` up to now (at most `max` weeks, newest kept). */
function weekTotals(sessions, userId, since, now, max = 52) {
  const weeks = [];
  for (let m = weekStart(since); m <= now; m = addDays(m, 7)) weeks.push({ monday: m, ...totals(sessions, userId, m, addDays(m, 7)) });
  return weeks.slice(-max);
}

/** userId -> end of the latest session (when they were last seen online). */
function lastSeen(sessions) {
  const m = {};
  for (const s of sessions) if (!(m[s.userId] >= s.end)) m[s.userId] = s.end;
  return m;
}

/** Longest continuous stretch per user in a list of (detailed) sessions. */
function longestStretches(sessions) {
  const by = {};
  for (const s of [...sessions].sort((a, b) => a.start - b.start)) {
    const b = (by[s.userId] ??= { cur: null, best: null });
    if (b.cur && s.start - b.cur.end <= GAP) b.cur.end = Math.max(b.cur.end, s.end);
    else b.cur = { start: s.start, end: s.end };
    if (!b.best || b.cur.end - b.cur.start > b.best.ms) b.best = { start: b.cur.start, ms: b.cur.end - b.cur.start };
  }
  return Object.fromEntries(Object.entries(by).map(([id, b]) => [id, b.best]));
}

/**
 * Time spent in the same game at the same time as `meId`, per other person.
 * -> [{ id, ms, games: [{ game, universeId, ms }] }] most first
 */
function togetherTime(sessions, meId, from, to) {
  const byGame = {};
  for (const s of sessions) {
    if (s.type !== 2 || s.c || !clip(s, from, to)) continue;
    (byGame[s.universeId || s.gameName] ??= []).push(s);
  }
  const out = {};
  for (const list of Object.values(byGame)) {
    const mineHere = list.filter((s) => s.userId === meId);
    if (!mineHere.length) continue;
    for (const o of list) {
      if (o.userId === meId) continue;
      for (const m of mineHere) {
        if (apart(m, o)) continue;
        const ov = Math.max(0, Math.min(m.end, o.end, to) - Math.max(m.start, o.start, from));
        if (!ov) continue;
        const e = (out[o.userId] ??= { id: o.userId, ms: 0, games: {} });
        e.ms += ov;
        const g = (e.games[o.universeId || o.gameName] ??= { game: o.gameName, universeId: o.universeId || null, ms: 0 });
        g.ms += ov;
      }
    }
  }
  return Object.values(out)
    .map((e) => ({ ...e, games: Object.values(e.games).sort((a, b) => b.ms - a.ms) }))
    .sort((a, b) => b.ms - a.ms);
}

/** Adds together-time results into an archive {otherId: {ms, games: {name: {game, universeId, ms}}}}. */
function addTogether(archive, results) {
  for (const r of results) {
    const a = (archive[r.id] ??= { ms: 0, games: {} });
    a.ms += r.ms;
    for (const g of r.games) { const x = (a.games[g.game] ??= { game: g.game, universeId: g.universeId, ms: 0 }); x.ms += g.ms; }
  }
  return archive;
}

/** Merges detailed results with the archive (for "Gesamt"). */
function mergeTogether(results, archive) {
  const m = {};
  addTogether(m, results);
  for (const [id, a] of Object.entries(archive || {})) addTogether(m, [{ id, ms: a.ms, games: Object.values(a.games) }]);
  return Object.entries(m).map(([id, a]) => ({ id: Number(id), ms: a.ms, games: Object.values(a.games).sort((x, y) => y.ms - x.ms) })).sort((a, b) => b.ms - a.ms);
}

/**
 * Sessions that ended before `cutoff` become one block per person/day/type/game (start at local midnight).
 * Totals per day/week/game stay exactly the same; the file stays small.
 * Returns the old detailed sessions so the caller can archive longest stretches / together time first.
 */
function compactSessions(sessions, cutoff) {
  const old = [], keep = [], blocks = {};
  for (const s of sessions) (s.end < cutoff && !s.c ? old : keep).push(s);
  for (const s of old) {
    for (let d = dayStart(s.start); d < s.end; d = addDays(d, 1)) {
      const ms = clip(s, d, addDays(d, 1));
      if (!ms) continue;
      const k = [s.userId, d, s.type, s.gameName || ''].join('|');
      const b = (blocks[k] ??= { userId: s.userId, type: s.type, universeId: s.universeId || null, gameName: s.gameName || null, start: d, end: d, c: 1 });
      b.end += ms;
    }
  }
  return { sessions: [...Object.values(blocks).sort((a, b) => a.start - b.start), ...keep], old };
}

/** Average fps of the current lag phase (every value under 45 for 3 minutes, no big gaps), or null. points: [{ t, fps }]. */
function lagging(points) {
  const run = [];
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    if (p.fps == null || p.fps >= 45 || (run.length && run.at(-1).t - p.t > 3 * MIN)) break;
    run.push(p);
  }
  if (run.length < 3 || run[0].t - run.at(-1).t < 3 * MIN - 5000) return null; // polls are not exactly a minute apart
  return Math.round(run.reduce((a, p) => a + p.fps, 0) / run.length);
}

/** Puts the server I'm on at the front of the list (newest first, one entry per server). */
function rememberServer(list, s, max = 10) {
  const old = list.find((x) => x.gameId === s.gameId);
  return [{ ...old, ...s }, ...list.filter((x) => x !== old)].slice(0, max);
}

/** Adds what is known about a server I was on; one entry per server, oldest first. */
function noteServer(list, s, max = 300) {
  const old = list.find((x) => x.gameId === s.gameId);
  if (old) Object.assign(old, s); else list.push(s);
  if (list.length > max) list.splice(0, list.length - max);
}

/** My last 50 servers of a game: where they stood and how many lagged; null without data. */
function serverStats(list, placeId) {
  const mine = list.filter((s) => s.placeId === placeId || s.rootId === placeId).slice(-50);
  const places = {};
  for (const { loc } of mine) if (loc?.cc) (places[loc.cc] ??= { cc: loc.cc, continent: loc.continent, n: 0 }).n++;
  const r = { places: Object.values(places).sort((a, b) => b.n - a.n), checked: mine.filter((s) => s.checked).length, lagged: mine.filter((s) => s.lagged).length };
  r.located = r.places.reduce((a, p) => a + p.n, 0);
  return r.located || r.checked ? r : null;
}

/**
 * What changed in someone's own games since the last look. rec ({ at, known, bumps }) is updated;
 * the first look only remembers. reported is shared with the other game updates, so a game is never told twice a day.
 */
function ownGameNews(rec, { games, more }, reported, now) {
  const first = !rec.known;
  rec.known ??= {};
  // over 50 games: one that was deleted lets an old one move into the list, so only really new ones count
  const fresh = first ? [] : games.filter((g) => !(g.universeId in rec.known) && (!more || Date.parse(g.created) > rec.at));
  const updated = detectGameUpdates(rec.known, games, reported, now, rec.bumps ??= {});
  rec.at = now;
  return { fresh, updated };
}

/** Rates one server (see rateServers) and names its problem: fps = server stutters, ping = players lag. */
function rateServer(s) {
  const ping = Number.isFinite(s.ping) && s.ping > 0 ? Math.round(s.ping) : null;
  const fps = Number.isFinite(s.fps) ? Math.min(60, s.fps) : null;
  const score = (ping ?? 200) + (60 - (fps ?? 45)) * 15 + (s.playing === 0 ? 40 : 0); // empty: values not meaningful
  const label = ping != null && fps != null && ping < 80 && fps >= 58 ? 'Sehr gut'
    : ping != null && fps != null && ping < 150 && fps >= 55 ? 'Gut'
    : ping != null && fps != null && ping < 250 && fps >= 45 ? 'Mittel' : 'Schlecht';
  const problems = [...(fps != null && fps < 45 ? ['fps'] : []), ...(ping != null && ping >= 250 ? ['ping'] : [])];
  return { id: s.id, playing: s.playing, maxPlayers: s.maxPlayers, ping, fps: fps == null ? null : Math.round(fps * 10) / 10, score: Math.round(score), label, problems };
}

/**
 * Rates public servers: lower score = better. Ping is Roblox's average ping of the players on that server,
 * fps shows how smoothly the server runs (60 = perfect). Full servers are dropped.
 */
function rateServers(servers) {
  return servers
    .filter((s) => s.playing < s.maxPlayers)
    .map(rateServer)
    .sort((a, b) => a.score - b.score);
}

/**
 * Which week's recap is due (its Monday), or null. A week is due from Sunday 20:00;
 * if the PC was off then, the last week's recap is still sent later (once).
 */
function recapDue(now, lastRecap) {
  let monday = weekStart(now);
  if (now < addDays(monday, 6) + 20 * 60 * MIN) monday = addDays(monday, -7); // this week's Sunday 20:00 not reached yet
  const due = addDays(monday, 6) + 20 * 60 * MIN;
  if ((lastRecap || 0) >= due) return null;
  return now - due <= 2 * 24 * 60 * MIN ? monday : null; // catch up a missed Sunday for 2 days, never older weeks
}

/**
 * When will someone probably come online today? Looks at the last 28 days (same kind of day: weekday or weekend,
 * if there are enough of them). Returns
 *   { kind: 'first', at, chance }   usually first online at `at` (still ahead today), chance = share of days online
 *   { kind: 'later', at, chance }   typical start passed, but often online in that later hour
 *   { kind: 'unlikely' }            nothing typical left today
 *   { kind: 'unknown' }             fewer than 5 days of data
 */
function predictOnline(sessions, userId, now, since) {
  const today = dayStart(now);
  const isWeekend = (t) => [0, 6].includes(new Date(t).getDay());
  const firstDay = Math.max(dayStart(since || 0), addDays(today, -28));
  const allDays = [];
  for (let d = firstDay; d < today; d = addDays(d, 1)) allDays.push(d);
  const sameKind = allDays.filter((d) => isWeekend(d) === isWeekend(today));
  const days = sameKind.length >= 4 ? sameKind : allDays;
  if (days.length < 5) return { kind: 'unknown' };
  const own = sessions.filter((x) => x.userId === userId && !x.c && x.end > firstDay);
  const firsts = []; // minutes after midnight of the first online moment, per day with activity
  const hourDays = new Array(24).fill(0); // on how many days the person was online (10+ min) in that hour
  for (const d of days) {
    const next = addDays(d, 1);
    const that = own.filter((x) => x.end > d && x.start < next);
    if (!that.length) continue;
    firsts.push((Math.max(d, Math.min(...that.map((x) => x.start))) - d) / MIN);
    for (let h = 0; h < 24; h++) {
      const hs = d + h * 60 * MIN; // fine for this purpose even on DST days
      if (that.reduce((a, x) => a + clip(x, hs, hs + 60 * MIN), 0) >= 10 * MIN) hourDays[h]++;
    }
  }
  if (!firsts.length) return { kind: 'unlikely' };
  firsts.sort((a, b) => a - b);
  const median = firsts[Math.floor(firsts.length / 2)];
  const chance = firsts.length / days.length;
  const at = today + Math.round(median) * MIN;
  if (at > now) return { kind: 'first', at, chance };
  const hourNow = new Date(now).getHours();
  for (let h = hourNow + 1; h < 24; h++) {
    const p = hourDays[h] / days.length;
    if (p >= 0.4) return { kind: 'later', at: today + h * 60 * MIN, chance: p };
  }
  return { kind: 'unlikely' };
}

/**
 * Is someone playing much more or less than usual? Last 7 days against the weekly average of the 3 weeks before.
 * Needs 14+ days of data and about an hour a week; returns null when there is nothing worth showing (< 30 % change).
 */
function activityTrend(sessions, userId, now, since) {
  const today = dayStart(now);
  if (addDays(dayStart(since || now), 14) > today) return null;
  const weekFrom = addDays(today, -6);
  const thisWeek = totals(sessions, userId, weekFrom, now).online;
  const prevFrom = Math.max(addDays(weekFrom, -21), dayStart(since));
  const prevWeeks = (weekFrom - prevFrom) / (7 * 24 * 60 * MIN);
  if (prevWeeks < 1) return null;
  const usual = totals(sessions, userId, prevFrom, weekFrom).online / prevWeeks;
  if (Math.max(usual, thisWeek) < 60 * MIN) return null;
  const change = usual ? (thisWeek - usual) / usual : 1;
  return Math.abs(change) >= 0.3 ? { change, thisWeek, usual } : null;
}

/**
 * Someone who was online on most days (70 %+ of the 21 days before they vanished) and has now been away 3+ days.
 * Returns { daysAway, share, lastSeen } or null.
 */
function missingPerson(sessions, userId, now, since) {
  let last = 0;
  for (const x of sessions) if (x.userId === userId && x.end > last) last = x.end;
  if (!last) return null;
  const daysAway = Math.round((dayStart(now) - dayStart(last)) / (24 * 60 * MIN));
  if (daysAway < 3) return null;
  const lastDay = dayStart(last);
  const from = Math.max(addDays(lastDay, -20), dayStart(since || 0));
  const days = [];
  for (let d = from; d <= lastDay; d = addDays(d, 1)) days.push(d);
  if (days.length < 7) return null; // too little history to call it unusual
  const active = days.filter((d) => totals(sessions, userId, d, addDays(d, 1)).online >= 5 * MIN).length;
  const share = active / days.length;
  return share >= 0.7 ? { daysAway, share, lastSeen: last } : null;
}

/**
 * New game updates: games whose "updated" time is newer than the one we knew. The first time a game is seen,
 * its time is only remembered (no alarm). Mutates `known` (universeId -> ISO time).
 */
// some games bump "updated" every hour or so (live config, auto-publish): report a game at most once a day
// games whose time moves 3+ times in a day are not really updating (auto-publish): never reported
function detectGameUpdates(known, games, reported = {}, now = Date.now(), bumps = {}) {
  const out = [];
  for (const g of games) {
    if (!g.updated) continue;
    const before = known[g.universeId];
    known[g.universeId] = g.updated;
    if (!before || !(Date.parse(g.updated) > Date.parse(before))) continue;
    const b = (bumps[g.universeId] = [...(bumps[g.universeId] || []).filter((t) => t > now - 864e5), now]);
    if (b.length >= 3) continue;
    if (now - (reported[g.universeId] || 0) >= 864e5) { reported[g.universeId] = now; out.push(g); }
  }
  for (const id of Object.keys(bumps)) if (!bumps[id].some((t) => t > now - 864e5)) delete bumps[id];
  return out;
}

/** Days someone was away (0 if < 5, or if the app itself was off most of those days: then we just don't know). */
function comebackDays(lastEnd, now, runDays) {
  if (!lastEnd) return 0;
  const days = Math.round((dayStart(now) - dayStart(lastEnd)) / 864e5);
  if (days < 5) return 0;
  let ran = 0;
  for (let d = addDays(dayStart(lastEnd), 1); d < dayStart(now); d = addDays(d, 1)) if (runDays[dayKey(d)]) ran++;
  return ran >= (days - 1) * 0.7 ? days : 0;
}

/** One game, all tracked people: time per person (+ last time played) and per local hour of day. */
function gameStats(sessions, universeId, from, to) {
  const people = {}, hours = Array(24).fill(0);
  for (const s of sessions) {
    if (s.type !== 2 || s.universeId !== universeId) continue;
    const p = (people[s.userId] ??= { id: s.userId, ms: 0, last: 0 });
    p.last = Math.max(p.last, s.end);
    const ms = clip(s, from, to);
    if (!ms) continue;
    p.ms += ms;
    if (s.c) continue; // day blocks have no real clock time
    for (let t = Math.max(s.start, from); t < Math.min(s.end, to);) {
      const d = new Date(t), next = Math.min(new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime(), s.end, to);
      hours[d.getHours()] += next - t;
      t = next;
    }
  }
  return { people: Object.values(people).sort((a, b) => b.ms - a.ms || b.last - a.last), hours };
}

/** Online time per local day -> { [dayStart]: ms } */
function dayTotals(sessions, userId, from, to) {
  const m = {};
  for (const s of sessions) {
    if (s.userId !== userId || s.end <= from || s.start >= to) continue;
    for (let d = dayStart(Math.max(s.start, from)); d < Math.min(s.end, to); d = addDays(d, 1)) {
      const ms = clip(s, d, addDays(d, 1));
      if (ms) m[d] = (m[d] || 0) + ms;
    }
  }
  return m;
}

/** Player count of a game, one point per hour, last 8 days. list: [[hourStart, players]] (changed in place). */
function addPlayerPoint(list, t, n) {
  const h = Math.floor(t / 3600e3) * 3600e3;
  if (list.length && list.at(-1)[0] === h) list.at(-1)[1] = n; else list.push([h, n]);
  while (list.length && list[0][0] < h - 8 * 864e5) list.shift();
  return list;
}
/** Average players per local hour of day -> { peak, low, avg[24] }; null until every hour was seen once. */
function busyHours(list) {
  const sum = Array(24).fill(0), cnt = Array(24).fill(0);
  for (const [t, n] of list) { const h = new Date(t).getHours(); sum[h] += n; cnt[h]++; }
  if (cnt.includes(0)) return null;
  const avg = sum.map((s, i) => s / cnt[i]);
  return { peak: avg.indexOf(Math.max(...avg)), low: avg.indexOf(Math.min(...avg)), avg };
}

/** Most new badges since `from` -> [{ id, n }], most first (people with 0 left out). */
function badgeRanking(badges, from) {
  return Object.entries(badges || {}).map(([id, b]) => ({ id: Number(id), n: (b.log || []).filter((x) => x.t >= from).reduce((a, x) => a + x.n, 0) }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
}

/** Time every pair of people spent in the same game at the same time -> [{ a, b, ms }] (a < b), most first. */
function pairTogether(sessions, from, to) {
  const byGame = {};
  for (const x of sessions) if (x.type === 2 && !x.c && clip(x, from, to)) (byGame[x.universeId || x.gameName] ??= []).push(x);
  const pairs = {};
  for (const list of Object.values(byGame)) {
    list.sort((p, q) => p.start - q.start);
    const active = [];
    for (const x of list) {
      for (let i = active.length - 1; i >= 0; i--) if (active[i].end <= x.start) active.splice(i, 1); // sweep: drop what ended
      for (const y of active) {
        if (y.userId === x.userId || apart(x, y)) continue;
        const ov = Math.max(0, Math.min(x.end, y.end, to) - Math.max(x.start, y.start, from));
        if (!ov) continue;
        const k = x.userId < y.userId ? `${x.userId}:${y.userId}` : `${y.userId}:${x.userId}`;
        const pr = (pairs[k] ??= { ms: 0, games: {} });
        pr.ms += ov;
        pr.games[x.gameName] = (pr.games[x.gameName] || 0) + ov;
      }
      active.push(x);
    }
  }
  return Object.entries(pairs).map(([k, { ms, games }]) => {
    const [a, b] = k.split(':').map(Number);
    return { a, b, ms, game: Object.entries(games).sort((p, q) => q[1] - p[1])[0]?.[0] || null };
  }).sort((p, q) => q.ms - p.ms);
}

/** Keep an edge only if it is among the k strongest of at least one of its two people (edges sorted strongest first). */
function strongEdges(edges, k) {
  const n = {};
  return edges.filter((e) => {
    const keep = (n[e.a] || 0) < k || (n[e.b] || 0) < k;
    n[e.a] = (n[e.a] || 0) + 1; n[e.b] = (n[e.b] || 0) + 1;
    return keep;
  });
}

/** Cliques: weighted label propagation, deterministic. -> [[ids...], ...] biggest first; groups of 1 left out. */
function findGroups(ids, edges) {
  const label = Object.fromEntries(ids.map((id) => [id, id]));
  const nb = {};
  for (const e of edges) { (nb[e.a] ??= []).push([e.b, e.ms]); (nb[e.b] ??= []).push([e.a, e.ms]); }
  const order = [...ids].sort((a, b) => a - b);
  for (let round = 0; round < 20; round++) {
    let changed = false;
    for (const id of order) {
      const w = {};
      for (const [o, ms] of nb[id] || []) w[label[o]] = (w[label[o]] || 0) + ms;
      const best = Object.entries(w).sort((p, q) => q[1] - p[1] || p[0] - q[0])[0];
      if (best && Number(best[0]) !== label[id]) { label[id] = Number(best[0]); changed = true; }
    }
    if (!changed) break;
  }
  const g = {};
  for (const id of ids) (g[label[id]] ??= []).push(id);
  return Object.values(g).filter((x) => x.length > 1).sort((p, q) => q.length - p.length);
}

// ---------- Market (limiteds) ----------
/** Rolimons item list -> { id: { name, acronym, rap, value, demand, trend, projected, hyped, rare } }.
 *  Rolimons row: [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare], -1 = none. */
function parseRolimons(json) {
  const out = {};
  for (const [id, r] of Object.entries(json?.items || {})) {
    if (!Array.isArray(r)) continue;
    const [name, acronym, rap, value, def, demand, trend, projected, hyped, rare] = r;
    out[id] = { id: Number(id), name, acronym: acronym || '', rap: rap > 0 ? rap : 0, value: value > 0 ? value : def > 0 ? def : rap > 0 ? rap : 0, demand, trend, projected: projected === 1, hyped: hyped === 1, rare: rare === 1 };
  }
  return out;
}

const dayKey = (t) => new Date(t).toLocaleDateString('sv-SE'); // YYYY-MM-DD, local

/** RAP change against the snapshot about `days` ago (closest of days..days-3 that exists). -> { pct, days } or null */
function priceChange(snaps, id, rapNow, now, days = 7) {
  for (let back = days; back >= days - 3; back--) {
    const old = snaps?.[dayKey(addDays(dayStart(now), -back))]?.[id];
    if (old > 0 && rapNow > 0) return { pct: (rapNow - old) / old, days: back };
  }
  return null;
}

/** Limiteds whose RAP fell 15 %+ within about a week (worth 1000+ R$, so no junk). Biggest drop first. */
function findDrops(items, snaps, now) {
  return Object.values(items)
    .filter((i) => i.value >= 1000)
    .map((i) => ({ ...i, change: priceChange(snaps, i.id, i.rap, now) }))
    .filter((i) => i.change && i.change.pct <= -0.15)
    .sort((a, b) => a.change.pct - b.change.pct);
}

/** Items offered 15 %+ below their value right now. `lowest` = { id: cheapest offer }. Biggest discount first. */
function findDeals(items, lowest) {
  return Object.values(items)
    .map((i) => ({ ...i, lowest: lowest[i.id] || 0 }))
    .filter((i) => i.lowest > 0 && i.value > 0 && i.lowest <= i.value * 0.85)
    .map((i) => ({ ...i, discount: 1 - i.lowest / i.value }))
    .sort((a, b) => b.discount - a.discount);
}

/** Watchlist entries whose current price is at or below the wish price. `prices` = { assetId: price }. */
const watchAlerts = (watch, prices) => watch.filter((w) => prices[w.assetId] > 0 && w.target > 0 && prices[w.assetId] <= w.target)
  .map((w) => ({ ...w, price: prices[w.assetId] }));

/**
 * Changes worth telling about for your own limiteds: Rolimons changed the value, the item became "projected",
 * or the RAP fell 15 %+ since the last alert / since first seen. First sight of an item only remembers it.
 * -> { alerts: [{ id, name, kind: 'value'|'projected'|'rap', from, to }], next }  (next = what to remember)
 */
function ownItemAlerts(prev, items, ids) {
  const alerts = [], next = {};
  for (const id of ids) {
    const r = items[id];
    if (!r) continue;
    const p = prev[id];
    const n = { value: r.value, projected: r.projected, rapRef: p ? p.rapRef : r.rap };
    if (p) {
      if (p.value > 0 && r.value !== p.value) alerts.push({ id: r.id, name: r.name, kind: 'value', from: p.value, to: r.value });
      if (r.projected && !p.projected) alerts.push({ id: r.id, name: r.name, kind: 'projected' });
      if (p.rapRef > 0 && r.rap <= p.rapRef * 0.85) { alerts.push({ id: r.id, name: r.name, kind: 'rap', from: p.rapRef, to: r.rap }); n.rapRef = r.rap; }
      else if (r.rap > p.rapRef) n.rapRef = r.rap; // measure drops from the recent high
    }
    next[id] = n;
  }
  return { alerts, next };
}

/** '1.10.0' > '1.9.2' -> true (plain x.y.z versions) */
const isNewer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};

const WEBHOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

// ---------- Badges, friends, heatmap, outage, export ----------
/** Badge IDs not seen before. The first look only remembers what is there (no flood of old badges). */
function newBadges(seen, latestIds) {
  if (!seen) return { fresh: [], seen: latestIds.slice(0, 200) };
  const known = new Set(seen);
  const fresh = latestIds.filter((id) => !known.has(id));
  return { fresh, seen: [...fresh, ...seen].slice(0, 200) };
}

/** One friends/followers point per day (the latest value of the day wins), at most ~1 year. */
function addCount(list, t, friends, followers) {
  const d = dayKey(t);
  if (list.at(-1)?.d === d) list.pop();
  list.push({ d, t, f: friends, fo: followers });
  if (list.length > 400) list.splice(0, list.length - 400);
  return list;
}

const friendDiff = (prev, now) => { const p = new Set(prev), n = new Set(now); return { added: now.filter((id) => !p.has(id)), removed: prev.filter((id) => !n.has(id)) }; };

/** ms online per weekday (0 = Monday) and hour: 7 x 24 */
function weekHeatmap(sessions, userId, from, to) {
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const s of sessions) {
    if (s.userId !== userId || s.end <= from || s.start >= to) continue;
    let t = Math.max(s.start, from);
    const end = Math.min(s.end, to);
    while (t < end) {
      const d = new Date(t);
      const stop = Math.min(new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime(), end);
      grid[(d.getDay() + 6) % 7][d.getHours()] += stop - t;
      t = stop;
    }
  }
  return grid;
}

/** Roblox outage guess: most of the people who were online go offline in the same minute. */
function massDrop(users, presences) {
  let was = 0, dropped = 0;
  for (const p of presences) {
    const u = users[p.userId];
    if (!u?.live?.type) continue;
    was++;
    if (!normType(p.userPresenceType)) dropped++;
  }
  return dropped >= 3 && dropped / was >= 0.75;
}

/** Excel-friendly CSV (German Excel: ";" and a BOM). Cells starting with = + - @ are defused. */
function toCsv(rows) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

/**
 * The "what's new" part of a release page for the app's language. Pages end with
 * "## 🆕 New in version X" (English) and then "## 🆕 Neu in Version X" (German); older pages have only the German one.
 */
function releaseNotes(body, lang) {
  const t = String(body || '').replace(/\r/g, '');
  const de = t.split(/^## 🆕 Neu in Version[^\n]*\n/m).at(-1);
  const en = t.match(/^## 🆕 New in version[^\n]*\n([\s\S]*?)(?=^## 🆕 Neu in Version|$(?![\s\S]))/m);
  return ((lang === 'en' && en ? en[1] : de) || '').trim().slice(0, 1200);
}

module.exports = { noteServer, serverStats, ownGameNews, lagging, rememberServer, rateServer, comebackDays, gameStats, dayTotals, strongEdges, findGroups, addPlayerPoint, busyHours, badgeRanking, releaseNotes, newBadges, addCount, friendDiff, weekHeatmap, massDrop, toCsv, applyPresence, timeByGame, totals, daySegments, hourProfile, diffProfile, togetherGroups, newTogether, addValuePoint, parseNames, avatarSignature, rateServers, weekStart, addDays, weekDays, records, weeklyRecap, firstToday, recapDue, predictOnline, activityTrend, missingPerson, detectGameUpdates, pairTogether, parseRolimons, dayKey, priceChange, findDrops, findDeals, watchAlerts, ownItemAlerts, isNewer, gamesOverview, weekTotals, lastSeen, longestStretches, togetherTime, addTogether, mergeTogether, compactSessions, WEBHOOK_RE, MIN };
