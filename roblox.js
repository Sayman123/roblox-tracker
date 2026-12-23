// Roblox web APIs. Works without login; with the user's own cookie some read-only calls unlock (only write call: unfriend, on the user's click).
const JSON_H = { 'Content-Type': 'application/json', Accept: 'application/json' };

let cookie = null; // .ROBLOSECURITY, only ever kept in memory here
let onExpired = () => {};
let csrf = ''; // Roblox wants a CSRF token on POSTs and hands one out with the first 403
function setAuth(c, expiredCb) { cookie = c || null; if (expiredCb) onExpired = expiredCb; }

// the cookie only goes to https://*.roblox.com, nowhere else
const isRoblox = (url) => { const u = new URL(url); return u.protocol === 'https:' && (u.hostname === 'roblox.com' || u.hostname.endsWith('.roblox.com')); };

async function stillValid() {
  const r = await fetch('https://users.roblox.com/v1/users/authenticated', { signal: AbortSignal.timeout(15000), headers: { cookie: '.ROBLOSECURITY=' + cookie } }).catch(() => null);
  return !r || r.status !== 401; // network error: assume still valid
}

async function req(url, opt = {}, csrfRetry = false) {
  const { noAuth, ...fopt } = opt;
  const auth = !!cookie && isRoblox(url) && !noAuth;
  const headers = { ...opt.headers };
  if (auth) headers.cookie = '.ROBLOSECURITY=' + cookie;
  if (opt.method === 'POST' && csrf) headers['x-csrf-token'] = csrf;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), ...fopt, headers });
  if (r.status === 403 && r.headers.get('x-csrf-token') && !csrfRetry) { csrf = r.headers.get('x-csrf-token'); return req(url, opt, true); }
  if (r.status === 401 && auth && !(await stillValid())) { cookie = null; onExpired(); return req(url, opt, csrfRetry); }
  if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}

/** Remove a friend. The only call that changes something on the account; only ever started by the user's own click. */
async function unfriend(id) {
  if (!cookie) { const e = new Error('not logged in'); e.status = 401; throw e; }
  await req(`https://friends.roblox.com/v1/users/${Number(id)}/unfriend`, { method: 'POST' });
}

/** Who is logged in with the current cookie; throws on a bad cookie. */
const getAuthUser = () => req('https://users.roblox.com/v1/users/authenticated');

/** Friend IDs of the logged-in user (needs login). */
async function getFriendIds(userId) {
  const ids = [];
  let cursor = '';
  for (let p = 0; p < 20; p++) { // shortcut: max 1000 friends, Roblox caps friends far below that
    const r = await req(`https://friends.roblox.com/v1/users/${userId}/friends/find?limit=50${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
    const items = r.PageItems || r.data || [];
    ids.push(...items.map((i) => i.id));
    cursor = r.NextCursor || r.nextPageCursor;
    if (!cursor || !items.length) break;
  }
  return [...new Set(ids)];
}
const post = (url, body) => req(url, { method: 'POST', headers: JSON_H, body: JSON.stringify(body) });
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Many names/IDs at once -> {found: [{id, name, displayName}], missing: [text]} */
async function findUsers(list) {
  const ids = list.filter((t) => /^\d+$/.test(t)).map(Number);
  const names = list.filter((t) => !/^\d+$/.test(t));
  const found = [];
  if (names.length) found.push(...(await post('https://users.roblox.com/v1/usernames/users', { usernames: names, excludeBannedUsers: false })).data);
  if (ids.length) found.push(...(await getUsers(ids)));
  const hit = new Set(found.flatMap((u) => [String(u.id), u.name.toLowerCase(), (u.requestedUsername || '').toLowerCase()]));
  return { found, missing: list.filter((t) => !hit.has(t.toLowerCase())) };
}

/** Game card: name, players right now, icon */
async function getGameInfo(universeId) {
  const [g, icon] = await Promise.all([
    req(`https://games.roblox.com/v1/games?universeIds=${universeId}`, { noAuth: true }),
    req(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=150x150&format=Png`).catch(() => null),
  ]);
  const d = g.data[0];
  if (!d) return null;
  return { name: d.name?.trim(), playing: d.playing, visits: d.visits, placeId: d.rootPlaceId, icon: icon?.data[0]?.imageUrl || null };
}

/** universeId -> icon url */
async function getGameIcons(universeIds) {
  const out = {};
  for (const c of chunks(universeIds, 100)) {
    const res = await req(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${c.join(',')}&size=150x150&format=Png`);
    for (const t of res.data) if (t.imageUrl) out[t.targetId] = t.imageUrl;
  }
  return out;
}

/** id -> avatar description (items, colours, rig); people that fail are skipped */
async function getAvatars(ids) {
  const out = {};
  for (const c of chunks(ids, 5)) { // a few at a time, the endpoint has no batch version
    const res = await Promise.allSettled(c.map((id) => req(`https://avatar.roblox.com/v1/users/${id}/avatar`)));
    res.forEach((x, i) => { if (x.status === 'fulfilled') out[c[i]] = x.value; });
  }
  return out;
}

/** id -> profile description ("About"); the batch user endpoint leaves it out, people that fail are skipped */
async function getBios(ids) {
  const out = {};
  for (const c of chunks(ids, 5)) {
    // users/v1/users/{id} dropped "description" in Dec 2026; the profile page API still has it (needs the login)
    const res = await Promise.allSettled(c.map((id) => post('https://apis.roblox.com/profile-platform-api/v1/profiles/get', { profileId: String(id), profileType: 'User', components: [{ component: 'About' }], includeComponentOrdering: false })));
    res.forEach((x, i) => { const a = x.status === 'fulfilled' && x.value?.components?.About; if (a) out[c[i]] = String(a.description ?? '').trim(); });
    if (res.every((x) => x.status === 'rejected' && !x.reason?.status)) throw res[0].reason; // no network at all: let the caller know
  }
  return out;
}

/** Game search by name -> [{universeId, placeId, name, playing}] */
async function searchGames(query) {
  const r = await req(`https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(query)}&sessionId=roblox-tracker&pageType=all`);
  return (r.searchResults || [])
    .filter((g) => g.contentGroupType === 'Game')
    .flatMap((g) => g.contents || [])
    .filter((c) => c.universeId && c.rootPlaceId)
    .slice(0, 12)
    .map((c) => ({ universeId: c.universeId, placeId: c.rootPlaceId, name: c.name, playing: c.playerCount ?? null }));
}

/** universeIds -> [{universeId, placeId, name, playing}] */
async function getGamesBasic(universeIds) {
  const out = [];
  for (const c of chunks(universeIds, 50)) {
    const r = await req(`https://games.roblox.com/v1/games?universeIds=${c.join(',')}`, { noAuth: true }); // no login: original names, not Roblox's machine translation
    out.push(...r.data.map((g) => ({ universeId: g.id, placeId: g.rootPlaceId, name: g.name?.trim(), playing: g.playing, updated: g.updated })));
  }
  return out;
}

/** Public, not-full servers of a place (fullest first, or emptiest first with order 'Asc'), up to `pages` x 100. */
async function getServers(placeId, pages = 3, order = 'Desc') {
  const out = [];
  let cursor = '';
  for (let p = 0; p < pages; p++) {
    let r;
    try { r = await req(`https://games.roblox.com/v1/games/${placeId}/servers/Public?sortOrder=${order}&excludeFullGames=true&limit=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`); }
    catch (e) { if (p === 0) throw e; break; } // rate limited later on: keep what we have
    out.push(...r.data);
    if (!r.nextPageCursor) break;
    cursor = r.nextPageCursor;
  }
  return out;
}

/**
 * One public server by id (full ones included); null if not found. Roblox has no lookup by id, only a list sorted by
 * player count, and it rate limits after ~3 pages a minute, so huge games can only be searched from one end:
 * order 'Desc' starts at the fullest servers, 'Asc' at the emptiest.
 */
async function findServer(placeId, gameId, order = 'Desc', pages = 3) {
  let cursor = '';
  for (let p = 0; p < pages; p++) {
    let r;
    try { r = await req(`https://games.roblox.com/v1/games/${placeId}/servers/Public?sortOrder=${order}&limit=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`); }
    catch (e) { if (p === 0) throw e; break; } // rate limited after the first page: counts as not found this time
    const hit = r.data.find((s) => s.id === gameId);
    if (hit) return hit;
    if (!r.nextPageCursor) break;
    cursor = r.nextPageCursor;
  }
  return null;
}

// ---------- Market ----------
/** All classic limiteds with value, demand and trend from Rolimons (public item API, no login). */
async function getRolimons() {
  const res = await fetch('https://www.rolimons.com/itemapi/itemdetails', { signal: AbortSignal.timeout(20000) });
  if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  const j = await res.json();
  if (!j.success) throw new Error('Rolimons: no data');
  return j;
}

/** Fresh catalog details (prices, stock) for asset ids, 100 per request. */
async function getCatalogDetails(ids) {
  const out = [];
  for (const c of chunks(ids, 100)) out.push(...(await post('https://catalog.roblox.com/v1/catalog/items/details', { items: c.map((id) => ({ itemType: 'Asset', id })) })).data);
  return out;
}

/** Roblox's own sales history of a classic limited (Roblox stopped adding new points in early 2025). */
const getResaleData = (id) => req(`https://economy.roblox.com/v1/assets/${id}/resale-data`);

/** Asset ids of someone's classic limiteds (quick: no catalog lookups). */
async function getClassicCollectibleIds(userId) {
  return [...new Set((await pages(`https://inventory.roblox.com/v1/users/${userId}/assets/collectibles?limit=100&sortOrder=Desc`)).map((i) => i.assetId))];
}

/** Newest collectibles (UGC limiteds) in the catalog -> asset ids */
async function searchNewCollectibles() {
  // the plain search is almost only free UGC limiteds, so the paid ones get their own query
  const urls = ['', '&minPrice=1'].map((q) => 'https://catalog.roblox.com/v1/search/items?category=All&salesTypeFilter=2&sortType=3&limit=60' + q);
  const lists = await Promise.allSettled(urls.map((u) => req(u)));
  if (lists.every((l) => l.status === 'rejected')) throw lists[0].reason;
  return [...new Set(lists.flatMap((l) => (l.value?.data || []).filter((x) => x.itemType === 'Asset').map((x) => x.id)))];
}

async function getPresence(ids) {
  const out = [];
  for (const c of chunks(ids, 50)) out.push(...(await post('https://presence.roblox.com/v1/presence/users', { userIds: c })).userPresences);
  return out;
}

async function getUsers(ids) {
  const out = [];
  for (const c of chunks(ids, 100)) out.push(...(await post('https://users.roblox.com/v1/users', { userIds: c, excludeBannedUsers: false })).data);
  return out;
}

/** Of these ids, the accounts that still exist and are not banned. */
async function getActiveIds(ids) {
  const out = new Set();
  for (const c of chunks(ids, 100)) for (const u of (await post('https://users.roblox.com/v1/users', { userIds: c, excludeBannedUsers: true })).data) out.add(u.id);
  return out;
}
/** 'banned' | 'deleted' | null (account is fine); throws when Roblox can't tell right now. */
async function getAccountProblem(id) {
  try { return (await req(`https://users.roblox.com/v1/users/${id}`)).isBanned ? 'banned' : null; }
  catch (e) { if (e.status === 404) return 'deleted'; throw e; }
}

/** kind: 'avatar-headshot' | 'avatar' -> {id: url} */
async function getThumbs(ids, kind = 'avatar-headshot', size = '150x150') {
  const out = {};
  for (const c of chunks(ids, 100)) {
    const r = await req(`https://thumbnails.roblox.com/v1/users/${kind}?userIds=${c.join(',')}&size=${size}&format=Png`);
    for (const t of r.data) if (t.imageUrl) out[t.targetId] = t.imageUrl;
  }
  return out;
}

async function getAssetThumbs(ids) {
  const out = {};
  for (const c of chunks(ids, 100)) {
    const r = await req(`https://thumbnails.roblox.com/v1/assets?assetIds=${c.join(',')}&size=110x110&format=Png`);
    for (const t of r.data) if (t.imageUrl) out[t.targetId] = t.imageUrl;
  }
  return out;
}

async function getGameNames(universeIds) {
  const out = {};
  for (const c of chunks(universeIds, 50)) {
    const r = await req(`https://games.roblox.com/v1/games?universeIds=${c.join(',')}`, { noAuth: true }); // no login: original names, not Roblox's machine translation
    for (const g of r.data) out[g.id] = g.name?.trim();
  }
  return out;
}

const val = (p) => (p.status === 'fulfilled' ? p.value : null);

async function getProfile(id) {
  const [user, friends, followers, following, groups, games, body, favs] = await Promise.allSettled([
    req(`https://users.roblox.com/v1/users/${id}`),
    req(`https://friends.roblox.com/v1/users/${id}/friends/count`),
    req(`https://friends.roblox.com/v1/users/${id}/followers/count`),
    req(`https://friends.roblox.com/v1/users/${id}/followings/count`),
    req(`https://groups.roblox.com/v2/users/${id}/groups/roles`),
    req(`https://games.roblox.com/v2/users/${id}/games?accessFilter=Public&limit=50&sortOrder=Desc`),
    getThumbs([id], 'avatar', '420x420'),
    req(`https://games.roblox.com/v2/users/${id}/favorite/games?limit=10&sortOrder=Desc`),
  ]);
  return {
    user: val(user),
    friends: val(friends)?.count ?? null,
    followers: val(followers)?.count ?? null,
    following: val(following)?.count ?? null,
    groups: (val(groups)?.data || []).map((g) => ({ id: g.group.id, name: g.group.name, members: g.group.memberCount, role: g.role.name })),
    games: (val(games)?.data || []).map((g) => ({ name: g.name, visits: g.placeVisits, placeId: g.rootPlace?.id })),
    favs: (val(favs)?.data || []).map((g) => ({ name: g.name, by: g.creator?.name || '', placeId: g.rootPlace?.id })),
    bodyUrl: val(body)?.[id] || null,
  };
}

/** Former usernames, newest first. Roblox blocks this one after very few calls: only ask when a profile is opened. */
async function getOldNames(id) {
  return [...new Set((await req(`https://users.roblox.com/v1/users/${id}/username-history?limit=50&sortOrder=Desc`)).data.map((x) => x.name))];
}

/** Public games a person made themselves (not those of their groups). more = there are over 50. */
async function getOwnGames(id) {
  const r = await req(`https://games.roblox.com/v2/users/${id}/games?accessFilter=Public&limit=50&sortOrder=Desc`);
  return { more: !!r.nextPageCursor, games: r.data.map((g) => ({ universeId: g.id, name: g.name, created: g.created, updated: g.updated })) };
}

/** Badges of a person, newest first, with icon, game, rarity and date (needs login). maxPages x 100. */
async function getUserBadges(id, maxPages = 5) {
  const raw = [];
  let cursor = '', more = false;
  for (let p = 0; p < maxPages; p++) {
    const url = `https://badges.roblox.com/v1/users/${id}/badges?limit=100&sortOrder=Desc${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;
    const r = p ? await retryOnce(() => req(url)) : await req(url); // first page: real errors (403/401) go to the caller
    if (!r) { more = true; break; } // Roblox gave up mid-way: keep what we have, "load all" stays offered
    raw.push(...r.data);
    cursor = r.nextPageCursor;
    if (!cursor) break;
    more = p === maxPages - 1;
  }
  if (!raw.length && (await req(`https://inventory.roblox.com/v1/users/${id}/can-view-inventory`).catch(() => ({}))).canView === false) {
    return { list: [], error: 'private' }; // hidden inventory: Roblox answers with an empty list, not 403
  }
  const placeIds = [...new Set(raw.filter((b) => b.awarder?.type === 'Place').map((b) => b.awarder.id))];
  const [icons, games, dates] = await Promise.all([
    raw.length ? getBadgeIcons(raw.map((b) => b.id)).catch(() => ({})) : {},
    placeNames(placeIds).catch(() => ({})),
    awardedDates(id, raw.map((b) => b.id)).catch(() => ({})),
  ]);
  return {
    list: raw.map((b) => ({ id: b.id, name: b.displayName || b.name, gameName: games[b.awarder?.id] || null, icon: icons[b.id] || null,
      rare: b.statistics?.winRatePercentage ?? null, t: dates[b.id] ? Date.parse(dates[b.id]) : null })),
    more,
  };
}
// one chunk failing (rate limit on "load all") must not cost the others: retry once after a pause, then skip it
const retryOnce = (fn) => fn().catch(() => new Promise((r) => setTimeout(r, 2500)).then(fn)).catch(() => null);
/** badgeId -> date the person got it */
async function awardedDates(userId, badgeIds) {
  const out = {};
  for (const c of chunks(badgeIds, 100)) {
    const r = await retryOnce(() => req(`https://badges.roblox.com/v1/users/${userId}/badges/awarded-dates?badgeIds=${c.join(',')}`));
    if (!r) break; // rate limited: the rest just has no date, asking on would only cost minutes
    for (const d of r.data) out[d.badgeId] = d.awardedDate;
  }
  return out;
}
/** placeId -> game name (the list of a person's badges only names the place). */
async function placeNames(placeIds) {
  const out = {};
  for (const c of chunks(placeIds, 50)) {
    for (const p of (await retryOnce(() => req(`https://games.roblox.com/v1/games/multiget-place-details?placeIds=${c.join('&placeIds=')}`))) || []) out[p.placeId] = p.name;
  }
  return out;
}

async function pages(url, max = 20) { // shortcut: max 20 pages of 100, enough for almost every account
  const out = [];
  let cursor = '';
  for (let p = 0; p < max; p++) {
    const r = await req(url + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    out.push(...r.data);
    if (!r.nextPageCursor) break;
    cursor = r.nextPageCursor;
  }
  return out;
}

const detailCache = new Map(); // assetId -> {d, t}; keeps the rate-limited catalog calls low
async function catalogDetails(assetIds) {
  const fresh = Date.now() - 30 * 60 * 1000;
  const out = [];
  const todo = [];
  for (const a of assetIds) { const c = detailCache.get(a); if (c && c.t > fresh) out.push(c.d); else todo.push(a); }
  for (const c of chunks(todo, 100)) {
    let data = null;
    for (const wait of [0, 2000, 6000]) { // catalog calls are rate limited, back off on 429
      if (wait) await new Promise((ok) => setTimeout(ok, wait));
      try { data = (await post('https://catalog.roblox.com/v1/catalog/items/details', { items: c.map((id) => ({ itemType: 'Asset', id })) })).data; break; }
      catch (e) { if (e.status !== 429) break; }
    }
    if (!data) return { list: out, complete: false }; // keep what we already have
    for (const d of data) { detailCache.set(d.id, { d, t: Date.now() }); out.push(d); }
  }
  return { list: out, complete: true };
}

// UGC limiteds are always accessories, classic ones can also be hats, faces and gear
const ACCESSORY_TYPES = 'Hat,Face,Gear,HairAccessory,FaceAccessory,NeckAccessory,ShoulderAccessory,FrontAccessory,BackAccessory,WaistAccessory,TShirtAccessory,ShirtAccessory,PantsAccessory,JacketAccessory,SweaterAccessory,ShortsAccessory,DressSkirtAccessory,LeftShoeAccessory,RightShoeAccessory';

/** Classic limiteds (RAP) + UGC limiteds (lowest resale price); private inventory -> {private: true} */
async function getCollectibles(id) {
  let classic, owned;
  try {
    [classic, owned] = await Promise.all([
      pages(`https://inventory.roblox.com/v1/users/${id}/assets/collectibles?limit=100&sortOrder=Desc`),
      pages(`https://inventory.roblox.com/v2/users/${id}/inventory?assetTypes=${ACCESSORY_TYPES}&limit=100&sortOrder=Desc`),
    ]);
  } catch (e) {
    if (e.status === 403 || e.status === 401) return { private: true, items: [] };
    throw e;
  }
  const items = classic.map((i) => ({ assetId: i.assetId, name: i.name, value: i.recentAveragePrice || 0, kind: 'Klassisch', serial: i.serialNumber }));
  const classicIds = new Set(items.map((i) => i.assetId));
  const rest = [...new Set(owned.map((o) => o.assetId))].filter((a) => !classicIds.has(a));
  const { list: details, complete } = await catalogDetails(rest).catch(() => ({ list: [], complete: false }));
  const ugc = new Map(details.filter((d) => d.itemRestrictions?.includes('Collectible')).map((d) => [d.id, d]));
  for (const o of owned) {
    const d = ugc.get(o.assetId);
    if (d) items.push({ assetId: o.assetId, name: d.name, value: d.lowestResalePrice || 0, kind: 'UGC', serial: null });
  }
  const thumbs = items.length ? await getAssetThumbs([...new Set(items.map((i) => i.assetId))]).catch(() => ({})) : {};
  return {
    private: false,
    ugcChecked: complete,
    items: items.map((i) => ({ ...i, img: thumbs[i.assetId] || null })).sort((a, b) => b.value - a.value),
  };
}

/** Newest badges of a person, newest first (needs login since 2025). */
async function getUserBadgeIds(id) {
  return (await req(`https://badges.roblox.com/v1/users/${id}/badges?limit=25&sortOrder=Desc`)).data.map((b) => b.id);
}
/** Badge name and the game it belongs to (public). */
async function getBadge(id) {
  const b = await req(`https://badges.roblox.com/v1/badges/${id}`);
  return { id: b.id, name: b.displayName || b.name, universeId: b.awardingUniverse?.id || null, gameName: b.awardingUniverse?.name || null };
}
async function getBadgeIcons(ids) {
  const out = {};
  for (const c of chunks(ids, 100)) {
    const res = await retryOnce(() => req(`https://thumbnails.roblox.com/v1/badges/icons?badgeIds=${c.join(',')}&size=150x150&format=Png`));
    for (const t of res?.data || []) if (t.imageUrl) out[t.targetId] = t.imageUrl;
  }
  return out;
}
/** Friend and follower count (public). */
async function getSocialCounts(id) {
  const [f, fo] = await Promise.all([req(`https://friends.roblox.com/v1/users/${id}/friends/count`), req(`https://friends.roblox.com/v1/users/${id}/followers/count`)]);
  return { friends: f.count, followers: fo.count };
}

module.exports = { getOldNames, getOwnGames, getActiveIds, getAccountProblem, getBios, unfriend, getUserBadges, getUserBadgeIds, getBadge, getBadgeIcons, getSocialCounts, getResaleData, getClassicCollectibleIds, getRolimons, getCatalogDetails, searchNewCollectibles, getAssetThumbs, searchGames, getServers, findServer, getGamesBasic, getAvatars, getGameIcons, setAuth, getAuthUser, getFriendIds, findUsers, getGameInfo, getPresence, getUsers, getThumbs, getGameNames, getProfile, getCollectibles };
