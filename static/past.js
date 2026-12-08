'use strict';
// Admin: type the teams in by hand instead of spinning the wheel.
//  - "Add past game" (History): a round that was played but never saved (e.g. the app went down mid-game),
//    dated when it was really played, with its result. The server slots it into the history at that time,
//    so Elo, streaks and titles replay with it.
//  - "Enter teams by hand" (Play): start a round now with teams that were already drawn (e.g. the app died
//    mid-tournament), then enter the result as usual.
// Both use the same team picker; each keeps its own draft (ui.past / ui.manualStart).

const pad2 = n => String(n).padStart(2, '0');
/** Local time the way <input type="datetime-local"> wants it: 2026-11-18T13:20 */
const localDT = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

const LINEUP_DRAFT = { past: 'past', start: 'manualStart' };      // form name -> ui field with its draft
const draftOf = el => ui[LINEUP_DRAFT[el.closest('[data-lineup]')?.dataset.lineup]];
const newLineup = (sitOut = [], roles = false) => ({ teams: [[null, null], [null, null], [null, null], [null, null]], sitOut, roles });
const newPast = () => ({ ...newLineup(), date: localDT(new Date()), semi1: null, semi2: null, final: null, third: null, void: {} });
const missingLabel = s => { const n = SLOTS - s.teams.flat().filter(Boolean).length; return `Pick ${n} more player${n > 1 ? 's' : ''}`; };

/** Team pickers (Game 1 / Game 2) and who sat out. */
function lineupHTML(s) {
  const picked = s.teams.flat();
  const players = [...db.players].sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
  const slot = (t, i) => {
    const cur = s.teams[t][i];
    const opts = players.map(p => {
      const at = picked.indexOf(p.id), taken = at >= 0 && p.id !== cur;      // already in another slot
      return `<option value="${p.id}"${p.id === cur ? ' selected' : ''}${taken ? ' disabled' : ''}>${esc(p.name)}${taken ? ` · T${Math.floor(at / 2) + 1}` : ''}${p.active ? '' : ' (archived)'}</option>`;
    }).join('');
    const label = s.roles ? `${ROLES[slotRole(i)].name}` : `player ${i + 1}`;
    const sel = `<select class="past-sel" data-lineup-slot="${t * 2 + i}" aria-label="Team ${t + 1}, ${label}"><option value="">— pick —</option>${opts}</select>`;
    return s.roles ? `<span class="rsel">${roleIcon(slotRole(i))}${sel}</span>` : sel;
  };
  const team = t => `<div class="team" style="--tc:${TEAM_COLORS[t]}"><div class="tn">Team ${t + 1}</div>${slot(t, 0)}${slot(t, 1)}</div>`;
  const benched = players.filter(p => p.active && !picked.includes(p.id));
  return `<h3>Teams</h3>
    <div class="switch lineup-roles"><span>⚔️🛡️ Forced roles<small class="muted switch-note">${s.roles
      ? 'First player of each team attacks (⚔️), second defends (🛡️).' : 'Off — no attack / defense roles in this round.'}</small></span>${tog('lineupRoles', s.roles)}</div>
    <div class="games">
      <div class="game"><div class="gl">Game 1</div><div class="vsrow">${team(0)}<span class="vs">VS</span>${team(1)}</div></div>
      <div class="game"><div class="gl">Game 2</div><div class="vsrow">${team(2)}<span class="vs">VS</span>${team(3)}</div></div>
    </div>
    ${benched.length ? `<h3>Sat out <span class="h-note">optional</span></h3>
      <div class="chips">${benched.map(p => `<button class="chip${s.sitOut.includes(p.id) ? ' on' : ''}" data-act="lineupSit" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>` : ''}`;
}

/** Teams and sit-outs as the server wants them (sit-outs that ended up in a team are dropped). */
function lineupBody(s) {
  const picked = s.teams.flat();
  return { teams: s.teams, sitOut: s.sitOut.filter(id => !picked.includes(id) && playerById(id)), roles: !!s.roles };
}

// ------------------------------------------------------------ Play: start a round with hand-entered teams
function viewManualStart() {
  const s = ui.manualStart, full = s.teams.flat().every(Boolean);
  return `<div class="lay2 lay-result"><div class="l-main" data-lineup="start"><section class="card past">
    <div class="row between"><h2>✍️ Enter teams by hand</h2><span class="badge">ADMIN</span></div>
    <p class="muted sm" style="margin:0">Skip the wheel — e.g. the app went down mid-tournament after the teams were drawn.
      The round starts now; enter the result as usual once it's played.</p>
    ${lineupHTML(s)}
  </section>
  <div class="actions"><button class="ghost" data-act="manualCancel">Cancel</button>
    <button class="primary grow" data-act="manualGo" ${full ? '' : 'disabled'}>${full ? '✓ Lock in teams' : missingLabel(s)}</button></div>
  </div></div>`;
}

// ------------------------------------------------------------ History: add a round that was never saved
/** Where the round will land in the history, so the admin can check the time before saving. */
function pastWhereHTML() {
  const when = ui.past.date;
  if (!when) return '⚠️ Pick the date and time it was played.';
  if (when > localDT(new Date())) return '⚠️ That time is in the future.';
  const all = [...db.rounds].sort((a, b) => a.date.localeCompare(b.date)), at = when.length === 16 ? when + ':00' : when;
  const prev = all.filter(r => r.date <= at).at(-1), next = all.find(r => r.date > at);
  const fmt = r => `<b>${esc(fmtDate(r.date))}</b>`;
  return prev && next ? `Goes into the history between the rounds of ${fmt(prev)} and ${fmt(next)}.`
    : prev ? `Goes into the history after the latest round (${fmt(prev)}).`
    : next ? `Goes into the history before the first round (${fmt(next)}) — Elo is replayed from there.` : '';
}

function viewPast() {
  const s = ui.past, full = s.teams.flat().every(Boolean);
  let h = `<div class="lay2 lay-result"><div class="l-main" data-lineup="past"><section class="card past">
    <div class="row between"><h2>✍️ Add a past game</h2><span class="badge">ADMIN</span></div>
    <p class="muted sm" style="margin:0">For a round that was played but never saved (e.g. the app went down mid-game).
      It goes into the history and stats at the time it was really played.</p>
    <label class="past-when"><span>📅 When was it played?</span>
      <input type="datetime-local" data-past-date value="${s.date}" max="${localDT(new Date())}"></label>
    <p class="muted sm past-where" id="pastWhere">${pastWhereHTML()}</p>
    ${lineupHTML(s)}
  </section>`;

  if (full) {
    const btn = (k, t) => `<button class="tbtn ${s[k] === t ? 'win' : s[k] != null ? 'lose' : ''}" data-act="pastPick" data-k="${k}" data-t="${t}">
      <span class="dot" style="background:${TEAM_COLORS[t]}"></span><span class="tcards">${roleCardHTML(s.teams[t][0], s.roles && 'att')}${roleCardHTML(s.teams[t][1], s.roles && 'def')}</span></button>`;
    const game = (title, k, a, b) => `<div class="match${s.void[k] ? ' void' : ''}"><div class="mt">${title}</div>
      <div class="vsrow">${btn(k, a)}<span class="vs">VS</span>${btn(k, b)}</div>
      <button class="voidbtn${s.void[k] ? ' on' : ''}" data-act="pastVoid" data-k="${k}" aria-pressed="${!!s.void[k]}">🚫 ${s.void[k]
        ? "Doesn't count · tap to undo" : "Not played? Mark as doesn't count"}</button></div>`;
    h += `<section class="card"><h2>Results</h2><p class="muted sm" style="margin:0">Tap the winning team of each game.</p>
      ${game('Game 1', 'semi1', 0, 1)}${game('Game 2', 'semi2', 2, 3)}`;
    if (s.semi1 != null && s.semi2 != null)
      h += game('🏆 Winners vs winners', 'final', s.semi1, s.semi2) + game('🥉 Losers vs losers', 'third', 1 - s.semi1, 5 - s.semi2);
    if ([s.semi1, s.semi2, s.final, s.third].every(v => v != null)) {
      const p = previewPlaces(s), order = [0, 1, 2, 3].sort((a, b) => p[a] - p[b]);
      const noPlace = t => s.void[t === s.semi1 || t === s.semi2 ? 'final' : 'third'];
      h += `<h3>Final standings</h3><div class="stand">${order.map(t => `<div><span class="m">${noPlace(t) ? '🚫' : MEDAL[p[t] - 1]}</span><b>${esc(duoName(s.teams[t]))}</b></div>`).join('')}</div>`;
    }
    h += '</section>';
  }
  const ready = full && s.date && [s.semi1, s.semi2, s.final, s.third].every(v => v != null);
  h += `<div class="actions"><button class="ghost" data-act="pastCancel">Cancel</button>
    <button class="primary grow" data-act="pastSave" ${ready ? '' : 'disabled'}>${ready ? '💾 Add to history'
      : full ? 'Tap the winner of every game' : missingLabel(s)}</button></div>`;
  return h + '</div></div>';
}

Object.assign(A, {
  lineupRoles(el) { const s = draftOf(el); s.roles = !s.roles; render(); },
  lineupSit(el) {
    const s = draftOf(el), id = el.dataset.id;
    s.sitOut = s.sitOut.includes(id) ? s.sitOut.filter(x => x !== id) : [...s.sitOut, id];
    render();
  },

  manualStart() {
    if (!isAdmin()) return;
    // whoever is ticked under "Who's playing?" and doesn't end up in a team sits out, like after a spin
    // forced roles start the same as the switch on the Play screen
    ui.manualStart ||= newLineup([...(ui.selected || [])].filter(playerById), ui.roles);
    ui.tab = 'play'; render(); window.scrollTo(0, 0);
  },
  manualCancel() { ui.manualStart = null; render(); },
  async manualGo() {
    const s = ui.manualStart;
    await api('/api/rounds', { ...lineupBody(s), mode: 'manual' });
    ui.manualStart = null; ui.result = null; ui.stage = 'setup';
    render(); window.scrollTo(0, 0); toast('Teams locked — good luck! ⚽');
  },

  pastStart() {
    if (!isAdmin()) return;
    ui.past ||= newPast();
    ui.tab = 'history'; ui.detail = null; render(); window.scrollTo(0, 0);
  },
  pastCancel() { ui.past = null; render(); },
  pastPick(el) {
    const s = ui.past, k = el.dataset.k, t = +el.dataset.t;
    if ((k === 'semi1' || k === 'semi2') && s[k] !== t) { s.final = null; s.third = null; }
    s[k] = t; render();
  },
  pastVoid(el) { ui.past.void[el.dataset.k] = !ui.past.void[el.dataset.k]; render(); },
  async pastSave() {
    const s = ui.past, before = titleSnapshot(), had = new Set(db.rounds.map(r => r.id));
    await api('/api/rounds/past', { date: s.date, ...lineupBody(s),
      semi1: s.semi1, semi2: s.semi2, final: s.final, third: s.third, void: RESULT_KEYS.filter(k => s.void[k]) });
    const added = db.rounds.find(r => !had.has(r.id));
    ui.past = null; ui.histWho = ''; ui.histUpsets = false;
    if (added) {
      // open it in the history and make sure it's on the shown page
      (ui.histOpen ||= new Set()).add(added.id);
      const pos = [...db.rounds].sort((a, b) => b.date.localeCompare(a.date)).findIndex(r => r.id === added.id);
      ui.histLimit = Math.max(ui.histLimit || HIST_PAGE, pos + 1);
    }
    render();
    if (added) document.querySelector(`.mh-row[data-id="${added.id}"]`)?.scrollIntoView({ block: 'center' });
    toast('Game added to the history ✍️');
    announceTitles(before);
  },
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.matches?.('[data-past-date]') && ui.past) {
    ui.past.date = el.value;                // no full re-render: it would steal focus while typing the time
    const w = $('#pastWhere'); if (w) w.innerHTML = pastWhereHTML();
  } else if (el.matches?.('[data-lineup-slot]')) {
    const s = draftOf(el);
    if (!s) return;
    const i = +el.dataset.lineupSlot;
    s.teams[Math.floor(i / 2)][i % 2] = el.value || null;
    s.sitOut = s.sitOut.filter(id => id !== el.value);
    render();
  }
});
