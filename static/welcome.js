'use strict';
// First-login welcome. Shown once per player (the server remembers), then lands them in the Me tab.

const meP = () => playerById(db.me);

function maybeWelcome() {
  const p = meP();
  if (p && !p.welcomed) { ui.welcome = true; ui.tab = 'card'; ui.meTab = 'presets'; }
}

function renderWelcome() {
  const el = $('#welcome');
  if (!ui.authed || !ui.welcome || !meP()) {
    el.className = ''; el.innerHTML = ''; delete el.dataset.key;
    document.body.classList.remove('locked');
    return;
  }
  // Only rebuild when something shown here changed, so typing in the form isn't wiped by unrelated renders.
  const key = `${db.me}|${meP().pwTemp}|${!!ui.loginPw}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.className = 'open';
  el.innerHTML = viewWelcome();
  document.body.classList.add('locked');
}

// Example card on the welcome screen: the player's own name wearing a bit of everything.
const WELCOME_DEMO = { style: 'spin', color: '#22c55e', color2: '#facc15', shape: 'rounded', width: 'normal', bg: 'stadium', fx: 'sparkle',
  font: 'varsity', text: 'glow', nameColor: '#ffffff', emoji: '⚡', emojiImg: '', tagline: '', kit: 'stripes', kitShow: 'shirt',
  k1: '#16a34a', k2: '#ffffff', trim: '#111111', numColor: '#111111', num: '10', badges: ['champion', 'hattrick', 'founder'] };
const WELCOME_TRY = () => [LEGENDS[0], THEMES.find(t => t.name === 'Pierce the Heavens'), THEMES.find(t => t.name === 'Neon Night')].filter(Boolean);

// Callouts around the example card (two label tiers above and below so they never collide on small phones).
// [side, position, which end of the label the pointer hangs from, pointer length in px, label]
const WELCOME_CALLOUTS = [
  ['top', 'top:30px;left:0', 'start', 12, '🖼️ Border'],
  ['top', 'top:0;left:52%;transform:translateX(-50%)', 'center', 72, '🌄 Background ✨'],
  ['top', 'top:30px;right:0', 'end', 38, '👕 Kit & number'],
  ['bottom', 'bottom:30px;left:0', 'start', 89, '⚡ Icon'],
  ['bottom', 'bottom:30px;left:50%;transform:translateX(-50%)', 'center', 12, '🏅 Medals'],
  ['bottom', 'bottom:0;left:22%', 'start', 119, '✍️ Name style'],
];

function viewWelcome() {
  const p = meP(), needPw = p.pwTemp !== false;
  const callouts = WELCOME_CALLOUTS.map(([side, pos, align, len, label]) =>
    `<span class="co co-${side} co-${align}" style="${pos};--len:${len}px"><b>${label}</b><i class="co-l"></i></span>`).join('');
  const tries = WELCOME_TRY().map(t => `<button class="wl-try" data-act="welcomeTry" data-name="${esc(t.name)}">
      ${cardHTML(db.me, 'chip', { over: { ...t, emojiImg: '', kitShow: 'none' }, medals: false, demo: true })}<span>${esc(t.name)}</span></button>`).join('');
  return `<div class="wl">
    <div class="wl-hero">
      <div class="wl-ball">⚽</div>
      <h1>Dobrodošao, ${esc(p.name)}! 👋</h1>
      <p><b>S.T.O.N.I.</b> · <i>Sudbina Te Odabrala, Nema Izgovora</i></p>
    </div>

    ${needPw ? `<section class="wl-box todo">
      <h3>🔒 Set your own password</h3>
      <form data-form="welcomePw" class="wl-pw">
        ${ui.loginPw ? '' : '<input class="span2" type="password" name="old" placeholder="Current password" autocomplete="current-password">'}
        <input type="password" name="new" placeholder="New password" autocomplete="new-password">
        <input type="password" name="again" placeholder="Repeat" autocomplete="new-password">
        <button class="primary span2" type="submit">Save password</button>
      </form>
    </section>` : '<div class="wl-done">✓ Password set</div>'}

    <section class="wl-box">
      <h3>🎨 Make your card yours</h3>
      <div class="wl-demo">${callouts}${cardHTML(db.me, 'big', { over: WELCOME_DEMO, demo: true })}</div>
      <div class="wl-tries-h">Try a look 👇</div>
      <div class="wl-tries">${tries}</div>
    </section>

    <button class="primary big" data-act="welcomeGo">🎨 Customize my card</button>
    <button class="ghost wl-later" data-act="welcomeLater">Later</button>
  </div>`;
}

async function finishWelcome() {
  ui.welcome = false; ui.loginPw = null;
  try { await api('/api/me/welcomed', {}); } catch {}
}

FORMS.welcomePw = async f => {
  if (f.new.value !== f.again.value) throw new Error("New passwords don't match");
  await api('/api/me/password', { old: ui.loginPw ?? f.old.value, new: f.new.value });
  ui.loginPw = null;
  renderWelcome(); toast('Password saved 🔒');
};

Object.assign(A, {
  async welcomeGo() {
    await finishWelcome();
    ui.tab = 'card'; ui.meTab = 'presets'; store.set('meTab', 'presets');
    render(); window.scrollTo(0, 0);
    toast('Pick a look — tap Save when you like it ✨');
  },
  async welcomeLater() { await finishWelcome(); render(); },
  async welcomeTry(el) {
    const look = WELCOME_TRY().find(t => t.name === el.dataset.name);
    await finishWelcome();
    if (look) applyLook(look);
    ui.tab = 'card'; ui.meTab = 'presets'; store.set('meTab', 'presets');
    render(); window.scrollTo(0, 0);
    toast('Like it? Tap 💾 Save — or keep tweaking');
  },
});
