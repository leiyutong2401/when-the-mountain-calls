// world.js — builds the seeded mountain pass: nine connected regions in a
// 3x3 grid, divided by rock walls. Every crossing between regions is a gate
// of one kind, and each kind answers to exactly one piece of gear:
//
//   I  ice wall    -> ice axe      %  lightless dark -> torch
//   _  chasm       -> rope         &  curse-fog      -> warding amulet
//
// So the route you can take is the gear you chose to carry. The pack holds
// four things; there are four kinds of gear and consumables worth carrying
// too. That tension is the game.

import { Rng } from './random.js';

export const RW = 17, RH = 10;              // one region, in cells
export const W = RW * 3 + 2, H = RH * 3 + 2; // whole pass, walls included

export const REGION_NAMES = [
  'The Howling Saddle', 'Frostbite Steps', 'The Sunken Shrine',
  'Goatfall Ledge', 'The Middle Pass', 'Ember Hollow',
  'Trailhead Camp', 'Pinewhisper Shelf', 'The Last Cairn',
];

export const GATE_KINDS = {
  I: { name: 'ice wall', gear: 'axe', verb: 'chop through the ice wall' },
  '%': { name: 'lightless dark', gear: 'torch', verb: 'carry your torch into the dark' },
  _: { name: 'chasm', gear: 'rope', verb: 'rig your rope across the chasm' },
  '&': { name: 'curse-fog', gear: 'amulet', verb: 'let the amulet part the curse-fog' },
};

export const GEAR = {
  axe:    { glyph: '/', name: 'ice axe',      desc: 'opens I ice walls; digs through avalanche rubble' },
  torch:  { glyph: '!', name: 'torch',        desc: 'opens % dark; shades cannot bear its light' },
  rope:   { glyph: '~', name: 'climbing rope', desc: 'opens _ chasms; descend cliffs safely' },
  amulet: { glyph: 'o', name: 'warding amulet', desc: 'opens & curse-fog; shrugs off curses' },
};

export const CONSUMABLES = {
  ration: { glyph: '=', name: 'trail ration', desc: 'eat: heal 6' },
  oil:    { glyph: '*', name: 'oil flask',    desc: 'throw at nearest beast: 5 fire damage, lights the dark' },
  flare:  { glyph: '+', name: 'signal flare', desc: 'blind every beast in sight for 3 turns' },
};

export const QUESTS = {
  relic: { title: 'Recover the Relic', target: 'the Sun Relic', glyph: 'R',
           blurb: 'Bring the Sun Relic back down the pass.' },
  curse: { title: 'Break the Curse', target: 'the Cursed Shrine', glyph: 'Y',
           blurb: 'Reach the shrine and break its curse, then return.' },
  beast: { title: 'Drive Out the Beast', target: 'the Pass Beast', glyph: 'B',
           blurb: 'Slay the beast that dens in the high pass, then return.' },
};

export const regionAt = (x, y) =>
  Math.min(2, Math.floor(y / (RH + 1))) * 3 + Math.min(2, Math.floor(x / (RW + 1)));

const key = (x, y) => x + ',' + y;

export function buildWorld(seedText) {
  const rng = new Rng(seedText);
  const tiles = new Array(W * H).fill('#');
  const set = (x, y, c) => { tiles[y * W + x] = c; };
  const get = (x, y) => tiles[y * W + x];

  // Carve each region: open ground, scattered rock and pine, a worn path.
  for (let ry = 0; ry < 3; ry++) for (let rx = 0; rx < 3; rx++) {
    const ox = rx * (RW + 1), oy = ry * (RH + 1);
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
      let c = rng.chance(0.12) ? ',' : '.';
      if (rng.chance(0.055)) c = '#';
      if (rng.chance(0.04)) c = 'T';
      set(ox + x, oy + y, c);
    }
    // a rough path across the middle so regions read as travelled ground
    const py = oy + rng.range(3, RH - 4);
    for (let x = 0; x < RW; x++) if (get(ox + x, py) === '#') set(ox + x, py, '.');
  }

  // Gates: one per shared edge, kind shuffled from the four dangers.
  const kinds = rng.shuffle(['I', '%', '_', '&', 'I', '%', '_', '&', 'I', '%', '_', '&']);
  const gates = [];
  let ki = 0;
  const addGate = (x, y, a, b) => {
    const kind = kinds[ki++];
    set(x, y, kind);
    gates.push({ x, y, kind, a, b, opened: false, sealed: false });
  };
  for (let ry = 0; ry < 3; ry++) for (let rx = 0; rx < 2; rx++) { // vertical walls
    const x = rx * (RW + 1) + RW, oy = ry * (RH + 1);
    addGate(x, oy + rng.range(2, RH - 3), ry * 3 + rx, ry * 3 + rx + 1);
  }
  for (let ry = 0; ry < 2; ry++) for (let rx = 0; rx < 3; rx++) { // horizontal walls
    const y = ry * (RH + 1) + RH, ox = rx * (RW + 1);
    addGate(ox + rng.range(2, RW - 3), y, ry * 3 + rx, (ry + 1) * 3 + rx);
  }
  // Clear the cells beside every gate so crossings are never buried in rock.
  for (const g of gates) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = g.x + dx, y = g.y + dy;
      if (x >= 0 && y >= 0 && x < W && y < H && '#T'.includes(get(x, y))) set(x, y, '.');
    }
  }

  const startRegion = 6; // Trailhead Camp, bottom-left
  const questKind = rng.pick(Object.keys(QUESTS));
  const targetRegion = rng.pick([2, 5, 1]); // far side of the pass
  const dist = (r) => Math.abs((r % 3) - (startRegion % 3)) + Math.abs(Math.floor(r / 3) - 2);

  const freeCell = (region, taken) => {
    const ox = (region % 3) * (RW + 1), oy = Math.floor(region / 3) * (RH + 1);
    for (let tries = 0; tries < 200; tries++) {
      const x = ox + rng.range(1, RW - 2), y = oy + rng.range(1, RH - 2);
      if ('.,'.includes(get(x, y)) && !taken.has(key(x, y))) {
        taken.add(key(x, y));
        return { x, y };
      }
    }
    return { x: ox + 2, y: oy + 2 };
  };

  const taken = new Set();
  const start = freeCell(startRegion, taken);
  set(start.x, start.y, '.');
  const exit = { x: start.x, y: H - 1 };
  set(exit.x, exit.y, 'E'); // the way down, back at Trailhead

  // Gear placement guarantees a way in: the gear for Trailhead's own gates
  // lies at Trailhead; the rest waits one region out, so every seed is
  // solvable but no seed lets you carry everything and eat too.
  const items = [];
  const startGateGear = [...new Set(gates
    .filter(g => g.a === startRegion || g.b === startRegion)
    .map(g => GATE_KINDS[g.kind].gear))];
  const restGear = Object.keys(GEAR).filter(g => !startGateGear.includes(g));
  for (const gear of startGateGear) items.push({ kind: gear, ...freeCell(startRegion, taken) });
  const nearRegions = [3, 7];
  restGear.forEach((gear, i) =>
    items.push({ kind: gear, ...freeCell(nearRegions[i % 2], taken) }));
  // Consumables scattered wider, richer the deeper you go.
  for (let r = 0; r < 9; r++) {
    const n = 1 + (dist(r) >= 2 && rng.chance(0.7) ? 1 : 0);
    for (let i = 0; i < n; i++)
      items.push({ kind: rng.pick(Object.keys(CONSUMABLES)), ...freeCell(r, taken) });
  }

  // The true clue: a carved tablet near the start, a hermit a little deeper.
  const tablet = { ...freeCell(7, taken), glyph: '?' };
  const hermit = { ...freeCell(3, taken), glyph: 'H' };

  // Quest target in the far region.
  const target = { ...freeCell(targetRegion, taken), glyph: QUESTS[questKind].glyph };

  // Beasts: wolves hunt in the open, shades haunt the dark regions, a golem
  // keeps the middle pass. More of them the deeper you climb.
  const enemies = [];
  const spawn = (type, region) => {
    const c = freeCell(region, taken);
    enemies.push({ type, x: c.x, y: c.y, region });
  };
  for (let r = 0; r < 9; r++) {
    if (r === startRegion) continue;
    const d = dist(r);
    spawn('wolf', r);
    if (d >= 2) spawn(rng.chance(0.5) ? 'wolf' : 'shade', r);
    if (d >= 3) spawn('shade', r);
  }
  spawn('golem', 4);
  if (questKind === 'beast') enemies.push({ type: 'beast', x: target.x, y: target.y, region: targetRegion });

  return {
    rng, tiles, gates, items, enemies, start, exit, tablet, hermit,
    startRegion, targetRegion, questKind, target,
    get, set,
  };
}

// The pass changes on the way back: avalanche seals some gates you opened,
// fresh wolves come down, and the quest's echo follows you.
export function changePass(world, playerRegion) {
  const { rng, gates, set } = world;
  const opened = gates.filter(g => g.opened && !g.sealed);
  const sealed = [];
  for (const g of rng.shuffle(opened).slice(0, 2)) {
    g.sealed = true;
    set(g.x, g.y, 'X');
    sealed.push(g);
  }
  const wolves = [];
  for (let r = 0; r < 9; r++) {
    if (r === world.startRegion || r === playerRegion) continue;
    if (rng.chance(0.55)) {
      const ox = (r % 3) * (RW + 1), oy = Math.floor(r / 3) * (RH + 1);
      wolves.push({ type: 'wolf', x: ox + rng.range(2, RW - 3), y: oy + rng.range(2, RH - 3), region: r });
    }
  }
  return { sealed, wolves };
}
