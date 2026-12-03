// Freundeskreis page: who plays with whom. Net (force layout, no library) with cliques in colour, or a list of cards.
const GRAPH_W = 1000, GRAPH_H = 620;
const GROUP_COLORS = ['#9b5de5', '#f15bb5', '#00bbf9', '#f9c80e', '#00c49a', '#ff8c42', '#8ac926', '#ef476f'];
const NO_GROUP = '#6b7a90';

/** Force layout: edges pull (stronger = closer), all nodes push, people of one group pull to their group's centre. */
function layoutGraph(nodes, edges, groupOf) {
  const maxMs = Math.max(...edges.map((e) => e.ms), 1);
  // deterministic start: groups next to each other on a circle, so the picture does not jump on every visit
  const order = [...nodes].sort((a, b) => (groupOf[a.id] ?? 99) - (groupOf[b.id] ?? 99) || a.id - b.id);
  const pos = new Map(order.map((n, i) => {
    const a = (i / order.length) * Math.PI * 2;
    return [n.id, { x: GRAPH_W / 2 + Math.cos(a) * 260, y: GRAPH_H / 2 + Math.sin(a) * 200, vx: 0, vy: 0, g: groupOf[n.id] }];
  }));
  const list = [...pos.values()];
  const push = 9000 + 60 * list.length; // more people: more room each
  for (let step = 0; step < 400; step++) {
    const cool = 1 - step / 400;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j];
      const dx = p.x - q.x, dy = p.y - q.y, d2 = dx * dx + dy * dy || 0.01, d = Math.sqrt(d2);
      const f = (p.g != null && p.g === q.g ? push * 0.6 : push * 1.4) / d2; // other groups keep more distance
      p.vx += (dx / d) * f; p.vy += (dy / d) * f; q.vx -= (dx / d) * f; q.vy -= (dy / d) * f;
    }
    for (const e of edges) {
      const p = pos.get(e.a), q = pos.get(e.b);
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const f = (d - (200 - 110 * (e.ms / maxMs))) * 0.02;
      p.vx += (dx / d) * f; p.vy += (dy / d) * f; q.vx -= (dx / d) * f; q.vy -= (dy / d) * f;
    }
    const c = {};
    for (const p of list) if (p.g != null) { const s = (c[p.g] ??= { x: 0, y: 0, n: 0 }); s.x += p.x; s.y += p.y; s.n++; }
    for (const p of list) {
      if (p.g != null) { const s = c[p.g]; p.vx += (s.x / s.n - p.x) * 0.012; p.vy += (s.y / s.n - p.y) * 0.012; }
      p.vx += (GRAPH_W / 2 - p.x) * 0.002; p.vy += (GRAPH_H / 2 - p.y) * 0.003;
      p.x = Math.min(GRAPH_W - 50, Math.max(50, p.x + p.vx * cool)); p.y = Math.min(GRAPH_H - 45, Math.max(40, p.y + p.vy * cool));
      p.vx *= 0.5; p.vy *= 0.5;
    }
  }
  return pos;
}

const avatarImg = (x, cls = '') => (x.avatarUrl ? `<img class="${cls}" src="${esc(x.avatarUrl)}" alt="">` : `<span class="ph ${cls}"></span>`);

/** Who someone plays with, strongest first: [{ id, ms, game }] */
const partnersOf = (g, id) => g.edges.filter((e) => e.a === id || e.b === id).map((e) => ({ id: e.a === id ? e.b : e.a, ms: e.ms, game: e.game }));

function partnerRows(g, id, max) {
  const list = partnersOf(g, id).slice(0, max), top = list[0]?.ms || 1;
  const node = (pid) => g.nodes.find((n) => n.id === pid);
  return `<div class="gpartners">${list.map((p) => `
    <button class="gpart" data-person="${p.id}">
      ${avatarImg(node(p.id))}<span class="gpn">${esc(node(p.id)?.name || '')}${p.game ? `<small>${esc(p.game)}</small>` : ''}</span>
      <span class="gpv">${fmtDur(p.ms)}</span>
      <span class="gpbar"><i style="width:${(p.ms / top) * 100}%"></i></span>
    </button>`).join('')}</div>`;
}

async function renderGraph(main, err) {
  const days = view.graphDays || 30, k = view.graphK || 3, mode = view.graphMode || 'net';
  const g = await api.graph(days, k);
  if (view.sel !== 'circle') return;
  const groupOf = {};
  g.groups.forEach((ids, i) => ids.forEach((id) => (groupOf[id] = i)));
  const color = (id) => (groupOf[id] != null ? GROUP_COLORS[groupOf[id] % GROUP_COLORS.length] : NO_GROUP);
  const node = (id) => g.nodes.find((n) => n.id === id);
  const name = (id) => node(id)?.name || '';
  const head = `<h1 style="margin:0 0 4px;font-size:22px">${T('Freundeskreis', 'Friend circle')}</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:12px">${T('Wer mit wem im selben Spiel zur selben Zeit war. Farben zeigen Gruppen, die viel untereinander spielen.',
      'Who was in the same game at the same time with whom. Colours show groups that play a lot with each other.')}</div>
    <div class="gtools">
      <div class="seg">${[[7, daysTxt(7)], [30, daysTxt(30)]].map(([d, t]) => `<button data-gd="${d}" class="${days === d ? 'active' : ''}">${t}</button>`).join('')}</div>
      <div class="seg">${[['net', T('Netz', 'Net')], ['list', T('Liste', 'List')]].map(([m, t]) => `<button data-gm="${m}" class="${mode === m ? 'active' : ''}">${t}</button>`).join('')}</div>
      ${mode === 'net' && g.edges.length ? `<label class="gk">${T('Linien pro Person', 'Lines per person')} <input type="range" min="1" max="6" value="${k}" data-gk> <b>${k}</b></label>` : ''}
    </div>`;
  const aloneHtml = g.alone.length ? `<div class="card"><h2>${T('Ohne Mitspieler', 'Without teammates')} (${g.alone.length})</h2>
    <div class="hint">${T('Haben in diesem Zeitraum mit niemandem aus deiner Liste zusammen gespielt.', "Didn't play with anyone from your list in this period.")}</div>
    <div class="galone">${g.alone.map((x) => `<button class="chip" data-person="${x.id}">${avatarImg(x)}${esc(x.name)}</button>`).join('')}</div></div>` : '';

  if (!g.edges.length) {
    main.innerHTML = err + head + `<div class="card"><div class="none">${T('Noch keine gemeinsame Spielzeit gemessen. Sobald zwei deiner Leute gleichzeitig dasselbe Spiel spielen, erscheinen sie hier.', 'No time together measured yet. As soon as two of your people play the same game at the same time, they show up here.')}</div></div>` + aloneHtml;
  } else if (mode === 'list') {
    const people = [...g.nodes].sort((a, b) => b.total - a.total);
    main.innerHTML = err + head + `<div class="gcards">${people.map((n) => `
      <div class="card gcard" style="--gc:${color(n.id)}">
        <button class="gchead" data-person="${n.id}">${avatarImg(n)}<span><b>${n.fav ? '★ ' : ''}${esc(n.name)}</b><small>${fmtDur(n.total)} ${T('mit anderen', 'with others')}</small></span></button>
        ${partnerRows(g, n.id, 3)}
      </div>`).join('')}</div>` + aloneHtml;
  } else {
    const shown = g.edges.filter((e) => e.strong);
    const pos = layoutGraph(g.nodes, shown, groupOf);
    const maxMs = Math.max(...shown.map((e) => e.ms));
    const maxTotal = Math.max(...g.nodes.map((n) => n.total));
    const r = (n) => 15 + 11 * Math.sqrt(n.total / maxTotal);
    const hullData = g.groups.map((ids) => {
      const ps = ids.map((id) => pos.get(id));
      const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
      return { cx, cy, rad: Math.max(...ps.map((p) => Math.hypot(p.x - cx, p.y - cy))) + 44 };
    });
    const hulls = hullData.map((h, i) => `<circle class="hull" data-group="${i}" cx="${h.cx.toFixed(1)}" cy="${h.cy.toFixed(1)}" r="${h.rad.toFixed(1)}" style="--gc:${GROUP_COLORS[i % GROUP_COLORS.length]}"/>`).join('');
    // zoom the picture to exactly what is drawn (nodes with names, group circles), nothing cut off
    const box = [...g.nodes.map((n) => { const p = pos.get(n.id); return [p.x - r(n) - 40, p.y - r(n) - 8, p.x + r(n) + 40, p.y + r(n) + 26]; }),
      ...hullData.map((h) => [h.cx - h.rad, h.cy - h.rad, h.cx + h.rad, h.cy + h.rad])];
    const x0 = Math.min(...box.map((b) => b[0])) - 8, y0 = Math.min(...box.map((b) => b[1])) - 8;
    const vb = `${x0.toFixed(0)} ${y0.toFixed(0)} ${(Math.max(...box.map((b) => b[2])) + 8 - x0).toFixed(0)} ${(Math.max(...box.map((b) => b[3])) + 8 - y0).toFixed(0)}`;
    const legend = g.groups.length ? g.groups.map((ids, i) => `
      <div class="glegend" data-group="${i}" style="--gc:${GROUP_COLORS[i % GROUP_COLORS.length]}"><i></i>
        <span>${ids.slice(0, 4).map(name).map(esc).join(', ')}${ids.length > 4 ? ` +${ids.length - 4}` : ''}</span></div>`).join('')
      : `<div class="none">${T('Noch keine festen Gruppen.', 'No fixed groups yet.')}</div>`;
    main.innerHTML = err + head + `
      <div class="gwrap">
        <div class="card graph-card">
          <svg viewBox="${vb}" class="graph" role="img" aria-label="${T('Netz: wer mit wem spielt', 'Network: who plays with whom')}">
            <defs>${g.nodes.filter((n) => n.avatarUrl).map((n) => `<pattern id="av${n.id}" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="${esc(n.avatarUrl)}" width="1" height="1" preserveAspectRatio="xMidYMid slice"/></pattern>`).join('')}</defs>
            ${hulls}
            ${shown.map((e) => {
              const p = pos.get(e.a), q = pos.get(e.b), s = e.ms / maxMs;
              const c = groupOf[e.a] != null && groupOf[e.a] === groupOf[e.b] ? color(e.a) : NO_GROUP;
              return `<g class="edge" data-a="${e.a}" data-b="${e.b}" data-tip="${esc(`${name(e.a)} & ${name(e.b)}: ${fmtDur(e.ms)} ${T('zusammen', 'together')}${e.game ? ` · ${T('meist', 'mostly')} ${e.game}` : ''}`)}">
                <line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="hit"/>
                <line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" stroke="${c}" stroke-width="${(1.5 + 8 * s).toFixed(1)}" stroke-opacity="${(0.3 + 0.6 * s).toFixed(2)}"/></g>`;
            }).join('')}
            ${g.nodes.map((n) => {
              const p = pos.get(n.id);
              return `<g class="node" data-id="${n.id}" transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)})">
                <circle r="${(r(n) + 3.5).toFixed(1)}" class="ring" stroke="${color(n.id)}"/>
                <circle r="${r(n).toFixed(1)}" fill="${n.avatarUrl ? `url(#av${n.id})` : 'var(--surface-2)'}"/>
                ${n.fav ? `<text class="star" x="${(r(n) * 0.75).toFixed(1)}" y="${(-r(n) * 0.75).toFixed(1)}">★</text>` : ''}
                <text y="${(r(n) + 16).toFixed(1)}" text-anchor="middle">${esc(n.name.length > 14 ? n.name.slice(0, 13) + '…' : n.name)}</text>
              </g>`;
            }).join('')}
          </svg>
          <div class="hint" style="margin:4px 8px">${T('Mit der Maus über eine Person: ihre Verbindungen leuchten. Klicken: festhalten und Details rechts.', 'Hover a person to light up their connections. Click to pin and see details on the right.')}</div>
        </div>
        <div class="card gside"></div>
      </div>
      <div class="card">
        <h2>${T('Stärkste Verbindungen', 'Strongest connections')}</h2>
        <div class="pairs">${g.edges.slice(0, 10).map((e, i) => `<div class="pair"><span class="rank">${i + 1}</span><span><button class="linkish" data-person="${e.a}">${esc(name(e.a))}</button> &amp; <button class="linkish" data-person="${e.b}">${esc(name(e.b))}</button>${e.game ? ` <small class="pg">· ${esc(e.game)}</small>` : ''}</span><span class="val">${fmtDur(e.ms)}</span></div>`).join('')}</div>
      </div>` + aloneHtml;

    const svg = main.querySelector('.graph'), side = main.querySelector('.gside');
    const light = (ids) => { // ids: Set of people to keep bright, null = everything normal
      svg.classList.toggle('focus', !!ids);
      svg.querySelectorAll('.node').forEach((x) => x.classList.toggle('hi', !!ids && ids.has(Number(x.dataset.id))));
      svg.querySelectorAll('.edge').forEach((x) => x.classList.toggle('hi', !!ids && ids.has(Number(x.dataset.a)) && ids.has(Number(x.dataset.b)) && (!ids.person || [Number(x.dataset.a), Number(x.dataset.b)].includes(ids.person))));
      svg.querySelectorAll('.hull').forEach((x) => x.classList.toggle('hi', !!ids?.group && Number(x.dataset.group) === ids.group - 1));
    };
    const personSet = (id) => { const s = new Set([id, ...partnersOf(g, id).filter((p) => shown.some((e) => (e.a === id && e.b === p.id) || (e.b === id && e.a === p.id))).map((p) => p.id)]); s.person = id; return s; };
    const groupSet = (i) => { const s = new Set(g.groups[i]); s.group = i + 1; return s; };
    const showSide = () => {
      const id = view.graphFocus && node(view.graphFocus) ? view.graphFocus : null;
      if (!id) {
        side.innerHTML = `<h2>${T('Gruppen', 'Groups')}</h2><div class="hint">${T('Leute, die viel untereinander spielen.', 'People who play a lot with each other.')}</div>${legend}`;
        side.querySelectorAll('.glegend').forEach((x) => {
          x.addEventListener('mouseenter', () => light(groupSet(Number(x.dataset.group))));
          x.addEventListener('mouseleave', () => light(null));
        });
        light(null);
        return;
      }
      const n = node(id);
      side.innerHTML = `<button class="gclose" title="${T('Schließen', 'Close')}">✕</button>
        <div class="gchead" style="--gc:${color(id)}">${avatarImg(n)}<span><b>${esc(n.name)}</b><small>${fmtDur(n.total)} ${T('mit anderen', 'with others')}</small></span></div>
        <div class="hint">${T('Spielt am meisten mit:', 'Plays the most with:')}</div>
        ${partnerRows(g, id, 6)}
        <button class="btn" data-person="${id}" style="margin-top:10px;width:100%">${T('Zur Person', 'Open person')}</button>`;
      side.querySelector('.gclose').addEventListener('click', () => { view.graphFocus = null; showSide(); });
      light(personSet(id));
    };
    svg.querySelectorAll('.node').forEach((x) => {
      const id = Number(x.dataset.id);
      x.addEventListener('mouseenter', () => light(personSet(id)));
      x.addEventListener('mouseleave', () => light(view.graphFocus && node(view.graphFocus) ? personSet(view.graphFocus) : null));
      x.addEventListener('click', (e) => { e.stopPropagation(); view.graphFocus = view.graphFocus === id ? null : id; showSide(); });
    });
    svg.addEventListener('click', () => { if (view.graphFocus) { view.graphFocus = null; showSide(); } });
    showSide();
  }
  main.querySelectorAll('[data-gd]').forEach((b) => b.addEventListener('click', () => { view.graphDays = Number(b.dataset.gd); renderGraph(main, err); }));
  main.querySelectorAll('[data-gm]').forEach((b) => b.addEventListener('click', () => { view.graphMode = b.dataset.gm; renderGraph(main, err); }));
  const kIn = main.querySelector('[data-gk]');
  kIn?.addEventListener('input', () => (kIn.nextElementSibling.textContent = kIn.value));
  kIn?.addEventListener('change', () => { view.graphK = Number(kIn.value); renderGraph(main, err); });
}
