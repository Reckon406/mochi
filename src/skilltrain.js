// "Send Mochi to train a skill": a visitor picks a skill and Mochi walks to the right place and does that activity (a short session of a few
// activities, then he goes back to his own brain). Entirely local to this visitor's page: it uses the same walk + life.queue path as tapping a
// place, and never writes to the shared brain (life.js only reports visitor-triggered activities when a visitor uses E/interact; training is not one).
import { SKILLS } from './skills.js';

const REPS = 3;
export function createTrainer({ life, features, sky, ZONES, planTo, say, isBusy = () => false, onChange = () => {}, getGen = () => null }) {
  const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const ok = (id) => { if (id === 'woodrun') return !!getGen() && !getGen().runOn; const a = life.A[id]; return !!a && (!a.ok || a.ok()); };
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const inv = life.inv, plots = life.plots || [];

  /* what would Mochi do for this skill right now? -> { id, why? } */
  function plan(skill) {
    switch (skill) {
      case 'fishing': return { id: 'fish', note: inv.worms > 0 ? '' : 'no worms in the bag: he will fish with vibes (fewer bites)' };
      case 'cooking': { const veg = ['potato', 'carrot', 'kale', 'garlic', 'pumpkin'].some((c) => inv.crops[c] > 0);
        return sum(inv.fish) > 0 || veg ? { id: 'cook' } : { why: 'needs a fish or a veggie in the bag. try fishing or farming first' }; }
      case 'farming': {
        if (plots.some((p) => p.crop && p.stage >= 4)) return { id: 'harvest' };
        if (plots.some((p) => !p.crop || p.stage === 0) && sum(inv.seeds) > 0) return { id: 'plant' };
        if (plots.some((p) => p.crop && p.stage > 0 && p.stage < 4)) return { id: 'water' };
        return { why: 'the garden has nothing to tend right now' }; }
      case 'foraging': return { id: pick(['shells', 'honey', 'dig']) };
      case 'mining': return { why: 'Mining is hands-on: play the ⛏️ mine game at the rocky outcrop on the River Overlook hill' };
      case 'woodcutting': return getGen() ? { id: 'woodrun', note: 'he crosses the ford, chops trees on the far bank and carries the logs back to the generator' } : { id: 'treehouse' };
      case 'music': return { id: pick(['jam', 'beats']) };
      case 'art': return { id: pick(['paint', 'curate']) };
      case 'agility': return { id: pick(['skate', 'swing', 'skate']) };
      case 'sailing': return ok('paddle') ? { id: 'paddle' } : ok('visit') ? { id: 'visit' } : { why: 'the boat is busy right now' };
      case 'astronomy': return ok('stargaze') ? { id: 'stargaze' } : ok('cloudwatch') ? { id: 'cloudwatch' } : { why: 'nothing to watch right now. the market is on' };
      case 'flying': return ok('fly') ? { id: 'fly' } : { why: 'no bush plane yet' };
      case 'gaming': return ok('gaming') ? { id: 'gaming' } : ok('disc') ? { id: 'disc' } : { why: 'no game console to play' };
      case 'wildlife': return { id: pick(['burrow', 'telescope']) };
      case 'construction': return { id: 'treehouse', note: 'he works on the treehouse. the cabin plot is built from the 🔨 build panel' };
      default: return { why: 'unknown skill' };
    }
  }
  const can = (skill) => { if (isBusy()) return { why: 'finish your fishing game first' }; const p = plan(skill); if (p.id && !ok(p.id)) return { why: 'not available right now' }; return p; };

  let session = null; let pending = 0;
  const status = () => (session ? { skill: session.skill, done: session.done, total: session.total, activity: session.id } : null);
  function go() {
    const p = can(session.skill); if (!p.id) { say(`can't train ${SKILLS[session.skill].name.toLowerCase()}: ${p.why}`, 3); end(true); return false; }
    if (p.id === 'woodrun') { session.id = p.id; if (!getGen().startRun({ user: true, onDone: () => onDone('woodrun') })) { say('the wood run could not start. try again in a moment', 3); end(true); return false; } onChange(status()); return true; }
    const z = ZONES.find((q) => q.id === life.A[p.id].zone); if (!z) { end(true); return false; }
    session.id = p.id; planTo(z); life.queue(p.id, 'train'); onChange(status()); return true;
  }
  function start(skill) {
    if (!SKILLS[skill]) return { ok: false, why: 'unknown skill' };
    const p = can(skill); if (!p.id) return { ok: false, why: p.why };
    session = { skill, done: 0, total: p.id === 'woodrun' ? 1 : REPS, id: p.id };
    const S = SKILLS[skill]; say(`ok! off to train ${S.name.toLowerCase()} ${S.icon}`, 2.6);
    if (!go()) return { ok: false, why: 'could not start' };
    return { ok: true, id: p.id, note: p.note || '' };
  }
  function end(quiet) { if (!session) return; const s = session; session = null; pending = 0; life.clearQueue?.(); if (!quiet) say(`training done: ${SKILLS[s.skill].name.toLowerCase()} ${s.done}/${s.total}. back to my own plans`, 3); onChange(null); }
  /* visitor changes their mind (taps a place, starts the fishing game…): drop the session, Mochi's brain carries on as normal */
  const cancel = () => { if (session) { session = null; pending = 0; life.clearQueue?.(); onChange(null); } };
  /* life.js tells us when an activity finished; count it if it was the one we ordered */
  function onDone(id) { if (!session || id !== session.id) return; session.done++; onChange(status()); if (session.done >= session.total) { pending = 0; const s = session; session = null; life.clearQueue?.(); say(`training done: ${SKILLS[s.skill].name.toLowerCase()} ×${s.total}. back to my own plans`, 3); onChange(null); } else pending = 1; }
  /* main loop: the frame after an activity ends, line up the next rep */
  function update() { if (pending && session && !life.current && !getGen()?.runOn) { pending = 0; go(); } }
  return { plan, can, start, stop: () => end(false), cancel, onDone, update, status, get active() { return !!session; } };
}
