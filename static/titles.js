'use strict';
// Title medals: only one holder at a time (both players for duo titles). They hang on the holder's card
// automatically and move to whoever beats the holder; a tie keeps a title where it is. Every finished round
// is replayed in order (with the Elo of every game from computeStats), which also gives each title's reign history.
//   bad: an embarrassing title.   derived: worn by someone, but held/announced through another title.

const signedElo = v => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}`;
const signPct = v => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}%`;
const TITLES = [
  { id: 't_king',       icon: '🐐', name: 'G.O.A.T.',        desc: 'Most round wins',                                     fmt: v => `${v} wins` },
  { id: 't_top',        icon: '👑', name: 'Top Rated',       desc: 'Highest Elo right now (10+ games)',                   fmt: v => `${v} Elo` },
  { id: 't_peak',       icon: '🏔️', name: 'Peak Performer',  desc: 'Highest Elo anyone has ever reached',                 fmt: v => `peak ${v}` },
  { id: 't_sniper',     icon: '🎯', name: 'Sniper',          desc: 'Best game win rate (20+ games)',                      fmt: v => `${v}% wins` },
  { id: 't_consistent', icon: '📏', name: 'Mr. Consistent',  desc: 'Best average place (10+ rounds)',                     fmt: v => `avg place ${v}` },
  { id: 't_fire',       icon: '🔥', name: 'On Fire',         desc: 'Most games won in a row, ever',                       fmt: v => `${v} games in a row` },
  { id: 't_cold',       icon: '🥶', name: 'Cold Streak',     desc: 'Most games lost in a row, ever',                      fmt: v => `${v} games lost in a row`, bad: true },
  { id: 't_rising',     icon: '🌠', name: 'Rising Star',     desc: 'Biggest Elo gain over the last 10 games (15+ games)', fmt: v => `${v} Elo in 10 games` },
  { id: 't_falling',    icon: '☄️', name: 'Falling Star',    desc: 'Biggest Elo drop over the last 10 games (15+ games)', fmt: v => `${v} Elo in 10 games`, bad: true },
  { id: 't_slayer',     icon: '🗡️', name: 'Giant Slayer',    desc: 'Most upset wins (won with under a 40% chance)',       fmt: v => `${v} upsets` },
  { id: 't_bottler',    icon: '🍾', name: 'The Bottler',     desc: 'Most losses as the big favourite (65%+ chance)',      fmt: v => `${v} bottled`, bad: true },
  { id: 't_charm',      icon: '🍀', name: 'Lucky Charm',     desc: 'Teammates win more than usual with them (10+ games)', fmt: v => `partners win ${v}` },
  { id: 't_anchor',     icon: '⚓', name: 'The Anchor',      desc: 'Teammates win less than usual with them (10+ games)', fmt: v => `partners win ${v}`, bad: true },
  { id: 't_coaster',    icon: '🎢', name: 'Rollercoaster',   desc: 'Biggest gap between their highest and lowest Elo',    fmt: v => `${v} Elo range` },
  { id: 't_nemesis',    icon: '😈', name: 'Nemesis',         desc: 'Most one-sided head-to-head (5+ games, 65%+ wins)',   fmt: v => `${v} head-to-head`,
    who: ids => `${name(ids[0])} owns ${name(ids[1])}` },
  { id: 't_victim',     icon: '🥊', name: 'Punching Bag',    desc: 'On the losing end of the Nemesis rivalry',            fmt: v => `${v} head-to-head`, bad: true, derived: true },
  { id: 't_duo',        icon: '🤝', name: 'Dream Team',      desc: 'Best duo game win rate (3+ rounds together)',         fmt: v => `${v}% wins` },
  { id: 't_disaster',   icon: '💀', name: 'Disaster Duo',    desc: 'Worst duo game win rate (3+ rounds together)',        fmt: v => `${v}% wins`, bad: true },
  { id: 't_addict',     icon: '🕹️', name: 'Addicted',        desc: 'Most rounds played',                                  fmt: v => `${v} rounds` },
  { id: 't_spoon',      icon: '🥄', name: 'Spoon Collector', desc: 'Most last places',                                    fmt: v => `${v} last places`, bad: true },
  { id: 't_bench',      icon: '🪑', name: 'Bench King',      desc: 'Most times sat out',                                  fmt: v => `${v} sit-outs` },
].map(t => ({ ...t, isTitle: true }));
const TITLE_BY_ID = Object.fromEntries(TITLES.map(t => [t.id, t]));
// Counting titles and the minimum needed before anyone gets them.
const COUNT_TITLES = { t_king: 2, t_addict: 5, t_spoon: 2, t_bench: 2, t_slayer: 2, t_bottler: 2 };
const NEMESIS_MIN_MATCHES = 5, NEMESIS_MIN_RATE = .65;
const FIRE_MIN = 3, COLD_MIN = 5;              // games in a row before the On Fire / Cold Streak record counts
const UPSET_CHANCE = .4, BOTTLE_CHANCE = .65;  // a win under 40% is an upset; a loss over 65% is bottled
const TOP_MIN_GAMES = 10, SNIPER_MIN_GAMES = 20, CONSISTENT_MIN_ROUNDS = 10, CHARM_MIN_GAMES = 10, FORM_GAMES = 10, FORM_MIN_GAMES = 15;
const COASTER_MIN = 50;
// Live streak auras: the longest *current* run of games won / lost (ties share it) sets a card on fire / freezes it.
const HOT_NOW_MIN = 3, COLD_NOW_MIN = 3;

let titleCache = { db: null, res: null };

function titleState() {
  if (titleCache.db === db) return titleCache.res;
  const S = computeStats(), rounds = S.rounds;
  const holders = {}, count = Object.fromEntries(Object.keys(COUNT_TITLES).map(t => [t, {}]));
  const gameWins = {}, gameLosses = {}, P = {}, D = {}, H = {};
  const reigns = {};          // title -> { cur: {key, ids, start, rounds}, best: {ids, ms, rounds, current} }
  let hotRecord = 0, coldRecord = 0, peakRecord = ELO.start;
  // per player: rounds, place sum, games won/lost, Elo after every game, lowest/highest Elo, partners' Elo vs their usual
  const pl = id => (P[id] ||= { id, rounds: 0, sum: 0, w: 0, l: 0, elo: [ELO.start], dSum: 0, lo: ELO.start, hi: ELO.start, charm: 0, charmN: 0 });
  const duoKey = team => [...team].sort().join('|');
  const inc = (t, id) => { count[t][id] = (count[t][id] || 0) + 1; };
  const rate = o => o.w / (o.w + o.l);
  const games = p => p.w + p.l;
  const pickBest = (items, score, tie) => items.reduce((b, x) => !b || score(x) > score(b) + 1e-9
    || (Math.abs(score(x) - score(b)) < 1e-9 && tie(x) > tie(b)) ? x : b, null);
  const closeReign = (t, endMs, current) => {
    const r = reigns[t], cur = r?.cur;
    if (!cur) return;
    const ms = endMs - cur.start, best = r.best;
    if (!best || ms > best.ms || (ms === best.ms && cur.rounds > best.rounds)) r.best = { ids: cur.ids, ms, rounds: cur.rounds, current };
  };

  for (const r of rounds) {
    const touched = [], at = new Date(r.date).getTime(), info = S.RI.get(r.id);
    r.teams.forEach((team, i) => {
      const place = r.places[i], d = (D[duoKey(team)] ||= { ids: [...team].sort(), n: 0, w: 0, l: 0 });
      if (!info.placed[i]) return;                       // deciding game didn't count: the round isn't in their stats
      d.n++;
      for (const id of team) {
        const p = pl(id);
        touched.push(id); p.rounds++; p.sum += place; inc('t_addict', id);
        if (place === 1) inc('t_king', id);
        if (place === 4) inc('t_spoon', id);
      }
    });
    for (const id of r.sitOut || []) { touched.push(id); inc('t_bench', id); }
    for (const g of info.games) {
      const W = r.teams[g.w], L = r.teams[g.l];
      D[duoKey(W)].w++; D[duoKey(L)].l++;
      for (const w of W) for (const l of L) {            // head-to-head between opponents
        const [a, b] = [w, l].sort(), h = (H[a + '|' + b] ||= { a, b, aw: 0, bw: 0 });
        w === a ? h.aw++ : h.bw++;
      }
      if (g.e < UPSET_CHANCE) W.forEach(id => inc('t_slayer', id));
      if (1 - g.e > BOTTLE_CHANCE) L.forEach(id => inc('t_bottler', id));
      // Lucky Charm: did each teammate win this game more often than they usually do (their win rate so far)?
      for (const team of [W, L]) for (const id of team) for (const mate of team) {
        if (mate === id) continue;
        const m = pl(mate), usual = games(m) ? m.w / games(m) : .5;
        pl(id).charm += (team === W ? 1 : 0) - usual; pl(id).charmN++;
      }
      for (const [team, won] of [[W, true], [L, false]]) for (const id of team) {
        const p = pl(id), e = p.elo.at(-1) + g.d[id];
        won ? p.w++ : p.l++;
        p.dSum += g.d[id]; p.elo.push(e); p.lo = Math.min(p.lo, e); p.hi = Math.max(p.hi, e);
        if (e > peakRecord) { peakRecord = e; holders.t_peak = { ids: [id], value: Math.round(e) }; }
        gameWins[id] = won ? (gameWins[id] || 0) + 1 : 0;
        gameLosses[id] = won ? 0 : (gameLosses[id] || 0) + 1;
        if (gameWins[id] >= FIRE_MIN && gameWins[id] > hotRecord) { hotRecord = gameWins[id]; holders.t_fire = { ids: [id], value: hotRecord }; }
        if (gameLosses[id] >= COLD_MIN && gameLosses[id] > coldRecord) { coldRecord = gameLosses[id]; holders.t_cold = { ids: [id], value: coldRecord }; }
      }
    }
    // counting titles: the holder keeps it unless strictly beaten
    for (const [t, min] of Object.entries(COUNT_TITLES)) {
      const c = count[t], h = holders[t];
      let top = null;
      for (const id of touched) if ((c[id] || 0) >= min && (!top || c[id] > c[top])) top = id;
      if (top && (!h || c[top] > c[h.ids[0]])) holders[t] = { ids: [top] };
      if (holders[t]) holders[t].value = c[holders[t].ids[0]];
    }
    // "best right now" titles: on an exact tie the current holder keeps it, otherwise the bigger sample wins
    const duos = Object.values(D).filter(d => d.n >= 3), ps = Object.values(P);
    const held = (t, ids) => holders[t]?.ids.join('|') === ids.join('|');
    const set = (t, x, ids, value) => { if (x) holders[t] = { ids, value }; else delete holders[t]; };
    const best = (t, items, score, value, size = games) => {
      const x = pickBest(items, score, p => held(t, p.ids || [p.id]) ? 1e9 : size(p));
      set(t, x, x && (x.ids || [x.id]), x && value(x));
    };
    const dream = pickBest(duos, rate, d => held('t_duo', d.ids) ? 1e9 : d.n);
    const disaster = pickBest(duos, d => -rate(d), d => held('t_disaster', d.ids) ? 1e9 : d.n);
    set('t_duo', dream, dream?.ids, dream && Math.round(rate(dream) * 100));
    set('t_disaster', disaster && disaster !== dream ? disaster : null, disaster?.ids, disaster && Math.round(rate(disaster) * 100));
    best('t_sniper', ps.filter(p => games(p) >= SNIPER_MIN_GAMES), rate, p => Math.round(rate(p) * 100));
    best('t_top', ps.filter(p => games(p) >= TOP_MIN_GAMES), p => p.elo.at(-1), p => Math.round(p.elo.at(-1)));
    best('t_consistent', ps.filter(p => p.rounds >= CONSISTENT_MIN_ROUNDS), p => -p.sum / p.rounds, p => (p.sum / p.rounds).toFixed(2), p => p.rounds);
    const form = p => p.elo.at(-1) - p.elo.at(-1 - FORM_GAMES);
    const formers = ps.filter(p => games(p) >= FORM_MIN_GAMES);
    best('t_rising', formers.filter(p => form(p) > .5), form, p => signedElo(form(p)));
    best('t_falling', formers.filter(p => form(p) < -.5), p => -form(p), p => signedElo(form(p)));
    const charm = p => p.charm / p.charmN, charmers = ps.filter(p => games(p) >= CHARM_MIN_GAMES);
    best('t_charm', charmers.filter(p => charm(p) >= .005), charm, p => signPct(charm(p)));
    best('t_anchor', charmers.filter(p => charm(p) <= -.005), p => -charm(p), p => signPct(charm(p)));
    best('t_coaster', ps.filter(p => p.hi - p.lo >= COASTER_MIN), p => p.hi - p.lo, p => Math.round(p.hi - p.lo));
    // Nemesis: biggest win margin over one opponent; ids = [the one who owns, the one who is owned]
    const rivalries = Object.values(H).flatMap(h => [{ o: h.a, v: h.b, w: h.aw, l: h.bw }, { o: h.b, v: h.a, w: h.bw, l: h.aw }])
      .filter(x => x.w + x.l >= NEMESIS_MIN_MATCHES && x.w / (x.w + x.l) >= NEMESIS_MIN_RATE);
    const nem = pickBest(rivalries, x => x.w - x.l, x => held('t_nemesis', [x.o, x.v]) ? 1e9 : x.w / (x.w + x.l));
    set('t_nemesis', nem, nem && [nem.o, nem.v], nem && `${nem.w}–${nem.l}`);
    // reigns: a new holder starts a reign; the old one's length is kept if it is a record
    for (const t of TITLES) {
      if (t.derived) continue;
      const key = holders[t.id]?.ids.join('|') || '';
      const rg = (reigns[t.id] ||= { cur: null, best: null });
      if ((rg.cur?.key || '') !== key) {
        closeReign(t.id, at, false);
        rg.cur = key ? { key, ids: holders[t.id].ids, start: at, rounds: 0 } : null;
      }
      if (rg.cur) rg.cur.rounds++;
    }
  }
  for (const t of Object.keys(reigns)) closeReign(t, Date.now(), true);

  // The Nemesis rivalry gives each side its own medal.
  const nem = holders.t_nemesis;
  if (nem) holders.t_victim = { ids: [nem.ids[1]], value: nem.value.split('–').reverse().join('–'), by: nem.ids[0] };
  const byPlayer = new Map();
  const give = (id, t) => { if (!byPlayer.has(id)) byPlayer.set(id, []); byPlayer.get(id).push(t); };
  for (const t of TITLES) {
    const h = holders[t.id];
    if (!h) continue;
    if (t.id === 't_nemesis') give(h.ids[0], { ...t, desc: `owns ${name(h.ids[1])} ${h.value}` });
    else if (t.id === 't_victim') give(h.ids[0], { ...t, desc: `owned by ${name(h.by)} ${h.value}` });
    else h.ids.forEach(id => give(id, h.value != null ? { ...t, val: t.fmt(h.value) } : t));
  }
  const longest = Object.fromEntries(Object.entries(reigns).filter(([, r]) => r.best).map(([t, r]) => [t, r.best]));
  // Current game streaks of active players: the longest run of wins burns, the longest run of losses freezes.
  const live = (map, min) => {
    const act = Object.entries(map).filter(([id]) => playerById(id)?.active !== false);
    const top = Math.max(0, ...act.map(([, v]) => v));
    return top >= min ? { ids: act.filter(([, v]) => v === top).map(([id]) => id), n: top } : null;
  };
  const hotNow = live(gameWins, HOT_NOW_MIN), coldNow = live(gameLosses, COLD_NOW_MIN);
  titleCache = { db, res: { holders, byPlayer, longest, hotNow, coldNow } };
  return titleCache.res;
}
const titlesOf = id => titleState().byPlayer.get(id) || [];
function auraOf(id) {
  const { hotNow, coldNow } = titleState();
  return hotNow?.ids.includes(id) ? 'hot' : coldNow?.ids.includes(id) ? 'cold' : '';
}
function streakNowHTML() {
  const { hotNow, coldNow } = titleState();
  const who = s => esc(s.ids.map(name).join(' & '));
  return `<div class="nowbar">
    <div class="now hot">🔥 ${hotNow ? `<b>${who(hotNow)}</b> — ${hotNow.n} games won in a row` : '<span class="muted">Nobody on a winning streak</span>'}
      <small>Longest current winning run (${HOT_NOW_MIN}+ games) · their cards are on fire</small></div>
    <div class="now cold">🥶 ${coldNow ? `<b>${who(coldNow)}</b> — ${coldNow.n} games lost in a row` : '<span class="muted">Nobody frozen</span>'}
      <small>Longest current losing run (${COLD_NOW_MIN}+ games) · their cards are frozen</small></div>
  </div>`;
}
const holderNames = (h, t) => t?.who ? t.who(h.ids) : h.ids.map(name).join(' & ');
function fmtReign(ms) {
  const h = ms / 36e5;
  if (h < 1) return 'under an hour';
  if (h < 24) return `${Math.floor(h)} hour${h >= 2 ? 's' : ''}`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? 's' : ''}`;
}

// ------------------------------------------------------------ announcements
const titleSnapshot = () => Object.fromEntries(TITLES.map(t => [t.id, (titleState().holders[t.id]?.ids || []).join('|')]));

function announceTitles(before) {
  const now = titleSnapshot(), { holders } = titleState(), lines = [];
  for (const t of TITLES) {
    if (t.derived || !now[t.id] || now[t.id] === before[t.id]) continue;
    const ids = now[t.id].split('|');
    let text;
    if (t.id === 't_nemesis') text = `<b>${esc(name(ids[0]))}</b> is now <b>${esc(name(ids[1]))}</b>'s <b class="an-t">Nemesis</b>! (${holders.t_nemesis.value})`;
    else {
      const who = ids.map(name).join(' & '), from = before[t.id] ? before[t.id].split('|').map(name).join(' & ') : '';
      text = `<b>${esc(who)}</b> ${ids.length > 1 ? 'take' : 'takes'} <b class="an-t">${t.name}</b>${from ? ` from ${esc(from)}` : ''}!`;
    }
    lines.push(`<div class="an-line"><span class="pcw an-medal">${medalHTML(t)}</span><span>${text}</span></div>`);
  }
  if (!lines.length) return;
  let el = $('#announce');
  if (!el) { el = document.createElement('div'); el.id = 'announce'; el.dataset.act = 'closeAnnounce'; document.body.appendChild(el); }
  el.innerHTML = `<div class="an-card"><div class="an-h">📣 Title change${lines.length > 1 ? 's' : ''}!</div>${lines.join('')}</div>`;
  el.className = 'show';
  clearTimeout(announceTitles.t);
  announceTitles.t = setTimeout(() => { el.className = ''; }, 9000);
}

// ------------------------------------------------------------ Stats → Titles
function titleTileHTML(t, i, holders, longest) {
  const h = holders[t.id], rec = longest[t.id];
  return `<div class="tt${t.bad ? ' bad' : ''}${h ? '' : ' empty'}"${h?.ids.length === 1 ? ` data-act="detail" data-id="${h.ids[0]}"` : ''}>
    <div class="tt-top"><span class="tt-medal pcw">${medalHTML(t, i)}</span><span class="tt-name"><b>${t.name}</b><small>${t.desc}</small></span></div>
    <div class="tt-who">${h ? `<b>${esc(holderNames(h, t))}</b><span>${t.fmt(h.value)}</span>` : '<span class="muted">Up for grabs</span>'}</div>
    ${rec ? `<div class="tt-rec">⏳ Longest reign: <b>${esc(holderNames(rec, t))}</b> · ${fmtReign(rec.ms)}${rec.current ? ' <span class="live-tag">holding</span>' : ''}</div>` : ''}
  </div>`;
}
function titlesViewHTML() {
  const { holders, longest } = titleState(), list = TITLES.filter(t => !t.derived);
  const grid = bad => list.filter(t => !!t.bad === bad).map(t => titleTileHTML(t, TITLES.indexOf(t), holders, longest)).join('');
  return `${streakNowHTML()}
  <h3 class="tt-h">🏆 Glory <span>beat the holder to take it</span></h3><div class="ttgrid">${grid(false)}</div>
  <h3 class="tt-h">😬 Shame <span>nobody wants these</span></h3><div class="ttgrid">${grid(true)}</div>`;
}

/** Title section for a player's stats sheet. */
function playerTitlesHTML(id) {
  const { longest } = titleState(), mine = titlesOf(id);
  // For the Nemesis rivalry only the one doing the owning gets the reign record.
  const records = TITLES.filter(x => x.who ? longest[x.id]?.ids[0] === id : longest[x.id]?.ids.includes(id));
  const { hotNow, coldNow } = titleState(), aura = auraOf(id);
  const now = aura === 'hot' ? `<div class="sk sk-hot">🔥 On fire: ${hotNow.n} games won in a row</div>`
    : aura === 'cold' ? `<div class="sk sk-cold">🥶 Frozen: ${coldNow.n} games lost in a row</div>` : '';
  if (!mine.length && !records.length && !now) return '';
  const tag = x => `<span class="ptag${x.bad ? ' bad' : ''}">${x.icon} ${x.name}${x.id === 't_nemesis' || x.id === 't_victim' ? ` · ${esc(x.desc)}` : ''}</span>`;
  return `<h3>Titles</h3><div class="ptitles">${now}
    ${mine.length ? `<div>Holds: ${mine.map(tag).join('')}</div>` : ''}
    ${records.length ? `<div>⏳ Longest reign: ${records.map(x => `<span class="ptag">${x.icon} ${x.name} · ${fmtReign(longest[x.id].ms)}</span>`).join('')}</div>` : ''}
  </div>`;
}

A.closeAnnounce = () => { $('#announce').className = ''; };
