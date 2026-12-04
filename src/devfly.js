// Private dev fly-cam. Only created when the URL carries ?dev=1 (see main.js) — otherwise this module is never instantiated,
// adds no DOM, and registers no listeners. Free flight: no collision, look-direction movement.
import * as THREE from 'three';

const SENS = 0.0022, PITCH_MAX = 1.55;
export function createDevFly({ camera, dom, controls, onChange = () => {}, canEnter = () => true, startOn = true }) {
  const hint = document.createElement('div');
  hint.id = 'devfly-hint';
  hint.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);z-index:9999;display:none;padding:8px 14px;border-radius:10px;background:rgba(20,22,30,.78);color:#e8f0ff;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;text-align:center;pointer-events:none;white-space:pre-line;max-width:min(92vw,720px)';
  document.body.appendChild(hint);
  const held = new Set(); let on = false, yaw = 0, pitch = 0, speed = 14, drag = null; let saved = null;
  const locked = () => document.pointerLockElement === dom;
  const paint = () => { hint.textContent = `DEV FLY · WASD fly where you look · Space/E up · Shift/Q down\nmouse look (click to capture) · wheel = speed (${speed.toFixed(0)} m/s)\nEsc exits (twice if mouse captured) · \` toggles`; };
  const FLY = { KeyW: 'f', KeyS: 'b', KeyA: 'l', KeyD: 'r', Space: 'u', KeyE: 'u', KeyQ: 'd', ShiftLeft: 'd', ShiftRight: 'd' };

  function set(v) {
    if (v === on) return;
    if (v) {
      if (!canEnter()) return;
      saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), up: camera.up.clone(), target: controls.target.clone(), enabled: controls.enabled, autoRotate: controls.autoRotate };
      const d = new THREE.Vector3(); camera.getWorldDirection(d); yaw = Math.atan2(-d.x, -d.z); pitch = THREE.MathUtils.clamp(Math.asin(d.y), -PITCH_MAX, PITCH_MAX);
      on = true; held.clear(); controls.enabled = false; controls.autoRotate = false; paint(); hint.style.display = 'block';
    } else {
      on = false; held.clear(); drag = null; hint.style.display = 'none'; if (locked()) document.exitPointerLock();
      if (saved) { camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat); camera.up.copy(saved.up); controls.target.copy(saved.target); controls.enabled = saved.enabled; controls.autoRotate = false; saved = null; }
    }
    onChange(on);
  }
  const look = (mx, my) => { yaw -= mx * SENS; pitch = THREE.MathUtils.clamp(pitch - my * SENS, -PITCH_MAX, PITCH_MAX); };
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');

  // capture phase + stopImmediatePropagation while on, so walk-mode / E-interact / hotkeys never see these keys and mouse-moves
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Backquote') { set(!on); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!on) return;
    if (e.code === 'Escape') { set(false); e.stopImmediatePropagation(); return; }
    if (FLY[e.code]) { held.add(FLY[e.code]); e.preventDefault(); }
    if (FLY[e.code] || e.code.startsWith('Arrow')) e.stopImmediatePropagation();
  }, true);
  addEventListener('keyup', (e) => { if (!on) return; if (FLY[e.code]) { held.delete(FLY[e.code]); e.stopImmediatePropagation(); } }, true);
  addEventListener('blur', () => held.clear());
  dom.addEventListener('click', () => { if (on && !locked() && dom.requestPointerLock) { try { dom.requestPointerLock()?.catch?.(() => {}); } catch {} } });
  dom.addEventListener('pointerdown', (e) => { if (on && !locked() && e.pointerType === 'mouse') drag = [e.clientX, e.clientY]; });
  addEventListener('pointerup', () => (drag = null));
  addEventListener('mousemove', (e) => {
    if (!on) return;
    if (locked()) look(e.movementX, e.movementY); else if (drag) { look(e.clientX - drag[0], e.clientY - drag[1]); drag = [e.clientX, e.clientY]; }
    e.stopImmediatePropagation();
  }, true);
  addEventListener('wheel', (e) => { if (!on || e.target !== dom) return; e.preventDefault(); e.stopImmediatePropagation(); speed = THREE.MathUtils.clamp(speed * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 120); paint(); }, { capture: true, passive: false });

  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3();
  function update(dt) {
    if (!on) return;
    camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.up.set(0, 1, 0);
    camera.getWorldDirection(fwd); right.set(-fwd.z, 0, fwd.x).normalize(); // fwd includes pitch → W flies where you look
    mv.set(0, 0, 0);
    if (held.has('f')) mv.add(fwd); if (held.has('b')) mv.sub(fwd); if (held.has('r')) mv.add(right); if (held.has('l')) mv.sub(right);
    if (held.has('u')) mv.y += 1; if (held.has('d')) mv.y -= 1;
    if (mv.lengthSq() > 0) camera.position.addScaledVector(mv.normalize(), speed * dt);
  }
  if (startOn) set(true);
  return { get on() { return on; }, set, toggle: () => set(!on), update, get speed() { return speed; }, set speed(v) { speed = v; paint(); } };
}
