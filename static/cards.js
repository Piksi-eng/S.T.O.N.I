'use strict';
// Player cards, badges and the "Me" profile tab. Shares globals with app.js (db, ui, api, render…).

// ------------------------------------------------------------ badges
// prog(stats) -> [current, target]; a badge is earned when current >= target.
const BADGES = [
  { id: 'founder',   icon: '🏗️', name: 'Founding Member',       desc: 'Was there for the very first round', prog: s => [s.founder ? 1 : 0, 1] },
  { id: 'first_win', icon: '🩸', name: 'First Blood',           desc: "Win the day's first round 3 times",   prog: s => [s.openers, 3] },
  { id: 'contender', icon: '💪', name: 'Contender',             desc: 'Win 5 rounds',                       prog: s => [s.titles, 5] },
  { id: 'champion',  icon: '👑', name: 'Champion',              desc: 'Win 15 rounds',                      prog: s => [s.titles, 15] },
  { id: 'legend',    icon: '🌟', name: 'Legend',                desc: 'Win 30 rounds',                      prog: s => [s.titles, 30] },
  { id: 'hof',       icon: '🏛️', name: 'Hall of Fame',          desc: 'Win 50 rounds',                      prog: s => [s.titles, 50] },
  { id: 'hattrick',  icon: '🎩', name: 'Hat-trick',             desc: 'Win 3 rounds in a row',              prog: s => [s.streak, 3] },
  { id: 'duo',       icon: '🤝', name: 'Dynamic Duo',           desc: 'Win 3 rounds with the same partner', prog: s => [s.bestPartnerTitles, 3] },
  { id: 'comeback',  icon: '🔄', name: 'Comeback Kid',          desc: 'Win a round right after finishing last', prog: s => [s.comebacks, 1] },
  { id: 'sharp',     icon: '🎯', name: 'Sharpshooter',          desc: 'Reach 70%+ game wins (after 20+ games) — yours to keep', prog: s => [s.sharpHit ? 1 : 0, 1] },
  { id: 'regular',   icon: '🎖️', name: 'Regular',               desc: 'Play 10 rounds',                     prog: s => [s.rounds, 10] },
  { id: 'ironman',   icon: '🦾', name: 'Iron Man',              desc: 'Play 50 rounds',                     prog: s => [s.rounds, 50] },
  { id: 'butterfly', icon: '🦋', name: 'Social Butterfly',      desc: 'Team up with 8 different players',   prog: s => [s.partners.size, 8] },
  { id: 'climber',   icon: '📈', name: 'Climber',               desc: 'Reach 1600 Elo',                     prog: s => [Math.round(s.peak), 1600] },
  { id: 'elite',     icon: '💎', name: 'Elite',                 desc: 'Reach 1700 Elo',                     prog: s => [Math.round(s.peak), 1700] },
  { id: 'grandmaster', icon: '🌌', name: 'Grandmaster',         desc: 'Reach 1800 Elo',                     prog: s => [Math.round(s.peak), 1800] },
  { id: 'summit',    icon: '🚩', name: 'Summit',                desc: 'Be #1 in Elo (10+ games)',           prog: s => [s.summit ? 1 : 0, 1] },
  { id: 'giant',     icon: '🪨', name: 'David vs Goliath',      desc: 'Win a game with a 25% chance or less', prog: s => [s.slayer ? 1 : 0, 1] },
  { id: 'untouchable', icon: '⚡', name: 'Untouchable',         desc: 'Win 8 games in a row',               prog: s => [s.gbest, 8] },
  { id: 'carry',     icon: '🎒', name: 'Carry',                 desc: 'Win a round with a partner rated 150+ below you', prog: s => [s.carries, 1] },
  { id: 'perfect',   icon: '💯', name: 'Perfect Day',           desc: 'Win every round you play in a day (3+)', prog: s => [s.perfect ? 1 : 0, 1] },
  { id: 'banana',    icon: '🍌', name: 'Banana Skin',           desc: 'Lose a game where you had an 80%+ chance', prog: s => [s.banana ? 1 : 0, 1] },
  { id: 'freefall',  icon: '📉', name: 'Free Fall',             desc: 'Lose 60+ Elo in one day',            prog: s => [s.freefall ? 1 : 0, 1] },
  { id: 'spoon',     icon: '🥄', name: 'Wooden Spoon',          desc: 'Finish last 3 times',                prog: s => [s.pl[3], 3] },
  { id: 'ladle',     icon: '🍲', name: 'Golden Ladle',          desc: 'Finish last 5 times',                prog: s => [s.pl[3], 5] },
  { id: 'michelin',  icon: '🧯', name: 'Michelin Disaster',     desc: 'Finish last 15 times',               prog: s => [s.pl[3], 15] },
  { id: 'bench',     icon: '🪑', name: 'Bench Warmer',          desc: 'Sit out 3 times',                    prog: s => [s.sat, 3] },
  { id: 'waterboy',  icon: '🧃', name: 'Water Boy',             desc: 'Sit out 6 times',                    prog: s => [s.sat, 6] },
  { id: 'season',    icon: '🎟️', name: 'Season Ticket',         desc: 'Sit out 9 times',                    prog: s => [s.sat, 9] },
];
const BADGE_BY_ID = Object.fromEntries(BADGES.map(b => [b.id, b]));

const emptyBadgeStats = () => ({ titles: 0, rounds: 0, pl: [0, 0, 0, 0], sat: 0, streak: 0, cur: 0, w: 0, matches: 0,
  partners: new Set(), partnerTitles: {}, bestPartnerTitles: 0, comebacks: 0, last: null, founder: false, openers: 0, sharpHit: false,
  peak: ELO.start, summit: false, slayer: false, gstreak: 0, gbest: 0, carries: 0, perfect: false, banana: false, freefall: false, earned: new Set() });
let badgeCache = { db: null, map: new Map() };
function badgeStats() {
  if (badgeCache.db === db) return badgeCache.map;
  const M = new Map();
  const get = id => { if (!M.has(id)) M.set(id, emptyBadgeStats()); return M.get(id); };
  const rounds = db.rounds.filter(r => r.status === 'done').sort((a, b) => a.date.localeCompare(b.date));
  if (rounds[0]) [...rounds[0].teams.flat(), ...(rounds[0].sitOut || [])].forEach(id => get(id).founder = true);
  // Elo medals use every game's Elo from computeStats; days are closed to check Perfect Day and Free Fall
  const S = computeStats(), elo = new Map(), games = new Map();
  let day = '', today = new Map();                     // id -> { played, won, delta } for the current day
  const closeDay = () => {
    for (const [id, t] of today) { const s = get(id); if (t.played >= 3 && t.won === t.played) s.perfect = true; if (t.delta <= -60) s.freefall = true; }
    today = new Map();
  };
  for (const r of rounds) {
    const opener = r.date.slice(0, 10) !== day;       // first finished round of that day
    if (opener) closeDay();
    day = r.date.slice(0, 10);
    const info = S.RI.get(r.id);
    r.teams.forEach((t, i) => t.forEach((id, j) => {
      const td = today.get(id) || { played: 0, won: 0, delta: 0 }, mate = t[1 - j];
      today.set(id, td);
      if (!info.placed[i]) return;                     // deciding game didn't count: no place this round
      td.played++;
      if (r.places[i] === 1) {
        td.won++;
        if (info.before[mate] <= info.before[id] - 150) get(id).carries++;
      }
    }));
    for (const g of info.games) {
      r.teams[g.w].forEach(id => { const s = get(id); s.gstreak++; s.gbest = Math.max(s.gbest, s.gstreak); if (g.e <= .25) s.slayer = true; });
      r.teams[g.l].forEach(id => { const s = get(id); s.gstreak = 0; if (g.e <= .2) s.banana = true; });
      [...r.teams[g.w], ...r.teams[g.l]].forEach(id => {
        const s = get(id), e = (elo.get(id) ?? ELO.start) + g.d[id];
        elo.set(id, e); games.set(id, (games.get(id) || 0) + 1); s.peak = Math.max(s.peak, e); today.get(id).delta += g.d[id];
      });
    }
    let top = null;                                    // Summit: #1 in Elo (10+ games) after this round
    for (const [id, e] of elo) if (games.get(id) >= ELO.newGames && (!top || e > elo.get(top))) top = id;
    if (top) get(top).summit = true;
    r.teams.forEach((t, i) => {
      const place = r.places[i];
      if (!info.placed[i]) return;
      t.forEach((id, j) => {
        const s = get(id), mate = t[1 - j];
        s.rounds++; s.pl[place - 1]++; s.partners.add(mate);
        if (place === 1) {
          s.titles++; s.cur++; s.streak = Math.max(s.streak, s.cur);
          if (opener) s.openers++;
          if (s.last === 4) s.comebacks++;
          s.partnerTitles[mate] = (s.partnerTitles[mate] || 0) + 1;
          s.bestPartnerTitles = Math.max(s.bestPartnerTitles, s.partnerTitles[mate]);
        } else s.cur = 0;
        s.last = place;
      });
    });
    (r.sitOut || []).forEach(id => get(id).sat++);
    for (const m of r.matches) {
      if (m.void) continue;
      const loser = m.winner === m.a ? m.b : m.a;
      r.teams[m.winner].forEach(id => { const s = get(id); s.w++; s.matches++; });
      r.teams[loser].forEach(id => get(id).matches++);
      // Sharpshooter is kept for good once someone has been at 70%+ with 20+ games
      [...r.teams[m.winner], ...r.teams[loser]].forEach(id => { const s = get(id); if (s.matches >= 20 && s.w / s.matches >= .7) s.sharpHit = true; });
    }
  }
  closeDay();
  for (const s of M.values()) s.earned = new Set(BADGES.filter(b => { const [c, t] = b.prog(s); return c >= t; }).map(b => b.id));
  badgeCache = { db, map: M };
  return M;
}
const earnedBadges = id => badgeStats().get(id)?.earned ?? new Set();

// ------------------------------------------------------------ card catalog
// Server only checks the shape of these ids, so adding options here needs no server change.
const STYLES = [
  { id: 'solid',     label: 'Solid',      group: 'classic' },
  { id: 'gradient',  label: 'Gradient',   group: 'classic' },
  { id: 'stripes',   label: 'Stripes',    group: 'classic' },
  { id: 'double',    label: 'Double',     group: 'classic' },
  { id: 'checkers',  label: 'Checkers',   group: 'classic' },
  { id: 'flag',      label: 'Flag',       group: 'classic' },
  { id: 'glow',      label: 'Glow',       group: 'classic' },
  { id: 'neon',      label: 'Neon pulse', group: 'animated' },
  { id: 'heartbeat', label: 'Heartbeat',  group: 'animated' },
  { id: 'spin',      label: 'Electric',   group: 'animated' },
  { id: 'comet',     label: 'Comet',      group: 'animated' },
  { id: 'holo',      label: 'Holo',       group: 'animated' },
  { id: 'plasma',    label: 'Plasma',     group: 'animated' },
  { id: 'shimmer',   label: 'Shimmer',    group: 'animated' },
  { id: 'rainbow',   label: 'Rainbow',    group: 'animated' },
  { id: 'aurora',    label: 'Aurora',     group: 'animated' },
  { id: 'spiral',    label: 'Spiral 🌀',  group: 'animated' },
  { id: 'tape',      label: 'Caution',    group: 'themed' },
  { id: 'grass',     label: 'Grass',      group: 'themed' },
  { id: 'ice',       label: 'Ice',        group: 'themed' },
  { id: 'steel',     label: 'Steel',      group: 'locked', req: 'regular' },
  { id: 'gold',      label: 'Gold',       group: 'locked', req: 'champion' },
  { id: 'diamond',   label: 'Diamond',    group: 'locked', req: 'legend' },
  { id: 'inferno',   label: 'Inferno',    group: 'locked', req: 'hattrick' },
  { id: 'royal',     label: 'Royal',      group: 'locked', req: 'duo' },
  { id: 'phoenix',   label: 'Phoenix',    group: 'locked', req: 'comeback' },
  { id: 'laser',     label: 'Laser',      group: 'locked', req: 'sharp' },
  { id: 'wood',      label: 'Wooden',     group: 'locked', req: 'spoon' },
];
const STYLE_BY_ID = Object.fromEntries(STYLES.map(s => [s.id, s]));
const STYLE_GROUPS = [['classic', 'Classic'], ['animated', '✨ Animated'], ['themed', '⚽ Themed'], ['locked', '🔒 Earn with badges']];
const SHAPES = [['rounded', 'Rounded'], ['sharp', 'Sharp'], ['pill', 'Pill'], ['cut', 'Cut'], ['leaf', 'Leaf'], ['bubble', 'Bubble']];
const WIDTHS = [['thin', 'Thin'], ['normal', 'Normal'], ['thick', 'Thick']];
const BGS = [['default', 'Plain'], ['tint', 'Tint'], ['kit', 'Kit pattern'], ['pitch', 'Pitch'], ['stadium', 'Stadium ✨'],
  ['night', 'Night'], ['galaxy', 'Galaxy ✨'], ['aurora', 'Aurora ✨'], ['fire', 'Fire ✨'], ['sunset', 'Sunset'],
  ['ocean', 'Ocean'], ['ice', 'Ice'], ['carbon', 'Carbon'], ['net', 'Goal net'], ['image', '📷 Photo']];
const FXS = [['none', 'None', 'none'],
  ['snow', 'Snow', 'fall'], ['rain', 'Rain', 'fall'], ['confetti', 'Confetti', 'fall'], ['petals', 'Sakura', 'fall'],
  ['money', 'Money rain', 'fall'], ['matrix', 'Matrix', 'fall'],
  ['bubbles', 'Bubbles', 'rise'], ['embers', 'Embers', 'rise'], ['balls', 'Balls', 'rise'], ['hearts', 'Hearts', 'rise'],
  ['notes', 'Music', 'rise'], ['mine', 'Your icon', 'rise'], ['drills', 'Spiral Drills 🌀', 'rise'],
  ['sparkle', 'Sparkles', 'ambient'], ['fireflies', 'Fireflies', 'ambient'], ['shooting', 'Shooting stars', 'ambient'],
  ['disco', 'Disco', 'ambient'], ['shockwave', 'Shockwave', 'ambient'], ['scanner', 'Scanner', 'ambient'], ['lightning', 'Lightning', 'ambient']];
const FX_GROUPS = [['fall', '⬇️ Falling'], ['rise', '⬆️ Rising'], ['ambient', '✨ Ambient']];
const FONTS = [['classic', 'Classic'], ['bold', 'Heavy'], ['varsity', 'Varsity'], ['rounded', 'Rounded'],
  ['serif', 'Serif'], ['script', 'Script'], ['mono', 'Mono'], ['wide', 'Wide']];
const TEXTS = [['none', 'Plain'], ['outline', 'Outline'], ['glow', 'Glow'], ['shadow3d', '3D'], ['gradient', 'Gradient'], ['shine', 'Shine ✨']];
const KITS = [['solid', 'Plain'], ['stripes', 'Stripes'], ['pinstripe', 'Pinstripe'], ['hoops', 'Hoops'], ['halves', 'Halves'],
  ['sash', 'Sash'], ['center', 'Center'], ['band', 'Band'], ['checkers', 'Checkers'], ['tricolor', 'Tricolor'], ['chevron', 'Chevron']];
const KIT_SHOW = [['none', 'Hidden'], ['shirt', '👕 Shirt'], ['number', '#️⃣ Number only']];
const EMOJIS = ['⚽', '🔥', '👑', '🐐', '⚡', '🧱', '🎯', '🚀', '💎', '🧤', '🥶', '😈', '🤡', '🍀', '🌪️', '🛡️', '⭐', '💀',
  '👽', '🤖', '🦁', '🐺', '🦅', '🦈', '🐍', '🐉', '🦊', '🐼', '🎩', '🍺', '☕', '🍕', '🌶️', '💪', '🧠', '👀', '🎮', '🏆', '🥇', '🥄'];

const LEGEND = (name, kit, k1, k2, trim, num, numColor, style, emoji, extra = {}) =>
  ({ name, kit, k1, k2, trim, num, numColor, style, emoji, color: extra.color || k1, color2: extra.color2 || k2,
     kitShow: 'shirt', bg: 'kit', font: 'varsity', text: 'outline', fx: 'none', nameColor: '#ffffff' });
// Kits inspired by famous players' shirts: colours, pattern and number only.
const LEGENDS = [
  LEGEND('Messi 10', 'stripes', '#75aadb', '#ffffff', '#1b1b1b', '10', '#1b1b1b', 'gradient', '🐐'),
  LEGEND('CR7', 'solid', '#c8102e', '#046a38', '#046a38', '7', '#ffd700', 'glow', '🚀', { color: '#ffd700' }),
  LEGEND('Neymar 10', 'solid', '#ffdf00', '#009b3a', '#009b3a', '10', '#002776', 'gradient', '🕺', { color: '#009b3a', color2: '#ffdf00' }),
  LEGEND('Mbappé 10', 'solid', '#1d2a5c', '#ffffff', '#e1000f', '10', '#ffffff', 'spin', '⚡', { color: '#e1000f', color2: '#1d2a5c' }),
  LEGEND('Haaland 9', 'solid', '#6cabdd', '#ffffff', '#1c2c5b', '9', '#ffffff', 'neon', '🤖'),
  LEGEND('Modrić 10', 'checkers', '#e4002b', '#ffffff', '#171796', '10', '#171796', 'checkers', '🪄'),
  LEGEND('Vlahović 9', 'solid', '#c6363c', '#0c4076', '#0c4076', '9', '#ffffff', 'flag', '🦅'),
  LEGEND('Savićević 10', 'stripes', '#d71920', '#ffffff', '#d71920', '10', '#1b3b8f', 'stripes', '⭐'),
  LEGEND('Mijatović 9', 'stripes', '#111111', '#ffffff', '#111111', '9', '#9ca3af', 'stripes', '⚫'),
  LEGEND('Maradona 10', 'solid', '#12a0d7', '#ffffff', '#ffffff', '10', '#ffffff', 'holo', '✋'),
  LEGEND('Ronaldinho 10', 'stripes', '#a50044', '#004d98', '#edbb00', '10', '#edbb00', 'gradient', '😁', { color: '#edbb00', color2: '#a50044' }),
  LEGEND('Del Piero 10', 'stripes', '#ffffff', '#111111', '#111111', '10', '#d4af37', 'shimmer', '🎨', { color: '#d4af37', color2: '#111111' }),
  LEGEND('Totti 10', 'solid', '#8e1f2f', '#f0bc42', '#f0bc42', '10', '#f0bc42', 'gradient', '🐺', { color: '#f0bc42', color2: '#8e1f2f' }),
  LEGEND('Beckham 7', 'solid', '#da291c', '#ffffff', '#111111', '7', '#ffffff', 'glow', '🎯'),
  LEGEND('Pirlo 21', 'stripes', '#fb090b', '#111111', '#111111', '21', '#ffffff', 'stripes', '🍷'),
  LEGEND('Larsson 7', 'hoops', '#008751', '#ffffff', '#008751', '7', '#111111', 'stripes', '🍀'),
  LEGEND('Riquelme 10', 'band', '#103f79', '#f3b229', '#f3b229', '10', '#f3b229', 'gradient', '🧠', { color: '#f3b229', color2: '#103f79' }),
  LEGEND('Cruyff 14', 'solid', '#f36c21', '#ffffff', '#111111', '14', '#111111', 'neon', '🌀'),
  LEGEND('Zidane 5', 'solid', '#f5f5f5', '#d4af37', '#d4af37', '5', '#d4af37', 'shimmer', '🧘', { color: '#d4af37', color2: '#f5f5f5' }),
  LEGEND('Ibra 10', 'center', '#004170', '#da291c', '#ffffff', '10', '#ffffff', 'spin', '🦁', { color: '#da291c', color2: '#004170' }),
  LEGEND('Reus 11', 'solid', '#fde100', '#111111', '#111111', '11', '#111111', 'tape', '🐝'),
  LEGEND('Salah 11', 'solid', '#c8102e', '#f6eb61', '#f6eb61', '11', '#ffffff', 'comet', '🏺'),
  LEGEND('Buffon 1', 'solid', '#a3e635', '#111111', '#111111', '1', '#111111', 'neon', '🧤'),
  LEGEND('Tadić 10', 'center', '#ffffff', '#d2122e', '#d2122e', '10', '#111111', 'gradient', '🎩', { color: '#d2122e', color2: '#ffffff' }),
];
const THEMES = [
  { name: 'Neon Night', style: 'neon', color: '#ff2bd6', color2: '#00e5ff', bg: 'galaxy', fx: 'sparkle', font: 'rounded', text: 'glow', emoji: '🌙' },
  { name: 'Ice Cold', style: 'ice', color: '#7dd3fc', color2: '#e0f2fe', bg: 'ice', fx: 'snow', font: 'wide', text: 'glow', emoji: '🥶' },
  { name: 'Lava', style: 'plasma', color: '#ef4444', color2: '#f59e0b', bg: 'fire', fx: 'embers', font: 'varsity', text: 'shadow3d', emoji: '🔥' },
  { name: 'Matrix', style: 'comet', color: '#22c55e', color2: '#14532d', bg: 'carbon', fx: 'none', font: 'mono', text: 'glow', emoji: '💻', nameColor: '#4ade80' },
  { name: 'Stadium', style: 'comet', color: '#facc15', color2: '#ffffff', bg: 'stadium', fx: 'sparkle', font: 'varsity', text: 'shadow3d', emoji: '🏟️' },
  { name: 'Galaxy Brain', style: 'holo', color: '#a855f7', color2: '#22d3ee', bg: 'galaxy', fx: 'sparkle', font: 'rounded', text: 'gradient', emoji: '🧠' },
  { name: 'Caution', style: 'tape', color: '#facc15', color2: '#111111', bg: 'carbon', fx: 'none', font: 'varsity', text: 'outline', emoji: '⚠️', nameColor: '#facc15' },
  { name: 'Grassroots', style: 'grass', color: '#16a34a', color2: '#bbf7d0', bg: 'pitch', fx: 'balls', font: 'bold', text: 'outline', emoji: '⚽' },
  { name: 'Aurora', style: 'aurora', color: '#22d3ee', color2: '#a855f7', bg: 'aurora', fx: 'sparkle', font: 'serif', text: 'glow', emoji: '🌌' },
  { name: 'Party', style: 'rainbow', color: '#ec4899', color2: '#facc15', bg: 'night', fx: 'confetti', font: 'rounded', text: 'shine', emoji: '🥳' },
  { name: 'Bubblegum', style: 'heartbeat', color: '#f472b6', color2: '#fbcfe8', bg: 'sunset', fx: 'hearts', font: 'script', text: 'glow', emoji: '💖' },
  { name: 'Pierce the Heavens', style: 'spiral', color: '#22c55e', color2: '#facc15', bg: 'galaxy', fx: 'drills', font: 'varsity', text: 'glow', emoji: '🌀' },
  { name: 'Goal Net', style: 'double', color: '#e2e8f0', color2: '#64748b', bg: 'net', fx: 'none', font: 'varsity', text: 'shadow3d', emoji: '🥅' },
].map(t => ({ kitShow: 'none', nameColor: '#ffffff', ...t }));

const CARD_DEFAULT = { frame: 'none', style: 'solid', shape: 'rounded', width: 'normal', bg: 'default', font: 'classic', text: 'none', fx: 'none',
  color2: '#3b82f6', nameColor: '#ffffff', dim: 45, pos: 50, emoji: '', tagline: '', badges: [],
  kit: 'solid', kitShow: 'none', k2: '#ffffff', trim: '#111111', numColor: '#ffffff', num: '' };
const LOOK_KEYS = ['style', 'shape', 'width', 'bg', 'font', 'text', 'fx', 'color', 'color2', 'nameColor', 'emoji',
  'kit', 'kitShow', 'k1', 'k2', 'trim', 'numColor', 'num'];
const IMAGE_PATH = /^\/uploads\/[0-9a-f]{10}-[0-9a-f]{8}\.jpg$/;
const STICKER_PATH = /^\/uploads\/[0-9a-f]{10}-[0-9a-f]{8}\.png$/;
const MAX_STICKERS = 8;
const HEX = /^#[0-9a-f]{6}$/i;
const PW_WORDS = ['gol', 'lopta', 'stativa', 'penal', 'korner', 'ofsajd', 'golman', 'faul', 'dres', 'tribina', 'kapiten', 'derbi'];

function defaultColor(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return WHEEL_COLORS[h % WHEEL_COLORS.length];
}
function cardOf(id, draft) {
  const p = playerById(id), base = defaultColor(id);
  return { ...CARD_DEFAULT, color: base, k1: base, ...(p?.card || {}), ...(draft && id === db.me ? draft : {}) };
}
const playerColor = id => { const c = cardOf(id).color; return HEX.test(c) ? c : defaultColor(id); };
const slug = v => /^[a-z0-9-]{1,24}$/.test(v || '') ? v : 'x';
const col = (v, d) => HEX.test(v || '') ? v : d;
function lum(hex) {
  const n = parseInt(col(hex, '#ffffff').slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
}
function cardVars(c) {
  const hasImg = c.bg === 'image' && IMAGE_PATH.test(c.image || '');
  return `--c1:${col(c.color, '#22c55e')};--c2:${col(c.color2, '#3b82f6')};--k1:${col(c.k1, '#22c55e')};--k2:${col(c.k2, '#ffffff')};` +
    `--kt:${col(c.trim, '#111111')};--kn:${col(c.numColor, '#ffffff')};--nc:${col(c.nameColor, '#ffffff')};` +
    `--dim:${(+c.dim || 0) / 100};--pos:${+c.pos || 0}%;${hasImg ? `--img:url('${c.image}');` : ''}`;
}

// ------------------------------------------------------------ shirt
let kitSeq = 0;
const SHIRT = 'M30 9 L41 4 Q50 12 59 4 L70 9 L93 24 L84 42 L74 37 L74 96 L26 96 L26 37 L16 42 L7 24 Z';
function kitPattern(kit) {
  const r = (x, y, w, h, v = '--k2') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" style="fill:var(${v})"/>`;
  switch (kit) {
    case 'stripes': return [0, 16, 32, 48, 64, 80, 96].map(x => r(x - 4, 0, 8, 100)).join('');
    case 'pinstripe': return Array.from({ length: 13 }, (_, i) => r(i * 8 + 3, 0, 1.6, 100)).join('');
    case 'hoops': return [12, 32, 52, 72, 92].map(y => r(0, y, 100, 10)).join('');
    case 'halves': return r(50, 0, 50, 100);
    case 'sash': return '<polygon points="24,0 42,0 90,100 72,100" style="fill:var(--k2)"/>';
    case 'center': return r(41, 0, 18, 100);
    case 'band': return r(0, 46, 100, 16);
    case 'checkers': {
      let s = '';
      for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) if ((i + j) % 2) s += r(i * 10, j * 10, 10, 10);
      return s;
    }
    case 'tricolor': return r(42, 0, 16, 100) + r(58, 0, 42, 100, '--kt');
    case 'chevron': return '<polygon points="7,22 50,52 93,22 93,36 50,66 7,36" style="fill:var(--k2)"/>';
    default: return '';
  }
}
function kitSVG(c, cls = 'pc-kit') {
  const id = 'kc' + (++kitSeq), num = /^\d{1,2}$/.test(c.num || '') ? c.num : '';
  const stroke = lum(c.numColor) > .55 ? 'rgba(0,0,0,.7)' : 'rgba(255,255,255,.8)';
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="${id}"><path d="${SHIRT}"/></clipPath></defs>
    <g clip-path="url(#${id})"><rect width="100" height="100" style="fill:var(--k1)"/>${kitPattern(c.kit)}
    <path d="M7 24 L16 42 L20.5 39.8 L11.2 21.3 Z M93 24 L84 42 L79.5 39.8 L88.8 21.3 Z" style="fill:var(--kt)"/></g>
    <path d="${SHIRT}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="2" stroke-linejoin="round"/>
    <path d="M41 4 Q50 12 59 4" fill="none" style="stroke:var(--kt)" stroke-width="4" stroke-linecap="round"/>
    ${num ? `<text x="50" y="${num.length > 1 ? 71 : 73}" text-anchor="middle" font-size="${num.length > 1 ? 31 : 36}" font-weight="900"
      font-family="Impact,'Arial Black',sans-serif" style="fill:var(--kn)" stroke="${stroke}" stroke-width="2.5" paint-order="stroke">${num}</text>` : ''}
  </svg>`;
}

// ------------------------------------------------------------ premium frames
// A frame sits behind (and partly in front of) the whole card, like the streak auras. Each medal unlocks its own.
const FRAMES = (() => {
  let seed = 3;
  const rnd = (a, b) => { seed = (seed * 9301 + 49297) % 233280; return a + (b - a) * seed / 233280; };
  const r = (a, b, dp = 1) => rnd(a, b).toFixed(dp);
  const I = (cls, v = {}, txt = '') => `<i class="${cls}"${Object.keys(v).length
    ? ` style="${Object.entries(v).map(([k, x]) => `--${k}:${x}`).join(';')}"` : ''}>${txt}</i>`;
  const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const T = (a, b) => { const t = rnd(a, b); return { t: t.toFixed(2) + 's', d: (-rnd(0, t)).toFixed(2) + 's' }; };
  // a point just outside the card: top, right, bottom, left in turn
  const edge = i => {
    const u = r(6, 94, 0) + '%';
    return [{ x: u, y: r(-16, -7) + '%' }, { x: r(101, 104) + '%', y: u }, { x: u, y: r(107, 116) + '%' }, { x: r(-4, -1) + '%', y: u }][i % 4];
  };
  const tw = (n, glyphs, [z0, z1]) => rep(n, i => I('tw', { ...edge(i), z: r(z0, z1, 2), ...T(1.4, 2.8) }, glyphs[i % glyphs.length]));
  // things that drift up from near the top edge (smoke, steam, embers, Zzz)
  const up = (n, [x0, x1], [b0, b1], [z0, z1], [k0, k1], [t0, t1], [dx0, dx1], txt = () => '') => rep(n, i => I('up', {
    x: r(x0, x1) + '%', b: r(b0, b1, 0) + '%', z: r(z0, z1, 2), k: r(k0, k1, 2), ...T(t0, t1), dx: r(dx0, dx1, 0) + 'px' }, txt(i)));
  const zap = i => [{ x: r(15, 85, 0) + '%', y: '0%', r: '0deg' }, { x: '100%', y: r(25, 75, 0) + '%', r: '90deg' },
    { x: r(15, 85, 0) + '%', y: '100%', r: '180deg' }, { x: '0%', y: r(25, 75, 0) + '%', r: '-90deg' }][i % 4];
  return [
    { id: 'blueprint', req: 'founder', label: 'Blueprint', back: I('bp-grid') + I('bp-scan'), front: I('bp-sign', {}, '🚧') },
    { id: 'blood', req: 'first_win', label: 'First Blood',
      back: rep(7, i => I('drip', { x: (5 + i * 13.5 + rnd(0, 5)).toFixed(0) + '%', w: r(.22, .38, 2), h: r(.6, 1.5, 2), ...T(2.6, 4.6) })) },
    { id: 'fight', req: 'contender', label: 'Prize Fight', back: I('post l') + I('post r') + I('ropes'),
      front: I('spot l') + I('spot r') + tw(6, ['✸'], [.35, .6]) },
    { id: 'crown', req: 'champion', label: 'Royal Crown', front: I('crown', {}, '👑') + tw(8, ['✦', '✧'], [.4, .75]) },
    { id: 'olympus', req: 'legend', label: 'Olympus', back: I('rays') + I('halo'), front: tw(6, ['✦'], [.35, .6]) },
    { id: 'fame', req: 'hof', label: 'Hall of Fame', back: I('col l') + I('col r') + rep(10, () => I('dn', { x: r(-6, 106) + '%', ...T(3, 5.5), dx: r(-8, 8, 0) + 'px' })),
      front: I('trophy', {}, '🏆') + tw(6, ['✦'], [.35, .6]) },
    { id: 'magic', req: 'hattrick', label: 'Magic Show', back: I('rim') + up(6, [5, 95], [72, 90], [.7, 1.1], [1, 1.6], [1.8, 2.8], [-10, 10]),
      front: I('hat', {}, '🎩') + tw(10, ['✦', '★', '✧'], [.35, .7]) },
    { id: 'comets', req: 'duo', label: 'Twin Comets', back: I('rim glow') + I('rim') },
    { id: 'phoenix', req: 'comeback', label: 'Phoenix Wings',
      back: I('wing l') + I('wing r') + up(8, [5, 95], [60, 90], [.25, .4], [1.6, 2.4], [1.2, 2], [-12, 12]) },
    { id: 'scope', req: 'sharp', label: 'Crosshair', back: ['t', 'r', 'b', 'l'].map(s => I('ln ' + s)).join(''),
      front: [['tl', -1, -1], ['tr', 1, -1], ['brc', 1, 1], ['bl', -1, 1]].map(([c, sx, sy]) => I('cor ' + c, { sx, sy })).join('') + I('dot') },
    { id: 'honor', req: 'regular', label: 'Honor Guard',
      front: [[-1, .8], [0, 1.15], [1, .8]].map(([i, z]) => I('star', { i, z }, '★')).join('') + I('laurel l', {}, '🌿') + I('laurel r', {}, '🌿') },
    { id: 'reactor', req: 'ironman', label: 'Arc Reactor', back: I('rim') + I('pulse') + I('pulse p2') + rep(6, i => I('zap', { ...zap(i), ...T(1.6, 3.2) })) },
    { id: 'flutter', req: 'butterfly', label: 'Butterflies', back: I('rim'),
      front: rep(4, i => I('bf b' + (i % 2), { hue: i * 70 + 'deg', ...T(9, 13) }, '<span>🦋</span>')) },
    { id: 'kitchen', req: 'spoon', label: 'Kitchen', back: up(6, [10, 90], [75, 90], [.9, 1.4], [1.4, 2.2], [2.4, 3.6], [-10, 10]),
      front: I('spoon a', {}, '🥄') + I('spoon b', {}, '🥄') },
    { id: 'soup', req: 'ladle', label: "Soup's On", back: I('broth') + up(14, [-2, 102], [10, 90], [.45, .9], [1, 1.8], [1.6, 2.8], [-6, 6]),
      front: I('pot', {}, '🍲') + I('steam a') + I('steam b') + tw(6, ['✦'], [.3, .55]) },
    { id: 'smoke', req: 'michelin', label: 'Kitchen Fire', back: up(9, [-2, 102], [40, 90], [1.5, 2.4], [1.6, 2.8], [2.2, 3.4], [-16, 16]),
      front: rep(6, i => I('flm', { x: (-3 + i * 21 + rnd(0, 6)).toFixed(0) + '%', z: r(.9, 1.5, 2), d: (-rnd(0, .4)).toFixed(2) + 's' }, '🔥')) + I('ext', {}, '🧯') },
    { id: 'bull', req: 'climber', label: 'Bull Run', back: I('chart') + up(6, [6, 94], [55, 92], [.55, .8], [1.2, 2], [1.6, 2.6], [-3, 3], () => '▲') },
    { id: 'diamond', req: 'elite', label: 'Diamond Dust', back: I('rim glow') + I('rim'), front: I('gem', {}, '💎') + tw(10, ['✦', '✧'], [.35, .7]) },
    { id: 'galaxy', req: 'grandmaster', label: 'Galaxy', back: I('gal') + tw(12, ['✦', '✧', '·'], [.25, .6]) + I('planet') },
    { id: 'peak', req: 'summit', label: 'Summit', back: I('cloud a', {}, '☁️') + I('mtn') + I('cloud b', {}, '☁️'), front: I('flag', {}, '🚩') },
    { id: 'sling', req: 'giant', label: 'Slingshot', front: I('rock', {}, '🪨') + I('boom', {}, '💥') },
    { id: 'thunder', req: 'untouchable', label: 'Thunderstruck', back: rep(8, i => I('zap', { ...zap(i), ...T(1.2, 2.6) })), front: I('flash') },
    { id: 'atlas', req: 'carry', label: 'Atlas', front: I('globe', {}, '🌍') + I('arm l', {}, '💪') + I('arm r', {}, '💪') + I('sweat a', {}, '💦') + I('sweat b', {}, '💦') },
    { id: 'sunrise', req: 'perfect', label: 'Sunrise', back: I('srays') + I('sun') + tw(5, ['✦'], [.3, .5]) },
    { id: 'slip', req: 'banana', label: 'Slip-Up', back: rep(7, () => I('dn', { x: r(-6, 106) + '%', ...T(2.6, 4.4), dx: r(-10, 10, 0) + 'px' })), front: I('dizzy', {}, '<span>💫</span>') },
    { id: 'crash', req: 'freefall', label: 'Market Crash', back: I('chart') + rep(7, () => I('dn', { x: r(-6, 106) + '%', ...T(1.6, 2.8), dx: '0px' })), front: I('tag', {}, '📉') },
    { id: 'hydrate', req: 'waterboy', label: 'Hydration', back: I('wave') + up(8, [4, 96], [20, 90], [.3, .55], [1, 1.8], [1.6, 2.8], [-4, 4])
      + rep(5, i => I('drip', { x: (8 + i * 19 + rnd(0, 6)).toFixed(0) + '%', w: r(.2, .3, 2), h: r(.5, 1, 2), ...T(2.4, 4) })) },
    { id: 'marquee', req: 'season', label: 'Marquee', front: I('ticket', {}, '🎟️') + tw(6, ['✦'], [.3, .55]) },
    { id: 'cozy', req: 'bench', label: 'Cozy Nap', front: up(4, [80, 92], [60, 75], [.45, .9], [1, 1.6], [2.6, 3.6], [6, 16], i => 'zZzZ'[i]) + I('snack', {}, '🍿') },
  ];
})();
const FRAME_BY_ID = Object.fromEntries(FRAMES.map(f => [f.id, f]));
const frameFor = badgeId => FRAMES.find(f => f.req === badgeId);

// ------------------------------------------------------------ card
const MEDAL_TIER = { champion: 'gold', legend: 'gold', hof: 'gold', hattrick: 'gold', duo: 'gold', sharp: 'gold', ironman: 'gold', michelin: 'gold',
  founder: 'silver', first_win: 'silver', contender: 'silver', comeback: 'silver', butterfly: 'silver', regular: 'silver', ladle: 'silver',
  spoon: 'bronze', bench: 'bronze', climber: 'silver', elite: 'gold', grandmaster: 'gold', summit: 'gold', giant: 'gold', untouchable: 'gold',
  carry: 'silver', perfect: 'gold', banana: 'bronze', freefall: 'bronze', waterboy: 'silver', season: 'gold' };
// Flames for the "on fire" aura: flame tongues that flicker in place along the top edge and climb both sides
// (outer red layer + yellow core), plus wisps and sparks rising off the top. Fixed pseudo-random layout.
const FIRE_HTML = (() => {
  let seed = 11;
  const rnd = (a, b) => { seed = (seed * 9301 + 49297) % 233280; return a + (b - a) * seed / 233280; };
  const out = [];
  const f = (cls, x, b, w, h, r, t, extra = '') => out.push(`<i class="${cls}" style="--x:${x.toFixed(1)}%;--b:${b};--w:${w.toFixed(2)};` +
    `--h:${h.toFixed(2)};--r:${r.toFixed(1)}deg;--t:${t.toFixed(2)}s;--d:${(-rnd(0, t)).toFixed(2)}s${extra}"></i>`);
  for (const side of [-1, 1]) {                                  // climbing the sides, taller towards the top
    for (let n = 0; n < 4; n++) f('fb', side < 0 ? rnd(-1, 1) : rnd(99, 101), `${(8 + n * 20 + rnd(0, 8)).toFixed(0)}%`,
      rnd(.75, 1), .38 + n * .1 + rnd(0, .08), side * rnd(12, 20), rnd(.55, .85));
  }
  f('fb', 1.5, '100%', 1.7, 1.05, -12, .8, ';--s:.3');           // corners
  f('fb', 98.5, '100%', 1.7, 1.1, 12, .9, ';--s:.3');
  for (let n = 0; n < 8; n++)                                     // top edge, outer layer
    f('fb', 6 + 88 * (n + rnd(.25, .75)) / 8, '100%', rnd(1.4, 1.9), rnd(.6, 1.05), rnd(-7, 7), rnd(.6, 1), ';--s:.3');
  for (const side of [-1, 1]) {                                  // side cores
    for (let n = 0; n < 3; n++) f('fc', side < 0 ? rnd(-1, 1) : rnd(99, 101), `${(14 + n * 24 + rnd(0, 8)).toFixed(0)}%`,
      rnd(.5, .65), .25 + n * .07, side * rnd(10, 18), rnd(.45, .7));
  }
  for (let n = 0; n < 7; n++)                                     // top edge, yellow cores
    f('fc', 8 + 84 * (n + rnd(.2, .8)) / 7, '100%', rnd(.8, 1.1), rnd(.4, .62), rnd(-6, 6), rnd(.45, .75), ';--s:.25');
  for (let n = 0; n < 5; n++)                                     // wisps breaking off and rising
    f('fw', rnd(8, 92), `${rnd(80, 92).toFixed(0)}%`, rnd(.45, .6), 1, 0, rnd(.9, 1.3), `;--dx:${rnd(-6, 6).toFixed(0)}px`);
  for (let n = 0; n < 6; n++)                                     // sparks
    f('sp', rnd(5, 95), `${rnd(82, 95).toFixed(0)}%`, rnd(.18, .28), 1, 0, rnd(1.3, 2.1), `;--dx:${rnd(-14, 14).toFixed(0)}px`);
  return out.join('');
})();
// data-tip* feed the info bubble shown when a medal is hovered or held.
const medalTip = b => `data-tip="${esc(b.name)}" data-tipd="${esc(b.desc)}"${b.val ? ` data-tipv="${esc(b.val)}"` : ''}` +
  (!b.isTitle && frameFor(b.id) ? ` data-tipf="${esc(frameFor(b.id).label)}"` : '') +
  ` data-tipk="${b.isTitle ? (b.bad ? 'bad' : 'title') : 'medal'}"`;
const medalHTML = (b, i = 0) => b.isTitle
  ? `<span class="medal title" style="--i:${i}" ${medalTip(b)}><i class="rib"></i><b><span>${b.icon}</span></b></span>`
  : `<span class="medal tier-${MEDAL_TIER[b.id] || 'bronze'}" style="--i:${i}" ${medalTip(b)}><i class="rib"></i><b>${b.icon}</b></span>`;

/** Small square icon of a player's card for long lists: its colours, photo, shirt or number and emoji sticker.
 *  No effects, frames or animation, so a list of dozens stays light. */
function cardIconHTML(id) {
  const c = cardOf(id), hasImg = c.bg === 'image' && IMAGE_PATH.test(c.image || '');
  const img = STICKER_PATH.test(c.emojiImg || '') ? c.emojiImg : '';
  const emo = img ? `<img src="${img}" alt="">` : (c.emoji ? esc(c.emoji) : '');
  const num = /^\d{1,2}$/.test(c.num || '') ? c.num : '';
  const kit = c.kitShow === 'shirt' ? kitSVG(c, 'pci-kit') : c.kitShow !== 'none' && num ? `<b class="pci-num">${num}</b>` : '';
  const mid = kit || (emo ? `<span class="pci-emo">${emo}</span>` : `<b class="pci-ini">${esc(name(id).slice(0, 1).toUpperCase())}</b>`);
  return `<span class="pci${hasImg ? ' img' : ''}" style="${cardVars(c)}" aria-hidden="true">${mid}${kit && emo ? `<span class="pci-st">${emo}</span>` : ''}</span>`;
}

/** size: big | chip | slot | tile. `over` overrides fields (presets, tiles); `teaser` shows locked styles anyway.
 *  Small cards wear the emoji as a corner sticker; earned badges hang below every card as medals.
 *  `calm`: the card shows its look but doesn't move (screens with many cards: see .calm in style.css); slots in the
 *  bracket and on the result screen are calm unless they're the Edit Card preview. `live`: a calm card in the spotlight. */
function cardHTML(id, size = 'chip', { selected = false, draft = null, over = null, teaser = false, fx = true, medals = true, demo = false, preview = false,
  calm = size === 'slot' && !preview, live = false } = {}) {
  const c = { ...cardOf(id, draft), ...(over || {}) }, earned = earnedBadges(id);
  const skin = size === 'tile' ? null : premiumSkin(id, c, teaser);
  if (skin) Object.assign(c, { style: 'solid', bg: 'default', width: 'normal' }, skin.look);
  const st = STYLE_BY_ID[c.style];
  const style = !st || (st.req && !teaser && !demo && !earned.has(st.req)) ? 'solid' : st.id;
  const bg = c.bg === 'image' && !IMAGE_PATH.test(c.image || '') ? 'default' : c.bg;
  const cls = `pcard size-${size} shape-${slug(c.shape)} st-${style} w-${slug(c.width)} bg-${slug(bg)} f-${slug(c.font)} tx-${slug(c.text)} kit-${slug(c.kit)}`;
  const img = STICKER_PATH.test(c.emojiImg || '') ? c.emojiImg : '';
  const emo = img ? `<img class="pc-emoimg" src="${img}" alt="">` : (c.emoji ? esc(c.emoji) : '');
  const fxHTML = fx && size !== 'slot' && c.fx && c.fx !== 'none'
    ? `<span class="pc-fx fx-${slug(c.fx)}">${`<i>${c.fx === 'mine' ? (emo || '⭐') : ''}</i>`.repeat(8)}</span>` : '';
  if (size === 'tile') return `<span class="${cls}" style="${cardVars(c)}"><span class="pc-in">${fxHTML}</span></span>`;
  const num = /^\d{1,2}$/.test(c.num || '') ? c.num : '';
  const shirt = c.kitShow === 'shirt' && size !== 'slot';
  const kit = shirt ? kitSVG(c) : (c.kitShow !== 'none' && num ? `<span class="pc-num">${num}</span>` : '');
  // Titles the player holds hang first (automatically), then up to 3 medals they chose to wear.
  const worn = medals ? (c.badges || []).filter(b => (demo || earned.has(b)) && BADGE_BY_ID[b]).slice(0, 3).map(b => BADGE_BY_ID[b]) : [];
  const badges = [...(medals && !demo ? titlesOf(id) : []), ...worn].slice(0, size === 'big' ? 6 : 4);
  const sticker = emo && size !== 'big';
  // A live streak (fire / ice) replaces the frame while it lasts — except in the Edit Card preview.
  const aura = medals && !demo && !preview ? auraOf(id) : '';
  const fr = FRAME_BY_ID[c.frame];
  const frame = aura || size === 'tile' ? null : skin ? { id: 'sk-' + skin.id, back: skin.back, front: skin.front }
    : fr && (teaser || earned.has(fr.req)) ? fr : null;
  return `<div class="pcw pcw-${size}${badges.length ? ' has-medals' : ''}${sticker ? ' has-sticker' : ''}${aura ? ` aura-${aura}` : ''}${frame ? ' has-frame' : ''}${skin ? ` skin skin-${skin.id}` : ''}${calm ? ' calm' : ''}${calm && live ? ' live' : ''}"${demo ? '' : ` data-pid="${id}"`} style="${cardVars(c)}">
    ${aura ? `<span class="pc-aura">${aura === 'hot' ? FIRE_HTML : '<i></i><i></i>'}</span>` : ''}
    ${frame ? `<span class="pc-frame fr-${frame.id}">${frame.back || ''}</span>` : ''}
    <div class="${cls}${shirt ? ' has-shirt' : ''}">
      <div class="pc-in">${skin?.inner && size !== 'slot' ? `<span class="sk-in">${skin.inner}</span>` : ''}${fxHTML}
        <div class="pc-body">
          <div class="pc-name">${emo && !sticker ? `<span class="pc-emo">${emo}</span>` : ''}<span class="pc-nm">${esc(name(id))}</span></div>
          ${size === 'big' && c.tagline ? `<div class="pc-tag">${esc(c.tagline)}</div>` : ''}
        </div>${kit}
      </div>
    </div>
    ${frame?.front ? `<span class="pc-frame-front fr-${frame.id}">${frame.front}</span>` : ''}
    ${sticker ? `<span class="pc-sticker">${emo}</span>` : ''}
    ${selected ? '<span class="pc-check">✓</span>' : ''}
    ${badges.length ? `<span class="pc-medals">${badges.map(medalHTML).join('')}</span>` : ''}
  </div>`;
}

// ------------------------------------------------------------ "Edit Card" tab
const ME_TABS = [['border', '🖼️ Border'], ['shape', '🔷 Shape'], ['bg', '🌄 Background'], ['fx', '✨ Effects'], ['kit', '👕 Kit'],
  ['name', '✍️ Name'], ['emoji', '😀 Emoji'], ['frame', '💎 Frames'], ['badges', '🏅 Medals'], ['premium', '🛒 Premium']];
// ⭐ Presets is not a tab: it opens from the button next to "Surprise me".
const meTabOk = k => k === 'presets' || ME_TABS.some(([t]) => t === k);
const draftDirty = () => ui.cardDraft && Object.keys(ui.cardDraft).length > 0;
const cur = () => cardOf(db.me, ui.cardDraft);

function viewCard() {
  ui.meTab = ui.meTab || store.get('meTab', 'border');
  if (ui.meTab === 'looks') ui.meTab = 'presets';
  if (!meTabOk(ui.meTab)) ui.meTab = 'border';
  return `<div class="me-wrap">
  <div class="me-top">
    <div id="mePreview">${mePreviewHTML()}</div>
    <div id="meSave" class="me-actions${draftDirty() ? ' dirty' : ''}">${meSaveHTML()}</div>
    <div class="tabscroll" id="meTabsWrap">
      <button class="ts-arrow left" data-act="tabsScroll" data-dir="-1" aria-label="Scroll tabs left">‹</button>
      <div class="me-tabs" id="meTabs">${ME_TABS.map(([k, l]) => `<button class="${ui.meTab === k ? 'on' : ''}" data-act="meTab" data-v="${k}">${l}</button>`).join('')}</div>
      <button class="ts-arrow right" data-act="tabsScroll" data-dir="1" aria-label="Scroll tabs right">›</button>
    </div>
  </div>
  <div id="mePanel">${mePanelHTML()}</div></div>`;
}

/** Keep the active tab in view and show arrows/fades only where the bar can still scroll. */
function syncMeTabs(smooth = false) {
  const t = $('#meTabs'), active = t?.querySelector('.on');
  if (!t) return;
  if (active) t.scrollTo({ left: active.offsetLeft - (t.clientWidth - active.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
  updateTabArrows();
}
function updateTabArrows() {
  const t = $('#meTabs'), w = $('#meTabsWrap');
  if (!t || !w) return;
  const max = t.scrollWidth - t.clientWidth;
  w.classList.toggle('can-left', t.scrollLeft > 2);
  w.classList.toggle('can-right', t.scrollLeft < max - 2);
}
document.addEventListener('scroll', e => { if (e.target.id === 'meTabs') updateTabArrows(); }, true);
window.addEventListener('resize', () => updateTabArrows());

function mePreviewHTML() {
  const d = { draft: ui.cardDraft, preview: true };
  return `<div class="me-prev"><div class="me-big">${cardHTML(db.me, 'big', d)}</div>
    <div class="me-side">${cardHTML(db.me, 'chip', { ...d, selected: true })}${cardHTML(db.me, 'slot', d)}</div></div>`;
}

function meSaveHTML() {
  return `<button class="ghost sm presets-btn${ui.meTab === 'presets' ? ' on' : ''}" data-act="meTab" data-v="presets" title="Legends & themes">⭐ Presets</button>
    <button class="ghost sm dice" data-act="randomize" title="Random look">🎲 Surprise me</button>
    <button class="ghost sm" data-act="resetLook" title="Back to a plain card" aria-label="Reset look">↺</button>
    <span class="save-grp">${draftDirty()
      ? '<button class="ghost sm" data-act="discardCard">Undo</button><button class="primary sm" data-act="saveCard">💾 Save</button>'
      : '<span class="saved-note">✓ Saved</span>'}</span>`;
}

function mePanelHTML() {
  const sk = premiumSkin(db.me, cur(), false);
  const note = sk && !['premium', 'badges', 'emoji'].includes(ui.meTab) ? `<div class="notice skin-note">${sk.icon} You're wearing the <b>${sk.name}</b> skin —
    it replaces your border, background, name style and frame. <button class="ghost sm" data-act="wearSkin" data-v="none">Take it off</button></div>` : '';
  return note + ({ presets: panelPresets, border: panelBorder, shape: panelShape, bg: panelBg, fx: panelFx, kit: panelKit, name: panelName,
    emoji: panelEmoji, frame: panelFrames, badges: panelBadges, premium: panelPremium }[ui.meTab] || panelBorder)();
}

const opt = (key, options, current) => `<div class="opts">${options.map(([v, l]) =>
  `<button class="opt ${current === v ? 'on' : ''}" data-act="cardOpt" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
const tile = (key, v, label, inner, on, extra = '') =>
  `<button class="tile ${on ? 'on' : ''} ${extra}" data-act="cardOpt" data-k="${key}" data-v="${v}">${inner}<span>${label}</span></button>`;
const colorIn = (field, label, value) => `<label>${label}<input type="color" data-field="${field}" value="${col(value, '#ffffff')}"></label>`;

function panelPresets() {
  const preset = (set, p, i) => `<button class="preset" data-act="preset" data-set="${set}" data-i="${i}">
    ${cardHTML(db.me, 'chip', { draft: ui.cardDraft, over: p, teaser: true, medals: false })}<span>${esc(p.name)}</span></button>`;
  return `
  <section class="card">
    <div class="row between"><h2>⭐ Legends</h2><span class="muted sm">kit + number + colours</span></div>
    <p class="muted sm" style="margin:0 0 10px">One tap to wear a whole look, then fine-tune it in the tabs. Nothing is kept until you 💾 Save.</p>
    <div class="presets">${LEGENDS.map((p, i) => preset('legend', p, i)).join('')}</div>
  </section>
  <section class="card">
    <h2>🎨 Themes</h2>
    <div class="presets">${THEMES.map((p, i) => preset('theme', p, i)).join('')}</div>
  </section>
`;
}

function panelFrames() {
  const c = cur(), me = db.me, earned = earnedBadges(me), stats = badgeStats().get(me) || emptyBadgeStats();
  const prev = f => cardHTML(me, 'chip', { draft: ui.cardDraft, over: { frame: f, skin: 'none' }, teaser: true, medals: false, preview: true });
  const tile = f => {
    const b = BADGE_BY_ID[f.req], got = earned.has(f.req), [n, target] = b.prog(stats), on = c.frame === f.id;
    return `<button class="frtile${on ? ' on' : ''}${got ? ' got' : ' locked'}" data-act="${got ? 'cardOpt' : 'lockedFrame'}" data-k="frame" data-v="${f.id}">
      <span class="fr-badge">${on ? '★ Wearing' : got ? '✓ Unlocked' : '🔒 Locked'}</span>
      <span class="fr-prev">${prev(f.id)}</span><b>${f.label}</b>
      <span class="fr-req">${b.icon} ${esc(b.name)}</span>
      ${got ? '' : `<span class="fr-prog"><i style="width:${Math.min(100, 100 * n / target)}%"></i></span><span class="fr-req">${Math.min(n, target)} / ${target} · ${esc(b.desc)}</span>`}</button>`;
  };
  const mine = FRAMES.filter(f => earned.has(f.req)), rest = FRAMES.filter(f => !earned.has(f.req)), owned = mine.length;
  const tiles = `</div><h3>✅ Unlocked <span class="muted sm">${owned}</span></h3><div class="frgrid">${mine.map(tile).join('') || '<p class="muted sm">None yet — earn a medal!</p>'}</div>
    <h3>🔒 Locked <span class="muted sm">earn the medal to unlock</span></h3><div class="frgrid">${rest.map(tile).join('')}`;
  return `<section class="card">
    <h2>💎 Frames <span class="muted sm">${owned}/${FRAMES.length} unlocked</span></h2>
    <p class="muted sm" style="margin:0 0 12px">A frame goes around your whole card. Every medal unlocks its own — earn the medal, wear the frame.
      While you're 🔥 on fire or 🥶 frozen, the streak shows instead.</p>
    <div class="frgrid">
      <button class="frtile${!FRAME_BY_ID[c.frame] ? ' on' : ''}" data-act="cardOpt" data-k="frame" data-v="none">
        <span class="fr-prev">${prev('none')}</span><b>No frame</b><span class="fr-req">Just the border</span></button>
      ${tiles}</div></section>`;
}

function panelBorder() {
  const c = cur(), earned = earnedBadges(db.me);
  const groups = STYLE_GROUPS.map(([g, title]) => {
    const tiles = STYLES.filter(s => s.group === g).map(s => {
      const locked = s.req && !earned.has(s.req);
      const inner = cardHTML(db.me, 'tile', { draft: ui.cardDraft, over: { style: s.id }, teaser: true, fx: false });
      return locked
        ? `<button class="tile locked" data-act="lockedStyle" data-v="${s.id}">${inner}<span>🔒 ${s.label} ${BADGE_BY_ID[s.req].icon}</span></button>`
        : tile('style', s.id, s.label, inner, c.style === s.id);
    }).join('');
    return `<h3>${title}</h3><div class="tiles">${tiles}</div>`;
  }).join('');
  return `
  <section class="card">
    <h2>Border</h2>
    <div class="field-row">${colorIn('color', 'Colour 1', c.color)}${colorIn('color2', 'Colour 2', c.color2)}</div>
    ${groups}
    <h3>Thickness</h3>${opt('width', WIDTHS, c.width)}
  </section>`;
}

function panelShape() {
  const c = cur();
  return `
  <section class="card">
    <h2>🔷 Shape</h2>
    <div class="tiles">${SHAPES.map(([v, l]) => tile('shape', v, l, cardHTML(db.me, 'tile', { draft: ui.cardDraft, over: { shape: v }, fx: false }), c.shape === v)).join('')}</div>
  </section>`;
}

function panelBg() {
  const c = cur();
  const bgTiles = BGS.filter(([v]) => v !== 'image' || c.image).map(([v, l]) =>
    tile('bg', v, l, cardHTML(db.me, 'tile', { draft: ui.cardDraft, over: { bg: v }, fx: false }), c.bg === v)).join('');
  return `
  <section class="card">
    <h2>Background</h2>
    <div class="tiles">${bgTiles}</div>
    <div class="photo-row">
      <label class="ghost-btn">📷 ${c.image ? 'Change photo' : 'Upload a photo'}<input type="file" accept="image/*" data-upload hidden></label>
      ${c.image ? `<button class="ghost sm danger" data-act="removePhoto">Remove photo</button>` : ''}
    </div>
    ${c.bg === 'image' && c.image ? `
      <label class="slider">Darken <input type="range" min="0" max="85" value="${c.dim}" data-field="dim"></label>
      <label class="slider">Position <input type="range" min="0" max="100" value="${c.pos}" data-field="pos"></label>` : ''}
    ${c.bg === 'tint' ? `<p class="muted sm">Tint uses your border colour 1.</p>` : ''}
    ${c.bg === 'kit' ? `<p class="muted sm">Uses your kit pattern and colours from the 👕 Kit tab.</p>` : ''}
  </section>`;
}

function panelFx() {
  const c = cur();
  return `
  <section class="card">
    <div class="row between"><h2>✨ Effects</h2>${c.fx && c.fx !== 'none' ? '<button class="ghost sm" data-act="cardOpt" data-k="fx" data-v="none">Turn off</button>' : ''}</div>
    ${FX_GROUPS.map(([g, title]) => `<h3>${title}</h3><div class="tiles fx-tiles">${FXS.filter(f => f[2] === g).map(([v, l]) =>
      tile('fx', v, l, cardHTML(db.me, 'tile', { draft: ui.cardDraft, over: { fx: v } }), c.fx === v)).join('')}</div>`).join('')}
    ${c.fx === 'drills' ? '<p class="muted sm">🌀 Pierce the heavens! Pairs nicely with the Spiral border.</p>' : ''}
    ${c.fx === 'mine' && !c.emoji && !c.emojiImg ? '<p class="muted sm">Floats your icon — pick one in 😀 Emoji (or upload your own sticker).</p>' : ''}
  </section>`;
}

function panelKit() {
  const c = cur();
  const kitTile = ([v, l]) => tile('kit', v, l, `<span class="kitwrap" style="${cardVars({ ...c, num: '' })}">${kitSVG({ ...c, kit: v, num: '' }, 'kit-tile')}</span>`, c.kit === v);
  return `
  <section class="card">
    <h2>👕 Your kit</h2>
    <h3>Show on card</h3>${opt('kitShow', KIT_SHOW, c.kitShow)}
    <h3>Shirt number</h3>
    <div class="row gap"><input type="text" inputmode="numeric" maxlength="2" data-field="num" value="${esc(c.num)}" placeholder="0-99" style="width:90px;flex:none;text-align:center;font-size:20px;font-weight:800">
      <span class="muted sm">Shown on the shirt, or as a badge in team lists.</span></div>
    <h3>Colours</h3>
    <div class="field-row">${colorIn('k1', 'Main', c.k1)}${colorIn('k2', 'Second', c.k2)}${colorIn('trim', 'Collar & cuffs', c.trim)}${colorIn('numColor', 'Number', c.numColor)}</div>
    <h3>Pattern</h3>
    <div class="tiles kit-tiles">${KITS.map(kitTile).join('')}</div>
    <div class="row gap" style="margin-top:12px">
      <button class="ghost sm ${c.bg === 'kit' ? 'primary' : ''}" data-act="cardOpt" data-k="bg" data-v="kit">${c.bg === 'kit' ? '✓ Kit is the card background' : 'Use kit as card background'}</button></div>
    <p class="muted sm" style="margin:10px 0 0">Want a famous kit? Tap ⭐ Presets up top for a legend's kit, then change the number here.</p>
  </section>`;
}

function panelName() {
  const c = cur();
  const sample = (cls, label) => `<span class="pcard ${cls}" style="${cardVars(c)};background:none;padding:0"><span class="pc-name"><span class="pc-nm">${label}</span></span></span>`;
  return `
  <section class="card">
    <h2>✍️ Name</h2>
    <h3>Font</h3>
    <div class="tiles">${FONTS.map(([v, l]) => tile('font', v, l, sample(`f-${v} tx-${slug(c.text)}`, esc(name(db.me))), c.font === v)).join('')}</div>
    <h3>Effect</h3>
    <div class="tiles">${TEXTS.map(([v, l]) => tile('text', v, l, sample(`f-${slug(c.font)} tx-${v}`, esc(name(db.me))), c.text === v)).join('')}</div>
    <div class="field-row">${colorIn('nameColor', 'Name colour', c.nameColor)}<span class="muted sm">Glow, 3D & Gradient use your border colours.</span></div>
  </section>
  <section class="card">
    <h2>Tagline</h2>
    <input type="text" data-field="tagline" value="${esc(c.tagline)}" placeholder="e.g. The Wall, Kralj stola…" maxlength="28">
    <p class="muted sm" style="margin:6px 0 0">Shown on your big card (stats & wheel pick).</p>
  </section>`;
}

function panelEmoji() {
  const c = cur(), stickers = playerById(db.me)?.stickers || [];
  return `
  <section class="card">
    <h2>😀 Emoji & sticker</h2>
    <p class="muted sm" style="margin:0 0 4px">A sticker on your small cards, next to your name on the big one.</p>
    <h3>Your stickers <span class="muted sm">${stickers.length}/${MAX_STICKERS}</span></h3>
    <div class="stickers">
      ${stickers.map(s => `<span class="stk ${c.emojiImg === s ? 'on' : ''}">
        <button data-act="cardOpt" data-k="emojiImg" data-v="${s}" aria-label="Use this sticker"><img src="${s}" alt=""></button>
        <button class="stk-del" data-act="delSticker" data-v="${s}" aria-label="Delete sticker">×</button></span>`).join('')}
      ${stickers.length < MAX_STICKERS ? '<label class="stk-add" title="Upload your own">＋<span>Upload</span><input type="file" accept="image/png,image/*" data-sticker hidden></label>' : ''}
    </div>
    <p class="muted sm" style="margin:6px 0 0">Any image works — a PNG with a transparent background looks best. Empty edges are trimmed automatically.</p>
    <h3>Emoji</h3>
    <div class="emojis">
      <button class="${!c.emoji && !c.emojiImg ? 'on' : ''}" data-act="clearIcon" aria-label="No icon">∅</button>
      ${EMOJIS.map(e => `<button class="${!c.emojiImg && c.emoji === e ? 'on' : ''}" data-act="cardOpt" data-k="emoji" data-v="${e}">${e}</button>`).join('')}
    </div>
    <div class="row gap" style="margin-top:10px"><span class="muted sm" style="flex:none">Or type any emoji:</span>
      <input type="text" data-field="emoji" value="${esc(c.emoji)}" maxlength="8" style="width:80px;flex:none;text-align:center"></div>
  </section>`;
}

function panelBadges() {
  const me = db.me, earned = earnedBadges(me), stats = badgeStats().get(me) || emptyBadgeStats(), shown = cur().badges || [];
  const tiles = BADGES.map(b => {
    const got = earned.has(b.id), on = shown.includes(b.id), [n, target] = b.prog(stats);
    const unlock = STYLES.find(s => s.req === b.id);
    const status = got ? (on ? '★ Wearing it' : 'Tap to wear') : `${Math.min(n, target)}/${target}`;
    return `<button class="btile ${got ? 'got' : 'locked'} ${on ? 'on' : ''}" data-act="toggleBadge" data-id="${b.id}" ${got ? '' : 'disabled'}>
      <span class="bi pcw-big">${medalHTML(b)}</span><b>${b.name}</b><span class="bd">${b.desc}</span>
      ${frameFor(b.id) ? `<span class="bu">💎 ${frameFor(b.id).label} frame</span>` : ''}
      ${unlock ? `<span class="bu">🎁 Unlocks ${unlock.label} border</span>` : ''}<span class="bp">${status}</span></button>`;
  }).join('');
  return `<section class="card"><h2>🏅 Medals <span class="muted sm">${earned.size}/${BADGES.length} earned · wear up to 3</span></h2>
    <p class="muted sm" style="margin:0 0 10px">Medals hang under your card everywhere — the ribbon takes your border colours.</p>
    <div class="bgrid" style="${cardVars(cur())}">${tiles}</div></section>`;
}

// ------------------------------------------------------------ "Me" tab (account)
function viewAccount() {
  const temp = playerById(db.me)?.pwTemp, played = badgeStats().get(db.me)?.rounds;
  return `<div class="acct">
  <section class="card me-hero">
    ${cardHTML(db.me, 'big')}
    <div class="row gap wrap" style="margin-top:12px">
      <button class="ghost sm" data-act="tab" data-tab="card">🎨 Edit my card</button>
      ${played ? `<button class="ghost sm" data-act="detail" data-id="${db.me}">📊 My stats</button>` : ''}
    </div>
  </section>
  <section class="card${temp ? ' pw-urgent' : ''}">
    <h2>🔒 Change password</h2>
    ${temp ? `<div class="notice">You're still using the password the admin gave you — pick your own.</div>` : ''}
    <form data-form="password" class="stack">
      <input type="password" name="old" placeholder="Current password" autocomplete="current-password">
      <input type="password" name="new" placeholder="New password (min 4)" autocomplete="new-password">
      <input type="password" name="again" placeholder="Repeat new password" autocomplete="new-password">
      <button class="primary" type="submit">Change password</button>
    </form>
  </section>
  <section class="card">
    <h2>📱 Open on a phone</h2>
    ${(db.urls || []).map(u => `<div class="url">${esc(u)}</div>`).join('')}
    <p class="muted sm" style="margin:8px 0 0">Same Wi-Fi as the PC running the server. "Add to Home screen" gives you an app icon.</p>
  </section>
  <button class="ghost big" data-act="logout">Log out</button></div>`;
}

function setDraft(key, value) {
  ui.cardDraft = ui.cardDraft || {};
  const saved = cardOf(db.me);
  if (JSON.stringify(saved[key]) === JSON.stringify(value)) delete ui.cardDraft[key];
  else ui.cardDraft[key] = value;
}
function applyLook(fields) {
  const earned = earnedBadges(db.me);
  for (const [k, v] of Object.entries(fields)) {
    if (!LOOK_KEYS.includes(k)) continue;
    if (k === 'style' && STYLE_BY_ID[v]?.req && !earned.has(STYLE_BY_ID[v].req)) continue;
    setDraft(k, v);
  }
}

function refreshMe(panel = true) {
  if (ui.tab !== 'card') return;
  const p = $('#mePreview'); if (p) p.innerHTML = mePreviewHTML();
  if (panel) { const el = $('#mePanel'); if (el) el.innerHTML = mePanelHTML(); }
  const s = $('#meSave'); if (s) { s.innerHTML = meSaveHTML(); s.classList.toggle('dirty', draftDirty()); }
}

async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Can't read that image — try a JPG or PNG"));
      i.src = url;
    });
    const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', .85);
  } finally { URL.revokeObjectURL(url); }
}

const genPassword = () => `${PW_WORDS[randInt(PW_WORDS.length)]}-${10 + randInt(90)}`;
const pick = a => a[randInt(a.length)];
const randColor = () => '#' + [0, 0, 0].map(() => (40 + randInt(216)).toString(16).padStart(2, '0')).join('');

Object.assign(A, {
  meTab(el) {
    ui.meTab = el.dataset.v; store.set('meTab', ui.meTab); refreshMe();
    document.querySelectorAll('.me-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === ui.meTab));
    syncMeTabs(true); window.scrollTo(0, 0);
  },
  tabsScroll(el) { const t = $('#meTabs'); t?.scrollBy({ left: +el.dataset.dir * t.clientWidth * .6, behavior: 'smooth' }); },
  cardOpt(el) {
    const k = el.dataset.k, v = el.dataset.v;
    if (k === 'bg' && v === 'image' && !cur().image) return toast('Upload a photo first 📷');
    setDraft(k, v);
    if (k === 'emoji') setDraft('emojiImg', '');
    if (k === 'kitShow' && v !== 'none' && !cur().num) toast('Add a shirt number below ⬇️');
    refreshMe();
  },
  lockedFrame(el) {
    const f = FRAME_BY_ID[el.dataset.v], b = BADGE_BY_ID[f.req];
    toast(`🔒 ${f.label} frame: earn ${b.icon} ${b.name} — ${b.desc.toLowerCase()}`);
  },
  lockedStyle(el) {
    const s = STYLE_BY_ID[el.dataset.v], b = BADGE_BY_ID[s.req];
    toast(`🔒 ${s.label}: earn ${b.icon} ${b.name} — ${b.desc.toLowerCase()}`);
  },
  preset(el) {
    const p = (el.dataset.set === 'legend' ? LEGENDS : THEMES)[+el.dataset.i];
    applyLook(p); refreshMe();
  },
  randomize() {
    const earned = earnedBadges(db.me), styles = STYLES.filter(s => !s.req || earned.has(s.req));
    applyLook({
      style: pick(styles).id, shape: pick(SHAPES)[0], width: pick(WIDTHS)[0], fx: pick(FXS)[0],
      bg: pick(BGS.filter(([v]) => v !== 'image' || cur().image))[0], font: pick(FONTS)[0], text: pick(TEXTS)[0],
      color: randColor(), color2: randColor(), emoji: pick(EMOJIS), kit: pick(KITS)[0], k1: randColor(), k2: randColor(),
    });
    refreshMe();
  },
  resetLook() {
    const base = defaultColor(db.me);
    applyLook({ ...CARD_DEFAULT, color: base, k1: base });
    refreshMe();
  },
  toggleBadge(el) {
    const list = [...(cur().badges || [])], id = el.dataset.id, i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else if (list.length >= 3) return toast('Max 3 medals — tap one to take it off first');
    else list.push(id);
    setDraft('badges', list); refreshMe();
  },
  async saveCard() {
    await api('/api/me/card', ui.cardDraft);
    ui.cardDraft = null; refreshMe(); toast('Card saved ✨');
  },
  discardCard() { ui.cardDraft = null; refreshMe(); },
  clearIcon() { setDraft('emoji', ''); setDraft('emojiImg', ''); refreshMe(); },
  async delSticker(el) {
    if (!confirm('Delete this sticker?')) return;
    await api('/api/me/sticker/delete', { path: el.dataset.v });
    if (ui.cardDraft?.emojiImg === el.dataset.v) delete ui.cardDraft.emojiImg;
    refreshMe(); toast('Sticker deleted');
  },
  async removePhoto() {
    if (!confirm('Remove your photo?')) return;
    await api('/api/me/photo/delete', {});
    if (ui.cardDraft) delete ui.cardDraft.bg;
    refreshMe(); toast('Photo removed');
  },
  async logout() {
    await fetch('/api/logout', { method: 'POST' }).catch(() => {});
    ui.authed = false; ui.cardDraft = null; ui.detail = null; ui.welcome = false; ui.loginPw = null; render();
  },
});

const FIELD_VARS = { color: '--c1', color2: '--c2', k1: '--k1', k2: '--k2', trim: '--kt', numColor: '--kn', nameColor: '--nc' };
document.addEventListener('input', e => {
  const f = e.target.dataset?.field;
  if (!f || ui.tab !== 'card') return;
  let v = e.target.value;
  if (f === 'num') v = e.target.value = v.replace(/\D/g, '').slice(0, 2);
  if (f === 'dim' || f === 'pos') v = +v;
  setDraft(f, v);
  if (f === 'emoji') setDraft('emojiImg', '');
  refreshMe(false);
  if (FIELD_VARS[f]) document.querySelectorAll('#mePanel .pcard[style], #mePanel .pcw, #mePanel .kitwrap, #mePanel .bgrid').forEach(el => el.style.setProperty(FIELD_VARS[f], v));
});

/** Load any image, trim fully transparent edges, fit into 160px and return a PNG data URL. */
async function shrinkSticker(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Can't read that image — try a PNG"));
      i.src = url;
    });
    const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const work = document.createElement('canvas');
    work.width = w; work.height = h;
    const wctx = work.getContext('2d');
    wctx.drawImage(img, 0, 0, w, h);
    const px = wctx.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) throw new Error('That image is completely transparent');
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, s = Math.min(1, 160 / Math.max(cw, ch));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(cw * s)); out.height = Math.max(1, Math.round(ch * s));
    out.getContext('2d').drawImage(work, x0, y0, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

document.addEventListener('change', async e => {
  if (e.target.matches?.('input[type=color][data-field]')) return refreshMe();
  if (e.target.matches?.('[data-sticker]')) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      toast('Uploading sticker…');
      await api('/api/me/sticker', { data: await shrinkSticker(file) });
      if (ui.cardDraft) { delete ui.cardDraft.emojiImg; delete ui.cardDraft.emoji; }
      refreshMe(); toast('Sticker added and set as your icon ✨');
    } catch (err) { toast(err.message, true); }
    return;
  }
  if (!e.target.matches?.('[data-upload]')) return;
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    toast('Uploading…');
    await api('/api/me/photo', { data: await shrinkPhoto(file) });
    if (ui.cardDraft) { delete ui.cardDraft.bg; delete ui.cardDraft.image; }
    refreshMe(); toast('Photo set as your card background 📷');
  } catch (err) { toast(err.message, true); }
});

// ------------------------------------------------------------ hold a card → their stats, hover / hold a medal → what it is
const HOLD_MS = 450;
let hold = null, swallowClick = false, tipTimer = 0;

function openProfile(id) {
  if (!computeStats().P.get(id)) return toast(`${name(id)} hasn't played a round yet`);
  ui.detail = id; renderModal();
}
function showTip(m, linger) {
  let t = $('#tip');
  if (!t) { t = document.createElement('div'); t.id = 'tip'; document.body.appendChild(t); }
  const d = m.dataset, kind = { title: '🏆 Title · one holder at a time', bad: '😬 Shame title · until someone takes it', medal: '🏅 Medal' }[d.tipk] || '';
  t.className = `tip-${d.tipk || 'medal'}`;
  t.innerHTML = `<div class="tip-h"><span class="tip-i">${esc(m.querySelector('b')?.textContent || '')}</span><b>${esc(d.tip)}</b></div>
    <div class="tip-d">${esc(d.tipd || '')}</div>${d.tipv ? `<div class="tip-v">Now: ${esc(d.tipv)}</div>` : ''}
    ${d.tipf ? `<div class="tip-f">💎 Unlocks the ${esc(d.tipf)} frame</div>` : ''}<div class="tip-k">${kind}</div>`;
  const r = m.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  t.style.top = `${r.top - h - 10 >= 8 ? r.top - h - 10 : r.bottom + 10}px`;
  t.classList.add('show');
  clearTimeout(tipTimer);
  if (linger) tipTimer = setTimeout(hideTip, 3500);
}
function hideTip() { clearTimeout(tipTimer); $('#tip')?.classList.remove('show'); }
function cancelHold() {
  if (!hold) return;
  clearTimeout(hold.timer); hold.el.classList.remove('holding'); hold = null;
}
document.addEventListener('pointerdown', e => {
  hideTip(); cancelHold(); swallowClick = false;
  if (e.button > 0) return;
  const medal = e.target.closest('.medal[data-tip]'), card = !medal && e.target.closest('.pcw[data-pid]');
  const el = medal || card;
  if (!el) return;
  if (card) card.classList.add('holding');
  hold = { el, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
    cancelHold(); swallowClick = true;                 // the click that ends this press must not also select / close
    navigator.vibrate?.(12);
    if (medal) showTip(medal, true); else openProfile(card.dataset.pid);
  }, HOLD_MS) };
});
document.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) cancelHold(); });
document.addEventListener('pointerup', cancelHold);
document.addEventListener('pointercancel', cancelHold);
window.addEventListener('click', e => { if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
// no browser menu / text selection on a long press over a card or medal
document.addEventListener('contextmenu', e => { if (e.target.closest('.pcw[data-pid], .medal[data-tip]')) e.preventDefault(); });
// mouse: plain hover shows the medal info
document.addEventListener('pointerover', e => {
  const m = e.pointerType === 'mouse' && e.target.closest('.medal[data-tip]');
  if (m && !m.contains(e.relatedTarget)) showTip(m);
});
document.addEventListener('pointerout', e => {
  const m = e.pointerType === 'mouse' && e.target.closest('.medal[data-tip]');
  if (m && !m.contains(e.relatedTarget)) hideTip();
});
document.addEventListener('scroll', hideTip, true);
