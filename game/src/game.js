// game.js — the run itself: turns, bump combat with facing, gear-gated
// crossings, consumables, the quest, and the changed pass on the way back.
//
// Tactical choice in an ordinary encounter is the heart of it:
//   * beasts have a facing (shown by the arrow in the panel); striking from
//     the side or behind does +2, striking head-on does not.
//   * wolves move every turn and hit hard but die fast; shades only take
//     damage near torchlight and drift away from it; the golem moves every
//     other turn, hits like a landslide, and cracks on ice (',' snow cells
//     slow it further) — kiting it across snow is a real plan.
//   * oil and flares are strong, but every consumable carried is a piece of
//     gear left behind, and gear is what opens the pass.

import { buildWorld, changePass, GATE_KINDS, GEAR, CONSUMABLES, QUESTS, regionAt, W, H } from './world.js';

export const PACK_SIZE = 4;

export const BEASTS = {
  wolf:  { glyph: 'w', name: 'pass wolf', hp: 6,  dmg: 2, speed: 1 },
  shade: { glyph: 's', name: 'dark shade', hp: 5, dmg: 2, speed: 1 },
  golem: { glyph: 'G', name: 'stone golem', hp: 16, dmg: 4, speed: 2 },
  beast: { glyph: 'B', name: 'the Pass Beast', hp: 22, dmg: 4, speed: 1 },
};

export function newRun(seedText) {
  const world = buildWorld(seedText);
  const quest = QUESTS[world.questKind];
  const state = {
    seed: seedText, world, quest,
    player: { x: world.start.x, y: world.start.y, hp: 18, maxHp: 18, pack: [], face: [0, -1] },
    enemies: world.enemies.map(e => ({
      ...e, hp: BEASTS[e.type].hp, maxHp: BEASTS[e.type].hp,
      face: [0, 1], blind: 0, awake: false,
    })),
    items: world.items.map(i => ({ ...i })),
    turn: 0, phase: 'out', // out -> back -> won | dead
    clueRead: false, kills: 0, log: [],
  };
  say(state, `Seed ${seedText}. Quest: ${quest.title} — ${quest.blurb}`, 'good');
  say(state, 'Gear lies around Trailhead Camp. Your pack holds only 4 things: choose.');
  say(state, 'A carved tablet (?) and a hermit (H) know the true way. Bump to read/talk.');
  return state;
}

export function say(state, text, cls = '') {
  state.log.push({ text, cls });
  if (state.log.length > 40) state.log.shift();
}

const at = (list, x, y) => list.find(e => e.x === x && e.y === y);
export const hasGear = (state, gear) => state.player.pack.includes(gear);
export const playerRegion = (state) => regionAt(state.player.x, state.player.y);

function passable(state, x, y, forEnemy = false) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const c = state.world.get(x, y);
  if ('#T'.includes(c)) return false;
  if (GATE_KINDS[c]) return !forEnemy && hasGear(state, GATE_KINDS[c].gear);
  if (c === 'X') return false; // avalanche rubble: dig, don't walk
  return true;
}

export function tryMove(state, dx, dy) {
  if (state.phase === 'won' || state.phase === 'dead') return;
  const p = state.player;
  p.face = [dx, dy];
  const nx = p.x + dx, ny = p.y + dy;
  const foe = at(state.enemies, nx, ny);
  if (foe) { strike(state, foe, dx, dy); endTurn(state); return; }
  if (nx === state.world.tablet.x && ny === state.world.tablet.y) { readClue(state); endTurn(state); return; }
  if (nx === state.world.hermit.x && ny === state.world.hermit.y) { talkHermit(state); endTurn(state); return; }
  const tile = state.world.get(nx, ny);
  if (GATE_KINDS[tile] && !hasGear(state, GATE_KINDS[tile].gear)) {
    say(state, `A ${GATE_KINDS[tile].name} bars the way. You need the ${GEAR[GATE_KINDS[tile].gear].name}.`, 'warn');
    return; // bumping a gate you cannot open costs no turn: plan, don't pay
  }
  if (tile === 'X') {
    if (!hasGear(state, 'axe')) {
      say(state, 'Avalanche rubble seals this gate. An ice axe could dig through.', 'warn');
      return;
    }
    const gate = state.world.gates.find(g => g.x === nx && g.y === ny);
    gate.dig = (gate.dig || 0) + 1;
    if (gate.dig >= 3) {
      gate.sealed = false; gate.opened = true;
      state.world.set(nx, ny, gate.kind);
      say(state, 'You dig through the rubble. The old gate stands open again.', 'good');
    } else say(state, `Digging through rubble… (${gate.dig}/3)`);
    endTurn(state); return;
  }
  if (!passable(state, nx, ny)) return;
  if (GATE_KINDS[tile]) {
    const gate = state.world.gates.find(g => g.x === nx && g.y === ny);
    if (gate && !gate.opened) {
      gate.opened = true;
      say(state, `You ${GATE_KINDS[tile].verb}.`, 'good');
    }
  }
  p.x = nx; p.y = ny;
  onEnter(state);
  endTurn(state);
}

function onEnter(state) {
  const p = state.player;
  const item = at(state.items, p.x, p.y);
  if (item) {
    const def = GEAR[item.kind] || CONSUMABLES[item.kind];
    if (p.pack.length < PACK_SIZE) {
      p.pack.push(item.kind);
      state.items.splice(state.items.indexOf(item), 1);
      say(state, `Picked up ${def.name} (${def.desc}). Pack ${p.pack.length}/${PACK_SIZE}.`, 'good');
    } else {
      say(state, `${def.name} lies here, but your pack is full. Shift+1-6 drops something.`, 'warn');
    }
  }
  const t = state.world.target;
  if (state.phase === 'out' && p.x === t.x && p.y === t.y && state.world.questKind !== 'beast') {
    completeQuest(state);
  }
  if (state.phase === 'back' && p.x === state.world.exit.x && p.y === state.world.exit.y) {
    state.phase = 'won';
    say(state, 'You come down out of the pass alive. The mountain lets you go.', 'good');
  }
}

function completeQuest(state) {
  if (state.world.questKind === 'curse' && !hasGear(state, 'amulet')) {
    state.player.hp -= 4;
    say(state, 'The curse lashes you as it breaks (-4 HP). An amulet would have spared you.', 'warn');
    if (state.player.hp <= 0) { die(state, 'the curse took you with it'); return; }
  }
  state.phase = 'back';
  say(state, `${state.quest.title}: done. Now get back to Trailhead (E) — alive.`, 'good');
  const { sealed, wolves } = changePass(state.world, playerRegion(state));
  if (sealed.length) say(state, `Behind you, snow roars: avalanche seals ${sealed.length} gate(s) you opened (X). The pass has changed.`, 'warn');
  for (const w of wolves) state.enemies.push({ ...w, hp: BEASTS.wolf.hp, maxHp: BEASTS.wolf.hp, face: [0, 1], blind: 0, awake: false });
  if (wolves.length) say(state, 'Fresh wolves are coming down the pass, hunting your scent.', 'warn');
}

function strike(state, foe, dx, dy) {
  const p = state.player;
  foe.awake = true;
  if (foe.type === 'shade' && !hasGear(state, 'torch')) {
    say(state, 'Your blow passes through the shade. Only torchlight makes it solid.', 'warn');
    return;
  }
  // Facing: hit from behind or the flank for +2. Head-on is honest and worse.
  const dot = dx * foe.face[0] + dy * foe.face[1];
  const flank = dot <= 0;
  let dmg = 3 + (flank ? 2 : 0) + (hasGear(state, 'axe') ? 1 : 0);
  foe.hp -= dmg;
  say(state, `You strike the ${BEASTS[foe.type].name} for ${dmg}${flank ? ' (flanked!)' : ''}.`);
  if (foe.hp <= 0) kill(state, foe);
}

function kill(state, foe) {
  state.enemies.splice(state.enemies.indexOf(foe), 1);
  state.kills++;
  say(state, `The ${BEASTS[foe.type].name} falls.`, 'good');
  if (foe.type === 'beast' && state.phase === 'out') completeQuest(state);
}

export function useItem(state, index) {
  if (state.phase === 'won' || state.phase === 'dead') return;
  const p = state.player;
  const kind = p.pack[index];
  if (!kind) return;
  if (GEAR[kind]) { say(state, `${GEAR[kind].name}: ${GEAR[kind].desc}. It works by being carried.`); return; }
  p.pack.splice(index, 1);
  if (kind === 'ration') {
    p.hp = Math.min(p.maxHp, p.hp + 6);
    say(state, `You eat the trail ration. HP ${p.hp}/${p.maxHp}.`, 'good');
  } else if (kind === 'oil') {
    const near = nearestEnemy(state, 4);
    if (!near) { say(state, 'You throw the oil flask at nothing. Wasteful.', 'warn'); }
    else {
      near.hp -= 5; near.awake = true;
      say(state, `Oil bursts over the ${BEASTS[near.type].name}: 5 fire damage.`, 'good');
      if (near.hp <= 0) kill(state, near);
    }
  } else if (kind === 'flare') {
    let n = 0;
    for (const e of state.enemies) if (dist(e, p) <= 6) { e.blind = 3; n++; }
    say(state, `The flare whites out the pass. ${n} beast(s) blinded for 3 turns.`, 'good');
  }
  endTurn(state);
}

export function dropItem(state, index) {
  const p = state.player;
  const kind = p.pack[index];
  if (!kind) return;
  p.pack.splice(index, 1);
  state.items.push({ kind, x: p.x, y: p.y });
  say(state, `Dropped the ${(GEAR[kind] || CONSUMABLES[kind]).name} here.`);
}

export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export function nearestEnemy(state, within = 99) {
  let best = null, bd = within + 1;
  for (const e of state.enemies) {
    const d = dist(e, state.player);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function directionWord(fromRegion, toRegion) {
  const dx = (toRegion % 3) - (fromRegion % 3);
  const dy = Math.floor(toRegion / 3) - Math.floor(fromRegion / 3);
  const ns = dy < 0 ? 'north' : dy > 0 ? 'south' : '';
  const ew = dx < 0 ? 'west' : dx > 0 ? 'east' : '';
  return (ns + (ns && ew ? '-' : '') + ew) || 'here';
}

function readClue(state) {
  const w = state.world;
  state.clueRead = true;
  say(state, `Tablet: "${state.quest.target} waits ${directionWord(playerRegion(state), w.targetRegion)} of here, in region ${w.targetRegion + 1}. This carving does not lie."`, 'good');
}
function talkHermit(state) {
  const w = state.world;
  const gate = w.gates.find(g => g.a === w.targetRegion || g.b === w.targetRegion);
  say(state, `Hermit: "${state.quest.target} is ${directionWord(playerRegion(state), w.targetRegion)}, region ${w.targetRegion + 1}. Mind the ${GATE_KINDS[gate.kind].name} on its door — bring the ${GEAR[GATE_KINDS[gate.kind].gear].name}. And coming back is never the same road."`, 'good');
}

function die(state, how) {
  state.player.hp = 0;
  state.phase = 'dead';
  say(state, `You die in the pass: ${how}. Death ends the run.`, 'warn');
}

export function wait(state) {
  if (state.phase === 'won' || state.phase === 'dead') return;
  say(state, 'You wait, watching the beasts move.');
  endTurn(state);
}

function endTurn(state) {
  if (state.phase === 'won' || state.phase === 'dead') return;
  state.turn++;
  const p = state.player;
  for (const foe of [...state.enemies]) {
    const d = dist(foe, p);
    if (d <= 6) foe.awake = true;
    if (!foe.awake || foe.blind > 0) { if (foe.blind > 0) foe.blind--; continue; }
    const spec = BEASTS[foe.type];
    const onSnow = state.world.get(foe.x, foe.y) === ',';
    if ((state.turn + (onSnow && foe.type === 'golem' ? 1 : 0)) % spec.speed !== 0) continue;
    if (d === 1) {
      p.hp -= spec.dmg;
      say(state, `The ${spec.name} hits you for ${spec.dmg}. HP ${Math.max(0, p.hp)}/${p.maxHp}.`, 'warn');
      if (p.hp <= 0) { die(state, `the ${spec.name} finished you`); return; }
      continue;
    }
    // Step toward the player (shades shy from torchlight: they keep 2 cells
    // off unless cornered, so a torch is both key and shield).
    const flee = foe.type === 'shade' && hasGear(state, 'torch') && d <= 2;
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: foe.x + dx, y: foe.y + dy, dx, dy }))
      .filter(o => passable(state, o.x, o.y, true) && !at(state.enemies, o.x, o.y) &&
        !(o.x === p.x && o.y === p.y))
      .sort((a, b) => flee
        ? dist(b, p) - dist(a, p)
        : dist(a, p) - dist(b, p));
    const step = options[0];
    if (step && (flee || dist(step, p) < d)) {
      foe.x = step.x; foe.y = step.y; foe.face = [step.dx, step.dy];
    }
  }
}
