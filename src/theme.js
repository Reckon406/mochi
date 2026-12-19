// 🌙 dark mode: light (default) | dark. Saved in localStorage ('mochi_theme').
// index.html applies the saved theme before first paint; this module keeps the toggles in sync.
// Toggles: the 🌙 button in the ⋯ menu and the "🌙 Dark mode" row in ⚙️ settings (any [data-theme-toggle]).
const KEY = 'mochi_theme';
const root = document.documentElement;

export function getTheme() { return root.dataset.theme === 'dark' ? 'dark' : 'light'; }

function syncButtons() {
  const dark = getTheme() === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
    b.textContent = dark ? '🌙 dark mode: on' : '🌙 dark mode: off';
    b.setAttribute('aria-pressed', String(dark));
    b.title = dark ? 'switch back to light mode' : 'switch to dark mode (easier on the eyes at night)';
  });
}

export function setTheme(t, save = true) {
  const dark = t === 'dark';
  if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
  root.style.colorScheme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#1c1a17' : '#f6e7cf');
  if (save) { try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch {} }
  syncButtons();
}

export function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  setTheme(saved === 'dark' ? 'dark' : 'light', false);
  document.addEventListener('click', (e) => { /* capture phase: the ⋯ menu stops click bubbling */
    const b = e.target.closest?.('[data-theme-toggle]');
    if (!b) return;
    e.preventDefault();
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
  }, true);
  // keep other tabs / windows in sync
  addEventListener('storage', (e) => { if (e.key === KEY) setTheme(e.newValue === 'dark' ? 'dark' : 'light', false); });
  // buttons that get rebuilt later (e.g. settings panel refresh) still show the right label
  new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.('[data-theme-toggle]') || n.querySelector?.('[data-theme-toggle]'))))) syncButtons(); })
    .observe(document.body, { childList: true, subtree: true });
}

initTheme();
