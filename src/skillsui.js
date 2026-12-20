// Skills panel (RuneScape-style grid), XP drops, level-up moment, items view and the "send Mochi to train" buttons.
// Self-contained: builds its own DOM on <body> (so the XP drops still show during the fishing game) + a 📈 levels button that sits in the toolbar on desktop
// and next to 📍 places on the phone bottom bar (not buried in ⋯). A smaller copy stays on screen during fishing, cooking and skating, which hide the toolbar.
// Everything is local to this visitor.
import { SKILLS, SKILL_IDS, ITEMS, itemsFor, fmtXp, MAX_LEVEL, benefitText } from './skills.js';
import { FISH } from './fish.js';
import { getSkillMultiplier, getActiveSynergies, wellFedLeft, fmtLeft } from './synergies.js'; // 🔗 cross-skill synergies
import { CROPS } from './features.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => String(s).replace(/^./, (c) => c.toUpperCase());

/* Mochi's voice for level-ups (PG, cute) */
const LINES = {
  fishing: ['fishing {L}!! the fish are SHOOK', 'fishing {L}. i can now exaggerate legitimately'],
  cooking: ['cooking {L}! chef mochi is in. burnt: only a little', 'cooking {L}. the campfire respects me now'],
  farming: ['farming {L}! the carrots are proud of me', 'farming {L}. green thumb (green wing)'],
  foraging: ['foraging {L}!! i am a professional rummager', 'foraging {L}. shells fear me. honey fears me more'],
  woodcutting: ['woodcutting {L}! tiny hammer, big dreams', 'woodcutting {L}. the treehouse is basically mine'],
  music: ['music {L}! the whole island is my audience', 'music {L}. beatbox but make it serious'],
  art: ['art {L}!! do not look at my masterpiece. ok look', 'art {L}. i am an artist. a small, round artist'],
  agility: ['agility {L}! i did not fall (much)', 'agility {L}. kickflip: pending. confidence: not'],
  sailing: ['sailing {L}! captain mochi reporting', 'sailing {L}. the river and i are close now'],
  astronomy: ['astronomy {L}! i know three whole constellations', 'astronomy {L}. the sky is my ceiling'],
  flying: ['flying {L}!! contact! (i still do not know what that means)', 'flying {L}. wings AND an airplane. unfair advantage'],
  gaming: ['gaming {L}! the avocado game stands no chance', 'gaming {L}. snacks + skill'],
  wildlife: ['wildlife {L}! the petrels and i are tight', 'wildlife {L}. i can whisper to whales (they ignore me)'],
  construction: ['construction {L}! i built that. with my wings. mostly', 'construction {L}. measure twice, bonk once'],
};

export function createSkillsUI({ skills, trainer, life, say = () => {}, music, mochi, sfx }) {
  const play = (k) => { try { (sfx || music?.sfx)?.(k); } catch { /* audio optional */ } };
  const css = document.createElement('style'); css.textContent = `
  #skillsBtn.on, #levelsMiniBtn.on { background: var(--ink, #2a1a10) !important; color: #fff8ec !important; }
  #skillsBtn .tl, #levelsMiniBtn .tl { font-size: 11px; opacity: .75; margin-left: 4px; }
  /* phone: places + levels share a left dock so the levels button is always on the main screen, not only inside ⋯ */
  #dockLeft { position: absolute; left: 16px; bottom: 16px; z-index: 6; display: flex; flex-direction: column-reverse; gap: 8px; align-items: flex-start; pointer-events: auto; }
  #dockLeft #placesBtn { position: static; left: auto; bottom: auto; }
  #dockLeft #skillsBtn { border: 0; padding: 8px 12px; border-radius: 99px; background: var(--cream, rgba(255,249,238,.86)); color: var(--ink, #2a1a10); font: 700 13px var(--font, system-ui), system-ui, sans-serif; cursor: pointer; box-shadow: 0 4px 16px rgba(60,30,10,.15); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
  @media (max-width: 640px) {
    #dockLeft { left: 10px; bottom: max(8px, env(safe-area-inset-bottom)); }
    /* the now-playing chip normally sits just above 📍 places; lift it above the levels stack */
    .nowplaying { bottom: calc(max(8px, env(safe-area-inset-bottom)) + 96px) !important; }
  }
  body.touchwalk #dockLeft, body.chatting #dockLeft { display: none !important; }
  /* mini-game copy: stays on screen while fishing/cooking/skating hide .tools / #ui */
  #levelsMiniBtn { position: fixed; z-index: 32; display: none; left: 10px; top: calc(58px + env(safe-area-inset-top)); border: 2px solid #fff; border-radius: 16px; padding: 6px 12px; background: #fff8ec; color: #2a1a10; font: 700 13px var(--font, system-ui), system-ui, sans-serif; cursor: pointer; box-shadow: 0 4px 14px rgba(40,20,10,.28); -webkit-tap-highlight-color: transparent; pointer-events: auto; }
  body.fishing #levelsMiniBtn, body.cooking #levelsMiniBtn, body.skating #levelsMiniBtn { display: block; }
  body.fishing #levelsMiniBtn { top: calc(96px + env(safe-area-inset-top)); } /* sit under the station / bait row */
  @media (max-width: 640px) { #levelsMiniBtn { min-height: 40px; font-size: 15px; } }
  #xpDrops { position: fixed; left: 50%; top: calc(max(10px, env(safe-area-inset-top)) + 118px); transform: translateX(-50%); z-index: 45; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .xpd { display: flex; align-items: center; gap: 6px; padding: 5px 12px 5px 8px; border-radius: 99px; background: rgba(40,25,12,.82); color: #fff8ec; font: 800 15px var(--font, system-ui), system-ui, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.28); animation: xpFloat 2.4s ease-out forwards; white-space: nowrap; }
  .xpd i { font-style: normal; font-size: 17px; } .xpd b { color: #ffe08a; }
  @keyframes xpFloat { 0% { opacity: 0; transform: translateY(16px) scale(.85); } 12% { opacity: 1; transform: translateY(0) scale(1.05); } 70% { opacity: 1; transform: translateY(-14px) scale(1); } 100% { opacity: 0; transform: translateY(-34px) scale(.98); } }
  #lvlBanner { position: fixed; left: 50%; top: calc(max(10px, env(safe-area-inset-top)) + 150px); transform: translateX(-50%); z-index: 46; pointer-events: none; }
  .lvlb { position: relative; pointer-events: auto; display: flex; align-items: center; gap: 12px; padding: 12px 20px 12px 14px; border-radius: 22px; background: linear-gradient(#fff8ec, #ffe9c0); color: #2a1a10; border: 4px solid #e8c88a; box-shadow: 0 14px 36px rgba(40,20,5,.4); font: 800 18px var(--font, system-ui), system-ui, sans-serif; animation: lvlPop .55s cubic-bezier(.2,1.5,.4,1) both; max-width: min(92vw, 380px); cursor: pointer; }
  .lvlb.out { animation: lvlOut .4s ease-in forwards; }
  .lvlb .ic { font-size: 40px; line-height: 1; filter: drop-shadow(0 2px 3px rgba(0,0,0,.25)); }
  .lvlb small { display: block; font-size: 12.5px; font-weight: 700; opacity: .8; margin-top: 2px; }
  .lvlb .cf { position: absolute; left: 50%; top: 50%; font-size: 16px; pointer-events: none; animation: cfFly 1.3s ease-out forwards; }
  @keyframes lvlPop { 0% { opacity: 0; transform: translateY(-20px) scale(.6) rotate(-4deg); } 100% { opacity: 1; transform: none; } }
  @keyframes lvlOut { to { opacity: 0; transform: translateY(-16px) scale(.9); } }
  @keyframes cfFly { 0% { opacity: 1; transform: translate(-50%,-50%) scale(.5); } 100% { opacity: 0; transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(1.2) rotate(var(--r)); } }
  #skillsPanel { position: fixed; z-index: 40; right: 16px; top: 64px; width: min(410px, calc(100vw - 32px)); max-height: calc(100vh - 96px); display: flex; flex-direction: column; background: rgba(255,249,238,.97); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-radius: 22px; box-shadow: 0 16px 48px rgba(60,30,10,.35); color: var(--ink, #2a1a10); font: 700 13px var(--font, system-ui), system-ui, sans-serif; overflow: hidden; }
  #skillsPanel[hidden], #skillsScrim[hidden] { display: none !important; }
  /* panel is allowed during fishing / cooking / skating so the in-game levels button can open it; the scrim blocks game taps */
  #skillsScrim { position: fixed; inset: 0; z-index: 39; background: rgba(30,15,5,.28); }
  #skillsPanel header { display: flex; align-items: center; gap: 10px; padding: 12px 12px 8px 16px; }
  #skillsPanel header h2 { margin: 0; font-size: 18px; flex: 1; } #skillsPanel header h2 small { display: block; font-size: 11.5px; font-weight: 700; opacity: .65; margin-top: 1px; }
  #skillsPanel .x { border: 0; width: 36px; height: 36px; border-radius: 50%; background: rgba(120,80,40,.14); font-size: 16px; cursor: pointer; color: inherit; }
  #skillsPanel .tabs2 { display: flex; gap: 6px; padding: 0 12px 8px; } #skillsPanel .tabs2 button { flex: 1; border: 0; border-radius: 99px; padding: 9px 8px; background: rgba(120,80,40,.12); font: inherit; font-size: 14px; color: inherit; cursor: pointer; }
  #skillsPanel .tabs2 button.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  #skillsPanel .body { overflow: auto; padding: 4px 12px 14px; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
  #skillsPanel .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  #skillsPanel .sk { position: relative; border: 0; border-radius: 16px; padding: 10px 8px 12px; background: #fff; text-align: left; cursor: pointer; color: inherit; font: inherit; box-shadow: 0 2px 8px rgba(60,30,10,.1); min-height: 76px; display: flex; flex-direction: column; justify-content: space-between; }
  #skillsPanel .sk:active { transform: scale(.97); }
  #skillsPanel .sk .r1 { display: flex; align-items: center; justify-content: space-between; } #skillsPanel .sk .ic { font-size: 26px; line-height: 1; }
  #skillsPanel .sk .lv { font-size: 24px; font-weight: 900; letter-spacing: -.5px; } #skillsPanel .sk .lv i { font-style: normal; font-size: 11px; opacity: .5; font-weight: 700; }
  #skillsPanel .sk .nm { font-size: 11.5px; opacity: .8; margin-top: 4px; } #skillsPanel .sk .pb { height: 5px; border-radius: 9px; background: rgba(0,0,0,.09); overflow: hidden; margin-top: 5px; } #skillsPanel .sk .pb b { display: block; height: 100%; border-radius: 9px; }
  #skillsPanel .sk.tot { background: #2a1a10; color: #fff8ec; cursor: default; } #skillsPanel .sk.tot .pb { background: rgba(255,255,255,.2); }
  #skillsPanel .sk.max::after { content: '⭐'; position: absolute; right: 6px; bottom: 4px; font-size: 12px; }
  #skillsPanel .strip { display: flex; align-items: center; gap: 8px; padding: 9px 12px; margin-bottom: 8px; border-radius: 14px; background: #e6f4ff; font-size: 12.5px; }
  #skillsPanel .strip span { flex: 1; } #skillsPanel button.pill { border: 0; border-radius: 99px; padding: 8px 14px; background: var(--ink, #2a1a10); color: #fff8ec; font: inherit; cursor: pointer; }
  #skillsPanel button.pill.alt { background: rgba(120,80,40,.16); color: inherit; } #skillsPanel button.pill:disabled { opacity: .45; cursor: default; }
  #skillsPanel .back { border: 0; background: none; font: inherit; font-size: 13px; padding: 4px 2px 8px; cursor: pointer; color: inherit; opacity: .75; }
  #skillsPanel .hero { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; } #skillsPanel .hero .ic { font-size: 46px; line-height: 1; } #skillsPanel .hero h3 { margin: 0; font-size: 20px; } #skillsPanel .hero p { margin: 2px 0 0; font-size: 12px; font-weight: 600; opacity: .75; }
  #skillsPanel .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 8px 0; } #skillsPanel .stats div { background: #fff; border-radius: 12px; padding: 8px 10px; } #skillsPanel .stats small { display: block; font-size: 10.5px; opacity: .6; text-transform: uppercase; letter-spacing: .05em; } #skillsPanel .stats b { font-size: 16px; }
  #skillsPanel .bar { height: 12px; border-radius: 99px; background: rgba(0,0,0,.1); overflow: hidden; margin: 6px 0 2px; } #skillsPanel .bar i { display: block; height: 100%; border-radius: 99px; }
  #skillsPanel h4 { margin: 14px 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; opacity: .6; }
  #skillsPanel .it { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 14px; background: #fff; margin-bottom: 6px; } #skillsPanel .it .ic { font-size: 24px; width: 30px; text-align: center; } #skillsPanel .it .tx { flex: 1; min-width: 0; } #skillsPanel .it .tx b { text-transform: capitalize; } #skillsPanel .it .tx small { display: block; font-size: 11.5px; font-weight: 600; opacity: .72; margin-top: 1px; }
  #skillsPanel .it .bf { display: block; margin-top: 3px; font-size: 11.5px; font-weight: 700; color: #2c7a3f; } #skillsPanel .it.lock .bf { color: #8a7a52; } #skillsPanel .perks { background: #fff8e0; border: 1px solid #f0dc9a; border-radius: 14px; padding: 8px 12px; margin: 8px 0; font-size: 12.5px; line-height: 1.55; } #skillsPanel .perks b { display: block; font-size: 12px; letter-spacing: .04em; text-transform: uppercase; color: #8a6a1a; margin-bottom: 2px; } #skillsPanel .perks span { display: inline-block; margin-right: 10px; } #skillsPanel .nextrw { background: #e9f6ea; border-radius: 14px; padding: 8px 12px; margin: 8px 0; font-size: 12.5px; }
  #skillsPanel .it.lock { opacity: .55; } #skillsPanel .it .lk { font-size: 11.5px; white-space: nowrap; opacity: .85; }
  #skillsPanel .chips { display: flex; flex-wrap: wrap; gap: 6px; } #skillsPanel .chip { background: #fff; border-radius: 99px; padding: 6px 11px; font-size: 12.5px; box-shadow: 0 1px 4px rgba(60,30,10,.1); }
  #skillsPanel .note { font-size: 12px; font-weight: 600; opacity: .75; margin: 6px 0; }
  @media (max-width: 640px) {
    #skillsPanel { left: 0; right: 0; top: auto; bottom: 0; width: auto; max-height: min(84vh, 720px); border-radius: 24px 24px 0 0; padding-bottom: env(safe-area-inset-bottom); }
    #skillsPanel .sk { min-height: 84px; } #skillsPanel .sk .lv { font-size: 26px; }
    #xpDrops { top: calc(max(10px, env(safe-area-inset-top)) + 112px); } #lvlBanner { top: calc(max(10px, env(safe-area-inset-top)) + 140px); }
  }
  /* 🔗 cross-skill synergies */
  #skillsPanel .syn-strip { background: #eef6ff; border: 2px solid #c9dcf2; border-radius: 14px; padding: 8px 10px; margin: 2px 0 8px; }
  #skillsPanel .syn-strip > b { display: flex; justify-content: space-between; align-items: center; font-size: 13.5px; margin-bottom: 4px; }
  #skillsPanel .syn-strip > b .wf { font-size: 11.5px; background: #ffe2b8; color: #6a3d10; border-radius: 99px; padding: 2px 8px; }
  #skillsPanel .syn-row { display: flex; gap: 6px; align-items: baseline; font-size: 12px; line-height: 1.35; padding: 2px 0; }
  #skillsPanel .syn-row.off { opacity: .6; }
  #skillsPanel .syn-row .sx-ic { flex: 0 0 auto; }
  #skillsPanel .syn-row .sx-tx { flex: 1; min-width: 0; }
  #skillsPanel .syn-row .sx-tx small { opacity: .72; font-weight: 700; }
  #skillsPanel .syn-none { font-size: 12px; opacity: .75; }
  #skillsPanel .sxp { display: inline-block; background: #d9f2d4; color: #1f6b2a; border-radius: 99px; padding: 0 6px; font-size: 10.5px; font-weight: 900; margin-left: 4px; vertical-align: 1px; white-space: nowrap; }
  #skillsPanel .sk .sxp { position: absolute; right: 6px; top: 6px; margin: 0; }
  #skillsPanel .sk { position: relative; }
  #skillsPanel .syn-detail { background: #eef6ff; border: 2px solid #c9dcf2; border-radius: 14px; padding: 8px 10px; margin: 8px 0; font-size: 12.5px; }
  #skillsPanel .syn-detail b.hd { display: block; margin-bottom: 3px; }
  #skillsPanel .syn-detail .syn-row { justify-content: space-between; }
  html[data-theme="dark"] #skillsPanel .syn-strip, html[data-theme="dark"] #skillsPanel .syn-detail { background: #1f2a36; border-color: #3a4f66; color: #e6eef7; }
  html[data-theme="dark"] #skillsPanel .syn-strip > b .wf { background: #4a3820; color: #ffd9a0; }
  html[data-theme="dark"] #skillsPanel .sxp { background: #243a26; color: #a6e0a0; }
`;
  document.head.appendChild(css);

  const drops = document.createElement('div'); drops.id = 'xpDrops'; document.body.appendChild(drops);
  const banner = document.createElement('div'); banner.id = 'lvlBanner'; document.body.appendChild(banner);
  const scrim = document.createElement('div'); scrim.id = 'skillsScrim'; scrim.hidden = true; document.body.appendChild(scrim);
  const panel = document.createElement('section'); panel.id = 'skillsPanel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'skills'); document.body.appendChild(panel);

  /* ── the 📈 levels button: toolbar on desktop, next to 📍 places on phones (never only inside ⋯) ── */
  const btn = document.createElement('button'); btn.id = 'skillsBtn'; btn.type = 'button'; btn.title = 'your levels, skills + items'; btn.setAttribute('aria-label', 'open levels');
  const mini = document.createElement('button'); mini.id = 'levelsMiniBtn'; mini.type = 'button'; mini.title = 'your levels, skills + items'; mini.setAttribute('aria-label', 'open levels'); document.body.appendChild(mini);
  const place = () => {
    const small = matchMedia('(max-width: 640px)').matches; const tools = document.getElementById('tools'), moreBtn = document.getElementById('moreBtn');
    const ui = document.getElementById('ui'), places = document.getElementById('placesBtn');
    let dock = document.getElementById('dockLeft');
    if (small && ui && places) {
      if (!dock) { dock = document.createElement('div'); dock.id = 'dockLeft'; ui.insertBefore(dock, places); }
      if (places.parentNode !== dock) dock.appendChild(places);
      if (btn.parentNode !== dock) dock.appendChild(btn);
    } else {
      if (dock && places && places.parentNode === dock) ui.insertBefore(places, dock);
      if (tools && btn.parentNode !== tools) tools.insertBefore(btn, moreBtn || null);
    }
  };
  place(); matchMedia('(max-width: 640px)').addEventListener?.('change', place);
  /* status-card tab: kept in the DOM as a second entry, but the new always-visible levels button is the one people are meant to use (the card is only 340px and already has five tabs) */
  const cardTab = document.createElement('button'); cardTab.id = 'skillsTab'; cardTab.type = 'button';
  { const tabs = document.querySelector('#card .tabs'); if (tabs) { tabs.insertBefore(cardTab, tabs.querySelector('[data-tab="life"]')?.nextSibling || null); cardTab.addEventListener('click', () => { panel.hidden ? open() : close(); }); } }
  const label = () => `📈 levels<span class="tl">${skills.total()}</span>`;
  const tl = () => { btn.innerHTML = label(); mini.innerHTML = label(); cardTab.innerHTML = `📈 Skills <i>${skills.total()}</i>`; }; tl();
  const toggle = (e) => { e?.currentTarget?.blur?.(); panel.hidden ? open() : close(); const mp = document.getElementById('morePop'); if (mp) mp.hidden = true; document.getElementById('moreBtn')?.setAttribute('aria-expanded', 'false'); };
  mini.addEventListener('click', toggle);

  /* ── XP drops + level-up ── */
  function drop(res) {
    const S = SKILLS[res.skill]; const d = document.createElement('div'); d.className = 'xpd';
    d.innerHTML = `<i>${S.icon}</i><b>+${fmtXp(res.gain)}</b> ${esc(S.name.toLowerCase())} xp${res.lucky ? ' 🍀 double!' : ''}`; drops.appendChild(d);
    while (drops.children.length > 4) drops.firstChild.remove();
    d.addEventListener('animationend', () => d.remove());
  }
  const bq = []; let bShowing = false;
  function showBanner() {
    if (bShowing || !bq.length) return; bShowing = true; const r = bq.shift(); const S = SKILLS[r.skill];
    const el = document.createElement('div'); el.className = 'lvlb';
    const un = r.unlocked.filter((i) => i.lvl > 1).slice(0, 3);
    el.innerHTML = `<div class="ic">${S.icon}</div><div>${esc(S.name)} level ${r.after}!<small>${un.length ? 'unlocked: ' + un.map((i) => `${i.icon} ${esc(i.name)}${benefitText(i.fx) ? ` (${esc(benefitText(i.fx))})` : ''}`).join(' · ') : 'tap to see your skills'}</small></div>`;
    const cols = ['⭐', '🎉', '✨', '💫', '🌟', '🎊'];
    for (let i = 0; i < 12; i++) { const c = document.createElement('span'); c.className = 'cf'; c.textContent = cols[i % cols.length]; const a = (i / 12) * Math.PI * 2; c.style.setProperty('--dx', `${Math.cos(a) * (70 + (i % 3) * 22)}px`); c.style.setProperty('--dy', `${Math.sin(a) * (46 + (i % 3) * 16)}px`); c.style.setProperty('--r', `${(i * 47) % 180 - 90}deg`); el.appendChild(c); }
    banner.appendChild(el);
    const done = () => { el.classList.add('out'); setTimeout(() => { el.remove(); bShowing = false; showBanner(); }, 420); };
    el.addEventListener('click', () => { done(); open(r.skill); }); setTimeout(done, r.after >= MAX_LEVEL ? 6500 : 4200);
  }
  skills.on('xp', (r) => { if (r.after > r.before) return; drop(r); });
  skills.on('level', (r) => {
    drop(r); play('ping'); try { mochi?.hop?.(0.8); mochi?.flap?.(1); } catch { /* cosmetic */ }
    const L = r.after, lines = LINES[r.skill] || ['level {L}!'];
    say(L >= MAX_LEVEL ? `LEVEL 99 ${SKILLS[r.skill].name.toUpperCase()}. i am a legend. a small, round legend` : lines[L % lines.length].replace('{L}', L), 4);
    bq.push(r); showBanner();
  });
  skills.on('change', () => { tl(); if (!panel.hidden) render(); });

  /* ── panel ── */
  let view = 'grid', tab = 'skills', timer = 0; let note = '';
  const trainRow = (sk) => {
    const S = SKILLS[sk], st = trainer?.status?.(); const active = st && st.skill === sk;
    if (!trainer) return '';
    if (active) return `<div class="strip"><span>🧭 Mochi is training ${esc(S.name.toLowerCase())}… <b>${st.done}/${st.total}</b></span><button class="pill alt" data-act="stop">stop</button></div>`;
    const c = trainer.can(sk);
    const how = c.id === 'woodrun'
      ? 'one trip: he crosses the ford, chops trees on the far bank and carries the logs back to the generator, then he goes back to his own plans.'
      : c.id ? `he walks there and does it (3 in a row, then he goes back to his own plans). ${esc(c.note || '')}` : '';
    return `<div class="strip" style="background:#fff2da"><span>${c.id ? `send Mochi to train ${esc(S.name.toLowerCase())}: ${how}` : `🚫 ${esc(c.why)}`}</span><button class="pill" data-act="train" data-sk="${sk}" ${c.id ? '' : 'disabled'}>🧭 train</button></div>`;
  };

  /* 🔗 cross-skill synergies: summary strip + per-skill +% pills */
  const synPill = (k) => { let m; try { m = getSkillMultiplier(k); } catch { return ''; } return m.pct > 0 ? `<span class="sxp" title="${esc(m.reasons.map((r) => '+' + r.pct + '% ' + r.label).join(' · '))}">+${m.pct}%</span>` : ''; };
  const skName = (k) => k === 'all' ? 'all skills' : (SKILLS[k]?.name || k);
  function synStrip() {
    let list = []; try { list = getActiveSynergies(); } catch { return ''; }
    const left = wellFedLeft();
    const rows = list.map((a) => {
      const pctTxt = a.pct ? (a.per && new Set(Object.values(a.per)).size > 1 ? Object.entries(a.per).map(([k, v]) => '+' + v + '% ' + skName(k)).join(', ') : '+' + a.pct + '% ' + a.skills.map(skName).join(' / ')) : '';
      return `<div class="syn-row ${a.active ? '' : 'off'}"><span class="sx-ic">${a.icon}</span><span class="sx-tx">${esc(a.label)}${a.left ? ' · ' + fmtLeft(a.left) + ' left' : ''}${pctTxt ? ' <b>' + esc(pctTxt) + '</b>' : ''}${a.active ? '' : ' <small>(not active yet)</small>'}</span></div>`;
    }).join('');
    return `<div class="syn-strip"><b><span>🔗 Active Synergies</span>${left > 0 ? '<span class="wf">🍽️ well-fed ' + fmtLeft(left) + '</span>' : ''}</b>${rows || '<div class="syn-none">none yet</div>'}</div>`;
  }
  function synDetail(sk) {
    let m; try { m = getSkillMultiplier(sk); } catch { return ''; }
    if (!m.pct) return `<div class="syn-detail"><b class="hd">🔗 Synergies</b><span style="opacity:.75">no bonus right now. level linked skills, cook a meal, or build cabin add-ons.</span></div>`;
    return `<div class="syn-detail"><b class="hd">🔗 Synergies · +${m.pct}% ${esc(SKILLS[sk].name)} xp</b>${m.reasons.map((r) => `<div class="syn-row"><span class="sx-tx">${esc(r.label)}</span><span class="sxp">+${r.pct}%</span></div>`).join('')}</div>`;
  }
  function gridView() {
    const st = trainer?.status?.();
    const tiles = SKILL_IDS.map((k) => { const S = SKILLS[k], p = skills.progress(k); return `<button class="sk ${p.L >= MAX_LEVEL ? 'max' : ''}" data-sk="${k}" aria-label="${esc(S.name)} level ${p.L}">
      <div class="r1"><span class="ic">${S.icon}</span><span class="lv">${p.L}<i>/99</i></span></div><div><div class="nm">${esc(S.name)}${synPill(k)}</div><div class="pb"><b style="width:${(p.frac * 100).toFixed(1)}%;background:${S.color}"></b></div></div></button>`; }).join('');
    const tot = `<div class="sk tot"><div class="r1"><span class="ic">🏅</span><span class="lv">${skills.total()}<i>/${skills.maxTotal}</i></span></div><div><div class="nm">Total level</div><div class="pb"><b style="width:${(skills.total() / skills.maxTotal * 100).toFixed(1)}%;background:#ffe08a"></b></div></div></div>`;
    const txp = `<div class="sk tot"><div class="r1"><span class="ic">✨</span><span class="lv" style="font-size:17px">${fmtXp(skills.totalXp())}</span></div><div><div class="nm">Total xp</div></div></div>`;
    return synStrip() + `${st ? `<div class="strip"><span>🧭 Mochi is training <b>${esc(SKILLS[st.skill].name.toLowerCase())}</b> ${st.done}/${st.total}</span><button class="pill alt" data-act="stop">stop</button></div>` : '<div class="note">tap a skill to see xp, unlocks, and to send Mochi to train it. levels run 1–99 on the real RuneScape curve (level 99 = 13,034,431 xp).</div>'}
      <div class="grid">${tiles}${tot}${txp}</div>`;
  }
  function detailView(sk) {
    const S = SKILLS[sk], p = skills.progress(sk), items = itemsFor(sk), nextIt = items.find((i) => i.lvl > p.L);
    const un = items.map((i) => { const own = skills.owned(i); const bt = i.fx?.fresh ? benefitText(i.fx) : ''; return `<div class="it ${own ? '' : 'lock'}"><span class="ic">${i.icon}</span><div class="tx"><b>${esc(i.name)}</b><small>${esc(i.desc)}</small>${bt ? `<span class="bf">${esc(bt)}</span>` : ''}</div><span class="lk">${own ? '✓' : `🔒 lvl ${i.lvl}`}</span></div>`; }).join('');
    const bn = skills.benefits(sk); const have = benefitText({ speed: bn.speed, xp: bn.xp, lucky: bn.lucky, perks: bn.perks }).split(' · ').filter(Boolean);
    const perksBox = `<div class="perks"><b>${S.icon} what level ${p.L} gets you right now</b>${have.length ? have.map((h) => `<span>${esc(h)}</span>`).join('') : 'nothing yet. your first perks unlock at level 3–5.'}</div>`;
    const nextRw = nextIt ? `<div class="nextrw">next reward at level ${nextIt.lvl}: ${nextIt.icon} <b>${esc(nextIt.name)}</b>${benefitText(nextIt.fx) ? ' · ' + esc(benefitText(nextIt.fx)) : ''}</div>` : '';
    return `<button class="back" data-act="back">‹ all skills</button>
      <div class="hero"><span class="ic">${S.icon}</span><div><h3>${esc(S.name)} · level ${p.L}</h3><p>${esc(S.blurb)}</p></div></div>
      <div class="bar"><i style="width:${(p.frac * 100).toFixed(1)}%;background:${S.color}"></i></div>
      <div class="stats"><div><small>current xp</small><b>${fmtXp(p.x)}</b></div><div><small>${p.next ? `xp to level ${p.L + 1}` : 'maxed'}</small><b>${p.next ? fmtXp(p.toNext) : '🌟 99'}</b></div>
        <div><small>level ${Math.min(MAX_LEVEL, p.L + 1)} at</small><b>${p.next ? fmtXp(p.next) : fmtXp(p.cur)}</b></div><div><small>tool bonus</small><b>+${Math.round(skills.boost(sk) * 100)}% xp${skills.speed(sk) ? ` · +${Math.round(skills.speed(sk) * 100)}% speed` : ''}</b></div></div>
      ${synDetail(sk)}${perksBox}${nextRw}${trainRow(sk)}${note ? `<div class="note">${esc(note)}</div>` : ''}
      <h4>unlocks${nextIt ? ` · next: ${nextIt.icon} ${esc(nextIt.name)} at ${nextIt.lvl}` : ''}</h4>${un}`;
  }
  const BAG_EM = { worms: '🪱', honey: '🍯', shells: '🐚', firewood: '🪵', acorns: '🌰', caps: '🧢' };
  function itemsView() {
    const inv = life?.inv || {}; const chips = [];
    for (const k of ['worms', 'honey', 'shells', 'firewood', 'acorns', 'caps']) if (inv[k]) chips.push(`${BAG_EM[k]} ${esc(k === 'caps' ? 'bottle caps' : k)} ×${inv[k]}`);
    for (const [k, n] of Object.entries(inv.fish || {})) if (n > 0) chips.push(`🐟 ${esc(FISH[k]?.name || k)} ×${n}`);
    for (const [k, n] of Object.entries(inv.cooked || {})) if (n > 0) chips.push(`🍽️ ${esc(k)} ×${n}`);
    for (const [k, n] of Object.entries(inv.crops || {})) if (n > 0) chips.push(`${CROPS[k]?.emoji || '🥕'} ${esc(k)} ×${n}`);
    for (const [k, n] of Object.entries(inv.seeds || {})) if (n > 0) chips.push(`🌱 ${esc(k)} seeds ×${n}`);
    if (inv.trinkets?.length) chips.push(`🎁 trinkets ×${inv.trinkets.length}`);
    const own = ITEMS.filter((i) => skills.owned(i) && i.lvl > 1).sort((a, b) => a.skill.localeCompare(b.skill) || a.lvl - b.lvl);
    const locked = ITEMS.filter((i) => !skills.owned(i)).sort((a, b) => (a.lvl - skills.level(a.skill)) - (b.lvl - skills.level(b.skill)) || a.lvl - b.lvl).slice(0, 12);
    const row = (i, lock) => `<div class="it ${lock ? 'lock' : ''}"><span class="ic">${i.icon}</span><div class="tx"><b>${esc(i.name)}</b><small>${SKILLS[i.skill].icon} ${esc(SKILLS[i.skill].name)} · ${esc(i.desc)}</small>${i.fx?.fresh ? `<span class="bf">${esc(benefitText(i.fx))}</span>` : ''}</div><span class="lk">${lock ? `🔒 ${esc(SKILLS[i.skill].name)} ${i.lvl}` : '✓'}</span></div>`;
    return `<h4>🎒 Mochi's bag</h4><div class="chips">${chips.join('') ? chips.map((c) => `<span class="chip">${c}</span>`).join('') : '<span class="note">the bag is empty. go dig some worms!</span>'}</div>
      <h4>🧰 tools + gear you unlocked (${own.length})</h4>${own.map((i) => row(i, false)).join('') || '<div class="note">level skills up to unlock tools. your first ones come at levels 5–8.</div>'}
      <h4>🔒 coming up</h4>${locked.map((i) => row(i, true)).join('')}`;
  }
  function render() {
    const total = skills.total();
    panel.innerHTML = `<header><h2>📈 Skills & items<small>total level ${total} / ${skills.maxTotal} · saved in this browser</small></h2><button class="x" data-act="close" aria-label="close">✕</button></header>
      <div class="tabs2"><button data-tab="skills" class="${tab === 'skills' ? 'on' : ''}">📈 Skills</button><button data-tab="items" class="${tab === 'items' ? 'on' : ''}">🎒 Items</button></div>
      <div class="body">${tab === 'items' ? itemsView() : view === 'grid' ? gridView() : detailView(view)}</div>`;
  }
  panel.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-sk],[data-act]'); if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; note = ''; render(); play('click'); return; }
    if (t.dataset.act === 'close') return close();
    if (t.dataset.act === 'back') { view = 'grid'; note = ''; render(); return; }
    if (t.dataset.act === 'stop') { trainer?.stop(); render(); return; }
    if (t.dataset.act === 'train') { const r = trainer.start(t.dataset.sk); note = r.ok ? '' : r.why; render(); if (r.ok) { play('click'); setTimeout(close, 650); } return; }
    if (t.dataset.sk) { view = t.dataset.sk; note = ''; render(); play('click'); panel.querySelector('.body').scrollTop = 0; }
  });
  function open(sk, which) {
    if (typeof sk === 'string' && SKILLS[sk]) { view = sk; tab = 'skills'; } else { view = 'grid'; if (which === 'items') tab = 'items'; else tab = 'skills'; }
    if (which === 'items') tab = 'items';
    note = ''; panel.hidden = false; scrim.hidden = false; btn.classList.add('on'); mini.classList.add('on'); render(); clearInterval(timer); timer = setInterval(() => { if (!panel.hidden && (tab === 'items' || trainer?.active || wellFedLeft() > 0)) { const sc = panel.querySelector('.body')?.scrollTop || 0; render(); const b = panel.querySelector('.body'); if (b) b.scrollTop = sc; } }, 1500);
  }
  function close() { panel.hidden = true; scrim.hidden = true; btn.classList.remove('on'); mini.classList.remove('on'); clearInterval(timer); }
  btn.addEventListener('click', toggle);
  scrim.addEventListener('click', close);
  /* capture so Esc / Space close or stay in the panel instead of leaving or pumping the mini-game underneath */
  addEventListener('keydown', (e) => { if (panel.hidden) return; if (e.key === 'Escape') { e.preventDefault(); close(); } e.stopPropagation(); }, true);
  return { open, close, render, button: btn, panel, get isOpen() { return !panel.hidden; }, drop, banner };
}
