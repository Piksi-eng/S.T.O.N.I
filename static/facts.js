'use strict';
// Stats → Facts (records, calendar, luck, roles), extra numbers on the player sheet, Stats → Today and Stats → Compare.
// Everything is worked out from computeStats() and the saved rounds; nothing new is stored.

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayOf = iso => iso.slice(0, 10);
const fmtShort = iso => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nextWorkday = day => { const x = new Date(day + 'T12:00:00'); do x.setDate(x.getDate() + 1); while (x.getDay() % 6 === 0); return localDay(x); };
/** Minutes from locking the teams to saving the result; rounds typed in afterwards have no real length. */
function roundMins(r) {
  if (!r.finished || r.mode === 'manual') return null;
  const m = (new Date(r.finished) - new Date(r.date)) / 60000;
  return m >= 1 && m <= 60 ? m : null;                  // a round left open over lunch isn't a 2-hour game
}
const fmtMins = m => m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : `${Math.round(m)} min`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const names = ids => nameList(ids.map(id => ({ id })));

/** Who was in which team / place in each finished round, in the order they were played. */
function roundPlaces(S, r) {
  const info = S.RI.get(r.id), out = {};
  r.teams.forEach((t, i) => t.forEach(id => { out[id] = info.placed[i] ? r.places[i] : null; }));
  return out;
}

/** Per-player numbers the Facts tab needs that computeStats doesn't keep. */
function factNumbers(S) {
  const F = new Map(), f = id => {
    if (!F.has(id)) F.set(id, { id, run: 0, iron: 0, luck: 0, games: 0, dayWins: {}, roundBest: null, roundWorst: null });
    return F.get(id);
  };
  for (const r of S.rounds) {
    const info = S.RI.get(r.id), places = roundPlaces(S, r), day = dayOf(r.date);
    for (const id of S.P.keys()) {
      const x = f(id);
      if (id in places) { x.run++; x.iron = Math.max(x.iron, x.run); } else x.run = 0;
    }
    for (const [id, pl] of Object.entries(places)) {
      const x = f(id), d = info.after[id] - info.before[id];
      if (pl === 1) x.dayWins[day] = (x.dayWins[day] || 0) + 1;
      if (!x.roundBest || d > x.roundBest.d) x.roundBest = { d, r };
      if (!x.roundWorst || d < x.roundWorst.d) x.roundWorst = { d, r };
    }
    for (const g of info.games) {
      r.teams[g.w].forEach(id => { f(id).luck += 1 - g.e; f(id).games++; });
      r.teams[g.l].forEach(id => { f(id).luck -= 1 - g.e; f(id).games++; });
    }
  }
  for (const [id, x] of F) {
    const h = S.P.get(id)?.hist || [];
    let cur = 0, worst = 0;
    for (const pl of h) { cur = pl === 1 ? 0 : cur + 1; worst = Math.max(worst, cur); }
    x.drought = worst; x.droughtNow = cur;
  }
  return F;
}

function facts(S) {
  const R = S.rounds.length;
  if (!R) return [];
  const groups = [], ps = [...S.P.values()].filter(p => p.rounds), ds = [...S.D.values()], F = factNumbers(S);
  let items;
  const group = title => { items = []; groups.push({ title, items }); };
  const add = (icon, title, text) => items.push({ icon, title, text });
  const active = id => playerById(id)?.active;

  // ---------------------------------------------------------------- the basics & calendar
  group('📅 Calendar');
  add('📅', `${plural(R, 'round')} · ${S.matches} matches`, `Since ${fmtDay(S.rounds[0].date)}`);
  const timed = S.rounds.map(r => [r, roundMins(r)]).filter(([, m]) => m != null);
  if (timed.length >= 3) {
    const tot = timed.reduce((s, [, m]) => s + m, 0);
    add('⏱️', `${fmtMins(tot)} at the table`, `A round takes ${fmtMins(tot / timed.length)} on average (${plural(timed.length, 'timed round')})`);
    const fast = timed.reduce((a, b) => b[1] < a[1] ? b : a), slow = timed.reduce((a, b) => b[1] > a[1] ? b : a);
    const champ = r => esc(duoName(r.teams[r.places.indexOf(1)] || []));
    add('⚡', `Quickest round: ${fmtMins(fast[1])}`, `${fmtShort(fast[0].date)} — won by ${champ(fast[0])}`);
    add('🐢', `Longest round: ${fmtMins(slow[1])}`, `${fmtShort(slow[0].date)} — won by ${champ(slow[0])}`);
  }
  const perDay = {}, perWd = Array(7).fill(0), perHour = {};
  S.rounds.forEach(r => {
    const d = new Date(r.date);
    perDay[dayOf(r.date)] = (perDay[dayOf(r.date)] || 0) + 1; perWd[d.getDay()]++; perHour[d.getHours()] = (perHour[d.getHours()] || 0) + 1;
  });
  const days = Object.keys(perDay).sort();
  let b = best(days, d => perDay[d]);
  if (b.v >= 2) add('🏟️', `Busiest day: ${plural(b.v, 'round')}`, b.list.map(fmtShort).join(', ') + ` · ${plural(days.length, 'day')} played in total, ${(R / days.length).toFixed(1)} rounds a day`);
  b = best([0, 1, 2, 3, 4, 5, 6], i => perWd[i]);
  add('🗓️', `Foosball day: ${b.list.map(i => WEEKDAY[i]).join(' & ')}`, `${plural(b.v, 'round')} — ${Math.round(100 * b.v / R)}% of all rounds`);
  b = best(Object.keys(perHour), h => perHour[h]);
  add('🕐', `Peak hour: ${b.list.map(h => `${h}:00–${+h + 1}:00`).join(', ')}`, `${plural(b.v, 'round')} started then`);
  let run = 1, longest = 1, cur = 1;
  for (let i = 1; i < days.length; i++) { run = nextWorkday(days[i - 1]) === days[i] ? run + 1 : 1; longest = Math.max(longest, run); }
  cur = run;
  const today = localDay(new Date()), last = days.at(-1), alive = last === today || nextWorkday(last) >= today;
  if (longest >= 2) add('🔗', `Longest run: ${plural(longest, 'workday')} in a row`,
    alive && cur >= 2 ? `Current run: ${plural(cur, 'workday')} — keep it going` : 'Weekends don\'t break a run');

  // ---------------------------------------------------------------- records
  group('🏅 Records');
  let big = null;
  for (const r of S.rounds) for (const g of S.RI.get(r.id).games) if (!big || g.e < big.g.e) big = { r, g };
  if (big && big.g.e < UPSET) add('😱', 'Biggest upset ever',
    `<b>${esc(duoName(big.r.teams[big.g.w]))}</b> beat ${esc(duoName(big.r.teams[big.g.l]))} with only a ${pctTxt(big.g.e)} chance — ${STAGE_LABEL[big.g.stage] || big.g.stage}, ${fmtShort(big.r.date)}`);
  const fs = [...F.values()].filter(x => S.P.get(x.id)?.rounds);
  b = best(fs, x => x.roundBest?.d ?? -Infinity);
  if (b.v > 0) add('📈', `Best round for Elo: ${signed(b.v)}`, `${nameList(b.list)} — ${fmtShort(b.list[0].roundBest.r.date)}`);
  b = best(fs, x => -(x.roundWorst?.d ?? Infinity));
  if (b.v > 0) add('📉', `Worst round for Elo: ${signed(-b.v)}`, `${nameList(b.list)} — ${fmtShort(b.list[0].roundWorst.r.date)}`);
  const dayBest = fs.map(x => { const e = best(Object.keys(x.dayWins), d => x.dayWins[d]); return { id: x.id, v: e.v, day: e.list[0] }; });
  b = best(dayBest, x => x.v);
  if (b.v >= 2) add('🌟', `Best day ever: ${b.v} round wins`, b.list.slice(0, 3).map(x => `${esc(name(x.id))} (${fmtShort(x.day)})`).join(', '));
  b = best(ps, p => p.streak);
  if (b.v >= 2) add('🔥', `Longest winning run: ${b.v} rounds`, `${nameList(b.list)} won ${b.v} rounds in a row`);
  b = best(fs, x => x.drought);
  if (b.v >= 3) add('🏜️', `Longest drought: ${b.v} rounds`, `${nameList(b.list)} — ${b.v} rounds in a row without a round win`);
  b = best(fs, x => x.droughtNow, x => active(x.id));
  if (b.v >= 4) add('⏳', `Still waiting: ${b.v} rounds`, `${nameList(b.list)} — ${b.v} rounds since the last round win`);
  b = best(fs, x => x.iron);
  if (b.v >= 3) add('🦾', `Iron man: ${b.v} rounds in a row`, `${nameList(b.list)} — played ${b.v} rounds straight without missing one`);
  b = best(ps, p => p.elo - Math.min(...p.eloHist), p => Math.min(...p.eloHist) < ELO.start);
  if (b.v >= 30) add('🧗', `Comeback: +${Math.round(b.v)} Elo`, `${nameList(b.list)} — climbed from a low of ${Math.round(Math.min(...b.list[0].eloHist))} to ${Math.round(b.list[0].elo)}`);
  const top = ps.filter(p => p.w + p.l >= ELO.newGames).sort(RANKINGS.elo.sort);
  if (top.length >= 2) add('🥊', `Race for #1: ${Math.round(top[0].elo - top[1].elo)} Elo apart`,
    `${esc(name(top[0].id))} (${eloText(top[0])}) leads ${esc(name(top[1].id))} (${eloText(top[1])}) · players with ${ELO.newGames}+ games`);

  // ---------------------------------------------------------------- luck & odds
  group('🎲 Luck & odds');
  const all = S.rounds.flatMap(r => S.RI.get(r.id).games), called = all.filter(g => g.e !== .5);
  if (called.length >= 5) {
    const fav = called.filter(g => g.e > .5).length, ups = all.filter(g => g.e < UPSET).length;
    add('🔮', `Elo called it ${pctTxt(fav / called.length)} of the time`, `The favourite won ${fav} of ${called.length} games · ${plural(ups, 'upset')} (won with under ${pctTxt(UPSET)})`);
  }
  const lucky = fs.filter(x => x.games >= 10);
  b = best(lucky, x => x.luck);
  if (b.v >= 1) add('🍀', `Beat the odds: +${b.v.toFixed(1)} wins`, `${nameList(b.list)} — won ${b.v.toFixed(1)} more games than their win chances added up to`);
  b = best(lucky, x => -x.luck);
  if (b.v >= 1) add('🙃', `Below the odds: −${b.v.toFixed(1)} wins`, `${nameList(b.list)} — won ${b.v.toFixed(1)} fewer games than their win chances said (10+ games)`);
  const fin = new Map();
  for (const r of S.rounds) for (const g of S.RI.get(r.id).games) if (g.stage === 'winners') {
    const k = [duoKeyOf(r.teams[g.w]), duoKeyOf(r.teams[g.l])].sort().join('#');
    fin.set(k, (fin.get(k) || 0) + 1);
  }
  b = best([...fin.keys()], k => fin.get(k));
  if (b.v >= 2) add('🏆', `Classic final: met ${b.v}× in the winners' game`, b.list.slice(0, 2).map(k => k.split('#').map(d => esc(duoName(d.split('|')))).join(' vs ')).join(' · '));

  // ---------------------------------------------------------------- pairs & rivals
  group('👥 Pairs & rivals');
  b = best(ds, d => d.n);
  if (b.v >= 2) add('🎡', "The wheel's favourite pair", `${nameList(b.list, d => duoName(d.ids))} — drawn together ${b.v} times`);
  b = best(ds, d => d.n, d => d.n >= 2 && d.pl[0] === d.n);
  if (b.list.length) add('💯', 'Perfect record', `${nameList(b.list, d => duoName(d.ids))} — won every round together (${b.v})`);
  b = best(ds, d => d.pl[3], d => d.n >= 2);
  if (b.v >= 2) add('🥄', 'Spoon specialists', `${nameList(b.list, d => duoName(d.ids))} — last ${b.v} times together`);
  b = best([...S.VS.values()], v => v.n);
  if (b.v >= 3) { const v = b.list[0]; add('⚔️', 'Biggest rivalry', `${esc(name(v.a))} vs ${esc(name(v.b))} — met ${v.n} times, ${v.aw}–${v.bw}`); }
  b = best([...S.DV.entries()], ([, v]) => v.n);
  if (b.v >= 2) {
    const [k, v] = b.list[0], [x, y] = k.split('#');
    add('🔁', `Most-played matchup: ${b.v} games`, `${esc(duoName(x.split('|')))} vs ${esc(duoName(y.split('|')))} — ${v.w[x] || 0}–${v.w[y] || 0}`);
  }
  const regulars = ps.filter(p => p.rounds >= 3 && active(p.id)).map(p => p.id);
  const never = [];
  for (let i = 0; i < regulars.length; i++) for (let j = i + 1; j < regulars.length; j++)
    if (!S.D.has([regulars[i], regulars[j]].sort().join('|'))) never.push([regulars[i], regulars[j]]);
  if (never.length) {
    const ex = never[randInt(never.length)];
    add('🤝', 'Never been teammates', `${esc(duoName(ex))}${never.length > 1 ? ` (and ${never.length - 1} other pair${never.length > 2 ? 's' : ''})` : ''}`);
  }

  // ---------------------------------------------------------------- forced roles
  const roleRounds = S.rounds.filter(r => r.roles);
  if (roleRounds.length) {
    group('⚔️🛡️ Roles');
    add('⚔️', `${plural(roleRounds.length, 'round')} with forced roles`, `${Math.round(100 * roleRounds.length / R)}% of all rounds · first one ${fmtShort(roleRounds[0].date)}`);
    const both = ps.filter(p => roleGames(p.att) >= 3 && roleGames(p.def) >= 3);
    const gap = (x, y) => Math.round(x.elo) - Math.round(y.elo);
    b = best(both, p => gap(p.att, p.def));
    if (b.v >= 10) add('🗡️', 'Natural attacker', `${nameList(b.list)} — Attack ${Math.round(b.list[0].att.elo)} vs Defense ${Math.round(b.list[0].def.elo)} (+${b.v})`);
    b = best(both, p => gap(p.def, p.att));
    if (b.v >= 10) add('🧱', 'Natural defender', `${nameList(b.list)} — Defense ${Math.round(b.list[0].def.elo)} vs Attack ${Math.round(b.list[0].att.elo)} (+${b.v})`);
    const combo = new Map();
    for (const r of roleRounds) for (const m of r.matches) {
      if (m.void) continue;
      [[r.teams[m.winner], 'w'], [r.teams[m.winner === m.a ? m.b : m.a], 'l']].forEach(([t, k]) => {
        const key = t.join('>'), c = combo.get(key) || { att: t[0], def: t[1], w: 0, l: 0 };
        c[k]++; combo.set(key, c);
      });
    }
    const combos = [...combo.values()].filter(c => c.w + c.l >= 3);
    b = best(combos, c => c.w / (c.w + c.l) + (c.w + c.l) / 1e4);
    if (b.list.length) { const c = b.list[0]; add('🤜', 'Best attack–defense combo', `⚔️ ${esc(name(c.att))} + 🛡️ ${esc(name(c.def))} — ${c.w}–${c.l} in games (3+ games)`); }
  }
  return groups.filter(g => g.items.length);
}

function factsViewHTML(S) {
  return facts(S).map(g => `<h3 class="fact-h">${g.title}</h3><div class="facts">${g.items.map(f =>
    `<div class="fact"><span class="fi">${f.icon}</span><div><b>${f.title}</b><span>${f.text}</span></div></div>`).join('')}</div>`).join('');
}

// ================================================================ player sheet extras
/** One player's games and days, worked out from the rounds they played. */
function playerNumbers(S, id) {
  const stage = { first: { w: 0, l: 0 }, winners: { w: 0, l: 0 }, losers: { w: 0, l: 0 } };
  const fav = { w: 0, l: 0 }, dog = { w: 0, l: 0 }, days = [];
  let expected = 0, won = 0, lastWin = null, since = 0;
  for (const r of S.rounds) {
    const ti = r.teams.findIndex(t => t.includes(id));
    if (ti < 0) continue;
    const info = S.RI.get(r.id), day = dayOf(r.date);
    for (const g of info.games) {
      if (g.w !== ti && g.l !== ti) continue;
      const win = g.w === ti, chance = win ? g.e : 1 - g.e, k = win ? 'w' : 'l';
      stage[g.stage === 'game1' || g.stage === 'game2' ? 'first' : g.stage][k]++;
      if (chance > .5) fav[k]++; else if (chance < .5) dog[k]++;
      expected += chance; won += win;
    }
    if (info.placed[ti]) { if (r.places[ti] === 1) { lastWin = r; since = 0; } else since++; }
    let d = days.at(-1);
    if (d?.day !== day) days.push(d = { day, start: info.before[id], end: 0, rounds: 0, wins: 0 });
    d.end = info.after[id]; d.rounds++; if (info.placed[ti] && r.places[ti] === 1) d.wins++;
  }
  days.forEach(d => { d.d = d.end - d.start; });
  return { stage, fav, dog, luck: won - expected, days, lastWin, since };
}

/** Bar path with a rounded end away from the baseline (flat where it meets the zero line). */
function barPath(x, w, y0, y1) {
  const h = Math.abs(y1 - y0), r = Math.min(3, w / 2, h), s = y1 < y0 ? 1 : -1;   // s: from the data end back to the baseline
  if (h < .5) return '';
  return `M${x},${y0} V${y1 + s * r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + s * r} V${y0} Z`;
}

/** Elo won or lost on each day played: green up, red down, hover a bar for the day. */
function eloDaysHTML(N) {
  const D = N.days;
  if (D.length < 2) return '';
  const W = 320, H = 110, L = 30, R = 6, T = 14, B = 18, max = Math.max(10, ...D.map(d => Math.abs(d.d)));
  const y = v => T + (H - T - B) * (max - v) / (2 * max), y0 = y(0), slot = (W - L - R) / D.length, bw = Math.max(2, Math.min(18, slot - 2));
  const hi = D.reduce((a, b) => b.d > a.d ? b : a), lo = D.reduce((a, b) => b.d < a.d ? b : a);
  const bars = D.map((d, i) => {
    const x = L + i * slot + (slot - bw) / 2, tip = `${fmtShort(d.day)}: ${signed(d.d)} Elo · ${plural(d.rounds, 'round')}, ${d.wins} won · ended at ${Math.round(d.end)}`;
    const lab = (d === hi && d.d > 0) || (d === lo && d.d < 0)
      ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(d.d > 0 ? y(d.d) - 4 : y(d.d) + 10).toFixed(1)}" text-anchor="middle" class="bl">${signed(d.d)}</text>` : '';
    return `<g class="eb"><title>${esc(tip)}</title><rect x="${(L + i * slot).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - B}" class="hit"/>
      <path d="${barPath(+x.toFixed(1), +bw.toFixed(1), +y0.toFixed(1), +y(d.d).toFixed(1))}" class="${d.d >= 0 ? 'up' : 'dn'}"/>${lab}</g>`;
  }).join('');
  return `<div class="elo-box eday">
    <div class="eday-h"><span>Elo by day</span><span class="muted sm">best ${fmtShort(hi.day)} <b class="up">${signed(hi.d)}</b> · worst ${fmtShort(lo.day)} <b class="dn">${signed(lo.d)}</b></span></div>
    <svg class="elo-chart eday-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Elo won or lost on each day played">
      <line x1="${L}" x2="${W - R}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" class="zero"/>
      <text x="${L - 5}" y="${(y(max) + 3).toFixed(1)}" text-anchor="end">+${Math.round(max)}</text>
      <text x="${L - 5}" y="${(y0 + 3).toFixed(1)}" text-anchor="end">0</text>
      <text x="${L - 5}" y="${(y(-max) + 3).toFixed(1)}" text-anchor="end">−${Math.round(max)}</text>
      ${bars}
      <text x="${L}" y="${H - 4}" class="ax">${fmtShort(D[0].day)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end" class="ax">${fmtShort(D.at(-1).day)} · ${plural(D.length, 'day')}</text>
    </svg></div>`;
}

/** How they do in each kind of game, and as favourite vs underdog. */
function clutchHTML(N) {
  const row = (label, x, note = '') => x.w + x.l ? `<tr><td class="l">${label}${note ? ` <span class="muted sm">${note}</span>` : ''}</td><td>${x.w}–${x.l}</td><td>${pct(x.w, x.l)}</td></tr>` : '';
  const s = N.stage, first = s.first.w / (s.first.w + s.first.l || 1), fin = s.winners.w / (s.winners.w + s.winners.l || 1);
  const clutch = s.winners.w + s.winners.l >= 4 && s.first.w + s.first.l >= 4
    ? fin - first >= .1 ? "🧊 Clutch — wins the winners' game more often than the first game"
    : first - fin >= .1 ? "😬 Final nerves — wins the first game more often than the winners' game" : '' : '';
  const luck = Math.abs(N.luck) >= .5 ? `<p class="muted sm" style="margin:6px 0 0">${N.luck > 0 ? '🍀' : '🙃'} Won <b class="${N.luck > 0 ? 'up' : 'dn'}">${Math.abs(N.luck).toFixed(1)}</b>
    games ${N.luck > 0 ? 'more' : 'fewer'} than their win chances added up to.</p>` : '';
  return `<h3>By game <span class="h-note">games, not rounds</span></h3>
    <table class="pstage"><tr><th class="l">Game</th><th>W–L</th><th>Win%</th></tr>
      ${row('1️⃣ First game', s.first)}${row("🏆 Winners' game", s.winners)}${row("🥉 Losers' game", s.losers)}
      ${row('💪 As favourite', N.fav, 'over 50%')}${row('🐶 As underdog', N.dog, 'under 50%')}</table>
    ${clutch ? `<p class="sm" style="margin:6px 0 0">${clutch}</p>` : ''}${luck}`;
}

/** Best / toughest teammate, favourite opponent and nemesis, plus the last round win. */
const HL_MIN = 4;                                   // games before a teammate or opponent counts
function highlightsHTML(p, N) {
  const rate = s => s.w / (s.w + s.l);
  const pick = (map, better) => {
    const xs = [...map.entries()].filter(([, s]) => s.w + s.l >= HL_MIN);
    if (!xs.length) return null;
    return xs.reduce((a, b) => (better ? rate(b[1]) > rate(a[1]) : rate(b[1]) < rate(a[1]))
      || (rate(b[1]) === rate(a[1]) && b[1].w + b[1].l > a[1].w + a[1].l) ? b : a);
  };
  const tile = (icon, label, x, good) => x ? `<button class="hl ${good ? 'good' : 'bad'}" data-act="detail" data-id="${x[0]}">
      <span class="hl-h">${icon} ${label}</span><b>${esc(name(x[0]))}</b><small>${x[1].w}W–${x[1].l}L · ${pct(x[1].w, x[1].l)}</small></button>` : '';
  const mate = pick(p.partners, true), tough = pick(p.partners, false), prey = pick(p.opp, true), nem = pick(p.opp, false);
  const tiles = [tile('🤝', 'Best teammate', mate, true), tough?.[0] !== mate?.[0] ? tile('🧱', 'Toughest teammate', tough, false) : '',
    tile('🎯', 'Favourite opponent', prey, true), nem?.[0] !== prey?.[0] ? tile('😈', 'Nemesis', nem, false) : ''].join('');
  const last = N.lastWin ? `Last round win: <b>${fmtShort(N.lastWin.date)}</b>${N.since ? ` · ${plural(N.since, 'round')} ago` : ' · the latest round'}`
    : p.rounds ? `No round win yet · ${plural(p.rounds, 'round')} played` : '';
  return `${tiles ? `<h3>Highlights <span class="h-note">${HL_MIN}+ games · tap to open</span></h3><div class="hls">${tiles}</div>` : ''}
    ${last ? `<p class="muted sm" style="margin:8px 0 0">🕰️ ${last}</p>` : ''}`;
}

// ================================================================ Stats → Today: one day's recap
const playDays = S => [...new Set(S.rounds.map(r => dayOf(r.date)))].sort();
function dayRecap(S, day) {
  const rounds = S.rounds.filter(r => dayOf(r.date) === day), P = new Map(), duos = new Map();
  const pp = id => { if (!P.has(id)) P.set(id, { id, rounds: 0, pl: [0, 0, 0, 0], w: 0, l: 0, start: null, end: null }); return P.get(id); };
  let upset = null;
  for (const r of rounds) {
    const info = S.RI.get(r.id);
    r.teams.forEach((t, i) => {
      t.forEach(id => { const x = pp(id); x.rounds++; x.start ??= info.before[id]; x.end = info.after[id]; if (info.placed[i]) x.pl[r.places[i] - 1]++; });
      if (info.placed[i]) { const k = duoKeyOf(t), d = duos.get(k) || { ids: t, n: 0, pl: [0, 0, 0, 0] }; d.n++; d.pl[r.places[i] - 1]++; duos.set(k, d); }
    });
    for (const g of info.games) {
      r.teams[g.w].forEach(id => pp(id).w++); r.teams[g.l].forEach(id => pp(id).l++);
      if (!upset || g.e < upset.g.e) upset = { r, g };
    }
  }
  P.forEach(x => { x.d = x.end - x.start; });
  const mins = rounds.map(roundMins).filter(m => m != null);
  return { day, rounds, P, duos, upset, mins };
}

function todayViewHTML(S) {
  const days = playDays(S);
  if (!days.length) return '';
  const i = Math.min(days.length - 1, Math.max(0, ui.dayAt ?? days.length - 1)), day = days[i], D = dayRecap(S, day);
  const isToday = day === localDay(new Date());
  const ps = dayRank(D), star = ps[0], worst = dayWorst(D);
  const nav = `<div class="day-nav">
      <button class="ghost sm" data-act="dayNav" data-v="-1"${i ? '' : ' disabled'} aria-label="Previous day">◀</button>
      <div><b>${isToday ? 'Today' : WEEKDAY[new Date(day + 'T12:00:00').getDay()]}</b><span class="muted sm">${fmtDay(day + 'T12:00:00')}</span></div>
      <button class="ghost sm" data-act="dayNav" data-v="1"${i < days.length - 1 ? '' : ' disabled'} aria-label="Next day">▶</button></div>`;
  const first = D.rounds[0], last = D.rounds.at(-1);
  const kpis = `<div class="kpis">
      <div class="kpi"><b>${D.rounds.length}</b><span>round${D.rounds.length === 1 ? '' : 's'}</span></div>
      <div class="kpi"><b>${D.P.size}</b><span>players</span></div>
      <div class="kpi"><b>${D.mins.length ? fmtMins(D.mins.reduce((a, b) => a + b, 0)) : '–'}</b><span>${timeOf(first.date)}–${timeOf(last.finished || last.date)}</span></div></div>`;
  const award = (x, cls, title, what) => x ? `<button class="day-star ${cls}" data-act="detail" data-id="${x.id}">
      <span class="ds-h">${title}</span>${cardHTML(x.id, 'chip')}
      <span class="ds-t"><b>${what}</b> · <span class="${x.d >= 0 ? 'up' : 'dn'}">${signed(x.d)} Elo</span> · ${x.w}–${x.l} in games</span></button>` : '';
  const awards = [award(star?.pl[0] ? star : null, '', '⭐ Player of the day', plural(star?.pl[0], 'round win')),
    award(worst, 'worst', '🥄 Spoon of the day', plural(worst?.pl[3], 'last place'))].join('');
  const starCard = awards ? `<div class="day-awards">${awards}</div>` : '';
  const facts = [];
  if (D.upset && D.upset.g.e < UPSET) facts.push(`😱 Upset of the day: <b>${esc(duoName(D.upset.r.teams[D.upset.g.w]))}</b> won with a ${pctTxt(D.upset.g.e)} chance (${timeOf(D.upset.r.date)})`);
  const bd = best([...D.duos.values()], d => d.pl[0]);
  if (bd.v >= 2) facts.push(`🤝 Duo of the day: <b>${nameList(bd.list, d => duoName(d.ids))}</b> — won ${bd.v} rounds together`);
  const hot = best(ps, x => x.w);
  if (hot.v >= 3) facts.push(`🔥 Most games won: <b>${nameList(hot.list)}</b> — ${hot.v}`);
  const up = best(ps, x => x.d), dn = best(ps, x => -x.d);
  if (up.v > 0) facts.push(`📈 Biggest climber: <b>${nameList(up.list)}</b> ${signed(up.v)} Elo`);
  if (dn.v > 0) facts.push(`📉 Biggest drop: <b>${nameList(dn.list)}</b> ${signed(-dn.v)} Elo`);
  if (D.mins.length >= 2) facts.push(`⏱️ Rounds took ${fmtMins(Math.min(...D.mins))}–${fmtMins(Math.max(...D.mins))}, ${fmtMins(D.mins.reduce((a, b) => a + b, 0) / D.mins.length)} on average`);
  const rows = [...ps].sort((a, b) => b.d - a.d).map(x => `<tr class="tap" data-act="detail" data-id="${x.id}">
      <td class="nm l">${esc(name(x.id))}</td><td>${x.rounds}</td><td class="l dist">${distHTML(x.pl) || '–'}</td><td>${x.w}–${x.l}</td>
      <td class="${x.d >= 0 ? 'up' : 'dn'}"><b>${signed(x.d)}</b></td><td class="muted">${Math.round(x.end)}</td></tr>`).join('');
  // the player-of-the-day list sits beside the recap on a wide screen and as a strip above it on a phone
  return `<div class="today-grid"><aside class="today-side">${potdListHTML(S, days, i)}</aside><div class="today-main">${nav}
    ${!isToday && i === days.length - 1 ? '<p class="muted sm" style="margin:-4px 0 10px;text-align:center">No rounds today yet — this is the last day you played.</p>' : ''}
    <section class="card">${kpis}${starCard}
      ${facts.length ? `<div class="lfacts day-facts">${facts.map(f => `<div>${f}</div>`).join('')}</div>` : ''}</section>
    <section class="card"><table class="ranking">
      <tr><th class="l">Player</th><th>Rnds</th><th class="l">Places</th><th>Games</th><th>Elo ±</th><th>Elo</th></tr>${rows}</table>
      <p class="muted sm" style="margin:10px 0 0">Sorted by Elo won or lost this day. Tap a player for details.</p></section>
    <h3>Rounds this day</h3><div class="mh-wrap sheet-hist">${histListHTML(D.rounds, [...D.rounds].reverse(), S, db.me, { compact: true })}</div>
    </div></div>`;
}
/** Keep the open day visible in the player-of-the-day list (it scrolls on its own: sideways on a phone, down beside the recap). */
function showOpenDay() {
  const list = $('.potd-list'), row = list?.querySelector('.potd-row.on');
  if (!row) return;
  if (list.scrollWidth > list.clientWidth) list.scrollLeft = row.offsetLeft - (list.clientWidth - row.offsetWidth) / 2;
  else if (list.scrollHeight > list.clientHeight) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
}
A.dayNav = el => {
  const days = playDays(computeStats());
  ui.dayAt = Math.min(days.length - 1, Math.max(0, (ui.dayAt ?? days.length - 1) + +el.dataset.v)); render(); showOpenDay();
};
A.dayGo = el => {
  const list = $('.potd-list'), keep = list ? [list.scrollLeft, list.scrollTop] : null;
  ui.dayAt = +el.dataset.i; render();
  const nl = $('.potd-list'); if (nl && keep) [nl.scrollLeft, nl.scrollTop] = keep;   // the tapped row stays where it was
  if (window.scrollY > ($('.today-main')?.offsetTop ?? 0)) window.scrollTo({ top: 0, behavior: 'smooth' });
};

/** Player of the day: most round wins that day, then most Elo won. Nobody gets it on a day without a round win. */
const dayRank = D => [...D.P.values()].sort((a, b) => b.pl[0] - a.pl[0] || b.d - a.d);
function dayStar(D) { const s = dayRank(D)[0]; return s && s.pl[0] ? s : null; }
/** Spoon of the day: most last places that day, then most Elo lost. Never the player of the day; nobody on a day without a last place. */
function dayWorst(D) {
  const star = dayStar(D);
  return [...D.P.values()].filter(x => x.pl[3] && x.id !== star?.id).sort((a, b) => b.pl[3] - a.pl[3] || a.d - b.d)[0] || null;
}
const AWARDS = {
  best: { pick: dayStar, icon: '⭐', title: 'Player of the day', top: '👑', run: '🔥', what: x => plural(x.pl[0], 'round win'), none: 'No winner' },
  worst: { pick: dayWorst, icon: '🥄', title: 'Spoon of the day', top: '🥄', run: '🥶', what: x => plural(x.pl[3], 'last place'), none: 'No spoon' },
};

/** Every day's player (or spoon) of the day, newest first, with runs of days in a row and a count per player. */
function potdListHTML(S, days, cur) {
  const mode = AWARDS[ui.potdMode] ? ui.potdMode : 'best', W = AWARDS[mode];
  const list = days.map((day, i) => ({ day, i, D: dayRecap(S, day) })).map(x => ({ ...x, star: W.pick(x.D) }));
  let prev = null, run = 0;
  for (const x of list) { run = x.star && x.star.id === prev ? run + 1 : 1; x.run = x.star ? run : 0; prev = x.star?.id ?? null; }
  const count = new Map(), longest = new Map();
  for (const x of list) if (x.star) { count.set(x.star.id, (count.get(x.star.id) || 0) + 1); longest.set(x.star.id, Math.max(longest.get(x.star.id) || 0, x.run)); }
  const board = [...count.entries()].sort((a, b) => b[1] - a[1] || (longest.get(b[0]) - longest.get(a[0])));
  const bestRun = best([...longest.entries()], ([, v]) => v);
  const tally = board.map(([id, n], k) => `<button class="potd-chip${k === 0 ? ' top' : ''}" data-act="detail" data-id="${id}">
      ${cardIconHTML(id)}${k === 0 ? W.top + ' ' : ''}<b>${esc(name(id))}</b><span>×${n}</span></button>`).join('');
  const rows = [...list].reverse().map(x => {
    const w = new Date(x.day + 'T12:00:00'), s = x.star;
    const streak = x.run >= 2 ? `<span class="potd-run" title="${W.title} ${x.run} days in a row">${W.run} ${x.run}<span class="rl"> in a row</span></span>` : '';
    return `<button class="potd-row${x.i === cur ? ' on' : ''}${x.run >= 2 ? ' hot' : ''}" data-act="dayGo" data-i="${x.i}" aria-label="${esc(fmtDay(x.day + 'T12:00:00'))}">
      <span class="potd-d"><b>${w.getDate()}</b><small>${WEEKDAY[w.getDay()].slice(0, 3)} · ${w.toLocaleDateString(undefined, { month: 'short' })}</small></span>
      ${s ? cardIconHTML(s.id) : '<span class="pci none">–</span>'}
      <span class="potd-w">${s ? `<b>${esc(name(s.id))}</b>${streak}<small>${W.what(s)} of ${x.D.rounds.length} · <span class="${s.d >= 0 ? 'up' : 'dn'}">${signed(s.d)} Elo</span></small>`
        : `<b class="muted">${W.none}</b><small>${plural(x.D.rounds.length, 'round')}</small>`}</span>
      <span class="potd-chev">›</span></button>`;
  }).join('');
  const sw = Object.entries(AWARDS).map(([k, a]) => `<button class="${k === mode ? 'on' : ''}" data-act="potdMode" data-v="${k}">${a.icon} ${k === 'best' ? 'Best' : 'Worst'}</button>`).join('');
  return `<div class="potd-top"><h3 class="potd-h">${W.icon} ${W.title}</h3><div class="potd-sw">${sw}</div></div>
    ${tally ? `<div class="potd-tally">${tally}</div>` : ''}
    ${bestRun.v >= 2 ? `<p class="muted sm potd-best">${W.run} Longest run: <b>${bestRun.list.map(([id]) => esc(name(id))).join(', ')}</b> — ${bestRun.v} play days in a row</p>` : ''}
    <div class="potd-list mode-${mode}">${rows}</div>`;
}
A.potdMode = el => {
  const list = $('.potd-list'), keep = list ? [list.scrollLeft, list.scrollTop] : null;
  ui.potdMode = el.dataset.v; render();
  const nl = $('.potd-list'); if (nl && keep) [nl.scrollLeft, nl.scrollTop] = keep;
};

// ================================================================ Stats → Compare: two players side by side
const CMP_COLORS = ['#16a34a', '#3b82f6'];          // checked for colour-blind separation on the dark card surface
function comparePair(S) {
  const ranked = [...S.P.values()].filter(p => p.rounds).sort(RANKINGS.elo.sort).map(p => p.id);
  let a = ranked.includes(ui.cmpA) ? ui.cmpA : ranked.includes(db.me) ? db.me : ranked[0];
  let b = ranked.includes(ui.cmpB) && ui.cmpB !== a ? ui.cmpB : ranked.find(id => id !== a);
  return { ranked, a, b };
}

/** Both players' Elo after every round, on one shared timeline (a line starts at their first round). */
function compareChartHTML(S, ids) {
  const W = 320, H = 150, L = 34, R = 50, T = 12, B = 18, n = S.rounds.length;
  const series = ids.map(id => { let v = null; return S.rounds.map(r => { const a = S.RI.get(r.id).after[id]; if (a != null) v = a; return v; }); });
  const vals = series.flat().filter(v => v != null), hi = Math.max(...vals, ELO.start) + 10, lo = Math.min(...vals, ELO.start) - 10;
  const x = i => L + (W - L - R) * (n > 1 ? i / (n - 1) : 0), y = v => T + (H - T - B) * (hi - v) / (hi - lo);
  const lines = series.map((s, k) => {
    const pts = s.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean).join(' ');
    return `<polyline points="${pts}" class="cl" style="stroke:${CMP_COLORS[k]}"/>`;
  }).join('');
  // direct labels at the line ends, nudged apart when the two finish close together
  let ends = series.map((s, k) => ({ k, v: s.at(-1), y: y(s.at(-1)) }));
  if (Math.abs(ends[0].y - ends[1].y) < 12) { const [u, d] = ends[0].y < ends[1].y ? [0, 1] : [1, 0], mid = (ends[0].y + ends[1].y) / 2; ends[u].ly = mid - 6; ends[d].ly = mid + 6; }
  const labels = ends.map(e => `<circle cx="${x(n - 1).toFixed(1)}" cy="${e.y.toFixed(1)}" r="4" class="cdot" style="fill:${CMP_COLORS[e.k]}"/>
    <text x="${(x(n - 1) + 8).toFixed(1)}" y="${((e.ly ?? e.y) + 3).toFixed(1)}" class="clab">${Math.round(e.v)}</text>`).join('');
  const hits = S.rounds.map((r, i) => `<rect x="${(x(i) - (W - L - R) / Math.max(1, n - 1) / 2).toFixed(1)}" y="${T}" width="${((W - L - R) / Math.max(1, n - 1)).toFixed(1)}" height="${H - T - B}" class="hit">
    <title>${esc(`${fmtShort(r.date)} ${timeOf(r.date)} · ${ids.map((id, k) => `${name(id)} ${series[k][i] == null ? '–' : Math.round(series[k][i])}`).join(' · ')}`)}</title></rect>`).join('');
  return `<div class="elo-box"><div class="cmp-legend">${ids.map((id, k) => `<span><i style="background:${CMP_COLORS[k]}"></i>${esc(name(id))}</span>`).join('')}</div>
    <svg class="elo-chart cmp-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Elo of both players after every round">
      <line x1="${L}" x2="${W - R}" y1="${y(ELO.start).toFixed(1)}" y2="${y(ELO.start).toFixed(1)}" class="base"/>
      <text x="${L - 5}" y="${(y(ELO.start) + 3).toFixed(1)}" text-anchor="end">${ELO.start}</text>
      ${hi - 10 - ELO.start > 12 ? `<text x="${L - 5}" y="${(y(hi - 10) + 3).toFixed(1)}" text-anchor="end">${Math.round(hi - 10)}</text>` : ''}
      ${ELO.start - lo - 10 > 12 ? `<text x="${L - 5}" y="${(y(lo + 10) + 3).toFixed(1)}" text-anchor="end">${Math.round(lo + 10)}</text>` : ''}
      ${lines}${labels}${hits}
      <text x="${L}" y="${H - 4}" class="ax">${fmtShort(S.rounds[0].date)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end" class="ax">${fmtShort(S.rounds.at(-1).date)} · ${n} rounds</text>
    </svg></div>`;
}

function compareViewHTML(S) {
  const { ranked, a, b } = comparePair(S);
  if (!b) return '<div class="empty-state">Two players need a finished round each to compare.</div>';
  const pa = S.P.get(a), pb = S.P.get(b), Na = playerNumbers(S, a), Nb = playerNumbers(S, b);
  const sel = (k, cur) => `<label class="mh-sel cmp-sel" style="--cc:${CMP_COLORS[k]}"><i></i><select data-cmp="${k}" aria-label="Player ${k + 1}">
      ${ranked.map(id => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(name(id))}</option>`).join('')}</select></label>`;
  const rate = x => x.w + x.l ? x.w / (x.w + x.l) : null;
  const odds = x => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;
  // [label, value A, value B, shown A, shown B, higher is better?, what it means]
  const rows = [
    ['📈 Elo', pa.elo, pb.elo, eloText(pa), eloText(pb), 1,
      `Skill rating right now. Everyone starts at ${ELO.start}; every game moves points from the losers to the winners, more for beating a stronger team.`],
    ['🏔️ Peak Elo', Math.max(...pa.eloHist), Math.max(...pb.eloHist), Math.round(Math.max(...pa.eloHist)), Math.round(Math.max(...pb.eloHist)), 1,
      'The highest Elo they have ever reached.'],
    ['🕹️ Rounds', pa.rounds, pb.rounds, pa.rounds, pb.rounds, 0,
      "Rounds played (2 games each). Not scored: playing more isn't better or worse."],
    ['🥇 Round wins', pa.pl[0], pb.pl[0], pa.pl[0], pb.pl[0], 1,
      'Rounds finished 1st: won the first game, then the winners vs winners game.'],
    ['📏 Avg place', -pa.sum / pa.rounds, -pb.sum / pb.rounds, avg(pa.sum, pa.rounds), avg(pb.sum, pb.rounds), 1,
      'Average finishing place in a round, from 1 (always first) to 4 (always last). Lower is better.'],
    ['🎯 Game win%', rate(pa), rate(pb), pct(pa.w, pa.l), pct(pb.w, pb.l), 1,
      'Share of single games won, out of every game played.'],
    ["🏆 Winners' game", rate(Na.stage.winners), rate(Nb.stage.winners), pct(Na.stage.winners.w, Na.stage.winners.l), pct(Nb.stage.winners.w, Nb.stage.winners.l), 1,
      'Win % in the winners vs winners game, the one that decides 1st place. Shows who delivers in the final.'],
    ['🔥 Best run', pa.streak, pb.streak, `${pa.streak} rnds`, `${pb.streak} rnds`, 1,
      'Most round wins in a row, ever.'],
    ['🍀 vs the odds', Na.luck, Nb.luck, odds(Na.luck), odds(Nb.luck), 1,
      `Before every game Elo gives each team a win chance, e.g. 60%. Adding those chances up gives how many games they "should" have won.
      This is the games they actually won minus that. Plus = beat the odds, minus = fell short.
      <i>${esc(name(a))} ${odds(Na.luck)}: won ${Math.abs(Na.luck).toFixed(1)} games ${Na.luck >= 0 ? 'more' : 'fewer'} than expected.</i>`],
    ...['att', 'def'].filter(k => roleGames(pa[k]) || roleGames(pb[k])).map(k => [`${ROLES[k].icon} ${ROLES[k].name}`,
      roleGames(pa[k]) ? pa[k].elo : null, roleGames(pb[k]) ? pb[k].elo : null,
      roleGames(pa[k]) ? Math.round(pa[k].elo) : '–', roleGames(pb[k]) ? Math.round(pb[k].elo) : '–', 1,
      `${ROLES[k].name} Elo: a separate rating from forced-roles rounds only, from the games where they ${k === 'att' ? 'attacked ⚔️' : 'defended 🛡️'}. – means never played that role.`]),
  ];
  // what a stat means: shows on hover, or on tap on a phone
  const tip = (label, text) => `<button type="button" class="tip" data-act="tip">${label}<i class="ti">i</i><span class="tt" role="tooltip">${text}</span></button>`;
  // better side green ▲, worse side red ▼, a tie or a count that isn't "better" (rounds played) stays plain
  const better = (v, o, good) => !good || v == null || o == null || Math.abs(v - o) < 1e-9 ? 0 : v > o ? 1 : -1;
  const cell = (b, shown) => `<td class="${b > 0 ? 'cmp-win' : b < 0 ? 'cmp-lose' : ''}"><span class="cv">${shown}${b ? `<i class="ar">${b > 0 ? '▲' : '▼'}</i>` : ''}</span></td>`;
  let wa = 0, wb = 0;
  const table = rows.map(([l, va, vb, sa, sb, good, what], i) => {
    const b = better(va, vb, good);
    if (b > 0) wa++; else if (b < 0) wb++;
    // the last rows open their explanation upwards so it isn't hidden behind the phone's bottom bar
    return `<tr${i >= rows.length - 4 ? ' class="tip-up"' : ''}>${cell(b, sa)}<td class="cmp-l">${tip(l, what)}</td>${cell(-b, sb)}</tr>`;
  }).join('');
  const lead = wa === wb ? 'Dead even' : `${esc(name(wa > wb ? a : b))} is ahead`;
  const score = `<div class="cmp-score">
      <div class="cs-top"><b class="cs-n" style="--cc:${CMP_COLORS[0]}">${wa}</b><span>${lead} <span class="muted">· better in ${wa}–${wb} stats</span></span><b class="cs-n" style="--cc:${CMP_COLORS[1]}">${wb}</b></div>
      <div class="cs-bar">${wa ? `<i style="flex:${wa};background:${CMP_COLORS[0]}"></i>` : ''}${wb ? `<i style="flex:${wb};background:${CMP_COLORS[1]}"></i>` : ''}${!wa && !wb ? '<i style="flex:1;background:var(--line)"></i>' : ''}</div></div>`;
  const mate = pa.partners.get(b), vs = pa.opp.get(b) || { w: 0, l: 0 };
  let higher = 0, lower = 0;                                  // rounds both played on different teams: who finished higher
  for (const r of S.rounds) {
    const info = S.RI.get(r.id), ta = r.teams.findIndex(t => t.includes(a)), tb = r.teams.findIndex(t => t.includes(b));
    if (ta < 0 || tb < 0 || ta === tb || !info.placed[ta] || !info.placed[tb]) continue;
    r.places[ta] < r.places[tb] ? higher++ : lower++;
  }
  const an = esc(name(a)), bn = esc(name(b));
  return `<div class="cmp-bar">${sel(0, a)}<button class="ghost sm" data-act="cmpSwap" aria-label="Swap">⇄</button>${sel(1, b)}</div>
    <div class="cmp-cards"><button data-act="detail" data-id="${a}">${cardHTML(a, 'chip')}</button><span class="vs">VS</span><button data-act="detail" data-id="${b}">${cardHTML(b, 'chip')}</button></div>
    <section class="card cmp-vs">
      <div class="cmp-h"><b>${tip('⚔️ Against each other', `Games where they were on opposite teams: won–lost from ${esc(name(a))}'s side. "Finished higher" counts the rounds they both played on different teams and who ended in the better place.`)}</b><span>${vs.w + vs.l ? `<b class="${vs.w >= vs.l ? 'up' : 'dn'}">${vs.w}–${vs.l}</b> in games` : 'never met in a game'}${higher + lower ? ` · finished higher ${higher}–${lower} in ${plural(higher + lower, 'round')}` : ''}</span></div>
      <div class="cmp-h"><b>${tip('🤝 As teammates', 'Rounds the wheel put them in the same team: how many, their average place together, and their games won–lost.')}</b><span>${mate ? `${plural(mate.n, 'round')} · avg place ${avg(mate.sum, mate.n)} · ${mate.w}–${mate.l} in games (${pct(mate.w, mate.l)})` : 'never drawn together'}</span></div>
    </section>
    <section class="card">${score}<table class="cmp-t"><tr><th>${an}</th><th class="cmp-l"></th><th>${bn}</th></tr>${table}</table>
      <p class="muted sm" style="margin:8px 0 0"><span class="up">▲ better</span> · <span class="dn">▼ worse</span> · <i class="ti">i</i> hover or tap a stat to see what it means.</p></section>
    <h3>Elo over time</h3>${compareChartHTML(S, [a, b])}`;
}
/** Tap a stat name to open its explanation (phones have no hover); tapping it again or anywhere else closes it. */
A.tip = el => {
  const open = !el.classList.contains('open');
  document.querySelectorAll('.tip.open').forEach(t => t.classList.remove('open'));
  if (open) el.classList.add('open');
};
document.addEventListener('click', e => { if (!e.target.closest('.tip')) document.querySelectorAll('.tip.open').forEach(t => t.classList.remove('open')); });
A.cmpSwap = () => { const S = computeStats(), { a, b } = comparePair(S); ui.cmpA = b; ui.cmpB = a; render(); };
A.cmpWith = el => { ui.cmpA = db.me; ui.cmpB = el.dataset.id; ui.statsView = 'compare'; ui.tab = 'stats'; ui.detail = null; render(); window.scrollTo(0, 0); };
document.addEventListener('change', e => {
  if (!e.target.matches?.('[data-cmp]')) return;
  const { a, b } = comparePair(computeStats()), v = e.target.value;
  if (e.target.dataset.cmp === '0') { ui.cmpA = v; ui.cmpB = v === b ? a : b; } else { ui.cmpB = v; ui.cmpA = v === a ? b : a; }
  render();
});
