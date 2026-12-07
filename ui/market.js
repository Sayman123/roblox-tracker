// Markt page: my limiteds, price drops & deals, new in the catalog, watchlist with price alarm.
// Shows signals only (value, demand, trend, warnings), never "buy" or "sell" advice.
const DEMAND = () => T(['Furchtbar', 'Gering', 'Normal', 'Hoch', 'Sehr hoch'], ['Terrible', 'Low', 'Normal', 'High', 'Very high']);
const TREND = () => T(['fallend', 'unruhig', 'stabil', 'steigend', 'schwankend'], ['falling', 'unstable', 'stable', 'rising', 'fluctuating']);
const rs = (n) => `${fmtNum(Math.round(n))} R$`;
const watchLbl = (on) => (on ? T('★ Gemerkt', '★ Saved') : T('☆ Merken', '☆ Save'));

function signalsHtml(s) {
  if (!s) return '';
  const tags = [];
  if (s.demand >= 0) tags.push(`<span class="sig d${s.demand}" data-tip="${T('Nachfrage laut Rolimons', 'Demand according to Rolimons')}">${T('Nachfrage', 'Demand')}: ${DEMAND()[s.demand]}</span>`);
  if (s.trend >= 0) tags.push(`<span class="sig t${s.trend}" data-tip="${T('Preistrend laut Rolimons', 'Price trend according to Rolimons')}">Trend: ${TREND()[s.trend]}</span>`);
  if (s.projected) tags.push(`<span class="sig warn" data-tip="${T('Der Preis wurde wahrscheinlich künstlich hochgetrieben und kann schnell wieder fallen', 'The price was probably pushed up artificially and can drop again quickly')}">⚠ projected</span>`);
  if (s.hyped) tags.push(`<span class="sig hype" data-tip="${T('Gerade stark gehyped', 'Heavily hyped right now')}">🔥 hyped</span>`);
  if (s.rare) tags.push(`<span class="sig rare" data-tip="${T('Sehr wenige Exemplare im Umlauf', 'Very few copies in circulation')}">💎 ${T('selten', 'rare')}</span>`);
  return `<div class="sigs">${tags.join('')}</div>`;
}

const changeHtml = (c) => (c && Math.abs(c.pct) >= 0.01 ? `<span class="chg ${c.pct >= 0 ? 'up' : 'down'}" data-tip="${T(`RAP-Änderung in ${c.days} Tagen`, `RAP change in ${c.days} days`)}">${c.pct >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(c.pct * 100))} %</span>` : '');

function itemCard(i, extra = '') {
  return `<div class="mcard">
    <button class="mopen" data-item="${i.assetId}" aria-label="${esc(i.name)} – Details">${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy">` : '<span class="mimg"></span>'}</button>
    <button class="mname linkish" data-item="${i.assetId}" title="${esc(i.name)}">${esc(i.name)}</button>
    ${extra}
    <div class="mbtns">
      <button class="btn" data-open="item" data-oid="${i.assetId}">${T('Auf Roblox', 'On Roblox')}</button>
      <button class="btn ${i.watched ? 'on' : ''}" data-watch="${i.assetId}" data-name="${esc(i.name)}" data-price="${Math.round(i.lowest || i.price || i.value || 0)}" ${i.watched ? 'disabled' : ''}>${watchLbl(i.watched)}</button>
    </div>
  </div>`;
}

async function renderMarket(main, err) {
  if (view.mitem) return renderMarketItem(main, err, view.mitem);
  const tab = view.mtab || 'mine';
  const tabs = [['mine', T('Meine Limiteds', 'My limiteds')], ['deals', T('Preisstürze & Deals', 'Price drops & deals')], ['new', T('Neu im Katalog', 'New in catalog')], ['watch', T('Merkliste', 'Watchlist')]];
  const head = `<h1 style="margin:0 0 4px;font-size:22px">${T('Markt', 'Market')}</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:12px">${T('Werte und Signale von Rolimons und Roblox. Das sind <b>Hinweise, keine Empfehlung</b>: Preise können sich jederzeit ändern. Kaufen und verkaufen tust du selbst auf Roblox.',
      'Values and signals from Rolimons and Roblox. These are <b>hints, not advice</b>: prices can change at any time. You buy and sell yourself on Roblox.')}</div>
    <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button class="tab ${tab === k ? 'active' : ''}" data-mtab="${k}" role="tab">${t}</button>`).join('')}</div>`;
  main.innerHTML = err + head + `<div id="mbody"><div class="loading">${T('Lade…', 'Loading…')}</div></div>`;
  main.querySelectorAll('[data-mtab]').forEach((b) => b.addEventListener('click', () => { view.mtab = b.dataset.mtab; renderMarket(main, err); }));
  const body = $('#mbody');
  const still = () => view.sel === 'market' && (view.mtab || 'mine') === tab && body.isConnected;

  if (tab === 'mine') {
    const m = await api.marketMine();
    if (!still()) return;
    if (m.error) {
      body.innerHTML = `<div class="card"><div class="none">${T({ 'no-me': 'Die App weiß noch nicht, wer du bist: mit Roblox anmelden oder bei deinem Eintrag „Das bin ich“ wählen.', private: 'Dein Inventar ist privat. Stell es in Roblox auf öffentlich, damit die App es sehen kann.' },
        { 'no-me': 'The app doesn\'t know who you are yet: log in to Roblox or choose "This is me" on your entry.', private: 'Your inventory is private. Set it to public in Roblox so the app can see it.' })[m.error] || T('Konnte gerade nicht geladen werden.', "Couldn't load right now.")}</div></div>`;
      return;
    }
    const up = m.items.filter((i) => i.change?.pct > 0).length, down = m.items.filter((i) => i.change?.pct < 0).length;
    body.innerHTML = `
      <div class="tiles">
        <div class="tile"><div class="k">${T('Wert deiner Limiteds', 'Value of your limiteds')}</div><div class="v">${rs(m.total)}</div></div>
        <div class="tile"><div class="k">${T('Anzahl', 'Count')}</div><div class="v">${m.items.length}</div></div>
        <div class="tile"><div class="k">${T('Diese Woche', 'This week')}</div><div class="v"><span class="chg up">▲ ${up}</span> <span class="chg down">▼ ${down}</span></div><div class="k">${m.days < 5 ? T(`Preisverlauf sammelt sich noch (${m.days} von 7 Tagen)`, `Price history is still building up (${m.days} of 7 days)`) : T('gestiegen / gefallen', 'rose / fell')}</div></div>
      </div>
      ${m.complete ? '' : `<div class="hint" style="color:#e66767">${T('Roblox bremst gerade, eventuell fehlen UGC-Limiteds. Tab später nochmal öffnen.', 'Roblox is rate limiting, UGC limiteds may be missing. Open the tab again later.')}</div>`}
      ${m.items.length ? `<div class="mgrid">${m.items.map((i) => itemCard(i, `
        <div class="mval">${rs(i.value)} ${changeHtml(i.change)}</div>
        <div class="msub">${i.kind === 'UGC' ? T('UGC · günstigstes Angebot', 'UGC · cheapest offer') : `RAP ${rs(i.rap)}${i.value !== i.rap ? T(' · Wert laut Rolimons', ' · value by Rolimons') : ''}`}${i.serial ? ` · #${i.serial}` : ''}</div>
        ${signalsHtml(i.signals)}`)).join('')}</div>` : `<div class="card"><div class="none">${T('Du hast keine Limiteds.', "You don't have any limiteds.")}</div></div>`}`;
  } else if (tab === 'deals') {
    const d = await api.marketDeals();
    if (!still()) return;
    if (d.error) { body.innerHTML = `<div class="card"><div class="none">${esc(d.error)}</div></div>`; return; }
    body.innerHTML = `
      <div class="card"><h2>${T('Gerade günstig angeboten', 'Cheap offers right now')}</h2>
        <div class="hint">${T(`Limiteds, deren günstigstes Angebot mindestens 15 % unter dem Wert liegt (geprüft: die ${fmtNum(d.dealItems)} wertvollsten, Stand ${d.dealsTime ? fmtTime(d.dealsTime) : '–'}). Oft gibt es dafür einen Grund, zum Beispiel ein fallender Trend.`,
          `Limiteds whose cheapest offer is at least 15 % below the value (checked: the ${fmtNum(d.dealItems)} most valuable, as of ${d.dealsTime ? fmtTime(d.dealsTime) : '–'}). There is often a reason, for example a falling trend.`)}</div>
        ${d.deals.length ? `<div class="mgrid">${d.deals.map((i) => itemCard(i, `
          <div class="mval">${rs(i.lowest)} <span class="chg up">−${Math.round(i.discount * 100)} %</span></div>
          <div class="msub">${T('Wert', 'Value')} ${rs(i.value)} · RAP ${rs(i.rap)}</div>${signalsHtml(i)}`)).join('')}</div>` : `<div class="none">${T('Gerade keine auffällig günstigen Angebote.', 'No notably cheap offers right now.')}</div>`}
      </div>
      <div class="card"><h2>${T('Preisstürze der letzten 7 Tage', 'Price drops of the last 7 days')}</h2>
        <div class="hint">${T('Limiteds (ab 1.000 R$), deren RAP um mindestens 15 % gefallen ist.', 'Limiteds (from 1,000 R$) whose RAP dropped by at least 15 %.')}</div>
        ${d.days < 4 ? `<div class="none">${T(`Die App sammelt dafür jeden Tag die Preise. Ab etwa 4 Tagen Verlauf erscheinen hier die ersten Preisstürze (bisher ${daysTxt(d.days)}).`, `The app collects the prices for this every day. From about 4 days of history the first price drops show up here (so far ${daysTxt(d.days)}).`)}</div>`
          : d.drops.length ? `<div class="mgrid">${d.drops.map((i) => itemCard(i, `
            <div class="mval">${rs(i.rap)} ${changeHtml(i.change)}</div><div class="msub">${T('Wert', 'Value')} ${rs(i.value)}</div>${signalsHtml(i)}`)).join('')}</div>` : `<div class="none">${T('Keine größeren Preisstürze.', 'No major price drops.')}</div>`}
      </div>`;
  } else if (tab === 'new') {
    const n = await api.marketNew();
    if (!still()) return;
    if (n.error) { body.innerHTML = `<div class="card"><div class="none">${esc(n.error)}</div></div>`; return; }
    const nf = view.newFilter || 'all';
    const free = T('Gratis', 'Free');
    const shown = n.items.filter((i) => nf === 'all' || (nf === 'paid' ? i.price > 0 : !i.price));
    body.innerHTML = `<div class="seg" style="margin-bottom:8px">${[['all', T('Alle', 'All')], ['paid', T('Mit Preis', 'Paid')], ['free', free]].map(([k, t]) => `<button data-nf="${k}" class="${nf === k ? 'active' : ''}">${t}</button>`).join('')}</div>
      <div class="hint" style="margin-bottom:10px">${T(`Die neuesten Limited-Items im Katalog (mindestens 10 Stück), Stand ${fmtTime(n.time)}.`, `The newest limited items in the catalog (at least 10 copies), as of ${fmtTime(n.time)}.`)}</div>
      ${shown.length ? `<div class="mgrid">${shown.map((i) => itemCard(i, `
        <div class="mval">${i.price ? rs(i.price) : `<span class="free">${free}</span>`}${i.resale ? ` <span class="msub">· ${T('weiter ab', 'resale from')} ${rs(i.resale)}</span>` : ''}</div>
        <div class="msub">${i.left != null && i.total ? T(`${fmtNum(i.left)} von ${fmtNum(i.total)} übrig`, `${fmtNum(i.left)} of ${fmtNum(i.total)} left`) : ''}${i.creator ? ` · ${T('von', 'by')} ${esc(i.creator)}` : ''}</div>
        <div class="msub">${T('neu', 'new')} ${fmtAgo(Date.parse(i.created))}</div>`)).join('')}</div>` : `<div class="card"><div class="none">${T('Gerade nichts Neues.', 'Nothing new right now.')}</div></div>`}`;
    body.querySelectorAll('[data-nf]').forEach((b) => b.addEventListener('click', () => { view.newFilter = b.dataset.nf; renderMarket(main, err); }));
  } else {
    const w = await api.watchList();
    if (!still()) return;
    body.innerHTML = w.items.length ? `<div class="hint" style="margin-bottom:10px">${T('Liegt der Preis bei oder unter deinem Wunschpreis, meldet sich die App (höchstens einmal am Tag pro Item). Geprüft wird alle 15 Minuten.', 'If the price is at or below your target price, the app alerts you (at most once a day per item). Checked every 15 minutes.')}</div>
      <div class="wlist">${w.items.map((i) => `<div class="wrow ${i.price && i.target && i.price <= i.target ? 'hit' : ''}">
        ${i.img ? `<img src="${esc(i.img)}" alt="">` : '<span class="mimg"></span>'}
        <div class="wname"><b>${esc(i.name)}</b><div class="msub">${T('Jetzt', 'Now')}: ${i.price ? rs(i.price) : T('kein Angebot', 'no offer')}${i.price && i.target && i.price <= i.target ? ` · <b class="ok">${T('unter deinem Wunschpreis!', 'below your target price!')}</b>` : ''}</div></div>
        <label class="wtarget">${T('Wunschpreis', 'Target price')} <input type="number" min="0" step="1" value="${i.target}" data-target="${i.assetId}" aria-label="${T('Wunschpreis für', 'Target price for')} ${esc(i.name)}"> R$</label>
        <button class="btn" data-open="item" data-oid="${i.assetId}">${T('Auf Roblox', 'On Roblox')}</button>
        <button class="btn danger" data-unwatch="${i.assetId}" aria-label="${T('Von der Merkliste entfernen', 'Remove from watchlist')}">✕</button>
      </div>`).join('')}</div>` : `<div class="card"><div class="none">${T('Noch nichts gemerkt. Klick in den anderen Tabs bei einem Item auf „☆ Merken“.', 'Nothing saved yet. In the other tabs, click "☆ Save" on an item.')}</div></div>`;
    body.querySelectorAll('[data-target]').forEach((inp) => inp.addEventListener('change', () => api.watchTarget(Number(inp.dataset.target), Number(inp.value))));
    body.querySelectorAll('[data-unwatch]').forEach((b) => b.addEventListener('click', async () => { await api.watchRemove(Number(b.dataset.unwatch)); renderMarket(main, err); }));
  }
  body.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => { view.mitem = Number(b.dataset.item); $('#main').scrollTop = 0; renderMarket(main, err); }));
  bindWatchButtons(body);
}

function bindWatchButtons(root) {
  // "Merken": wish price starts 10 % below the current price; change it in the Merkliste
  root.querySelectorAll('[data-watch]').forEach((b) => b.addEventListener('click', async () => {
    await api.watchAdd({ assetId: Number(b.dataset.watch), name: b.dataset.name, target: Math.round(Number(b.dataset.price) * 0.9) });
    b.textContent = watchLbl(true); b.disabled = true; b.classList.add('on');
  }));
}

// ---------- Item detail ----------
/** Small line chart (with optional volume bars below). points: [{ t, v }] sorted by time. */
function lineChart(points, { vols = [], label = T('Preis', 'Price'), unit = 'R$', fmt = fmtDate, lo, hi, w = 760, h = 220 } = {}) {
  const W = w, H = h, L = w < 500 ? 40 : 74, R = 14, TP = 12, B = vols.length ? 70 : 28;
  const t0 = points[0].t, t1 = points.at(-1).t;
  const vmax = hi ?? Math.max(...points.map((p) => p.v)) * 1.08, vmin = lo ?? Math.min(...points.map((p) => p.v)) * 0.92;
  const x = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = (v) => TP + (1 - (v - vmin) / (vmax - vmin || 1)) * (H - TP - B);
  const grid = [0, 0.5, 1].map((f) => { const v = vmin + (vmax - vmin) * f; return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 8}" y="${y(v) + 4}" class="ax" text-anchor="end">${fmtNum(Math.round(v))}</text>`; }).join('');
  const vm = Math.max(...vols.map((p) => p.v), 1);
  const bars = vols.map((p) => `<rect x="${x(p.t) - 1.5}" y="${H - 22 - (p.v / vm) * 36}" width="3" height="${(p.v / vm) * 36}" class="vol" data-tip="${esc(`${fmtDate(p.t)}: ${fmtNum(p.v)} ${T('verkauft', 'sold')}`)}"/>`).join('');
  const dots = points.length <= 60 ? points.map((p) => `<g data-tip="${esc(`${fmt(p.t)}: ${fmtNum(p.v)} ${unit}`)}"><circle cx="${x(p.t)}" cy="${y(p.v)}" r="10" class="hit"/><circle cx="${x(p.t)}" cy="${y(p.v)}" r="3.5" class="vp"/></g>`).join('') : '';
  return `<svg viewBox="0 0 ${W} ${H}" class="vchart" role="img" aria-label="${esc(T(`${label}-Verlauf`, `${label} history`))}">${grid}
    <polyline points="${points.map((p) => `${x(p.t)},${y(p.v)}`).join(' ')}" class="vl"/>${dots}${bars}
    ${vols.length ? `<text x="${L - 8}" y="${H - 22}" class="ax" text-anchor="end">${T('Verkäufe', 'Sales')}</text>` : ''}
    <text x="${L}" y="${H - 4}" class="ax">${fmt(t0)}</text><text x="${W - R}" y="${H - 4}" class="ax" text-anchor="end">${fmt(t1)}</text></svg>`;
}

async function renderMarketItem(main, err, id) {
  const back = `<button class="btn" id="mback">${T('← Zurück zum Markt', '← Back to market')}</button>`;
  main.innerHTML = err + back + `<div class="loading">${T('Lade Item…', 'Loading item…')}</div>`;
  $('#mback').addEventListener('click', () => { view.mitem = null; renderMarket(main, err); });
  const it = await api.marketItem(id);
  if (view.sel !== 'market' || view.mitem !== id) return;
  if (it.error) { main.querySelector('.loading').textContent = it.error; return; }
  const h = it.history;
  main.innerHTML = err + `
    ${back}
    <div class="mhead">
      ${it.img ? `<img src="${esc(it.img)}" alt="">` : '<span class="mimg"></span>'}
      <div class="mhinfo">
        <h1>${esc(it.name)} ${it.acronym ? `<small>(${esc(it.acronym)})</small>` : ''}</h1>
        ${signalsHtml(it.signals)}
        <div class="tiles" style="margin:12px 0 0">
          ${it.value ? `<div class="tile"><div class="k">${T('Wert (Rolimons)', 'Value (Rolimons)')}</div><div class="v">${rs(it.value)}</div></div>` : ''}
          ${it.rap ? `<div class="tile"><div class="k">RAP</div><div class="v">${rs(it.rap)} ${changeHtml(it.change)}</div></div>` : ''}
          <div class="tile"><div class="k">${T('Günstigstes Angebot', 'Cheapest offer')}</div><div class="v">${it.lowest ? rs(it.lowest) : '–'}</div>${it.left != null && it.total ? `<div class="k">${T(`${fmtNum(it.left)} von ${fmtNum(it.total)} noch im Shop`, `${fmtNum(it.left)} of ${fmtNum(it.total)} still in the shop`)}</div>` : ''}</div>
        </div>
        <div class="whrow" style="margin-top:12px">
          <button class="btn primary" data-open="item" data-oid="${it.assetId}">${T('Auf Roblox ansehen', 'View on Roblox')}</button>
          <button class="btn ${it.watched ? 'on' : ''}" data-watch="${it.assetId}" data-name="${esc(it.name)}" data-price="${Math.round(it.lowest || it.value || 0)}" ${it.watched ? 'disabled' : ''}>${watchLbl(it.watched)}</button>
        </div>
      </div>
    </div>
    <div class="card"><h2>${T('Aktueller Verlauf', 'Recent history')}</h2>
      <div class="hint">${T('RAP pro Tag, von der App selbst gesammelt. Wird mit jedem Tag länger.', 'RAP per day, collected by the app itself. Gets longer every day.')}</div>
      ${it.ours.length >= 2 ? lineChart(it.ours, { label: 'RAP' }) : `<div class="none">${it.classic ? T(`Noch zu wenig Tage gesammelt (${it.ours.length} von 2). Ab morgen erscheint hier eine Linie.`, `Not enough days collected yet (${it.ours.length} of 2). A line appears here from tomorrow.`) : T('Für UGC-Limiteds sammelt die App keinen Verlauf. Roblox und Rolimons liefern dafür keine Werte.', "The app doesn't collect history for UGC limiteds. Roblox and Rolimons provide no values for them.")}</div>`}
    </div>
    ${it.classic ? `<div class="card"><h2>${T('Langzeit-Verlauf (Roblox)', 'Long-term history (Roblox)')}</h2>
      <div class="hint">${T('Durchschnittlicher Verkaufspreis und Anzahl der Verkäufe. Roblox liefert hier seit Anfang 2025 keine neuen Daten mehr, gut für den langfristigen Trend, nicht für heute.', 'Average sale price and number of sales. Roblox stopped providing new data here in early 2025, good for the long-term trend, not for today.')}</div>
      ${h?.prices.length >= 2 ? lineChart(h.prices, { vols: h.volumes, label: T('Preis', 'Price') }) : `<div class="none">${T('Roblox hat für dieses Item keinen Verkaufsverlauf.', 'Roblox has no sales history for this item.')}</div>`}
    </div>` : ''}`;
  $('#mback').addEventListener('click', () => { view.mitem = null; renderMarket(main, err); });
  bindWatchButtons(main);
}
