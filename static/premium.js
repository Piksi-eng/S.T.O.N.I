'use strict';
// Premium shop (a meme): full-look skin bundles that can't be bought in the app. The only "payment method" is
// paying an admin in Code3Bank; the buyer taps "I've paid", the admin gets a request in the Admin tab and unlocks it.
// A worn skin replaces the whole card: border, premium-only shape, background, name style and its own frame.

const RARITY = { rare: ['Rare', '#38bdf8'], epic: ['Epic', '#c084fc'], legendary: ['Legendary', '#facc15'], mythic: ['Mythic', '#f43f5e'], corporate: ['Corporate', '#22d3ee'] };
// a neon reel: rolls through the symbols and locks on a 7 (the strip starts and ends on 7, so the loop is seamless)
const neonReel = i => `<i style="--i:${i}"><b><u>7</u><s>🍒</s><em>BAR</em><s>💎</s><u>7</u><s>🍋</s><em>BAR</em><s>🔔</s><u>7</u></b></i>`;
const reels = () => [0, 1, 2].map(i => `<i style="--i:${i}"><b>🍒<br>🍋<br>🔔<br>⭐<br>7️⃣<br>💎<br>🍒</b></i>`).join('');
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const SKINS = [
  { id: 'jackpot', icon: '🎰', name: 'Jackpot', rarity: 'legendary', price: '€49.99', was: '€99.99',
    blurb: 'Spinning reels, chasing casino bulbs and a shower of coins. Ticket-cut card.',
    look: { shape: 'rounded', font: 'varsity', text: 'glow', nameColor: '#fde047', color: '#facc15', color2: '#dc2626', fx: 'none', kitShow: 'none' },
    inner: `<span class="sk-reels">${reels()}</span>`,
    back: many(8, i => `<i class="coin" style="--x:${(i * 13 + 5) % 100}%;--t:${(2.2 + (i % 3) * .5).toFixed(1)}s;--d:${(-i * .45).toFixed(2)}s"></i>`),
    front: '<i class="lever"></i>' },
  { id: 'neon', icon: '🌃', name: 'Neon 777', rarity: 'epic', price: '€19.99', was: '€39.99',
    blurb: 'A synthwave slot machine: double neon tubes, a striped neon sun, three reels that lock on 7·7·7 and a JACKPOT sign. Hex-cut card.',
    look: { shape: 'rounded', font: 'wide', text: 'glow', nameColor: '#fdf4ff', color: '#ec4899', color2: '#22d3ee', fx: 'none', kitShow: 'none' },
    inner: `<span class="sk-sun"></span><span class="sk-floor"></span><span class="sk-slot">${[0, 1, 2].map(neonReel).join('')}</span><span class="sk-jp">JACKPOT</span>`,
    back: '<i class="tube"></i>',
    front: '<i class="sign">777</i><i class="die a">🎲</i><i class="die b">🎲</i>' + many(4, i => `<i class="suit s${i}">${'♠♥♦♣'[i]}</i>`) },
  { id: 'forest', icon: '🌳', name: 'Tree of Life', rarity: 'rare', price: '€9.99', was: '€14.99',
    blurb: 'One mighty tree swaying in the breeze, branches growing over your card and leaves drifting down. Organic bark card.',
    look: { shape: 'rounded', font: 'serif', text: 'shadow3d', nameColor: '#fefce8', color: '#78350f', color2: '#3f6212', fx: 'none', kitShow: 'none' },
    inner: '<span class="sk-sky"></span><span class="sk-grass"></span><span class="sk-tree"></span>',
    back: many(7, i => `<i class="leaf" style="--x:${(i * 17 + 3) % 104}%;--t:${(3.5 + (i % 3)).toFixed(1)}s;--d:${(-i * .8).toFixed(1)}s">${i % 3 ? '🍃' : '🍂'}</i>`),
    front: '<i class="branch l"></i><i class="branch r"></i><i class="bird">🐦</i>' },
  { id: 'reaper', icon: '🌶️', name: 'Carolina Reaper', rarity: 'mythic', price: '€66.60', was: '2,200,000 SHU',
    blurb: 'The world\'s hottest pepper — wrinkly red skin, green cap, the scorpion tail and 2.2 million Scoville units of pain. Pepper-shaped card.',
    look: { shape: 'rounded', font: 'varsity', text: 'glow', nameColor: '#fff1f0', color: '#e3161b', color2: '#7a0505', fx: 'none', kitShow: 'none' },
    inner: '<span class="sk-heat"></span><span class="sk-pepper"></span><span class="sk-shu">🔥 2,200,000 SHU</span>',
    back: '<i class="cap"></i><i class="stem"></i>' + many(9, i => `<i class="ember" style="--x:${(i * 11 + 4) % 100}%;--t:${(1.4 + (i % 4) * .3).toFixed(1)}s;--d:${(-i * .37).toFixed(2)}s"></i>`),
    front: '<i class="skull">💀</i><i class="mini a"></i><i class="mini b"></i>' },
  { id: 'mati', icon: '🧿', name: 'Mati · Evil Eye', rarity: 'legendary', price: '€7.77', was: 'bad luck',
    blurb: 'The Greek blue eye: Aegean blue, a Greek key border and glass beads that ward off upsets. It blinks.',
    look: { shape: 'rounded', font: 'serif', text: 'none', nameColor: '#ffffff', color: '#1d4ed8', color2: '#ffffff', fx: 'none', kitShow: 'none' },
    inner: '<span class="sk-sea"></span><span class="sk-eye"></span>',
    back: '<i class="bead a"></i><i class="bead b"></i><i class="bead c"></i>',
    front: many(5, i => `<i class="glint" style="--x:${8 + i * 21}%;--d:${(-i * .6).toFixed(1)}s">✦</i>`) },
  { id: 'nazartree', icon: '🧿', name: 'Nazar Tree', rarity: 'mythic', price: '€17.77', was: 'bad luck',
    blurb: 'Tree of Life meets the evil eye: an Aegean tree hung full of blue nazar beads, beads swinging from the branches and a big blinking eye in the sky.',
    look: { shape: 'rounded', font: 'serif', text: 'shadow3d', nameColor: '#ffffff', color: '#1d4ed8', color2: '#78350f', fx: 'none', kitShow: 'none' },
    inner: '<span class="sk-sky"></span><span class="sk-sea"></span><span class="sk-key"></span><span class="sk-tree"></span><span class="sk-eye"></span>',
    back: many(6, i => `<i class="leaf" style="--x:${(i * 19 + 5) % 104}%;--t:${(3.6 + (i % 3)).toFixed(1)}s;--d:${(-i * .9).toFixed(1)}s">🍃</i>`),
    front: '<i class="branch l"></i><i class="branch r"></i><i class="bead a"></i><i class="bead b"></i><i class="bead c"></i><i class="bead d"></i>' },
  { id: 'dog', icon: '🐶', name: 'Good Boy', rarity: 'epic', price: '€14.99', was: '1 treat',
    blurb: 'Floppy ears, a wagging tail, paw prints and a tennis ball. Who\'s a good boy?',
    look: { shape: 'pill', font: 'rounded', text: 'none', nameColor: '#fff7ed', color: '#b45309', color2: '#fde68a', fx: 'none', kitShow: 'none' },
    inner: '<span class="sk-paws"></span><span class="sk-bone">🦴</span>',
    back: '<i class="ear l"></i><i class="ear r"></i><i class="tail"></i>',
    front: '<i class="ball">🎾</i>' + many(4, i => `<i class="paw" style="--x:${10 + i * 22}%;--d:${(-i * .5).toFixed(1)}s">🐾</i>`) },
  { id: 'code3', icon: '🏢', name: 'Code3Profit', rarity: 'corporate', price: '€33.33', was: 'employees only',
    blurb: 'Our colours and our logo: the purple C, the teal disc and the big white 3 — with a profit chart that only goes up.',
    look: { shape: 'rounded', font: 'bold', text: 'shine', nameColor: '#ffffff', color: '#52008b', color2: '#006766', fx: 'none', kitShow: 'none' },
    inner: '<span class="sk-code"></span><span class="sk-chart"></span><span class="sk-logo"></span>',
    back: many(6, i => `<i class="cash" style="--x:${8 + i * 17}%;--t:${(2 + (i % 3) * .6).toFixed(1)}s;--d:${(-i * .5).toFixed(1)}s">$</i>`),
    front: '<i class="badge3"></i><i class="case">💼</i>' },
];
const SKIN_BY_ID = Object.fromEntries(SKINS.map(s => [s.id, s]));
const ownsSkin = (id, skin) => (playerById(id)?.premium || []).includes(skin);
/** The skin a card wears (or null): only if its owner unlocked it; shop previews (teaser) always show it. */
function premiumSkin(id, c, teaser) {
  const s = SKIN_BY_ID[c.skin];
  return s && (teaser || ownsSkin(id, s.id)) ? s : null;
}
const adminNames = () => db.players.filter(p => p.admin).map(p => p.name).join(' or ') || 'the admin';
const myRequest = skin => (db.requests || []).find(r => r.player === db.me && r.skin === skin);

// ------------------------------------------------------------ Edit Card → Premium
function panelPremium() {
  const c = cur(), owned = playerById(db.me)?.premium || [];
  const tiles = SKINS.map(s => {
    const [rar, rc] = RARITY[s.rarity], mine = owned.includes(s.id), on = c.skin === s.id, req = myRequest(s.id);
    const btn = mine
      ? (on ? `<button class="ghost sm" data-act="wearSkin" data-v="none">✓ Wearing · take off</button>` : `<button class="primary sm" data-act="wearSkin" data-v="${s.id}">Wear it</button>`)
      : req ? `<button class="ghost sm" data-act="buySkin" data-v="${s.id}">⏳ Waiting for unlock</button>`
      : `<button class="buy sm" data-act="buySkin" data-v="${s.id}">🛒 Buy ${s.price}</button>`;
    return `<div class="shop-item${mine ? ' owned' : ''}${on ? ' on' : ''}" style="--rc:${rc}">
      <div class="shop-rar"><span>${rar}</span>${mine ? '<b>OWNED</b>' : '<b>🔒</b>'}</div>
      <div class="shop-prev">${cardHTML(db.me, 'big', { draft: ui.cardDraft, over: { skin: s.id }, teaser: true, medals: false, preview: true })}</div>
      <div class="shop-info"><b>${s.icon} ${s.name}</b><span>${s.blurb}</span></div>
      <div class="shop-buy">${mine ? '<span class="shop-price">In your locker</span>' : `<span class="shop-price">${s.price} <s>${s.was}</s></span>`}${btn}</div>
    </div>`;
  }).join('');
  return `<section class="card shop">
    <div class="shop-banner"><b>💎 PREMIUM SHOP</b><span>🔥 LIMITED TIME · −50% · ONLY TODAY (every day)</span></div>
    <p class="muted sm" style="margin:8px 0 12px">Skins replace your whole look — border, a premium-only shape, background, name style and their own frame.
      They can't be earned. They can only be <i>bought</i>.</p>
    <div class="shop-grid">${tiles}</div></section>`;
}

// ------------------------------------------------------------ checkout (no real payment, obviously)
const PAY_METHODS = [
  ['card', '💳', 'Credit card', 'Declined. We don\'t trust plastic.'],
  ['paypal', '🅿️', 'PayPal', 'PayPal is scared of us.'],
  ['crypto', '🪙', 'Crypto', 'Our wallet is a USB stick we lost.'],
  ['apple', '📱', 'Apple Pay', 'Not supported on Android. Or iPhone.'],
  ['bank', '🏦', 'Code3Bank', 'The only bank that matters.'],
];
function renderShop() {
  let el = $('#shop');
  if (!ui.shop) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'shop'; document.body.appendChild(el); }
  const s = SKIN_BY_ID[ui.shop.skin], step = ui.shop.step, admins = adminNames();
  let body;
  if (step === 'pay') body = `<h2>Choose a payment method</h2>
    <div class="paylist">${PAY_METHODS.map(([k, ic, l, why]) => `<button class="pay${k === 'bank' ? ' ok' : ''}${ui.shop.tried === k ? ' tried' : ''}" data-act="payWith" data-v="${k}">
      <span class="pay-ic">${ic}</span><span class="pay-l"><b>${l}</b><small>${ui.shop.tried === k || k === 'bank' ? why : '&nbsp;'}</small></span>${k === 'bank' ? '<span class="pay-tag">ONLY ONE THAT WORKS</span>' : ''}</button>`).join('')}</div>`;
  else if (step === 'bank') body = `<h2>🏦 Pay with Code3Bank</h2>
    <ol class="bank-steps">
      <li>Open <b>Code3Bank</b>.</li>
      <li>Send <b class="gold">${s.price}</b> to <b>${esc(admins)}</b>.</li>
      <li>Payment note: <span class="url">STONI ${esc(s.name)}</span></li>
      <li>Tap the button below — ${esc(admins)} gets a notification and unlocks your skin.</li>
    </ol>
    <p class="muted sm">No refunds. No receipts. No questions asked.</p>
    <button class="primary big" data-act="paidSkin">📨 I've paid — notify ${esc(admins)}</button>`;
  else if (step === 'done') body = `<div class="shop-done"><div class="big-ic">📨</div><h2>Request sent!</h2>
    <p>${esc(admins)} will check Code3Bank and unlock <b>${s.icon} ${esc(s.name)}</b> for you. It shows up in your Premium tab as soon as it's done.</p>
    <button class="primary big" data-act="closeShop">Can't wait 🤩</button></div>`;
  else body = `<div class="shop-cart">${cardHTML(db.me, 'big', { draft: ui.cardDraft, over: { skin: s.id }, teaser: true, medals: false, preview: true })}</div>
    <h2>${s.icon} ${esc(s.name)} <span class="rar" style="color:${RARITY[s.rarity][1]}">${RARITY[s.rarity][0]}</span></h2>
    <p class="muted">${s.blurb}</p>
    <div class="cart-row"><span>Skin bundle</span><b>${s.price}</b></div>
    <div class="cart-row muted"><span>Service fee</span><span>€0.00 (we're not monsters)</span></div>
    <div class="cart-row muted"><span>Emotional damage insurance</span><span>included</span></div>
    ${myRequest(s.id) ? `<p class="notice">⏳ You already asked for this one — ${esc(admins)} hasn't unlocked it yet.</p>` : ''}
    <button class="buy big" data-act="checkout">Checkout ${s.price}</button>`;
  el.innerHTML = `<div class="shop-sheet" data-stop><button class="ghost sm shop-x" data-act="closeShop">✕</button>${body}</div>`;
  el.className = 'open';
}

Object.assign(A, {
  buySkin(el) { ui.shop = { skin: el.dataset.v, step: 'cart' }; renderShop(); },
  checkout() { ui.shop.step = 'pay'; renderShop(); },
  payWith(el) {
    if (el.dataset.v === 'bank') { ui.shop.step = 'bank'; return renderShop(); }
    ui.shop.tried = el.dataset.v; renderShop(); navigator.vibrate?.([40, 40, 40]);
  },
  async paidSkin() {
    await api('/api/me/premium/request', { skin: ui.shop.skin });
    ui.shop.step = 'done'; renderShop(); refreshMe();
  },
  closeShop(el, e) { if (e?.target.closest('[data-stop]') && el?.id === 'shop') return; ui.shop = null; renderShop(); },
  wearSkin(el) { setDraft('skin', el.dataset.v); refreshMe(); if (el.dataset.v !== 'none') toast('Looking expensive 💎 — don\'t forget to 💾 Save'); },
  async unlockSkin(el) {
    await api(`/api/players/${el.dataset.id}/premium`, { skin: el.dataset.v, on: el.dataset.on !== '0' });
    render(); toast(el.dataset.on !== '0' ? `Unlocked ${SKIN_BY_ID[el.dataset.v]?.name || el.dataset.v} 💎` : 'Skin removed');
  },
  async dropRequest(el) { await api(`/api/requests/${el.dataset.id}/delete`, {}); render(); },
});
document.addEventListener('click', e => { if (e.target.id === 'shop') A.closeShop(); });

// ------------------------------------------------------------ Admin: requests and who owns what
function premiumRequestsHTML() {
  const reqs = (db.requests || []).filter(r => playerById(r.player));
  if (!reqs.length) return '';
  return `<section class="card reqs"><h2>💎 Premium requests <span class="muted sm">check Code3Bank, then unlock</span></h2>
    ${reqs.map(r => { const s = SKIN_BY_ID[r.skin]; return `<div class="req">
      <span class="req-t"><b>${esc(name(r.player))}</b> wants <b>${s ? `${s.icon} ${esc(s.name)}` : esc(r.skin)}</b>
        <span class="muted sm">${s ? s.price + ' · ' : ''}${fmtDate(r.at)}</span></span>
      <button class="primary sm" data-act="unlockSkin" data-id="${r.player}" data-v="${r.skin}">✅ Unlock</button>
      <button class="ghost sm" data-act="dropRequest" data-id="${r.id}">✕</button></div>`; }).join('')}</section>`;
}
function premiumToolsHTML(p) {
  const owned = p.premium || [];
  return `<div class="prem-tools"><span class="muted sm">💎 Premium skins:</span>${SKINS.map(s => `<button class="chip sm${owned.includes(s.id) ? ' on' : ''}"
    data-act="unlockSkin" data-id="${p.id}" data-v="${s.id}" data-on="${owned.includes(s.id) ? 0 : 1}">${s.icon} ${s.name}</button>`).join('')}</div>`;
}
