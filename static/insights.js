'use strict';
// Round insights: Elo per game and fun facts in the history, live win odds while a round is being played.

const STAGE_LABEL = { game1: 'Game 1', game2: 'Game 2', winners: '🏆 Winners vs winners', losers: '🥉 Losers vs losers' };
const UPSET = .4;                         // a winner who had less than this chance pulled off an upset
const signed = v => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}`;
const choose = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const duoKeyOf = ids => [...ids].sort().join('|');
const pctTxt = p => `${Math.round(p * 100)}%`;
// 8 players split into 4 pairs (105 ways) and the pairs into 2 games (3 ways); with more people, also who plays.
const drawOdds = n => choose(n, SLOTS) * 315;
const teammateOdds = n => Math.round(choose(n, SLOTS) / choose(n - 2, SLOTS - 2) * (SLOTS - 1));   // "1 in X" for one given pair

function oddsBarHTML(p, ta, tb) {
  return `<div class="odds"><span style="width:${(p * 100).toFixed(1)}%;background:${TEAM_COLORS[ta]}"></span>` +
    `<span style="width:${(100 - p * 100).toFixed(1)}%;background:${TEAM_COLORS[tb]}"></span></div>`;
}

// ------------------------------------------------------------ live Elo state for a round being played
function liveBase(r, S) {
  const R = new Map(), G = new Map();
  r.teams.flat().forEach(id => { const p = S.P.get(id); R.set(id, p?.elo ?? ELO.start); G.set(id, p ? p.w + p.l : 0); });
  return { R, G };
}
const tAvg = (R, team) => team.reduce((x, id) => x + R.get(id), 0) / team.length;
const kOf = (st, id) => st.G.get(id) < ELO.newGames ? ELO.kNew : ELO.k;
/** Play one game on a copy of the state; e is the winners' chance before it. */
function applyGame(st, W, L) {
  const e = eloExpect(tAvg(st.R, W), tAvg(st.R, L)), R = new Map(st.R), G = new Map(st.G);
  for (const [team, sign] of [[W, 1], [L, -1]]) for (const id of team) { R.set(id, R.get(id) + sign * kOf(st, id) * (1 - e)); G.set(id, G.get(id) + 1); }
  return { R, G, e };
}
/** Ratings going into the winners' / losers' games once both first games are known. */
function afterFirstGames(r, s, S) {
  const T = r.teams;
  let st = liveBase(r, S);
  if (!s.void.semi1) st = applyGame(st, T[s.semi1], T[1 - s.semi1]);      // a game that doesn't count moves no Elo
  if (!s.void.semi2) st = applyGame(st, T[s.semi2], T[5 - s.semi2]);
  return st;
}
/** Chance of each finishing place for every team, given the results picked so far (unknown games use Elo odds). */
function roundOdds(r, s, S) {
  const T = r.teams, out = T.map(() => [0, 0, 0, 0]);
  const play = (st, a, b, fixed) => (fixed != null ? [fixed] : [a, b]).map(w => {
    const l = w === a ? b : a, nx = applyGame(st, T[w], T[l]);
    return [w, fixed != null ? 1 : nx.e, nx];
  });
  for (const [w1, p1, s1] of play(liveBase(r, S), 0, 1, s.semi1))
    for (const [w2, p2, s2] of play(s1, 2, 3, s.semi2)) {
      const known = s.semi1 != null && s.semi2 != null;
      for (const [wf, pf, s3] of play(s2, w1, w2, known ? s.final : null))
        for (const [wt, pt] of play(s3, 1 - w1, 5 - w2, known ? s.third : null)) {
          const p = p1 * p2 * pf * pt, l1 = 1 - w1, l2 = 5 - w2;
          out[wf][0] += p; out[wf === w1 ? w2 : w1][1] += p; out[wt][2] += p; out[wt === l1 ? l2 : l1][3] += p;
        }
    }
  return out;
}

/** What's at stake for one team: Elo each player gets for a win and drops for a loss. One "Both" line when the two
 *  get the same, otherwise a line per player (a player in their first 10 games moves faster, so numbers can differ). */
function stakesHTML(st, team, chance, t, picked) {
  const rows = team.map(id => ({ id, win: Math.round(kOf(st, id) * (1 - chance)), lose: Math.round(kOf(st, id) * chance), fresh: kOf(st, id) === ELO.kNew }));
  const same = rows.every(x => x.win === rows[0].win && x.lose === rows[0].lose);
  const line = (who, x) => `<div class="stk-r"><span class="stk-who">${who}</span><b class="up">+${x.win}</b><b class="dn">−${x.lose}</b></div>`;
  const out = picked == null ? '' : picked === t ? ' won' : ' lost';
  return `<div class="stk${out}" style="--tc:${TEAM_COLORS[t]}">
    <div class="stk-r stk-h"><span class="stk-who" title="Chance to win this game"><b>${pctTxt(chance)}</b></span><span>Win</span><span>Lose</span></div>
    ${same ? line('Both', rows[0]) : rows.map(x => line(`${esc(name(x.id))}${x.fresh ? ' <i class="stk-new" title="First 10 games: Elo moves faster">🆕</i>' : ''}`, x)).join('')}
  </div>`;
}

/** Odds under a game on the result screen: chances, the Elo each player wins or loses, and the teams' history. */
function gameOddsHTML(r, s, S, k, a, b) {
  const T = r.teams, st = k === 'final' || k === 'third' ? afterFirstGames(r, s, S) : liveBase(r, S);
  const e = eloExpect(tAvg(st.R, T[a]), tAvg(st.R, T[b]));
  const v = S.DV.get([duoKeyOf(T[a]), duoKeyOf(T[b])].sort().join('#'));
  const h2h = v ? `Met ${v.n}× before · ${v.w[duoKeyOf(T[a])] || 0}–${v.w[duoKeyOf(T[b])] || 0}` : 'First meeting';
  const picked = s[k], upset = picked != null && (picked === a ? e : 1 - e) < UPSET;
  return `<div class="godds">
    ${oddsBarHTML(e, a, b)}
    <div class="stakes">${stakesHTML(st, T[a], e, a, picked)}${stakesHTML(st, T[b], 1 - e, b, picked)}</div>
    <div class="godds-h">${upset ? '<b class="tag-upset">😱 Upset!</b>' : h2h}</div></div>`;
}

/** "Live odds" card on the result screen of a round in progress. */
function liveStatsHTML(r, s, S) {
  const T = r.teams, odds = roundOdds(r, s, S), base = liveBase(r, S), n = SLOTS + (r.sitOut?.length || 0);
  const order = [0, 1, 2, 3].sort((x, y) => odds[y][0] - odds[x][0] || odds[x][3] - odds[y][3]);
  const done = [s.semi1, s.semi2, s.final, s.third].every(v => v != null);
  const rows = order.map(t => `<tr><td class="l"><span class="dot" style="background:${TEAM_COLORS[t]}"></span>${esc(duoName(T[t]))}</td>
    <td>${Math.round(tAvg(base.R, T[t]))}</td><td class="lo-hi">${pctTxt(odds[t][0])}</td><td class="lo-lo">${pctTxt(odds[t][3])}</td></tr>`).join('');
  const facts = [];
  T.forEach(t => {
    const d = S.D.get(duoKeyOf(t));
    facts.push(d?.n ? `🤝 <b>${esc(duoName(t))}</b> — ${ordinal(d.n + 1)} time together, won ${d.pl[0]} of ${d.n} round${d.n > 1 ? 's' : ''}`
      : `🆕 <b>${esc(duoName(t))}</b> — first time as teammates (a 1 in ${teammateOdds(n)} chance)`);
  });
  facts.push(`🎲 This exact draw had a 1 in ${drawOdds(n).toLocaleString('en-US')} chance`);
  const fav = order[0];
  return `<section class="card live">
    <h2>📊 ${done ? 'How it looked' : 'Live odds'} <span class="muted sm">${done ? 'before you save' : 'updates as you tap results'}</span></h2>
    <table class="lodds"><tr><th class="l">Team</th><th>Elo</th><th>🏆 Win</th><th>🥄 Last</th></tr>${rows}</table>
    ${!done && odds[fav][0] < 1 ? `<p class="muted sm" style="margin:8px 0 0">Favourite: <b>${esc(duoName(T[fav]))}</b> · odds come from everyone's Elo.</p>` : ''}
    <div class="lfacts">${facts.map(f => `<div>${f}</div>`).join('')}</div>
  </section>`;
}

// ------------------------------------------------------------ history
function roundEloRows(info) {
  return Object.keys(info.after).map(id => ({ id, before: info.before[id], after: info.after[id], d: info.after[id] - info.before[id] }))
    .sort((a, b) => b.d - a.d);
}

function histGameHTML(r, g) {
  const team = t => esc(duoName(r.teams[t]));
  const wd = [...new Set(r.teams[g.w].map(id => Math.round(g.d[id])))], ld = [...new Set(r.teams[g.l].map(id => Math.round(g.d[id])))];
  const row = (t, elo, p, win) => `<div class="hg-row${win ? ' win' : ''}"><span class="dot" style="background:${TEAM_COLORS[t]}"></span>
    <span class="hg-n">${win ? '<b>' + team(t) + '</b> ✓' : team(t)}</span><span class="hg-elo">${Math.round(elo)}</span><span class="hg-p">${pctTxt(p)}</span></div>`;
  return `<div class="hg${g.e < UPSET ? ' upset' : ''}">
    <div class="hg-t"><span>${STAGE_LABEL[g.stage] || g.stage}</span>${g.e < UPSET ? '<span class="tag-upset">😱 Upset</span>' : ''}</div>
    ${row(g.w, g.rw, g.e, true)}${row(g.l, g.rl, 1 - g.e, false)}
    ${oddsBarHTML(g.e, g.w, g.l)}
    <div class="hg-res"><span class="up">${wd.map(signed).join(' / ')}</span> each for the winners · <span class="dn">${ld.map(signed).join(' / ')}</span> for the losers
      ${g.meet > 1 ? ` · ${ordinal(g.meet)} meeting` : ''}</div>
  </div>`;
}

function histFactsHTML(r, S, info) {
  const n = SLOTS + (r.sitOut?.length || 0), out = [];
  const voids = r.matches.filter(m => m.void).length;
  if (voids) out.push(`🚫 ${voids === r.matches.length ? 'No game' : `${voids} game${voids > 1 ? 's' : ''} didn't`} count${voids === r.matches.length ? 'ed' : ''} in this round — no Elo, no win or loss`);
  if (info.games.length) {
    const big = info.games.reduce((m, g) => g.e < m.e ? g : m);
    if (big.e < UPSET) out.push(`😱 Biggest upset: <b>${esc(duoName(r.teams[big.w]))}</b> won with only a ${pctTxt(big.e)} chance`);
    const favs = info.games.filter(g => g.e >= .5).length, ups = info.games.filter(g => g.e < UPSET).length;
    if (favs === info.games.length) out.push('📋 Went to form — the favourite won every game');
    else if (ups >= 2) out.push(`🌪️ Chaos round — ${ups} upsets`);
  }
  r.teams.forEach((t, i) => { if (info.duoN[i] === 1) out.push(`🆕 <b>${esc(duoName(t))}</b> teamed up for the first time`); });
  const most = info.duoN.indexOf(Math.max(...info.duoN));       // only the most repeated pair, so the list stays short
  if (info.duoN[most] >= 3) out.push(`🔁 <b>${esc(duoName(r.teams[most]))}</b> together for the ${ordinal(info.duoN[most])} time (a 1 in ${teammateOdds(n)} chance each round)`);
  for (const [id, k] of Object.entries(info.winStreak)) if (k >= 2) out.push(`🔥 <b>${esc(name(id))}</b> — ${ordinal(k)} round win in a row`);
  for (const [id, k] of Object.entries(info.spoonStreak)) if (k >= 2) out.push(`🥄 <b>${esc(name(id))}</b> — last place ${k} rounds in a row`);
  out.push(`🎲 This exact draw had a 1 in ${drawOdds(n).toLocaleString('en-US')} chance`);
  return out.map(f => `<div>${f}</div>`).join('');
}

/** A game that was marked "doesn't count": shown in the history without Elo or a winner tick. */
function histVoidHTML(r, m) {
  const row = t => `<div class="hg-row"><span class="dot" style="background:${TEAM_COLORS[t]}"></span><span class="hg-n">${esc(duoName(r.teams[t]))}</span></div>`;
  return `<div class="hg void">
    <div class="hg-t"><span>${STAGE_LABEL[m.stage] || m.stage}</span><span class="tag-void">🚫 Doesn't count</span></div>
    ${row(m.a)}${row(m.b)}
    <div class="hg-res">No Elo, no win or loss${m.stage === 'game1' || m.stage === 'game2' ? ` · ${esc(duoName(r.teams[m.winner]))} went through` : ''}</div>
  </div>`;
}

/** Expanded part of a finished round in the history. */
function histDetailHTML(r, S) {
  const info = S.RI.get(r.id);
  if (!info) return '';
  let gi = 0;
  const games = r.matches.map(m => m.void ? histVoidHTML(r, m) : histGameHTML(r, info.games[gi++])).join('');
  // forced-roles round: which role each player had, and how their Attack / Defense Elo moved (on the side)
  const ri = info.roles, roleD = id => ri.after[id] - ri.before[id];
  const rows = roundEloRows(info).map(x => `<tr><td class="l">${ri ? roleIcon(ri.role[x.id]) + ' ' : ''}${esc(name(x.id))}</td>
    <td>${Math.round(x.before)} → ${Math.round(x.after)}</td><td class="${x.d >= 0 ? 'up' : 'dn'}"><b>${signed(x.d)}</b></td>
    ${ri ? `<td class="${roleD(x.id) >= 0 ? 'up' : 'dn'}">${signed(roleD(x.id))}</td>` : ''}</tr>`).join('');
  return `<div class="hdet">
    <div class="hd-games"><h3>Games</h3><div class="hg-grid">${games}</div></div>
    <div class="hd-side"><h3>Elo</h3><table class="helo"><tr><th class="l">Player</th><th>Before → after</th><th>±</th>${ri ? '<th title="Attack / Defense Elo">Role ±</th>' : ''}</tr>${rows}</table>
    ${ri ? '<p class="muted sm" style="margin:6px 0 0">⚔️ attacked · 🛡️ defended · Role ± = their Attack / Defense Elo (on the side).</p>' : ''}
    <h3>Fun facts</h3><div class="lfacts">${histFactsHTML(r, S, info)}</div></div>
  </div>`;
}

A.histOpen = el => {
  ui.histOpen ||= new Set();
  const id = el.dataset.id;
  ui.histOpen.has(id) ? ui.histOpen.delete(id) : ui.histOpen.add(id);
  render();
};

// ------------------------------------------------------------ History: match-history table
const HIST_PAGE = 30;
const PLACE_TXT = ['1st', '2nd', '3rd', '4th'];
const inRound = (r, id) => r.teams.some(t => t.includes(id)) || (r.sitOut || []).includes(id);
const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** One player's line above the table when the history is filtered to them. */
function histPlayerSummary(id, rounds, S) {
  const p = S.P.get(id), done = rounds.filter(r => r.status === 'done');
  const delta = done.reduce((s, r) => { const i = S.RI.get(r.id); return s + (i?.after[id] != null ? i.after[id] - i.before[id] : 0); }, 0);
  if (!p) return `<div class="mh-sum"><b>${esc(name(id))}</b><span class="muted">no finished rounds yet</span></div>`;
  return `<div class="mh-sum"><b>${esc(name(id))}</b>
    <span>${p.rounds} rounds</span><span>🥇 ${p.pl[0]}</span><span>avg place ${avg(p.sum, p.rounds)}</span><span>${pct(p.w, p.l)} games won</span>
    <span>Elo <b>${Math.round(p.elo)}</b> <span class="${delta >= 0 ? 'up' : 'dn'}">(${signed(delta)} in these rounds)</span></span></div>`;
}

/** opts.compact: no admin tools under an opened round (the player sheet). */
function histRowHTML(r, S, me, opts = {}) {
  const done = r.status === 'done', info = done ? S.RI.get(r.id) : null, open = done && ui.histOpen?.has(r.id);
  const ti = r.teams.findIndex(t => t.includes(me)), sat = (r.sitOut || []).includes(me);
  const noPlace = t => done && !info.placed[t], voids = done ? r.matches.filter(m => m.void).length : 0;
  const place = done && ti >= 0 && !noPlace(ti) ? r.places[ti] : null;
  const delta = info && info.after[me] != null ? info.after[me] - info.before[me] : null;
  const order = done ? [0, 1, 2, 3].sort((a, b) => r.places[a] - r.places[b]) : [0, 1, 2, 3];
  const ups = info ? info.games.filter(g => g.e < UPSET).length : 0;
  // forced roles: the tag sits next to this player's Elo, so it shows the role *they* had (sat out: just the round type)
  const role = r.roles && ti >= 0 ? slotRole(r.teams[ti].indexOf(me)) : null;
  const roleTag = !r.roles ? '' : role
    ? `<span class="tag-roles" title="Forced roles: ${esc(name(me))} ${role === 'att' ? 'attacked' : 'defended'}">${ROLES[role].icon}</span>`
    : '<span class="tag-roles" title="Forced roles round: attack / defense">⚔️🛡️</span>';
  const you = !done ? '<span class="badge live">LIVE</span>'
    : place ? `<span class="mh-pl">${MEDAL[place - 1]}</span><small>${PLACE_TXT[place - 1]}</small>`
    : ti >= 0 ? '<span class="mh-pl">🚫</span><small>no place</small>'
    : sat ? '<span class="mh-pl">🪑</span><small>sat out</small>' : '<small class="muted">—</small>';
  const teams = order.map(t => `<span class="mh-team${r.teams[t].includes(me) ? ' me' : ''}">${done ? (noPlace(t) ? '🚫' : MEDAL[r.places[t] - 1])
    : `<i class="dot" style="background:${TEAM_COLORS[t]}"></i>`}<span>${esc(duoName(r.teams[t]))}</span></span>`).join('');
  const tools = `<div class="row gap wrap mh-tools">
      ${!done ? `<button class="primary sm" data-act="editRound" data-id="${r.id}">➡️ Enter result</button>`
        : isAdmin() ? `<button class="ghost sm" data-act="editRound" data-id="${r.id}">✏️ Edit result · 🚫 games that don't count</button>` : ''}
      ${!done || isAdmin() ? `<button class="ghost sm danger" data-act="delRound" data-id="${r.id}">🗑 Delete</button>` : ''}
      ${r.sitOut?.length ? `<span class="muted sm">🪑 Sat out: ${r.sitOut.map(id => esc(name(id))).join(', ')}</span>` : ''}
      ${r.mode === 'manual' ? `<span class="muted sm">✍️ ${r.added ? `Added afterwards${r.addedBy ? ` by ${esc(name(r.addedBy))}` : ''} · ${esc(fmtDate(r.added))}`
        : `Teams entered by hand${r.startedBy ? ` by ${esc(name(r.startedBy))}` : ''}`}</span>` : ''}</div>`;
  return `<div class="mh-item${open ? ' open' : ''}">
    <div class="mh-row ${!done ? 'live' : place ? 'p' + place : 'none'}"${done ? ` data-act="histOpen" data-id="${r.id}"` : ''}>
      <span class="mh-time"><b>${timeOf(r.date)}</b>${r.mode === 'manual' ? `<small title="${r.added ? 'Added afterwards by an admin' : 'Teams entered by hand'}">✍️</small>` : `<small>${MODES[r.mode]?.icon ?? ''}</small>`}</span>
      <span class="mh-you">${you}</span>
      <span class="mh-teams">${teams}</span>
      <span class="mh-elo ${delta > 0 ? 'up' : delta < 0 ? 'dn' : ''}">${delta != null ? signed(delta) : ''}</span>
      <span class="mh-tags">${roleTag}${voids ? `<span class="tag-void" title="${voids} game${voids > 1 ? 's' : ''} didn't count">🚫${voids}</span>` : ''}${ups ? `<span class="tag-upset" title="${ups} upset${ups > 1 ? 's' : ''}">😱${ups > 1 ? ups : ''}</span>` : ''}</span>
      <span class="mh-chev">${done ? (open ? '▴' : '▾') : ''}</span>
    </div>
    ${open ? `<div class="mh-detail">${histDetailHTML(r, S)}${opts.compact ? '' : tools}</div>` : !done && !opts.compact ? `<div class="mh-detail">${tools}</div>` : ''}
  </div>`;
}

/** Rounds grouped under a header per day; the day's count comes from the whole list, not just the rows shown. */
function histListHTML(rounds, shown, S, me, opts = {}) {
  const perDay = {};
  rounds.forEach(r => { const d = r.date.slice(0, 10); perDay[d] = (perDay[d] || 0) + 1; });
  let day = '', rows = '';
  for (const r of shown) {
    const d = r.date.slice(0, 10);
    if (d !== day) { day = d; rows += `<div class="mh-day"><b>${fmtDay(r.date)}</b><span>${perDay[d]} round${perDay[d] > 1 ? 's' : ''}</span></div>`; }
    rows += histRowHTML(r, S, me, opts);
  }
  return rows;
}

/** Player sheet: their latest rounds seen from their side (their place, their Elo ±), and a jump to the full list. */
const SHEET_ROUNDS = 8;
function playerHistoryHTML(S, id) {
  const rounds = db.rounds.filter(r => inRound(r, id)).sort((a, b) => b.date.localeCompare(a.date));
  if (!rounds.length) return '';
  const shown = rounds.slice(0, SHEET_ROUNDS);
  return `<h3>Recent rounds <span class="h-note">from ${esc(name(id))}'s side · tap one for the games</span></h3>
    <div class="mh-wrap sheet-hist">${histListHTML(rounds, shown, S, id, { compact: true })}</div>
    <button class="ghost big sheet-more" data-act="histPlayer" data-id="${id}">📜 All ${rounds.length} round${rounds.length === 1 ? '' : 's'} in History →</button>`;
}
A.histPlayer = el => {
  ui.histWho = el.dataset.id; ui.histLimit = HIST_PAGE; ui.histUpsets = false;
  ui.tab = 'history'; ui.detail = null; render(); window.scrollTo(0, 0);
};

function historyViewHTML() {
  const all = [...db.rounds].sort((a, b) => b.date.localeCompare(a.date));
  const addPast = isAdmin() ? '<button class="ghost sm" data-act="pastStart">✍️ Add past game</button>' : '';
  if (!all.length) return `<div class="empty-state"><div class="big-ic">📜</div>No rounds yet.<br><br>${addPast}</div>`;
  const S = computeStats(), who = playerById(ui.histWho) ? ui.histWho : '', me = who || db.me;
  let rounds = who ? all.filter(r => inRound(r, who)) : all;
  if (ui.histUpsets) rounds = rounds.filter(r => S.RI.get(r.id)?.games.some(g => g.e < UPSET));
  const people = db.players.filter(p => all.some(r => inRound(r, p.id))).sort((a, b) => a.name.localeCompare(b.name));
  const shown = rounds.slice(0, ui.histLimit || HIST_PAGE), rows = histListHTML(rounds, shown, S, me);
  return `<div class="mh-wrap">
    <div class="mh-bar">
      <label class="mh-sel"><span>👤</span><select data-hist-who aria-label="Show rounds of">
        <option value="">Everyone</option>${people.map(p => `<option value="${p.id}"${p.id === who ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      ${who !== db.me ? `<button class="ghost sm" data-act="histWho" data-id="${db.me}">⭐ My rounds</button>` : `<button class="ghost sm" data-act="histWho" data-id="">✕ Everyone</button>`}
      <button class="ghost sm${ui.histUpsets ? ' on' : ''}" data-act="histUpsets">😱 Upsets only</button>
      ${addPast}
      <span class="muted sm mh-count">${rounds.length} round${rounds.length === 1 ? '' : 's'}</span>
    </div>
    ${who ? histPlayerSummary(who, rounds, S) : ''}
    <div class="mh-head"><span>Time</span><span>${who ? esc(name(who)) : 'You'}</span><span>Final standings</span><span>Elo</span><span></span><span></span></div>
    ${rows || '<div class="empty-state">No rounds match.</div>'}
    ${rounds.length > shown.length ? `<button class="ghost big mh-more" data-act="histMore">Show more (${rounds.length - shown.length} older)</button>` : ''}
  </div>`;
}

A.histWho = el => { ui.histWho = el.dataset.id; ui.histLimit = HIST_PAGE; render(); };
A.histUpsets = () => { ui.histUpsets = !ui.histUpsets; ui.histLimit = HIST_PAGE; render(); };
A.histMore = () => { ui.histLimit = (ui.histLimit || HIST_PAGE) + HIST_PAGE; render(); };
document.addEventListener('change', e => {
  if (!e.target.matches?.('[data-hist-who]')) return;
  ui.histWho = e.target.value; ui.histLimit = HIST_PAGE; render();
});
