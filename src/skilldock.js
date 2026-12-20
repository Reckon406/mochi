// Groups the right-side activity buttons (🎣 fish, 🔥 cook, 🪵 wood run, 🛹 skate, 🚣 river, 🪓 chop, ⛏️ mine) behind ONE
// "🎮 skills" pill on the right. The real buttons are moved (not cloned) into the popup, so their icons, labels, .on state,
// titles and click handlers are untouched. Popup closes on outside tap, Escape, tapping the trigger again, or picking a skill.
const IDS = ['fishBtn', 'cookBtn', 'genBtn', 'skateBtn', 'boatBtn', 'chopBtn', 'mineBtn', 'buildBtn'];

export function createSkillDock() {
  const tools = document.getElementById('tools');
  if (!tools || document.getElementById('skillDock')) return null;
  const css = document.createElement('style'); css.textContent = `
  #skillDock { position: relative; display: flex; flex-direction: column; align-items: flex-end; }
  #skillDockBtn.on, #skillDockBtn[aria-expanded="true"] { background: var(--ink, #2a1a10); color: #fff8ec; }
  #skillDockBtn .cnt { font-size: 11px; opacity: .7; margin-left: 3px; }
  #skillDockBtn .car { display: inline-block; font-size: 10px; margin-left: 5px; opacity: .7; transition: transform .18s; }
  #skillDockBtn[aria-expanded="true"] .car { transform: rotate(180deg); }
  #skillDockPop { position: absolute; right: 0; top: calc(100% + 8px); z-index: 8; display: flex; flex-direction: column; align-items: stretch; gap: 6px;
    padding: 8px; min-width: 150px; border-radius: 18px; background: rgba(255, 249, 238, 0.94); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    box-shadow: 0 8px 28px rgba(60, 30, 10, 0.22); transform-origin: top right; animation: skillPop .16s ease-out both; }
  #skillDockPop[hidden] { display: none; }
  @keyframes skillPop { from { opacity: 0; transform: scale(.92) translateY(-4px); } to { opacity: 1; transform: none; } }
  #skillDockPop > button { position: static !important; right: auto !important; bottom: auto !important; width: 100%; display: flex; align-items: center; justify-content: flex-start; gap: 6px;
    text-align: left; background: #fffdf8; box-shadow: 0 1px 3px rgba(60,30,10,.10); white-space: nowrap; }
  #skillDockPop > button.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  #skillDockPop > button:active { transform: scale(.97); }
  /* desktop: the popup opens to the LEFT of the trigger so it never covers 💬 🚶 🎥 📈 ⋯ underneath */
  @media (min-width: 641px) { #skillDockPop { right: calc(100% + 10px); top: 0; transform-origin: top right; } }
  /* phone: trigger sits where 🎣 fish used to be, popup opens upward from it */
  @media (max-width: 640px) {
    #skillDock { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 52px); z-index: 6; }
    #skillDockBtn { padding: 10px 14px; font-size: 15px; }
    #skillDockPop { top: auto; bottom: calc(100% + 8px); transform-origin: bottom right; min-width: 160px; max-height: calc(100vh - 190px); overflow: auto; }
    #skillDockPop > button { padding: 10px 14px; font-size: 15px; }
    /* same top-to-bottom order the phone stack had */
    #skillDockPop #mineBtn { order: 1; } #skillDockPop #chopBtn { order: 2; } #skillDockPop #genBtn { order: 3; } #skillDockPop #boatBtn { order: 4; }
    #skillDockPop #skateBtn { order: 5; } #skillDockPop #cookBtn { order: 6; } #skillDockPop #fishBtn { order: 7; } #skillDockPop #buildBtn { order: 8; }
  }
  `; document.head.appendChild(css);

  const dock = document.createElement('div'); dock.id = 'skillDock';
  const btn = document.createElement('button'); btn.id = 'skillDockBtn'; btn.type = 'button'; btn.title = 'skills + activities: fish, cook, wood run, skate, river, chop, mine, build';
  btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'skillDockPop'); btn.setAttribute('aria-label', 'open skills');
  const pop = document.createElement('div'); pop.id = 'skillDockPop'; pop.hidden = true; pop.setAttribute('role', 'group'); pop.setAttribute('aria-label', 'skills');
  dock.append(btn, pop);
  tools.insertBefore(dock, tools.firstChild);

  const adopt = () => { for (const id of IDS) { const b = document.getElementById(id); if (b && b.parentNode !== pop) pop.appendChild(b); } };
  const sync = () => {
    adopt();
    const kids = [...pop.children];
    btn.innerHTML = `🎮 skills<span class="cnt">${kids.length}</span><span class="car">▾</span>`;
    btn.classList.toggle('on', kids.some((b) => b.classList.contains('on')));
    dock.hidden = kids.length === 0;
  };
  const closeOthers = () => { for (const [p, b] of [['morePop', 'moreBtn'], ['placesPop', 'placesBtn']]) { const el = document.getElementById(p); if (el) el.hidden = true; document.getElementById(b)?.setAttribute('aria-expanded', 'false'); } };
  const open = () => { sync(); closeOthers(); pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); };
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  const toggle = () => (pop.hidden ? open() : close());
  btn.addEventListener('click', (e) => { e.stopPropagation(); btn.blur(); toggle(); });
  pop.addEventListener('click', (e) => { if (e.target.closest('button')) setTimeout(close, 0); });
  addEventListener('pointerdown', (e) => { if (!pop.hidden && !e.target.closest?.('#skillDock')) close(); }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) close(); });
  // games toggle .on on their buttons; keep the trigger's highlight in sync, and adopt buttons if a game builds late
  new MutationObserver(sync).observe(pop, { attributes: true, attributeFilter: ['class'], subtree: true, childList: true });
  new MutationObserver(() => { if (IDS.some((id) => { const b = document.getElementById(id); return b && b.parentNode !== pop; })) sync(); }).observe(tools, { childList: true });
  sync();
  return { open, close, button: btn, pop, get isOpen() { return !pop.hidden; } };
}
