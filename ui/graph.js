// Freundeskreis page: who plays with whom, as a small force-directed network (no library).
const GRAPH_W = 900, GRAPH_H = 560;

/** Simple force layout: edges pull (stronger = closer), all nodes push each other, a weak pull to the centre. */
function layoutGraph(nodes, edges) {
  const maxMs = Math.max(...edges.map((e) => e.ms), 1);
  // deterministic start positions on a circle, so the picture does not jump on every visit
  const pos = new Map(nodes.map((n, i) => {
    const a = (i / nodes.length) * Math.PI * 2;
    return [n.id, { x: GRAPH_W / 2 + Math.cos(a) * 200, y: GRAPH_H / 2 + Math.sin(a) * 160, vx: 0, vy: 0 }];
  }));
  const list = [...pos.values()];
  for (let step = 0; step < 400; step++) {
    const cool = 1 - step / 400;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j];
      let dx = p.x - q.x, dy = p.y - q.y, d2 = dx * dx + dy * dy || 0.01;
      const f = 6000 / d2;
      const d = Math.sqrt(d2);
      p.vx += (dx / d) * f; p.vy += (dy / d) * f; q.vx -= (dx / d) * f; q.vy -= (dy / d) * f;
    }
    for (const e of edges) {
      const p = pos.get(e.a), q = pos.get(e.b);
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const want = 230 - 120 * (e.ms / maxMs); // a lot of time together = close
      const f = (d - want) * 0.02;
      p.vx += (dx / d) * f; p.vy += (dy / d) * f; q.vx -= (dx / d) * f; q.vy -= (dy / d) * f;
    }
    for (const p of list) {
      p.vx += (GRAPH_W / 2 - p.x) * 0.002; p.vy += (GRAPH_H / 2 - p.y) * 0.003;
      p.x = Math.min(GRAPH_W - 40, Math.max(40, p.x + p.vx * cool)); p.y = Math.min(GRAPH_H - 40, Math.max(30, p.y + p.vy * cool));
      p.vx *= 0.5; p.vy *= 0.5;
    }
  }
  return pos;
}

async function renderGraph(main, err) {
  const days = view.graphDays || 30;
  const g = await api.graph(days);
  if (view.sel !== 'circle') return;
  const head = `<h1 style="margin:0 0 4px;font-size:22px">${T('Freundeskreis', 'Friend circle')}</h1>
    <div class="hint" style="color:var(--muted);margin-bottom:12px">${T('Wer mit wem im selben Spiel zur selben Zeit war. Je dicker die Linie, desto mehr Zeit zusammen. Leute, die oft zusammen spielen, rücken nah zusammen.',
      'Who was in the same game at the same time with whom. The thicker the line, the more time together. People who often play together move close to each other.')}</div>
    <div class="seg">${[[7, daysTxt(7)], [30, daysTxt(30)]].map(([d, t]) => `<button data-gd="${d}" class="${days === d ? 'active' : ''}">${t}</button>`).join('')}</div>`;
  if (!g.edges.length) {
    main.innerHTML = err + head + `<div class="card"><div class="none">${T('Noch keine gemeinsame Spielzeit gemessen. Sobald zwei deiner Leute gleichzeitig dasselbe Spiel spielen, erscheinen sie hier.', 'No time together measured yet. As soon as two of your people play the same game at the same time, they show up here.')}</div></div>`;
  } else {
    const pos = layoutGraph(g.nodes, g.edges);
    const maxMs = Math.max(...g.edges.map((e) => e.ms));
    const maxTotal = Math.max(...g.nodes.map((n) => n.total));
    const name = (id) => g.nodes.find((n) => n.id === id)?.name || '';
    const r = (n) => 14 + 10 * Math.sqrt(n.total / maxTotal);
    main.innerHTML = err + head + `
      <div class="card graph-card">
        <svg viewBox="0 0 ${GRAPH_W} ${GRAPH_H}" class="graph" role="img" aria-label="${T('Netz: wer mit wem spielt', 'Network: who plays with whom')}">
          <defs>${g.nodes.filter((n) => n.avatarUrl).map((n) => `<pattern id="av${n.id}" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="${esc(n.avatarUrl)}" width="1" height="1" preserveAspectRatio="xMidYMid slice"/></pattern>`).join('')}</defs>
          ${g.edges.map((e) => {
            const p = pos.get(e.a), q = pos.get(e.b), k = e.ms / maxMs;
            const tip = esc(`${name(e.a)} & ${name(e.b)}: ${fmtDur(e.ms)} ${T('zusammen', 'together')}`);
            return `<g class="edge" data-tip="${tip}"><line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="hit"/>
              <line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" stroke-width="${(1.5 + 7 * k).toFixed(1)}" stroke-opacity="${(0.25 + 0.6 * k).toFixed(2)}"/></g>`;
          }).join('')}
          ${g.nodes.map((n) => {
            const p = pos.get(n.id);
            return `<g class="node" data-person="${n.id}" data-tip="${esc(`${n.name}: ${fmtDur(n.total)} ${T('mit anderen gespielt', 'played with others')}`)}" transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)})">
              <circle r="${(r(n) + 3).toFixed(1)}" class="ring ${n.fav ? 'fav' : ''}"/>
              <circle r="${r(n).toFixed(1)}" fill="${n.avatarUrl ? `url(#av${n.id})` : 'var(--surface-2)'}"/>
              <text y="${(r(n) + 15).toFixed(1)}" text-anchor="middle">${esc(n.name.length > 14 ? n.name.slice(0, 13) + '…' : n.name)}</text>
            </g>`;
          }).join('')}
        </svg>
        ${g.alone ? `<div class="hint" style="margin:8px 0 0">${T(`${g.alone} ${g.alone === 1 ? 'Person hat' : 'Personen haben'} in diesem Zeitraum mit niemandem aus deiner Liste zusammen gespielt und ${g.alone === 1 ? 'fehlt' : 'fehlen'} deshalb.`,
          `${pplTxt(g.alone)} didn't play with anyone from your list in this period and ${g.alone === 1 ? 'is' : 'are'} therefore not shown.`)}</div>` : ''}
      </div>
      <div class="card">
        <h2>${T('Stärkste Verbindungen', 'Strongest connections')}</h2>
        <div class="pairs">${g.edges.slice(0, 10).map((e, i) => `<div class="pair"><span class="rank">${i + 1}</span><span><button class="linkish" data-person="${e.a}">${esc(name(e.a))}</button> &amp; <button class="linkish" data-person="${e.b}">${esc(name(e.b))}</button></span><span class="val">${fmtDur(e.ms)}</span></div>`).join('')}</div>
      </div>`;
  }
  main.querySelectorAll('[data-gd]').forEach((b) => b.addEventListener('click', () => { view.graphDays = Number(b.dataset.gd); renderGraph(main, err); }));
}
