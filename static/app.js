'use strict';
const TAU = Math.PI * 2;
const TEAMS = 4, SLOTS = 8;
const TEAM_COLORS = ['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t3)'];
const WHEEL_COLORS = ['#ef4444','#3b82f6','#eab308','#22c55e','#a855f7','#f97316','#06b6d4','#ec4899','#84cc16','#6366f1','#14b8a6','#f43f5e'];
const MEDAL = ['🥇', '🥈', '🥉', '🥄'];
const MODES = {
  suspense: { icon: '🥁', label: 'Suspense', desc: 'Slow dramatic stop' },
  quick:    { icon: '⚡', label: 'Quick',    desc: 'Fast, still spins' },
  instant:  { icon: '🎲', label: 'Instant',  desc: 'Just give me teams' },
};

// ------------------------------------------------------------ helpers
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem('sf.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sf.' + k, JSON.stringify(v)); } catch {} },
};
function randInt(n) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
function rand() { return randInt(1e9) / 1e9; }
function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pct = (w, l) => (w + l) ? Math.round(100 * w / (w + l)) + '%' : '–';
const avg = (sum, n) => n ? (sum / n).toFixed(2) : '–';
function fmtDate(iso) { return new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function fmtDay(iso) { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }

let db = { players: [], rounds: [], urls: [] };
const ui = {
  tab: 'play', stage: 'setup', selected: null,
  mode: store.get('mode', 'suspense'), auto: store.get('auto', false), sound: store.get('sound', true), roles: store.get('roles', false),
  draw: null, result: null, editId: null,
  statsView: 'players', rankBy: store.get('rankBy', 'elo'), duoSort: 'avg', duoMin: 2, detail: null,
  authed: null, setup: false, cardDraft: null, adminOpen: null, lastPw: null, welcome: false, loginPw: null,
};

const playerById = id => db.players.find(p => p.id === id);
const name = id => playerById(id)?.name ?? '?';
const duoName = ids => ids.map(name).join(' & ');
const pendingRound = () => db.rounds.find(r => r.status === 'pending');
const isAdmin = () => !!playerById(db.me)?.admin;
// A game marked "doesn't count" (void: not played, no-show) moves no Elo and gives no win or loss. A team's place
// in a round only counts if its second game (winners vs winners / losers vs losers) was really played.
const RESULT_KEYS = ['semi1', 'semi2', 'final', 'third'];
const teamPlaced = (r, t) => !r.matches.some(m => m.void && (m.stage === 'winners' || m.stage === 'losers') && (m.a === t || m.b === t));
// Forced roles: in a round played with them, the first player of each team attacks and the second defends.
const ROLES = { att: { icon: '⚔️', name: 'Attack' }, def: { icon: '🛡️', name: 'Defense' } };
const slotRole = i => i % 2 ? 'def' : 'att';                  // i: position in the team (0/1) or draw slot (0-7)
const roleIcon = k => `<i class="role-ic" title="${ROLES[k].name}">${ROLES[k].icon}</i>`;
/** A team member's card, with their role in front of it when the round has forced roles. */
const roleCardHTML = (id, role) => role ? `<span class="rcard">${roleIcon(role)}${cardHTML(id, 'slot')}</span>` : cardHTML(id, 'slot');

async function api(path, body) {
  const opts = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({ error: res.statusText }));
  if (res.status === 401 && !['/api/login', '/api/setup'].includes(path)) {
    ui.authed = false; ui.setup = !!data.setup; render();
  }
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { api: true });
  db = data; ui.authed = true;
  return data;
}

// Unexpected errors on a phone go to the server's server.log, so a crash can be looked into afterwards.
// (Messages from the server, like "Pick a winner for every game", are normal and aren't reported.)
let errorReports = 0;
function reportError(err) {
  if (err?.api || errorReports++ >= 5) return;
  const msg = err instanceof Error ? `${err.message} | ${err.stack || ''}` : String(err);
  fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msg: msg.slice(0, 1500), view: ui.tab, ua: navigator.userAgent }) }).catch(() => {});
}
window.addEventListener('error', e => reportError(e.error || `${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', e => reportError(e.reason));

function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 2600);
}

function confetti() {
  const em = ['🎉', '⚽', '🏆', '✨', '🥳'];
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('span');
    s.className = 'confetti'; s.textContent = em[randInt(em.length)];
    s.style.left = rand() * 100 + 'vw';
    s.style.animationDuration = 1.6 + rand() * 1.6 + 's';
    s.style.animationDelay = rand() * .4 + 's';
    document.body.appendChild(s); setTimeout(() => s.remove(), 3800);
  }
}

// ------------------------------------------------------------ sound
let actx = null, lastTick = 0;
function ensureAudio() {
  if (!ui.sound) return;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch {}
}
function beep(freq, dur, type = 'square', vol = .05, at = 0) {
  if (!actx || !ui.sound) return;
  const t = actx.currentTime + at, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + .02);
}
function tick() {
  const now = performance.now();
  if (now - lastTick < 35) return;
  lastTick = now;
  beep(1200, .03);
  $('#pointer')?.animate([{ transform: 'translateY(-50%) rotate(-22deg)' }, { transform: 'translateY(-50%) rotate(0)' }], { duration: 110 });
}
function ding() { beep(880, .25, 'sine', .15); beep(1320, .4, 'sine', .12, .09); navigator.vibrate?.(60); }

// ------------------------------------------------------------ draw (wheel)
function newDraw(ids) {
  const order = shuffle(ids), color = {};
  order.forEach(id => color[id] = playerColor(id));
  const d = { ids, remaining: order, picks: [], sitOut: [], color, angle: rand() * TAU, spinning: false, mode: ui.mode, roles: ui.roles, anim: [] };
  if (d.mode === 'instant') fillRest(d); else settle(d);
  return d;
}

/** Randomly fill all open slots at once; leftovers sit out. */
function fillRest(d) {
  const need = SLOTS - d.picks.length, o = shuffle(d.remaining);
  d.anim = o.slice(0, need).map((_, i) => d.picks.length + i);
  d.picks.push(...o.slice(0, need));
  d.sitOut = o.slice(need); d.remaining = [];
}

/** Resolve picks that no longer need the wheel (last slot(s) of team 4, sit-outs). */
function settle(d) {
  const need = SLOTS - d.picks.length;
  if (need === 0) { d.sitOut = [...d.remaining]; d.remaining = []; }
  else if (d.remaining.length === need && need <= 2) {
    d.anim.push(...d.remaining.map((_, i) => d.picks.length + i));
    d.picks.push(...d.remaining); d.remaining = [];
  }
}

const isDone = d => d.picks.length === SLOTS;
function pointerIndex(d) {
  const n = d.remaining.length;
  return Math.floor((((-d.angle) % TAU + TAU) % TAU) / (TAU / n)) % n;
}

/** Paint the wheel (slices and names) once, unrotated; the spin just turns the canvas (turnWheel), which the
 *  graphics chip does for free — repainting every slice and name each frame made the spin stutter on phones. */
function drawWheel() {
  const c = $('#wheel'), d = ui.draw;
  if (!c || !d || !c.clientWidth) return;
  const size = c.clientWidth, dpr = window.devicePixelRatio || 1, px = Math.round(size * dpr);
  if (c.width !== px) { c.width = c.height = px; }
  const ctx = c.getContext('2d'), r = size / 2, names = d.remaining, n = names.length;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  turnWheel(d, c);
  ctx.save(); ctx.translate(r, r);
  if (!n) { ctx.fillStyle = '#1a2822'; ctx.beginPath(); ctx.arc(0, 0, r - 3, 0, TAU); ctx.fill(); ctx.restore(); return; }
  const seg = TAU / n, fontSize = Math.max(13, Math.min(24, size / 16));
  for (let i = 0; i < n; i++) {
    const a0 = i * seg;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r - 3, a0, a0 + seg); ctx.closePath();
    ctx.fillStyle = d.color[names[i]]; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); ctx.rotate(a0 + seg / 2);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 3;
    let label = name(names[i]), fs = fontSize;
    const maxW = r * .55;
    ctx.font = `800 ${fs}px system-ui,sans-serif`;
    while (ctx.measureText(label).width > maxW && fs > 11) { fs--; ctx.font = `800 ${fs}px system-ui,sans-serif`; }
    while (ctx.measureText(label).width > maxW && label.length > 3) label = label.slice(0, -2) + '…';
    ctx.fillText(label, r - 36, 0);
    ctx.restore();
  }
  ctx.restore();
  ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(r, r, r - 3, 0, TAU); ctx.stroke();
}
function turnWheel(d = ui.draw, c = $('#wheel')) { if (c && d) c.style.transform = `rotate(${d.angle}rad)`; }

function animateSpin(d, from, to, dur, ease) {
  return new Promise(res => {
    const t0 = performance.now(); let last = pointerIndex(d);
    const frame = now => {
      if (d.abort || ui.draw !== d) return res(false);
      const t = Math.min(1, (now - t0) / dur);
      d.angle = from + (to - from) * ease(t);
      const idx = pointerIndex(d);
      if (idx !== last) { last = idx; tick(); }
      turnWheel(d);
      t < 1 ? requestAnimationFrame(frame) : res(true);
    };
    requestAnimationFrame(frame);
  });
}

async function reveal(id, slot, ms, roles) {
  const el = $('#reveal'), t = Math.floor(slot / 2), role = roles && ROLES[slotRole(slot)];
  if (el) {
    el.innerHTML = `<div class="rv">${cardHTML(id, 'big')}
      <div class="rv-team" style="color:${TEAM_COLORS[t]}">Team ${t + 1}${role ? ` · ${role.icon} ${role.name}` : ''} · Game ${t < 2 ? 1 : 2}</div></div>`;
    el.className = 'reveal show';
  }
  await sleep(ms);
  if (el) el.className = 'reveal';
}

async function spin() {
  const d = ui.draw;
  if (!d || d.spinning || isDone(d) || d.remaining.length < 2) return;
  ensureAudio();
  d.spinning = true; d.abort = false; updateDrawUI();
  const n = d.remaining.length, seg = TAU / n, target = randInt(n);
  const cfg = d.mode === 'suspense'
    ? { dur: 7500 + rand() * 2500, turns: 6 + randInt(3), ease: t => 1 - Math.pow(1 - t, 4), show: 1500 }
    : { dur: 1200, turns: 2, ease: t => 1 - Math.pow(1 - t, 3), show: 650 };
  const from = d.angle;
  const desired = -(target + .15 + rand() * .7) * seg;
  const to = from + cfg.turns * TAU + (((desired - from) % TAU) + TAU) % TAU;
  if (!await animateSpin(d, from, to, cfg.dur, cfg.ease)) return;
  d.angle = to % TAU;
  const idx = pointerIndex(d), id = d.remaining[idx];
  ding();
  await reveal(id, d.picks.length, cfg.show, d.roles);
  if (d.abort || ui.draw !== d) return;
  d.remaining.splice(idx, 1);
  d.anim = [d.picks.length];
  d.picks.push(id);
  settle(d);
  d.spinning = false;
  drawWheel(); updateDrawUI();
  if (isDone(d)) { ding(); return; }
  if (ui.auto) setTimeout(() => ui.draw === d && spin(), d.mode === 'suspense' ? 700 : 250);
}

// ------------------------------------------------------------ views
const TABS = [['play', '🎡', 'Play'], ['stats', '📊', 'Stats'], ['history', '📜', 'History'], ['card', '🎨', 'Edit Card'], ['me', '👤', 'Me'], ['info', 'ℹ️', 'Info'], ['players', '🛠️', 'Admin']];

function render() {
  if (!ui.authed) {
    $('#tabs').innerHTML = ''; $('#sub').textContent = '';
    $('#view').innerHTML = ui.authed === null ? '<div class="empty-state">Loading…</div>' : viewLogin();
    renderModal();
    return renderWelcome();
  }
  if (ui.tab === 'players' && !isAdmin()) ui.tab = 'play';
  $('#tabs').innerHTML = TABS.filter(([k]) => k !== 'players' || isAdmin()).map(([k, ic, l]) =>
    `<button class="${ui.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}"><span class="ic">${ic}</span>${l}${(k === 'me' && playerById(db.me)?.pwTemp)
      || (k === 'players' && (db.requests || []).some(r => playerById(r.player))) ? '<i class="ndot"></i>' : ''}</button>`).join('');
  const done = db.rounds.filter(r => r.status === 'done').length;
  $('#sub').innerHTML = `${esc(name(db.me))}${done ? `<br>${done} round${done > 1 ? 's' : ''} played` : ''}`;
  $('#view').innerHTML = { play: viewPlay, stats: viewStats, history: viewHistory, card: viewCard, me: viewAccount, info: viewInfo, players: viewPlayers }[ui.tab]();
  document.documentElement.style.setProperty('--hdr', $('header').offsetHeight + 'px');
  if (ui.tab === 'play' && ui.stage === 'draw') drawWheel();
  if (ui.tab === 'card') syncMeTabs();
  renderModal();
  renderWelcome();
}
function safeRender() { if (!(ui.draw?.spinning && ui.tab === 'play')) render(); }

const tog = (act, on) => `<button class="tog ${on ? 'on' : ''}" data-act="${act}" aria-pressed="${on}"></button>`;

function viewPlay() {
  if (ui.stage === 'draw' && ui.draw) return viewDraw();
  const r = ui.editId && isAdmin() ? db.rounds.find(x => x.id === ui.editId) : pendingRound();
  if (r) { ui.manualStart = null; return viewResult(r); }     // someone already started a round
  ui.editId = null;
  return ui.manualStart && isAdmin() ? viewManualStart() : viewSetup();
}

function initSelection() {
  const active = new Set(db.players.filter(p => p.active).map(p => p.id));
  if (!ui.selected) {
    let ids = store.get('sel', null);
    if (!ids) { const last = db.rounds.at(-1); ids = last ? [...last.teams.flat(), ...(last.sitOut || [])] : []; }
    ui.selected = new Set(ids);
  }
  for (const id of ui.selected) if (!active.has(id)) ui.selected.delete(id);
}

function viewSetup() {
  initSelection();
  const active = db.players.filter(p => p.active).sort((a, b) => a.name.localeCompare(b.name));
  const n = ui.selected.size, extra = n - SLOTS;
  const startLabel = n < SLOTS ? `Need ${SLOTS - n} more player${SLOTS - n > 1 ? 's' : ''}`
    : (ui.mode === 'instant' ? '🎲 Give me teams' : '🎡 Spin the wheel') + (ui.roles ? ' · ⚔️🛡️' : '');
  return `<div class="lay2 lay-setup"><div class="l-main">
  <section class="card">
    <div class="row between"><h2>Who's playing?</h2>
      <span class="count ${n === SLOTS ? 'ok' : extra > 0 ? 'extra' : ''}">${n} selected${extra > 0 ? ` · ${extra} sit${extra > 1 ? '' : 's'} out` : ''}</span></div>
    ${active.length ? `<div class="cardgrid">${active.map(p => `<button class="cardbtn ${ui.selected.has(p.id) ? 'on' : ''}" data-act="sel" data-id="${p.id}">${cardHTML(p.id, 'chip',
      { selected: ui.selected.has(p.id), calm: true, live: p.id === ui.spot })}</button>`).join('')}</div>
      <p class="muted sm hold-hint">👆 Hold a card to see their stats · hold a medal to see what it is</p>`
      : `<p class="muted">No players yet${isAdmin() ? ' — add the crew below' : ''}.</p>`}
    <div class="row gap wrap">
      <button class="ghost sm" data-act="selLast">↺ Last round</button>
      <button class="ghost sm" data-act="selNone">Clear</button>
    </div>
    ${isAdmin() ? `<form class="row gap" data-form="addPlayer" style="margin-top:12px">
      <input type="text" name="name" placeholder="New player name" autocomplete="off" maxlength="30">
      <button class="ghost" type="submit">Add</button>
    </form>` : ''}
  </section></div><div class="l-side">
  <section class="card">
    <h2>Spin mode</h2>
    <div class="modes">${Object.entries(MODES).map(([k, m]) => `
      <button class="mode ${ui.mode === k ? 'on' : ''}" data-act="mode" data-mode="${k}"><span class="ic">${m.icon}</span><b>${m.label}</b><span>${m.desc}</span></button>`).join('')}
    </div>
    ${ui.mode !== 'instant' ? `
    <div class="switch"><span>Auto-spin until teams are full</span>${tog('auto', ui.auto)}</div>
    <div class="switch"><span>Sound</span>${tog('sound', ui.sound)}</div>` : ''}
    <div class="switch"><span>⚔️🛡️ Forced roles<small class="muted switch-note">Each team's first pick attacks, the second defends.
      Tracked in a separate Attack / Defense Elo — the main Elo still counts every game.</small></span>${tog('roles', ui.roles)}</div>
  </section>
  <button class="primary big" data-act="start" ${n < SLOTS ? 'disabled' : ''}>${startLabel}</button>
  ${isAdmin() ? `<button class="ghost manual-start" data-act="manualStart">✍️ Enter teams by hand <span class="badge">ADMIN</span></button>` : ''}</div></div>`;
}

// Spotlight: the cards on the Play grid are calm (still) — with a dozen animated cards the browser repainted the whole
// grid every frame and the page lagged on phones and PCs alike. Instead one card at a time takes a turn to come alive
// (the players who are in first), and a card you tap jumps the queue.
const SPOT_MS = 4000;
let spotTimer = 0;
function spotlight(id) {
  ui.spot = id;
  document.querySelectorAll('.pcw.live').forEach(el => el.classList.remove('live'));
  if (id) document.querySelectorAll(`.cardgrid .pcw.calm[data-pid="${id}"]`).forEach(el => el.classList.add('live'));
  clearInterval(spotTimer); spotTimer = setInterval(spotNext, SPOT_MS);
}
function spotNext() {
  if (document.hidden) return;
  const on = [...document.querySelectorAll('.cardgrid .cardbtn.on .pcw.calm')];
  const pool = on.length ? on : [...document.querySelectorAll('.cardgrid .pcw.calm')];
  if (!pool.length) return;
  const i = pool.findIndex(el => el.dataset.pid === ui.spot);
  spotlight(pool[(i + 1) % pool.length].dataset.pid);
}
spotlight(null);

function teamBox(t, ids, d) {
  const slot = (id, i) => {
    const cls = id ? (d?.anim.includes(i) ? 'slot pop' : 'slot') : (d && i === d.picks.length ? 'slot empty next' : 'slot empty');
    const delay = d?.anim.includes(i) ? ` style="--i:${d.anim.indexOf(i)}"` : '';
    const role = d?.roles ? roleIcon(slotRole(i)) : '';           // forced roles: show who attacks / defends
    return `<div class="${cls}${role ? ' rslot' : ''}"${delay}>${role}${id ? cardHTML(id, 'slot') : (d && i === d.picks.length ? '▶ next…' : '—')}</div>`;
  };
  return `<div class="team" style="--tc:${TEAM_COLORS[t]}"><div class="tn">Team ${t + 1}</div>${slot(ids[0], t * 2)}${slot(ids[1], t * 2 + 1)}</div>`;
}

function bracketHTML(d) {
  const teams = [0, 1, 2, 3].map(t => [d.picks[t * 2], d.picks[t * 2 + 1]]);
  const html = `<div class="games">
    <div class="game"><div class="gl">Game 1</div><div class="vsrow">${teamBox(0, teams[0], d)}<span class="vs">VS</span>${teamBox(1, teams[1], d)}</div></div>
    <div class="game"><div class="gl">Game 2</div><div class="vsrow">${teamBox(2, teams[2], d)}<span class="vs">VS</span>${teamBox(3, teams[3], d)}</div></div>
  </div>
  ${d.sitOut.length ? `<div class="sitout">🪑 Sits out: ${d.sitOut.map(id => esc(name(id))).join(', ')}</div>` : ''}`;
  d.anim = [];
  return html;
}

function viewDraw() {
  const d = ui.draw, done = isDone(d);
  return `<div class="lay-draw">
  <div class="wheel-area ${d.mode === 'instant' || done ? 'hide' : ''}" id="wheelArea">
    <div class="wheel-box">
      <canvas id="wheel" data-act="spin"></canvas>
      <div class="pointer" id="pointer"></div>
      <button class="hub" id="hub" data-act="spin">SPIN</button>
      <div class="reveal" id="reveal"></div>
    </div>
  </div>
  <div class="l-main"><div id="bracket">${bracketHTML(d)}</div>
  <div class="actions">
    <button class="ghost" data-act="cancelDraw" aria-label="Cancel the draw">✕</button>
    <button class="ghost" data-act="redo">↻ Re-draw</button>
    <span class="draw-acts" id="drawActs">${drawActsHTML(d)}</span>
  </div></div></div>`;
}
/** While spinning: auto-spin and skip; once all 8 are drawn: lock in. */
const drawActsHTML = d => isDone(d)
  ? `<button class="primary grow" data-act="lock" id="lockBtn">✓ Lock in teams</button>`
  : `<button class="ghost" data-act="autoNow" id="autoBtn" title="Auto-spin until the teams are full">${ui.auto ? '⏸ Pause' : '▶ Auto'}</button>
     <button class="ghost" data-act="skip">⏩ Skip</button>`;

function updateDrawUI() {
  const d = ui.draw;
  if (ui.tab !== 'play' || ui.stage !== 'draw' || !d || !$('#bracket')) return;
  $('#bracket').innerHTML = bracketHTML(d);
  $('#drawActs').innerHTML = drawActsHTML(d);
  const hub = $('#hub');
  hub.disabled = d.spinning; hub.textContent = d.spinning ? '…' : 'SPIN';
  $('#wheelArea').classList.toggle('hide', d.mode === 'instant' || isDone(d));
}

function initResult(r) {
  if (r.status === 'done') {
    const w = r.matches.map(m => m.winner);
    return { id: r.id, semi1: w[0], semi2: w[1], final: w[2], third: w[3],
      void: Object.fromEntries(RESULT_KEYS.map((k, i) => [k, !!r.matches[i].void])) };
  }
  return { id: r.id, semi1: null, semi2: null, final: null, third: null, void: {} };
}

function previewPlaces(s) {
  const l1 = 1 - s.semi1, l2 = 5 - s.semi2, p = [];
  p[s.final] = 1; p[s.final === s.semi1 ? s.semi2 : s.semi1] = 2;
  p[s.third] = 3; p[s.third === l1 ? l2 : l1] = 4;
  return p;
}

function viewResult(r) {
  if (!ui.result || ui.result.id !== r.id) ui.result = initResult(r);
  const s = ui.result, live = r.status === 'pending', S = live ? computeStats() : null;
  const btn = (k, t) => `<button class="tbtn ${s[k] === t ? 'win' : s[k] != null ? 'lose' : ''}" data-act="pick" data-k="${k}" data-t="${t}">
      <span class="dot" style="background:${TEAM_COLORS[t]}"></span><span class="tcards">${roleCardHTML(r.teams[t][0], r.roles && 'att')}${roleCardHTML(r.teams[t][1], r.roles && 'def')}</span></button>`;
  // only an admin can mark a game as "doesn't count"; everyone else just sees the mark
  const voidRow = k => isAdmin() ? `<button class="voidbtn${s.void[k] ? ' on' : ''}" data-act="voidGame" data-k="${k}" aria-pressed="${!!s.void[k]}">🚫 ${s.void[k]
      ? "Doesn't count · tap to undo" : "Not played? Mark as doesn't count"}</button>
      ${s.void[k] ? `<div class="voidnote">No Elo, no win or loss for this game. Still tap the team that goes through.</div>` : ''}`
    : s.void[k] ? `<div class="voidnote">🚫 Doesn't count — no Elo, no win or loss for this game.</div>` : '';
  const game = (title, k, a, b) => `<div class="match${s.void[k] ? ' void' : ''}"><div class="mt">${title}</div><div class="vsrow">${btn(k, a)}<span class="vs">VS</span>${btn(k, b)}</div>
    ${live && !s.void[k] ? gameOddsHTML(r, s, S, k, a, b) : ''}${voidRow(k)}</div>`;
  let h = `<div class="lay2 lay-result"><div class="l-main"><section class="card">
    <div class="row between"><h2>${r.status === 'pending' ? 'Round in progress' : 'Edit result'}</h2><span class="muted sm">${fmtDate(r.date)}</span></div>
    <p class="muted sm" style="margin:0">Tap the winning team of each game.</p>
    ${r.roles ? `<p class="roles-note">⚔️🛡️ Forced roles — ⚔️ attacks, 🛡️ defends. Also counts for the Attack / Defense Elo.</p>` : ''}
    ${game('Game 1', 'semi1', 0, 1)}${game('Game 2', 'semi2', 2, 3)}`;
  if (s.semi1 != null && s.semi2 != null) {
    h += game('🏆 Winners vs winners', 'final', s.semi1, s.semi2) + game('🥉 Losers vs losers', 'third', 1 - s.semi1, 5 - s.semi2);
  }
  if (r.sitOut?.length) h += `<div class="sitout">🪑 Sat out: ${r.sitOut.map(id => esc(name(id))).join(', ')}</div>`;
  const complete = [s.semi1, s.semi2, s.final, s.third].every(v => v != null);
  if (complete) {
    const p = previewPlaces(s), order = [0, 1, 2, 3].sort((a, b) => p[a] - p[b]);
    const noPlace = t => s.void[t === s.semi1 || t === s.semi2 ? 'final' : 'third'];
    h += `<h3>Final standings</h3><div class="stand">${order.map(t => `<div><span class="m">${noPlace(t) ? '🚫' : MEDAL[p[t] - 1]}</span><b>${esc(duoName(r.teams[t]))}</b></div>`).join('')}</div>`;
    if (order.some(noPlace)) h += `<p class="muted sm" style="margin:8px 0 0">🚫 No place this round — their deciding game doesn't count, so the round is left out of their stats.</p>`;
    if (!isAdmin()) h += `<p class="lock-note">🔒 Double-check before saving — after that only an admin can change it.</p>`;
  }
  h += `</section><div class="actions">
    ${r.status === 'pending' ? `<button class="ghost danger" data-act="discard">Discard</button>` : `<button class="ghost" data-act="cancelEdit">Cancel</button>`}
    <button class="primary grow" data-act="saveResult" ${complete ? '' : 'disabled'}>💾 Save result</button></div>`;
  h += '</div>';
  if (live) h += `<div class="l-side">${liveStatsHTML(r, s, S)}</div>`;
  h += '</div>';
  return h;
}

// ------------------------------------------------------------ stats
// Elo: every game is rated. A team's rating is the average of its two players. Before the game the winners had
// E = 1 / (1 + 10^((loser rating − winner rating) / 400)) chance to win; each winner gains K × (1 − E) and each
// loser drops the same. So a favourite that wins gets little and an underdog that wins gets a lot.
// K is 40 for a player's first 10 games (find their level fast), then 24. Sitting out changes nothing.
const ELO = { start: 1500, scale: 400, kNew: 40, k: 24, newGames: 10 };
const eloExpect = (r, opp) => 1 / (1 + 10 ** ((opp - r) / ELO.scale));
const teamElo = (P, team) => team.reduce((s, id) => s + (P.get(id)?.elo ?? ELO.start), 0) / team.length;
// Role Elo (on the side; the main Elo above still counts every game and is what the win odds use): only games of
// rounds played with forced roles count. Every player has an Attack and a Defense rating, both starting at 1500. A
// team's strength is the average of its attacker's Attack and its defender's Defense rating; then the same formula
// as above moves each winner's / loser's rating for the role they played. K is 40 for the first 10 games in a role.
const newRoleElo = () => ({ elo: ELO.start, hist: [ELO.start], last: 0, w: 0, l: 0 });
const roleGames = x => x.w + x.l;

let statsCache = { db: null, S: null };
function computeStats() {
  if (statsCache.db === db) return statsCache.S;           // recomputed only when new data arrives
  const rounds = db.rounds.filter(r => r.status === 'done').sort((a, b) => a.date.localeCompare(b.date));
  const P = new Map(), D = new Map(), VS = new Map(), DV = new Map(), RI = new Map();
  const trail = (h, v) => { let n = 0; for (let i = h.length - 1; i >= 0 && h[i] === v; i--) n++; return n; };
  const pl = id => {
    if (!P.has(id)) P.set(id, { id, rounds: 0, sum: 0, pl: [0, 0, 0, 0], w: 0, l: 0, sat: 0, hist: [], partners: new Map(), opp: new Map(),
      elo: ELO.start, eloHist: [ELO.start], eloLast: 0, att: newRoleElo(), def: newRoleElo() });
    return P.get(id);
  };
  const duo = ids => {
    const key = [...ids].sort().join('|');
    if (!D.has(key)) D.set(key, { key, ids: [...ids].sort((a, b) => name(a).localeCompare(name(b))), n: 0, sum: 0, pl: [0, 0, 0, 0], w: 0, l: 0 });
    return D.get(key);
  };
  const partner = (p, mate) => { if (!p.partners.has(mate)) p.partners.set(mate, { n: 0, sum: 0, w: 0, l: 0 }); return p.partners.get(mate); };
  let matches = 0;
  for (const r of rounds) {
    // per-round record for the history: Elo before/after, every game, how often each duo has teamed up, streaks
    // placed[i]: does team i's place count (false when its deciding game was marked "doesn't count")
    const info = { before: {}, after: {}, games: [], duoN: [], winStreak: {}, spoonStreak: {}, placed: r.teams.map((_, i) => teamPlaced(r, i)) };
    RI.set(r.id, info);
    r.teams.flat().forEach(id => { info.before[id] = pl(id).elo; });
    // forced roles: who played which role, and their role Elo before / after the round
    const ri = info.roles = r.roles ? { role: {}, before: {}, after: {} } : null;
    if (ri) r.teams.forEach(t => t.forEach((id, j) => { const k = slotRole(j); ri.role[id] = k; ri.before[id] = pl(id)[k].elo; }));
    r.teams.forEach((t, i) => {
      if (!info.placed[i]) { info.duoN[i] = 0; return; }
      const place = r.places[i], d = duo(t);
      d.n++; d.sum += place; d.pl[place - 1]++; info.duoN[i] = d.n;
      t.forEach((id, j) => {
        const p = pl(id), pm = partner(p, t[1 - j]);
        p.rounds++; p.sum += place; p.pl[place - 1]++; p.hist.push(place);
        if (place === 1) info.winStreak[id] = trail(p.hist, 1);
        if (place === 4) info.spoonStreak[id] = trail(p.hist, 4);
        pm.n++; pm.sum += place;
      });
    });
    (r.sitOut || []).forEach(id => pl(id).sat++);
    for (const m of r.matches) {
      if (m.void) continue;
      matches++;
      const W = r.teams[m.winner], L = r.teams[m.winner === m.a ? m.b : m.a];
      W.forEach(pl); L.forEach(pl);
      const rw = teamElo(P, W), rl = teamElo(P, L), gain = 1 - eloExpect(rw, rl);
      const rate = (team, sign) => team.forEach(id => {
        const p = P.get(id), k = p.w + p.l < ELO.newGames ? ELO.kNew : ELO.k;
        p.eloLast = sign * k * gain; p.elo += p.eloLast; p.eloHist.push(p.elo);
      });
      rate(W, 1); rate(L, -1);
      if (ri) {
        const roleTeam = team => (P.get(team[0]).att.elo + P.get(team[1]).def.elo) / 2;
        const rgain = 1 - eloExpect(roleTeam(W), roleTeam(L));      // both teams rated before anyone moves
        const rateRole = (team, sign) => team.forEach((id, j) => {
          const x = P.get(id)[slotRole(j)], k = roleGames(x) < ELO.newGames ? ELO.kNew : ELO.k;
          x.last = sign * k * rgain; x.elo += x.last; x.hist.push(x.elo);
          if (sign > 0) x.w++; else x.l++;
        });
        rateRole(W, 1); rateRole(L, -1);
      }
      const vk =[duo(W).key, duo(L).key].sort().join('#'), v = DV.get(vk) || { n: 0, w: {} };
      v.n++; v.w[duo(W).key] = (v.w[duo(W).key] || 0) + 1; DV.set(vk, v);
      info.games.push({ stage: m.stage, w: m.winner, l: m.winner === m.a ? m.b : m.a, rw, rl, e: 1 - gain, meet: v.n,
        d: Object.fromEntries([...W, ...L].map(id => [id, P.get(id).eloLast])) });
      duo(W).w++; duo(L).l++;
      W.forEach((id, j) => {
        const p = pl(id); p.w++; partner(p, W[1 - j]).w++;
        L.forEach(o => {
          const rec = p.opp.get(o) || { w: 0, l: 0 }; rec.w++; p.opp.set(o, rec);
          const k = [id, o].sort().join('|');
          const v = VS.get(k) || { a: [id, o].sort()[0], b: [id, o].sort()[1], n: 0, aw: 0, bw: 0 };
          v.n++; v.a === id ? v.aw++ : v.bw++; VS.set(k, v);
        });
      });
      L.forEach((id, j) => {
        const p = pl(id); p.l++; partner(p, L[1 - j]).l++;
        W.forEach(o => { const rec = p.opp.get(o) || { w: 0, l: 0 }; rec.l++; p.opp.set(o, rec); });
      });
    }
    r.teams.flat().forEach(id => { info.after[id] = P.get(id).elo; });
    if (ri) for (const id in ri.role) ri.after[id] = P.get(id)[ri.role[id]].elo;
  }
  for (const p of P.values()) {
    let cur = 0, best = 0;
    for (const x of p.hist) { cur = x === 1 ? cur + 1 : 0; best = Math.max(best, cur); }
    p.streak = best; p.curStreak = cur;
  }
  statsCache = { db, S: { rounds, matches, P, D, VS, DV, RI } };
  return statsCache.S;
}

function best(arr, score, filter = () => true) {
  let v = -Infinity, list = [];
  for (const x of arr) {
    if (!filter(x)) continue;
    const s = score(x);
    if (s > v + 1e-9) { v = s; list = [x]; } else if (Math.abs(s - v) < 1e-9) list.push(x);
  }
  return { v, list };
}
const nameList = (list, f = x => name(x.id)) => list.slice(0, 3).map(f).map(esc).join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '');

// Stats → Facts lives in facts.js

function viewStats() {
  const S = computeStats();
  const seg = [['players', '👤', 'Players'], ['titles', '🏆', 'Titles'], ['duos', '👥', 'Teams'], ['facts', '✨', 'Facts'], ['today', '📅', 'Today'], ['compare', '⚖️', 'Compare']]
    .map(([k, ic, l]) => `<button class="${ui.statsView === k ? 'on' : ''}" data-act="statsView" data-v="${k}"><span class="si">${ic}</span>${l}</button>`).join('');
  let body;
  if (!S.rounds.length) body = `<div class="empty-state"><div class="big-ic">📊</div>Play and save a round to see stats.</div>`;
  else if (ui.statsView === 'titles') body = titlesViewHTML();
  else if (ui.statsView === 'facts') body = factsViewHTML(S);
  else if (ui.statsView === 'today') body = todayViewHTML(S);
  else if (ui.statsView === 'compare') body = compareViewHTML(S);
  else if (ui.statsView === 'players') body = playersTable(S);
  else body = duosTable(S);
  return `<div class="seg statseg">${seg}</div><div class="sv sv-${ui.statsView}">${body}</div>`;
}

const distHTML = a => a.map((c, i) => c ? `${MEDAL[i]}${c}` : '').filter(Boolean).join(' ');

const RANKINGS = {
  elo: { label: '📈 Elo', sort: (a, b) => b.elo - a.elo || b.rounds - a.rounds,
    note: `Everyone starts at ${ELO.start}. Every game moves points from the losers to the winners: beating a stronger team pays a lot,
      beating a weaker one very little. New players move faster for their first ${ELO.newGames} games.` },
  win: { label: '🎯 Win%', sort: (a, b) => b.w / (b.w + b.l) - a.w / (a.w + a.l) || (b.w + b.l) - (a.w + a.l),
    note: 'Games won out of all games played (2 per round).' },
  avg: { label: '🥇 Avg place', sort: (a, b) => a.sum / a.rounds - b.sum / b.rounds || b.rounds - a.rounds,
    note: 'Average finishing place in a round (1 is best).' },
};
// Side rankings by role Elo: only games from rounds played with ⚔️🛡️ Forced roles count.
for (const k of ['att', 'def']) RANKINGS[k] = { label: `${ROLES[k].icon} ${ROLES[k].name}`, role: k,
  sort: (a, b) => b[k].elo - a[k].elo || roleGames(b[k]) - roleGames(a[k]),
  note: `${ROLES[k].name} Elo — only games from rounds played with ⚔️🛡️ Forced roles count. A team's strength is its attacker's
    Attack and its defender's Defense rating; winners take points from the losers like in the main Elo, which still counts
    every game and is what the win odds use.` };
const eloText = p => Math.round(p.elo);
const deltaTag = v => v ? `<small class="ed ${v > 0 ? 'up' : 'dn'}">${v > 0 ? '▲' : '▼'}${Math.round(Math.abs(v))}</small>` : '';
const eloDelta = p => deltaTag(p.eloLast);
const newTag = p => p.w + p.l < ELO.newGames ? `<span class="newtag">new ${p.w + p.l}/${ELO.newGames}</span>` : '';
const roleNewTag = x => roleGames(x) < ELO.newGames ? `<span class="newtag">new ${roleGames(x)}/${ELO.newGames}</span>` : '';
const histForm = h => h.at(-1) - h[Math.max(0, h.length - 11)];     // Elo change over the last 10 games
// last-10-games Elo change and the current run of wins / losses, read off the Elo history
const eloForm = p => histForm(p.eloHist);
function gameStreak(p) {
  const h = p.eloHist; let n = 0, s = 0;
  for (let i = h.length - 1; i > 0; i--) { const d = Math.sign(h[i] - h[i - 1]); if (!s) s = d; if (d !== s) break; n++; }
  return n ? `<span class="${s > 0 ? 'up' : 'dn'}">${s > 0 ? 'W' : 'L'}${n}</span>` : '–';
}
const rankValue = (p, by) => RANKINGS[by].role ? Math.round(p[by].elo)
  : by === 'elo' ? eloText(p) : by === 'win' ? pct(p.w, p.l) : avg(p.sum, p.rounds);

function playersTable(S) {
  const by = RANKINGS[ui.rankBy] ? ui.rankBy : 'elo', role = RANKINGS[by].role;
  const rows = [...S.P.values()].filter(p => role ? roleGames(p[role]) : p.rounds).sort(RANKINGS[by].sort);
  const switcher = Object.entries(RANKINGS).map(([k, r]) => `<button class="${by === k ? 'on' : ''}" data-act="rankBy" data-v="${k}">${r.label}</button>`).join('');
  const podium = rows.length >= 3 ? `<div class="podium">${[1, 0, 2].map(i => `<div class="pod pod${i + 1}">
      <button class="pod-card" data-act="detail" data-id="${rows[i].id}">${cardHTML(rows[i].id, 'chip')}</button>
      <div class="pod-m"><span>${MEDAL[i]}</span><b>${rankValue(rows[i], by)}</b></div><div class="pod-step"></div></div>`).join('')}</div>` : '';
  if (role) return `<div class="seg rankseg">${switcher}</div>${podium}${roleTableHTML(rows, role)}`;
  const th = (k, l) => `<th class="${by === k ? 'on' : ''}">${l}</th>`;
  return `<div class="seg rankseg">${switcher}</div>
  ${podium}
  <section class="card"><table class="ranking">
    <tr><th></th><th class="l">Player</th>${th('elo', 'Elo')}${th('win', 'Win%')}${th('avg', 'Avg')}<th>Rnds</th>
      <th class="w">Games W–L</th><th class="w">🏆</th><th class="w">Last 10</th><th class="w">Streak</th><th class="w">Peak</th></tr>
    ${rows.map((p, i) => `<tr class="tap" data-act="detail" data-id="${p.id}"><td class="rank">${i + 1}</td>
      <td class="nm l">${esc(name(p.id))}${newTag(p)}</td>
      <td class="${by === 'elo' ? 'on' : ''}">${eloText(p)}${eloDelta(p)}</td><td class="${by === 'win' ? 'on' : ''}">${pct(p.w, p.l)}</td>
      <td class="${by === 'avg' ? 'on' : ''}">${avg(p.sum, p.rounds)}</td><td>${p.rounds}</td>
      <td class="w">${p.w}–${p.l}</td><td class="w">${p.pl[0]}</td>
      <td class="w ${eloForm(p) >= 0 ? 'up' : 'dn'}">${signed(eloForm(p))}</td><td class="w">${gameStreak(p)}</td>
      <td class="w">${Math.round(Math.max(...p.eloHist))}</td></tr>`).join('')}
  </table><p class="muted sm" style="margin:10px 0 0">${RANKINGS[by].note} Tap a player for details.</p></section>`;
}

/** Stats → Players ranked by Attack or Defense Elo (players who have played that role). */
function roleTableHTML(rows, role) {
  const R = ROLES[role], other = role === 'att' ? 'def' : 'att';
  if (!rows.length) return `<section class="card"><p class="muted" style="margin:0">No ${R.name.toLowerCase()} games yet — turn on
    <b>⚔️🛡️ Forced roles</b> on the Play screen before spinning.</p></section>`;
  return `<section class="card"><table class="ranking">
    <tr><th></th><th class="l">Player</th><th class="on">${R.icon} Elo</th><th>W–L</th><th>Win%</th><th>Main Elo</th>
      <th class="w">${ROLES[other].icon} ${ROLES[other].name}</th><th class="w">Last 10</th><th class="w">Peak</th></tr>
    ${rows.map((p, i) => { const x = p[role], o = p[other];
      return `<tr class="tap" data-act="detail" data-id="${p.id}"><td class="rank">${i + 1}</td>
      <td class="nm l">${esc(name(p.id))}${roleNewTag(x)}</td>
      <td class="on">${Math.round(x.elo)}${deltaTag(x.last)}</td><td>${x.w}–${x.l}</td><td>${pct(x.w, x.l)}</td>
      <td class="muted">${eloText(p)}</td>
      <td class="w">${roleGames(o) ? Math.round(o.elo) : '–'}</td>
      <td class="w ${histForm(x.hist) >= 0 ? 'up' : 'dn'}">${signed(histForm(x.hist))}</td><td class="w">${Math.round(Math.max(...x.hist))}</td></tr>`; }).join('')}
  </table><p class="muted sm" style="margin:10px 0 0">${RANKINGS[role].note} Tap a player for details.</p></section>`;
}

/** Line chart of a player's Elo after every game, with the 1500 start as a dashed line. */
function eloChartHTML(h) {
  const W = 320, H = 120, L = 34, R = 10, T = 12, B = 18;
  const max = Math.max(...h), min = Math.min(...h), hi = Math.max(max, ELO.start) + 8, lo = Math.min(min, ELO.start) - 8;
  const x = i => L + (W - L - R) * (h.length > 1 ? i / (h.length - 1) : 0);
  const y = v => T + (H - T - B) * (hi - v) / (hi - lo);
  const pts = h.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const label = (v, cls = '') => `<text x="${L - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end" class="${cls}">${Math.round(v)}</text>`;
  const n = h.length - 1, last = h[n];
  return `<svg class="elo-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Elo after each game">
    <defs><linearGradient id="eloFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s1"/><stop offset="1" class="s2"/></linearGradient></defs>
    <line x1="${L}" x2="${W - R}" y1="${y(ELO.start).toFixed(1)}" y2="${y(ELO.start).toFixed(1)}" class="base"/>
    ${label(ELO.start)}${max - ELO.start > 12 ? label(max, 'hi') : ''}${ELO.start - min > 12 ? label(min, 'lo') : ''}
    <polygon points="${x(0).toFixed(1)},${H - B} ${pts} ${x(n).toFixed(1)},${H - B}" fill="url(#eloFill)"/>
    <polyline points="${pts}" class="ln"/>
    <circle cx="${x(n).toFixed(1)}" cy="${y(last).toFixed(1)}" r="4" class="dot ${last >= ELO.start ? 'up' : 'dn'}"/>
    <text x="${L}" y="${H - 4}" class="ax">start</text><text x="${W - R}" y="${H - 4}" text-anchor="end" class="ax">now · ${n} game${n === 1 ? '' : 's'}</text>
  </svg>`;
}

function duosTable(S) {
  const sorters = {
    avg: (a, b) => a.sum / a.n - b.sum / b.n || b.n - a.n,
    n: (a, b) => b.n - a.n || a.sum / a.n - b.sum / b.n,
    win: (a, b) => b.w / (b.w + b.l) - a.w / (a.w + a.l) || b.n - a.n,
  };
  const rows = [...S.D.values()].filter(d => d.n >= ui.duoMin).sort(sorters[ui.duoSort]);
  const sortBtn = (k, l) => `<button class="ghost sm ${ui.duoSort === k ? 'primary' : ''}" data-act="duoSort" data-v="${k}">${l}</button>`;
  const minBtn = m => `<button class="ghost sm ${ui.duoMin === m ? 'primary' : ''}" data-act="duoMin" data-v="${m}">${m}+</button>`;
  return `<div class="row gap wrap" style="margin-bottom:10px">${sortBtn('avg', 'Best avg')}${sortBtn('win', 'Win%')}${sortBtn('n', 'Most paired')}</div>
  <div class="row gap wrap" style="margin-bottom:10px"><span class="muted sm">Together at least:</span>${[1, 2, 3, 5].map(minBtn).join('')}</div>
  <section class="card">${rows.length ? `<table>
    <tr><th class="l">Team</th><th>×</th><th>Avg</th><th>Win%</th></tr>
    ${rows.map(d => `<tr><td class="nm l">${esc(duoName(d.ids))}<div class="dist">${distHTML(d.pl)}</div></td>
      <td>${d.n}</td><td>${avg(d.sum, d.n)}</td><td>${pct(d.w, d.l)}</td></tr>`).join('')}
  </table>` : `<p class="muted">No pair has played ${ui.duoMin}+ rounds together yet.</p>`}</section>`;
}

/** Attack / Defense Elo on the player sheet (forced-roles games only). */
function playerRolesHTML(S, p) {
  const box = k => {
    const x = p[k], n = roleGames(x), R = ROLES[k];
    if (!n) return `<div class="rolebox none"><span class="rb-h">${R.icon} ${R.name}</span><b>–</b><small>not played yet</small></div>`;
    const ranked = [...S.P.values()].filter(q => roleGames(q[k])).sort(RANKINGS[k].sort);
    return `<div class="rolebox"><span class="rb-h">${R.icon} ${R.name}</span>
      <span class="rb-elo"><b>${Math.round(x.elo)}</b>${deltaTag(x.last)}</span>
      <small>#${ranked.indexOf(p) + 1} of ${ranked.length} · ${x.w}W–${x.l}L · peak ${Math.round(Math.max(...x.hist))}</small>${roleNewTag(x)}</div>`;
  };
  return `<h3>Roles <span class="h-note">forced-roles games only · the main Elo above is what counts</span></h3>
    <div class="roles2">${box('att')}${box('def')}</div>`;
}

function renderModal() {
  const m = $('#modal');
  if (!ui.detail) { m.className = ''; m.innerHTML = ''; return; }
  const S = computeStats(), id = ui.detail, p = S.P.get(id);
  if (!p) { ui.detail = null; return renderModal(); }
  const N = playerNumbers(S, id);
  // re-rendering the sheet (e.g. opening a round in its history) keeps the scroll position for the same player
  const old = m.querySelector('.sheet'), keep = old && old.dataset.id === id ? old.scrollTop : 0;
  const maxPl = Math.max(1, ...p.pl);
  const partners = [...p.partners.entries()].sort((a, b) => b[1].n - a[1].n || a[1].sum / a[1].n - b[1].sum / b[1].n);
  const opps = [...p.opp.entries()].sort((a, b) => (b[1].w + b[1].l) - (a[1].w + a[1].l));
  m.className = 'open';
  m.innerHTML = `<div class="sheet" data-stop data-id="${id}">
    <div class="row gap"><div class="grow">${cardHTML(id, 'big')}</div><button class="ghost sm" data-act="closeModal" style="align-self:flex-start">✕</button></div>
    ${id !== db.me && S.P.get(db.me)?.rounds ? `<button class="ghost sm sheet-cmp" data-act="cmpWith" data-id="${id}">⚖️ Compare with me</button>` : ''}
    <div class="kpis">
      <div class="kpi"><b>${p.rounds}</b><span>rounds</span></div>
      <div class="kpi"><b>${p.pl[0]}</b><span>round wins 🥇</span></div>
      <div class="kpi"><b>${avg(p.sum, p.rounds)}</b><span>avg place</span></div>
      <div class="kpi"><b>${pct(p.w, p.l)}</b><span>${p.w}W – ${p.l}L</span></div>
      <div class="kpi"><b>${p.streak}</b><span>best streak 🔥</span></div>
      <div class="kpi"><b>${p.sat}</b><span>sat out 🪑</span></div>
    </div>
    <h3>Elo rating</h3>
    <div class="elo-box">
      <div class="elo-now"><b>${eloText(p)}</b>${eloDelta(p)}${newTag(p)}
        <span class="muted sm">#${[...S.P.values()].filter(x => x.rounds).sort(RANKINGS.elo.sort).indexOf(p) + 1} of ${[...S.P.values()].filter(x => x.rounds).length}
          · peak ${Math.round(Math.max(...p.eloHist))}</span></div>
      ${eloChartHTML(p.eloHist)}
    </div>
    ${eloDaysHTML(N)}
    ${highlightsHTML(p, N)}
    ${playerRolesHTML(S, p)}
    ${playerTitlesHTML(id)}
    <h3>Places</h3>
    <div class="bars">${p.pl.map((c, i) => `<div class="bar"><span>${MEDAL[i]}</span><i style="width:${100 * c / maxPl}%"></i><span>${c}</span></div>`).join('')}</div>
    <h3>Form (latest first)</h3>
    <div class="form">${p.hist.slice(-10).reverse().map(x => MEDAL[x - 1]).join('')}</div>
    ${clutchHTML(N)}
    <h3>Teammates</h3>
    <table><tr><th class="l">With</th><th>×</th><th>Avg</th><th>Win%</th></tr>
      ${partners.map(([pid, s]) => `<tr><td class="nm l">${esc(name(pid))}</td><td>${s.n}</td><td>${avg(s.sum, s.n)}</td><td>${pct(s.w, s.l)}</td></tr>`).join('')}</table>
    <h3>Head to head</h3>
    <table><tr><th class="l">Against</th><th>W–L</th><th>Win%</th></tr>
      ${opps.map(([pid, s]) => `<tr><td class="nm l">${esc(name(pid))}</td><td>${s.w}–${s.l}</td><td>${pct(s.w, s.l)}</td></tr>`).join('')}</table>
    ${playerHistoryHTML(S, id)}
  </div>`;
  if (keep) m.querySelector('.sheet').scrollTop = keep;
}

// ------------------------------------------------------------ history & players
function viewHistory() { return ui.past && isAdmin() ? viewPast() : historyViewHTML(); }

function viewPlayers() {
  const counts = {};
  db.rounds.forEach(r => [...r.teams.flat(), ...(r.sitOut || [])].forEach(id => counts[id] = (counts[id] || 0) + 1));
  const list = [...db.players].sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
  return `${premiumRequestsHTML()}<section class="card row gap admin-past">
    <div class="grow"><b>✍️ Missing a game?</b><br><span class="muted sm">Played but never saved (e.g. the app went down)?
      Add it with the time it was really played — stats and Elo are worked out as if it had been saved then.</span></div>
    <button class="ghost" data-act="pastStart">Add past game</button>
  </section><div class="admin">
  <section class="card admin-add">
    <h2>Add player</h2>
    <form class="stack" data-form="addPlayer">
      <input type="text" name="name" placeholder="Name" autocomplete="off" maxlength="30">
      <div class="row gap"><input type="text" name="password" placeholder="Password (optional)" value="${genPassword()}" autocomplete="off">
        <button type="button" class="ghost" data-act="genPw" title="New random password">🎲</button></div>
      <button class="primary" type="submit">Add player</button>
    </form>
  </section>
  <section class="card plist">
    <h2>Players <span class="muted sm">${db.players.filter(p => p.active).length} active · ${db.players.filter(p => p.hasLogin).length} with login</span></h2>
    ${list.map(p => playerRow(p, counts[p.id] || 0)).join('') || '<p class="muted">No players yet.</p>'}
    <p class="muted sm" style="margin:10px 0 0">Tap a name to set their password and more. The switch hides someone from the picker (stats are kept).</p>
  </section></div>`;
}

function playerRow(p, rounds) {
  const open = ui.adminOpen === p.id, pw = ui.lastPw?.id === p.id ? ui.lastPw.pw : null, self = p.id === db.me;
  return `<div class="pl-wrap">
    <div class="pl ${p.active ? '' : 'off'}">
      <button class="pn grow plainbtn" data-act="adminOpen" data-id="${p.id}">
        <b>${esc(p.name)}</b> ${p.admin ? '<span class="badge">ADMIN</span>' : ''}
        <span class="muted sm">${p.hasLogin ? (p.pwTemp ? '🔑 temp password' : '🔑') : 'no login'} · ${rounds} rounds</span></button>
      ${tog('active', p.active).replace('data-act="active"', `data-act="active" data-id="${p.id}"`)}
    </div>
    ${pw ? `<div class="pwshow">Password for <b>${esc(p.name)}</b>: <span class="url">${esc(pw)}</span><br>
      <span class="muted sm">Give it to them — they'll be asked to pick their own when they first log in.</span></div>` : ''}
    ${open ? `<div class="pl-tools">
      <form class="row gap" data-form="setPw" data-id="${p.id}">
        <input type="text" name="password" value="${genPassword()}" autocomplete="off">
        <button type="button" class="ghost" data-act="genPw" title="New random password">🎲</button>
        <button class="primary" type="submit">${p.hasLogin ? 'Reset' : 'Set'}</button>
      </form>
      <div class="row gap wrap">
        <button class="ghost sm" data-act="rename" data-id="${p.id}">✏️ Rename</button>
        ${self ? '' : `<button class="ghost sm" data-act="toggleAdmin" data-id="${p.id}">${p.admin ? 'Remove admin' : '🛠️ Make admin'}</button>`}
        ${p.hasLogin && !self ? `<button class="ghost sm danger" data-act="revoke" data-id="${p.id}">Remove login</button>` : ''}
        ${!rounds && !self ? `<button class="ghost sm danger" data-act="delPlayer" data-id="${p.id}">🗑 Delete</button>` : ''}
      </div>${premiumToolsHTML(p)}</div>` : ''}
  </div>`;
}

function viewLogin() {
  return `
  <section class="card login">
    <div class="login-hero">⚽</div>
    <h2>Log in</h2>
    <form data-form="login" class="stack">
      <input type="text" name="name" placeholder="Your name" autocomplete="username" autocapitalize="words">
      <input type="password" name="password" placeholder="Password" autocomplete="current-password">
      <button class="primary big" type="submit">Log in</button>
    </form>
    <p class="muted sm" style="margin:10px 0 0">No password yet? Ask the admin.</p>
  </section>
  ${ui.setup ? `<section class="card"><details><summary><b>🛠️ First-time setup (admin)</b></summary>
    <p class="muted sm">Enter your player name, the 6-digit code shown in the server window, and choose a password. You become the admin.</p>
    <form data-form="setup" class="stack">
      <input type="text" name="name" placeholder="Your name" autocomplete="username" autocapitalize="words">
      <input type="text" name="code" placeholder="Setup code" inputmode="numeric" autocomplete="one-time-code">
      <input type="password" name="password" placeholder="Choose a password (min 4)" autocomplete="new-password">
      <button class="primary" type="submit">Become admin</button>
    </form></details></section>` : ''}`;
}

// ------------------------------------------------------------ actions
const A = {
  async tab(el) {
    ui.tab = el.dataset.tab; ui.detail = null; render(); window.scrollTo(0, 0);
    try { await api('/api/state'); safeRender(); } catch {}
  },
  sel(el) {
    const id = el.dataset.id, on = !ui.selected.has(id);
    on ? ui.selected.add(id) : ui.selected.delete(id); store.set('sel', [...ui.selected]);
    if (on) ui.spot = id;                                     // the card you just picked shows off (see spotlight)
    render(); if (on) spotlight(id);
  },
  selNone() { ui.selected.clear(); store.set('sel', []); render(); },
  selLast() {
    const last = [...db.rounds].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!last) return toast('No previous round');
    ui.selected = new Set([...last.teams.flat(), ...(last.sitOut || [])]); store.set('sel', [...ui.selected]); render();
  },
  mode(el) { ui.mode = el.dataset.mode; store.set('mode', ui.mode); render(); },
  auto() { ui.auto = !ui.auto; store.set('auto', ui.auto); render(); },
  sound() { ui.sound = !ui.sound; store.set('sound', ui.sound); render(); },
  roles() { ui.roles = !ui.roles; store.set('roles', ui.roles); render(); },
  start() {
    const ids = [...ui.selected].filter(playerById);
    if (ids.length < SLOTS) return;
    if (pendingRound()) return toast('A round is already in progress', true), render();
    ensureAudio();
    ui.draw = newDraw(ids); ui.stage = 'draw'; render();
    if (ui.draw.mode === 'instant') ding();
    else if (ui.auto) setTimeout(spin, 500);
  },
  spin() { spin(); },
  autoNow() {
    ui.auto = !ui.auto; store.set('auto', ui.auto); updateDrawUI();
    if (ui.auto) spin();
  },
  skip() {
    const d = ui.draw; if (!d || isDone(d)) return;
    d.abort = true; d.spinning = false;
    fillRest(d); updateDrawUI(); ding();
  },
  redo() {
    if (ui.draw) ui.draw.abort = true;
    ui.draw = newDraw(ui.draw.ids); render();
    if (ui.draw.mode !== 'instant' && ui.auto) setTimeout(spin, 400);
  },
  cancelDraw() { if (ui.draw) ui.draw.abort = true; ui.draw = null; ui.stage = 'setup'; render(); },
  async lock() {
    const d = ui.draw; if (!d || !isDone(d)) return;
    const teams = [0, 1, 2, 3].map(t => [d.picks[t * 2], d.picks[t * 2 + 1]]);
    await api('/api/rounds', { teams, sitOut: d.sitOut, mode: d.mode, roles: !!d.roles });
    ui.draw = null; ui.stage = 'setup'; ui.result = null; render(); toast('Teams locked — good luck! ⚽');
  },
  pick(el) {
    const s = ui.result, k = el.dataset.k, t = +el.dataset.t;
    if ((k === 'semi1' || k === 'semi2') && s[k] !== t) { s.final = null; s.third = null; }
    s[k] = t; render();
  },
  voidGame(el) {
    if (!isAdmin() || !ui.result) return;
    ui.result.void[el.dataset.k] = !ui.result.void[el.dataset.k]; render();
  },
  async saveResult() {
    const s = ui.result, r = db.rounds.find(x => x.id === s.id), before = titleSnapshot();
    await api(`/api/rounds/${s.id}/result`, { semi1: s.semi1, semi2: s.semi2, final: s.final, third: s.third,
      void: RESULT_KEYS.filter(k => s.void[k]) });
    const wasEdit = !!ui.editId;
    ui.result = null; ui.editId = null;
    if (wasEdit) { ui.tab = 'history'; render(); toast('Result updated'); return announceTitles(before); }
    render(); confetti(); toast(s.void.final ? 'Round saved' : `🏆 ${duoName(r.teams[s.final])} win the round!`);
    announceTitles(before);
  },
  async discard() {
    const r = pendingRound(); if (!r || !confirm('Discard this round? The draw will be lost.')) return;
    await api(`/api/rounds/${r.id}/delete`, {}); ui.result = null; render();
  },
  cancelEdit() { ui.editId = null; ui.result = null; ui.tab = 'history'; render(); },
  editRound(el) {
    const r = db.rounds.find(x => x.id === el.dataset.id);
    if (r.status === 'done' && !isAdmin()) return toast('Only an admin can change a finished round', true);
    ui.editId = r.status === 'done' ? r.id : null; ui.result = null; ui.stage = 'setup'; ui.tab = 'play'; render(); window.scrollTo(0, 0);
  },
  async delRound(el) {
    if (!confirm('Delete this round and its result? This cannot be undone.')) return;
    await api(`/api/rounds/${el.dataset.id}/delete`, {}); render(); toast('Round deleted');
  },
  statsView(el) { ui.statsView = el.dataset.v; render(); },
  rankBy(el) { ui.rankBy = el.dataset.v; store.set('rankBy', ui.rankBy); render(); },
  duoSort(el) { ui.duoSort = el.dataset.v; render(); },
  duoMin(el) { ui.duoMin = +el.dataset.v; render(); },
  detail(el) { ui.detail = el.dataset.id; renderModal(); },
  closeModal(el, e) { if (e.target.closest('[data-stop]') && el.id === 'modal') return; ui.detail = null; renderModal(); },
  async rename(el) {
    const p = playerById(el.dataset.id), n = prompt('New name', p.name);
    if (n && n.trim() !== p.name) { await api(`/api/players/${p.id}`, { name: n }); render(); }
  },
  async active(el) { const p = playerById(el.dataset.id); await api(`/api/players/${p.id}`, { active: !p.active }); render(); },
  async delPlayer(el) {
    const p = playerById(el.dataset.id);
    if (!confirm(`Delete ${p.name}?`)) return;
    await api(`/api/players/${p.id}/delete`, {}); render();
  },
  adminOpen(el) { ui.adminOpen = ui.adminOpen === el.dataset.id ? null : el.dataset.id; render(); },
  genPw(el) { el.closest('form').elements.password.value = genPassword(); },
  async toggleAdmin(el) {
    const p = playerById(el.dataset.id);
    if (!p.admin && !p.hasLogin) return toast('Set a password for them first');
    await api(`/api/players/${p.id}`, { admin: !p.admin }); render();
  },
  async revoke(el) {
    const p = playerById(el.dataset.id);
    if (!confirm(`Remove ${p.name}'s login? They will be logged out everywhere.`)) return;
    await api(`/api/players/${p.id}/revoke`, {}); render(); toast('Login removed');
  },
};

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el || !A[el.dataset.act] || el.disabled) return;
  try { await A[el.dataset.act](el, e); } catch (err) { toast(err.message, true); reportError(err); }
});

const FORMS = {
  async login(f) {
    await api('/api/login', { name: f.name.value, password: f.password.value });
    ui.tab = 'play'; ui.selected = null; ui.loginPw = f.password.value;
    maybeWelcome();
    if (!ui.welcome) { ui.loginPw = null; toast(`Welcome back, ${name(db.me)}! ⚽`); }
    render();
  },
  async setup(f) {
    await api('/api/setup', { name: f.name.value, code: f.code.value, password: f.password.value });
    ui.tab = 'players'; maybeWelcome(); render(); toast(`${name(db.me)} is now the admin 🛠️`);
  },
  async password(f, form) {
    if (f.new.value !== f.again.value) throw new Error("New passwords don't match");
    await api('/api/me/password', { old: f.old.value, new: f.new.value });
    form.reset(); render(); toast('Password changed 🔒');
  },
  async setPw(f, form) {
    const id = form.dataset.id, pw = f.password.value.trim();
    await api(`/api/players/${id}/password`, { password: pw });
    ui.lastPw = { id, pw }; ui.adminOpen = null; render(); toast('Password set 🔑');
  },
  async addPlayer(f) {
    const n = f.name.value.trim(), pw = f.password?.value.trim() || '';
    if (!n) return;
    const before = new Set(db.players.map(p => p.id));
    await api('/api/players', pw ? { name: n, password: pw } : { name: n });
    const added = db.players.find(p => !before.has(p.id));
    if (added && ui.tab === 'play') { initSelection(); ui.selected.add(added.id); store.set('sel', [...ui.selected]); }
    if (added && pw) ui.lastPw = { id: added.id, pw };
    render(); toast(`Added ${n}`);
    document.querySelector('[data-form="addPlayer"] input')?.focus();
  },
};

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form]'), fn = form && FORMS[form.dataset.form];
  if (!fn) return;
  e.preventDefault();
  const btn = form.querySelector('[type=submit]');
  if (btn) btn.disabled = true;
  try { await fn(form.elements, form); } catch (err) { toast(err.message, true); reportError(err); } finally { if (btn) btn.disabled = false; }
});

// ------------------------------------------------------------ fit long names
// A name that doesn't fit its card shrinks until it does; two-word names on bigger cards wrap onto two lines
// instead of getting tiny. Runs after anything is rendered (any view, preview, wheel pick) and on resize.
const NAME_MIN_PX = 9;
function fitNames() {
  const els = [...document.querySelectorAll('.pc-nm')];
  for (const el of els) if (el.dataset.fit) { el.style.fontSize = ''; el.classList.remove('nm-wrap'); delete el.dataset.fit; }
  const over = els.filter(el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth).map(el => ({
    el, base: parseFloat(getComputedStyle(el).fontSize), ratio: el.clientWidth / el.scrollWidth,
    canWrap: /\s/.test(el.textContent.trim()) && !!el.closest('.size-chip, .size-big'),
  }));
  for (const o of over) {
    o.el.dataset.fit = '1';
    const px = o.base * o.ratio;
    if (o.canWrap && px < o.base * .75) { o.el.classList.add('nm-wrap'); o.el.style.fontSize = `${Math.max(NAME_MIN_PX, o.base * .85)}px`; }
    else o.el.style.fontSize = `${Math.max(NAME_MIN_PX, Math.floor(px * .97 * 10) / 10)}px`;
  }
  // Widths are whole pixels and letter-spacing doesn't shrink with the font, so a name can still be a
  // fraction too wide (which shows "…"): nudge those down a few times.
  for (let pass = 0; pass < 3; pass++) {
    const still = over.filter(o => !o.el.classList.contains('nm-wrap') && o.el.scrollWidth > o.el.clientWidth
      && parseFloat(o.el.style.fontSize) > NAME_MIN_PX);
    if (!still.length) break;
    for (const o of still) {
      const px = parseFloat(o.el.style.fontSize) * o.el.clientWidth / o.el.scrollWidth * .97 - .3;
      o.el.style.fontSize = `${Math.max(NAME_MIN_PX, Math.floor(px * 10) / 10)}px`;
    }
  }
}
let fitQueued = false;
function queueFit() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; fitNames(); });
}
new MutationObserver(queueFit).observe(document.body, { childList: true, subtree: true });

window.addEventListener('resize', () => { drawWheel(); queueFit(); });
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  try { await api('/api/state'); safeRender(); } catch {}
});

// Start only after every script (cards.js, welcome.js) has run: a fast server reply could otherwise
// arrive while a later script file is still downloading.
window.addEventListener('DOMContentLoaded', () => {
  api('/api/state').then(() => { maybeWelcome(); render(); }).catch(err => {
    if (ui.authed === false) return;
    reportError(err);
    $('#view').innerHTML = `<div class="empty-state"><div class="big-ic">📡</div>Can't reach the server.<br><span class="sm">${esc(err.message)}</span></div>`;
  });
});
