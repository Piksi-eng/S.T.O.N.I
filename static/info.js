'use strict';
// Info tab: how Elo is worked out (an SVG with the formula and a worked example) and every other number the app shows.
// The example is computed with the same ELO constants and eloExpect() as the stats, so it stays right if they change.

function eloFormulaSVG() {
  const ra = 1600, rb = 1500, ea = eloExpect(ra, rb), k = ELO.k;
  const dA = k * (1 - ea), dB = k * ea, bar = 300 * ea;
  const f2 = v => v.toFixed(2), f1 = v => v.toFixed(1);
  const sub = (s, rest) => `<tspan dy="5" font-size="12">${s}</tspan><tspan dy="-5">${rest}</tspan>`;   // subscript, then back up
  return `<svg class="ix-svg" viewBox="0 0 340 650" role="img" aria-label="Elo formula: team rating, win chance, points won and lost, with an example">
  <rect class="ix-box" x="1" y="1" width="338" height="92" rx="12"/>
  <text class="ix-h" x="18" y="24">① TEAM RATING</text>
  <text class="ix-t ix-big" x="18" y="58">R${sub('team', ' = (R')}${sub('1', ' + R')}${sub('2', ') ÷ 2')}</text>
  <text class="ix-m" x="18" y="81">R = Elo · a team is the average of its two players</text>

  <rect class="ix-box" x="1" y="103" width="338" height="128" rx="12"/>
  <text class="ix-h" x="18" y="126">② WIN CHANCE (before the game)</text>
  <text class="ix-t ix-big" x="18" y="176">E${sub('W', ' =')}</text>
  <text class="ix-t ix-big" x="200" y="160" text-anchor="middle">1</text>
  <line class="ix-ln" x1="84" y1="168" x2="318" y2="168"/>
  <text class="ix-t ix-big" x="200" y="196" text-anchor="middle">1 + 10<tspan dy="-10" font-size="13">(R<tspan dy="3" font-size="10">L</tspan><tspan dy="-3"> − R</tspan><tspan dy="3" font-size="10">W</tspan><tspan dy="-3">) ÷ ${ELO.scale}</tspan></tspan></text>
  <text class="ix-m" x="18" y="220">W = winning team · L = losing team · E from 0 to 1</text>

  <rect class="ix-box" x="1" y="241" width="338" height="120" rx="12"/>
  <text class="ix-h" x="18" y="264">③ POINTS</text>
  <text class="ix-t ix-big" x="18" y="298">Δ = K × (1 − E${sub('W', ')')}</text>
  <text x="18" y="324"><tspan class="ix-a">Each winner +Δ</tspan><tspan class="ix-m">  ·  </tspan><tspan class="ix-d">Each loser −Δ</tspan></text>
  <text class="ix-m" x="18" y="348">K = ${ELO.kNew} for a player's first ${ELO.newGames} games, then K = ${ELO.k}</text>

  <rect class="ix-box ix-ex" x="1" y="371" width="338" height="276" rx="12"/>
  <text class="ix-h" x="18" y="394">EXAMPLE</text>
  <text class="ix-t" x="18" y="422"><tspan class="ix-ta" font-weight="700">Team A</tspan>  1650 + 1550 → <tspan font-weight="700">${ra}</tspan></text>
  <text class="ix-t" x="18" y="446"><tspan class="ix-tb" font-weight="700">Team B</tspan>  1450 + 1550 → <tspan font-weight="700">${rb}</tspan></text>
  <text class="ix-t" x="18" y="478" font-size="14">E<tspan dy="4" font-size="10">A</tspan><tspan dy="-4"> = 1 ÷ (1 + 10</tspan><tspan dy="-7" font-size="11">(${rb} − ${ra}) ÷ ${ELO.scale}</tspan><tspan dy="7">) = </tspan><tspan font-weight="700">${f2(ea)}</tspan></text>
  <rect class="ix-ba" x="20" y="490" width="${bar.toFixed(1)}" height="14" rx="3"/>
  <rect class="ix-bb" x="${(20 + bar).toFixed(1)}" y="490" width="${(300 - bar).toFixed(1)}" height="14" rx="3"/>
  <text class="ix-m" x="20" y="522">A ${pctTxt(ea)} favourite</text>
  <text class="ix-m" x="320" y="522" text-anchor="end">B ${pctTxt(1 - ea)}</text>
  <text class="ix-t" x="18" y="554"><tspan class="ix-ta" font-weight="700">A wins</tspan> (expected): Δ = ${k} × ${f2(1 - ea)} = ${f1(dA)}</text>
  <text x="34" y="576"><tspan class="ix-a">A +${Math.round(dA)} each</tspan><tspan class="ix-m">  ·  </tspan><tspan class="ix-d">B −${Math.round(dA)} each</tspan></text>
  <text class="ix-t" x="18" y="608"><tspan class="ix-tb" font-weight="700">B wins</tspan> (upset): Δ = ${k} × ${f2(ea)} = ${f1(dB)}</text>
  <text x="34" y="630"><tspan class="ix-a">B +${Math.round(dB)} each</tspan><tspan class="ix-m">  ·  </tspan><tspan class="ix-d">A −${Math.round(dB)} each</tspan></text>
</svg>`;
}

const infoRow = (title, formula, text) => `<div class="ix-row"><b>${title}</b>${formula ? `<code>${formula}</code>` : ''}<p>${text}</p></div>`;

function viewInfo() {
  return `<section class="card"><h2>📈 How Elo works</h2>
    <p class="muted sm" style="margin:0 0 10px">Everyone starts at ${ELO.start}. Every game counts: game 1, game 2, the winners' game and the losers' game.</p>
    ${eloFormulaSVG()}
    <p class="muted sm" style="margin:10px 0 0">Beating a stronger team pays more; losing as the favourite costs more.
      A team ${ELO.scale} points stronger is expected to win about ${pctTxt(eloExpect(ELO.scale, 0))} of the time.
      Sitting out and games marked "doesn't count" change nothing.</p>
  </section>

  <section class="card"><h2>🏁 A round</h2>
    ${infoRow('Places', 'Game 1 + Game 2 → winners play for 🥇/🥈, losers play for 🥉/🥄',
      'A team whose deciding game was marked "doesn\'t count" gets no place for that round.')}
  </section>

  <section class="card"><h2>📊 Stats → Players</h2>
    ${infoRow('Win%', 'games won ÷ games played × 100', 'Each round is 2 games per player.')}
    ${infoRow('Avg place', 'sum of places ÷ rounds placed', '1.00 is perfect, 4.00 is the spoon every time.')}
    ${infoRow('Last 10', 'Elo now − Elo 10 games ago', 'Form: how much they gained or lost over their last 10 games.')}
    ${infoRow('Streak', 'W n / L n', 'The current run of games won (Elo going up) or lost (Elo going down).')}
    ${infoRow('Peak', 'highest Elo after any game', '')}
    ${infoRow('🆕 new x/' + ELO.newGames, `K = ${ELO.kNew} until ${ELO.newGames} games`, 'New players move faster so they reach their real level sooner.')}
  </section>

  <section class="card"><h2>🎲 Odds &amp; luck</h2>
    ${infoRow('Win odds (live)', 'E<sub>W</sub> from ② for each game',
      'While a round is played, the chance of each place adds up every way the remaining games can go, each weighted by its Elo odds.')}
    ${infoRow('Favourite / underdog', 'favourite: E &gt; 50% · underdog: E &lt; 50%', '')}
    ${infoRow('Upset', `winner had E &lt; ${pctTxt(UPSET)}`, '')}
    ${infoRow('Elo called it', 'games the favourite won ÷ games with a favourite', 'How often the higher rated team won.')}
    ${infoRow('🍀 vs the odds', 'Σ (result − own win chance)', 'result is 1 for a win and 0 for a loss. Plus = won more than their odds said, minus = fewer.')}
  </section>

  <section class="card"><h2>⚔️🛡️ Attack / Defense Elo</h2>
    ${infoRow('Team rating', 'R<sub>team</sub> = (Attack of ⚔️ + Defense of 🛡️) ÷ 2',
      `Only rounds played with Forced roles count. Then the same ② and ③ move each player's rating for the role they played
      (K ${ELO.kNew} for the first ${ELO.newGames} games in that role, then ${ELO.k}).`)}
    ${infoRow('Main Elo', '', 'Unchanged by roles: it still counts every game and is what the odds, titles and rankings use.')}
  </section>

  <section class="card"><h2>🧮 Why the total isn't always ${ELO.start} × players</h2>
    <p class="sm" style="margin:0">Winners gain and losers drop by K × (1 − E<sub>W</sub>), each with their <i>own</i> K. If everyone
      in a game has the same K, what the winners gain is exactly what the losers drop. When a new player (K ${ELO.kNew}) plays
      against settled players (K ${ELO.k}), the two sides move by different amounts, so a little Elo appears or disappears.
      Once everyone has ${ELO.newGames}+ games the total stops changing.</p>
  </section>
  <p class="muted sm" style="text-align:center">Titles and badges show their own rule next to them.</p>`;
}
