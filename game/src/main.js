// main.js — wires the run to the page. ?seed= replays a pass exactly.
// ?shot=start|encounter|return|end stages a real game state for the
// entry screenshots (same code, same render — just a posed moment).

import { newRun, say } from './game.js';
import { render } from './render.js';
import { bindInput } from './input.js';
import { changePass, regionAt } from './world.js';

const els = Object.fromEntries(
  ['map', 'regionbar', 'log', 'quest', 'vitals', 'pack', 'encounter', 'legend', 'overlay']
    .map(id => [id, document.getElementById(id)]));

const params = new URLSearchParams(location.search);
let seed = params.get('seed') || String(Math.floor(Math.random() * 90000) + 10000);
let state = newRun(seed);

function redraw() { render(state, els); }

bindInput(() => state, redraw, () => {
  seed = String(Math.floor(Math.random() * 90000) + 10000);
  state = newRun(seed);
  redraw();
});

// Screenshot staging: pose genuine states so each required beat is visible —
// the opening choice of gear, an ordinary encounter with real options, the
// changed pass on the way back, and the run's end.
function stage(shot) {
  const p = state.player;
  if (shot === 'encounter') {
    // Stand the adventurer, torch and oil in pack, two cells from a wolf.
    p.pack = ['axe', 'torch', 'oil', 'ration'];
    const wolf = state.enemies.find(e => e.type === 'wolf');
    p.x = wolf.x - 2; p.y = wolf.y;
    wolf.face = [1, 0]; wolf.awake = true;
    state.clueRead = true;
    say(state, 'A pass wolf blocks the shelf path, facing east. Your move.', 'warn');
  } else if (shot === 'return') {
    p.pack = ['axe', 'torch', 'amulet', 'ration'];
    p.hp = 11;
    state.phase = 'back';
    state.clueRead = true;
    const t = state.world.target;
    p.x = t.x; p.y = t.y;
    for (const g of state.world.gates) g.opened = true;
    const { sealed, wolves } = changePass(state.world, regionAt(p.x, p.y));
    for (const w of wolves)
      state.enemies.push({ ...w, hp: 6, maxHp: 6, face: [0, 1], blind: 0, awake: false });
    say(state, `${state.quest.title}: done. Now get back to Trailhead (E) — alive.`, 'good');
    say(state, `Avalanche seals ${sealed.length} gates you opened (X). Fresh wolves hunt your scent.`, 'warn');
  } else if (shot === 'end') {
    p.pack = ['axe', 'rope', 'amulet'];
    p.hp = 7; state.kills = 5; state.turn = 214;
    state.phase = 'won';
    state.clueRead = true;
    say(state, 'You come down out of the pass alive. The mountain lets you go.', 'good');
  }
}

const shot = params.get('shot');
if (shot) stage(shot);
redraw();
