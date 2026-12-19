// HTML overlay: status card, progress bars, collapsible diary/art/goals, zone legend
import { ZONES } from './layout.js';
import { artUrl } from './artfiles.js';
import { artTex } from './textures.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `$${Number(n || 0).toFixed(2)}`;
function bar(label, val, max, fmt, cls) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (val / max) * 100)) : 0;
  return `<div class="bar ${cls}"><div class="bar-top"><span>${label}</span><b>${fmt(val)} <i>/ ${fmt(max)}</i></b></div><div class="track"><div class="fill" style="width:${pct.toFixed(1)}%"></div></div></div>`;
}
const ART_EMOJI = { pumpkin: '🎃', muscles: '💪', ocean: '🌊', cap: '🧢', skateboard: '🛹' };

export function buildUI(state, weather, { onZone, onFollow, onWalk, onSettings, onSongClick, canWalk = true, favoredId, error }) {
  const root = document.getElementById('ui');
  const sv = state.savings || {};
  const savingsBars = Object.entries(sv).map(([k, s]) => bar(`${k === 'ocean' ? '🌊' : k === 'skateboard' ? '🛹' : '💰'} ${esc(s.label || k)}`, s.saved, s.target, money, k)).join('');
  const capsGoal = (() => { const g = (state.goals || []).find((x) => /cap/i.test(x.text)); const m = g && g.text.match(/(\d+)/); return m ? parseInt(m[1]) : 50; })();
  const fmtDate = (d) => { const dt = new Date(d + 'T12:00:00'); return isNaN(dt) ? d : dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };
  const fmtTime = (t) => { const [h, m] = (t || '').split(':').map(Number); if (isNaN(h)) return t || ''; const ap = h >= 12 ? 'pm' : 'am'; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`; };
  const renderDiary = (list) => {
    const rev = [...(list || [])].reverse(); const byDate = {}; rev.forEach((d) => (byDate[d.date] ||= []).push(d));
    return Object.entries(byDate).map(([d, items]) => `<div class="day"><div class="date">${esc(fmtDate(d))}</div>${items.map((it) => `<div class="entry"><span class="time">${esc(fmtTime(it.time))}</span><p>${esc(it.text)}</p></div>`).join('')}</div>`).join('') || '<p class="muted">no diary yet. he is busy.</p>';
  };
  const renderGoals = (list) => (list || []).map((g) => `<div class="goal ${g.done ? 'done' : ''}"><span class="chk">${g.done ? '✔' : ''}</span><div><div class="gt">${esc(g.text)}</div>${g.meta ? `<div class="gm">${esc(g.meta)}</div>` : ''}</div></div>`).join('');
  const painted = (a) => { try { return artTex(a.kind, a.title, a.price).image.toDataURL('image/png'); } catch { return ''; } };
  const buildThumbs = (list) => [...(list || [])].map((a, i) => ({ a, i })).reverse().map(({ a, i }) => ({ a, i, src: artUrl(a) || painted(a), real: !!artUrl(a), fallback: painted(a) }));
  const renderArt = (thumbs) => thumbs.length ? `<div class="gallery">${thumbs.map((t, k) => `<button class="thumb ${t.real ? 'real' : ''}" data-k="${k}" aria-label="${esc(t.a.title)}">
      <span class="frame">${t.src ? `<img loading="lazy" alt="" src="${t.src}" data-fb="${k}">` : ''}<span class="ae">${ART_EMOJI[t.a.kind] || '🖼️'}</span>${t.real ? '<span class="badge">✨ original</span>' : ''}</span>
      <span class="tt">${esc(t.a.title)}</span><span class="ap">${money(t.a.price)}</span></button>`).join('')}</div>` : '<p class="muted">no masterpieces (yet)</p>';
  const diaryHtml = renderDiary(state.diary);
  let artThumbs = buildThumbs(state.art);
  const artHtml = renderArt(artThumbs);
  const goalsHtml = renderGoals(state.goals);
  let lastDiaryLen = (state.diary || []).length, lastArtLen = (state.art || []).length;

  root.innerHTML = `
  <section class="card" id="card">
    <header>
      <div class="avatar">🥝</div>
      <div class="hd"><h1>${esc(state.name || 'Mochi')}'s World</h1><div class="loc">📍 Darby, Montana · Bitterroot Valley · <span>${esc(state.weather || '')}</span></div></div>
      <button class="collapse" id="collapse" aria-label="toggle panel">▾</button>
    </header>
    <div class="body" id="cardBody">
      <div class="row mood"><span class="k">mood</span><span class="v">${esc(state.mood)}</span></div>
      <div class="row act"><span class="k">doing</span><span class="v">${esc(state.activity)}</span></div>
      <div class="row out"><span class="k">wearing</span><span class="v">${esc(state.outfit || 'nothing. free bird')}</span></div>
      <div class="bars">
        ${bar('🧢 Bottle caps', state.caps || 0, capsGoal, (n) => String(Math.round(n)), 'caps')}
        ${savingsBars}
      </div>
      <div class="tabs" role="tablist">
        <button data-tab="diary">📔 Diary <i>${(state.diary || []).length}</i></button>
        <button data-tab="art">🎨 Art <i>${(state.art || []).length}</i></button>
        <button data-tab="life">🎒 Life</button>
        <button data-tab="friends">🤝 Friends</button>
        <button data-tab="goals">⭐ Goals <i>${(state.goals || []).filter((g) => g.done).length}/${(state.goals || []).length}</i></button>
      </div>
      <div class="pane" id="pane-diary">${diaryHtml}</div>
      <div class="pane" id="pane-art">${artHtml}</div>
      <div class="pane" id="pane-goals">${goalsHtml}</div>
      <div class="pane" id="pane-life"></div>
      <div class="pane" id="pane-friends"></div>
    </div>
  </section>
  <button class="placesBtn" id="placesBtn" type="button" aria-haspopup="true" aria-expanded="false" title="send mochi somewhere">📍 places</button>
  <div class="placesPop" id="placesPop" hidden role="dialog" aria-label="places">
    <div class="placesGrid">${ZONES.map((z) => `<button class="zone ${z.id === favoredId ? 'fav' : ''}" data-zone="${z.id}" title="send mochi to the ${esc(z.name.toLowerCase())}"><span>${z.emoji}</span>${esc(z.name)}</button>`).join('')}</div>
  </div>
  <div class="tools" id="tools">
    ${canWalk ? '<button id="walkBtn" title="walk around the island (WASD + mouse, or the touch stick)">🚶 walk</button>' : ''}
    <button id="followBtn" title="camera follows mochi">🎥 follow</button>
    <button id="moreBtn" type="button" title="more" aria-haspopup="true" aria-expanded="false">⋯</button>
    <div class="morePop" id="morePop" hidden>
      <button id="setBtn" title="settings: graphics, sound, camera">⚙️ settings</button>
      <button id="mailBtn" title="mochi's mailbox: write him a note, read his letters">📬 mail</button>
      <button id="flyBtn" title="camera follows the plane while Mochi is flying">✈️ fly-cam</button>
      <button id="pushBtn" type="button" title="get mochi's updates as notifications from this app" aria-pressed="false">🔔 notifications…</button>
      <button id="themeBtn" type="button" data-theme-toggle aria-pressed="false" title="switch to dark mode (easier on the eyes at night)">🌙 dark mode: off</button>
    </div>
    <span class="hint">drag to look around · tap mochi to make him hop · tap a place to send him${canWalk ? (matchMedia('(pointer: coarse)').matches ? ' · 🚶 walk = stick + drag' : ' · 🚶 walk = WASD') : ''}</span>
  </div>
  <button class="nowplaying" id="nowPlaying" hidden title="skip to the next song"></button>
  <div class="doing" id="doing" hidden></div>
  <div class="eprompt" id="eprompt" hidden></div>
  ${error ? `<div class="toast">${esc(error)}</div>` : ''}
  <div class="lightbox" id="lightbox" hidden><div class="lb-inner"><button class="lb-close" aria-label="close">✕</button><img alt=""><div class="lb-cap"><b></b><span></span></div>
    <button class="lb-prev" aria-label="previous">‹</button><button class="lb-next" aria-label="next">›</button></div></div>`;

  const card = root.querySelector('#card');
  const small = matchMedia('(max-width: 640px)').matches;
  if (small) card.classList.add('collapsed');
  root.querySelector('#collapse').onclick = () => card.classList.toggle('collapsed');
  root.querySelector('header .hd').onclick = () => { if (small) card.classList.toggle('collapsed'); };
  const tabs = root.querySelectorAll('.tabs button');
  tabs.forEach((b) => (b.onclick = () => {
    const open = !b.classList.contains('on');
    tabs.forEach((x) => x.classList.remove('on')); root.querySelectorAll('.pane').forEach((p) => p.classList.remove('open'));
    if (open) { b.classList.add('on'); root.querySelector('#pane-' + b.dataset.tab).classList.add('open'); }
  }));
  const placesBtn = root.querySelector('#placesBtn'), placesPop = root.querySelector('#placesPop');
  const moreBtn = root.querySelector('#moreBtn'), morePop = root.querySelector('#morePop');
  const closePops = (keep) => {
    if (keep !== 'places') { placesPop.hidden = true; placesBtn.setAttribute('aria-expanded', 'false'); }
    if (keep !== 'more') { morePop.hidden = true; moreBtn.setAttribute('aria-expanded', 'false'); }
  };
  placesBtn.onclick = (e) => { e.stopPropagation(); const open = placesPop.hidden; closePops(); if (open) { placesPop.hidden = false; placesBtn.setAttribute('aria-expanded', 'true'); } };
  moreBtn.onclick = (e) => { e.stopPropagation(); const open = morePop.hidden; closePops(); if (open) { morePop.hidden = false; moreBtn.setAttribute('aria-expanded', 'true'); } };
  placesPop.addEventListener('click', (e) => e.stopPropagation());
  morePop.addEventListener('click', (e) => e.stopPropagation());
  addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#placesPop, #placesBtn, #morePop, #moreBtn, .settings')) closePops(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });
  root.querySelectorAll('.zone').forEach((b) => (b.onclick = () => { onZone(b.dataset.zone); closePops(); }));
  const lb = root.querySelector('#lightbox'), lbImg = lb.querySelector('img'); let lbK = 0;
  const showLb = (k) => { lbK = (k + artThumbs.length) % artThumbs.length; const t = artThumbs[lbK]; lbImg.src = t.src || t.fallback; lbImg.onerror = () => { if (t.fallback && lbImg.src !== t.fallback) lbImg.src = t.fallback; };
    lb.querySelector('.lb-cap b').textContent = t.a.title || 'untitled'; lb.querySelector('.lb-cap span').textContent = `${money(t.a.price)}${t.real ? ' · original by mochi' : ''}`; lb.hidden = false; };
  const bindGallery = () => {
    root.querySelectorAll('.gallery img').forEach((img) => { img.onerror = () => { const t = artThumbs[+img.dataset.fb]; if (t?.real && img.src !== t.fallback && t.fallback) { t.real = false; t.src = t.fallback; img.src = t.fallback; img.closest('.thumb')?.classList.remove('real'); img.parentElement.querySelector('.badge')?.remove(); } else img.remove(); }; });
    root.querySelectorAll('.thumb').forEach((b) => (b.onclick = () => showLb(+b.dataset.k)));
  };
  bindGallery();
  lb.onclick = (e) => { if (e.target === lb || e.target.classList.contains('lb-close')) lb.hidden = true; };
  lb.querySelector('.lb-prev').onclick = () => showLb(lbK - 1); lb.querySelector('.lb-next').onclick = () => showLb(lbK + 1);
  addEventListener('keydown', (e) => { if (lb.hidden) return; if (e.key === 'Escape') lb.hidden = true; if (e.key === 'ArrowLeft') showLb(lbK - 1); if (e.key === 'ArrowRight') showLb(lbK + 1); });
  let sx = null; lb.addEventListener('touchstart', (e) => (sx = e.touches[0].clientX), { passive: true });
  lb.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) showLb(lbK + (dx < 0 ? 1 : -1)); sx = null; });
  const fb = root.querySelector('#followBtn'); let fol = false;
  fb.onclick = () => { fol = !fol; fb.classList.toggle('on', fol); onFollow(fol); };
  const flyb = root.querySelector('#flyBtn');
  if (flyb) flyb.onclick = () => { fol = true; fb.classList.add('on'); flyb.classList.add('on'); onFollow(true); };
  const wb = root.querySelector('#walkBtn'); if (wb) wb.onclick = (e) => { e.currentTarget.blur(); onWalk?.(); };
  root.querySelector('#setBtn').onclick = (e) => { e.currentTarget.blur(); closePops(); onSettings?.(); };
  const np = root.querySelector('#nowPlaying'); np.onclick = () => onSongClick?.();
  const tst = root.querySelector('.toast'); if (tst) setTimeout(() => tst.classList.add('gone'), 7000);

  return {
    setActiveZone(id) { root.querySelectorAll('.zone').forEach((b) => b.classList.toggle('active', b.dataset.zone === id)); },
    setFollow(on) { fol = on; fb.classList.toggle('on', on); },
    setWalk(on) { wb?.classList.toggle('on', on); wb && (wb.textContent = on ? '🛸 orbit' : '🚶 walk'); },
    setDoing(label, bag) { const d = root.querySelector('#doing'); d.hidden = !label && !bag; d.innerHTML = `${label ? `<b>${esc(label)}</b>` : ''}${bag ? `<span>${esc(bag)}</span>` : ''}`; },
    setPrompt(text) { const e = root.querySelector('#eprompt'); e.hidden = !text; if (text) e.textContent = text; },
    renderFriends(html) { const e = root.querySelector('#pane-friends'); if (e) e.innerHTML = html; },
    renderLife(html) { root.querySelector('#pane-life').innerHTML = html; },
    openArt(i) { const k = artThumbs.findIndex((t) => t.i === i); if (k >= 0) showLb(k); },
    get lightboxOpen() { return !lb.hidden; },
    setSong(song) { np.hidden = !song; if (song) np.innerHTML = `<span class="eq"><i></i><i></i><i></i></span> ${esc(song.title)} <em>${song.mochi ? 'mochi\'s new track' : 'by mochi'} · skip ⏭</em>`; },
    // little credit when one of the tracks Mochi makes on his own starts playing
    musicToast(song) {
      if (!song) return; let t = root.querySelector('.musictoast');
      if (!t) { t = document.createElement('div'); t.className = 'musictoast'; root.appendChild(t); }
      t.textContent = `♪ Mochi's new track: ${song.title}`; t.classList.remove('gone'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('gone'), 6000);
    },
    openTab(name) { root.querySelector(`.tabs button[data-tab="${name}"]`)?.click(); },
    syncState(s) {
      if (!s) return;
      if (s.weather) { const el = root.querySelector('#card .loc span'); if (el) el.textContent = s.weather; }
      if (Array.isArray(s.diary) && s.diary.length !== lastDiaryLen) {
        lastDiaryLen = s.diary.length;
        const p = root.querySelector('#pane-diary'); if (p) p.innerHTML = renderDiary(s.diary);
        const bi = root.querySelector('.tabs button[data-tab="diary"] i'); if (bi) bi.textContent = String(lastDiaryLen);
      }
      if (Array.isArray(s.art) && s.art.length !== lastArtLen) {
        lastArtLen = s.art.length;
        artThumbs = buildThumbs(s.art);
        const p = root.querySelector('#pane-art'); if (p) { p.innerHTML = renderArt(artThumbs); bindGallery(); }
        const bi = root.querySelector('.tabs button[data-tab="art"] i'); if (bi) bi.textContent = String(lastArtLen);
      }
      if (Array.isArray(s.goals)) {
        const p = root.querySelector('#pane-goals'); if (p) p.innerHTML = renderGoals(s.goals);
        const bi = root.querySelector('.tabs button[data-tab="goals"] i'); if (bi) bi.textContent = `${s.goals.filter((g) => g.done).length}/${s.goals.length}`;
      }
    },
  };
}
