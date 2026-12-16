// render.js — draws the whole pass at once (nine regions, readable at a
// glance) plus the panels a judge/player needs: seed, region, quest, clue,
// gear, and — when a beast is close — the tactical choices on the table.

import { REGION_NAMES, GATE_KINDS, GEAR, CONSUMABLES, regionAt, W, H } from './world.js';
import { BEASTS, PACK_SIZE, dist, hasGear, nearestEnemy, playerRegion } from './game.js';

const COLORS = {
  '#': '#5a6b84', T: '#4d7a52', '.': '#8a94a6', ',': '#cfe3f2',
  I: '#8fd8ff', '%': '#b48cff', _: '#ffb86b', '&': '#ff7ab6',
  X: '#e8e0cc', E: '#a8e6a1', '@': '#ffe27a', '?': '#ffd479', H: '#a8e6a1',
  w: '#ff9d7a', s: '#b48cff', G: '#ff8f8f', B: '#ff5f5f',
  R: '#ffe27a', Y: '#ff7ab6',
  '/': '#ffd479', '!': '#ffb86b', '~': '#8fd8ff', o: '#a8e6a1',
  '=': '#c9b458', '*': '#ff9d7a', '+': '#f4e9c8',
};

const esc = (c) => c === '&' ? '&amp;' : c === '<' ? '&lt;' : c;
const span = (c) => `<span style="color:${COLORS[c] || '#e8e0cc'}">${esc(c)}</span>`;

export function render(state, els) {
  const { world, player: p } = state;
  const grid = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) row.push(world.get(x, y));
    grid.push(row);
  }
  grid[world.tablet.y][world.tablet.x] = '?';
  grid[world.hermit.y][world.hermit.x] = 'H';
  if (state.phase === 'out' && world.questKind !== 'beast')
    grid[world.target.y][world.target.x] = world.target.glyph;
  for (const item of state.items)
    grid[item.y][item.x] = (GEAR[item.kind] || CONSUMABLES[item.kind]).glyph;
  for (const e of state.enemies) grid[e.y][e.x] = BEASTS[e.type].glyph;
  grid[p.y][p.x] = '@';
  els.map.innerHTML = grid.map(row => row.map(span).join('')).join('\n');

  const region = playerRegion(state);
  els.regionbar.textContent =
    `Region ${region + 1} of 9 — ${REGION_NAMES[region]}   ·   Seed ${state.seed}   ·   Turn ${state.turn}` +
    (state.phase === 'back' ? '   ·   THE WAY BACK' : '');

  els.quest.innerHTML = `<h2>QUEST</h2>
    <div class="big">${state.quest.title}</div>
    <div>${state.phase === 'back'
      ? 'Quest done. Return to Trailhead Camp and step on <b>E</b> to descend.'
      : state.quest.blurb}</div>
    <div class="dim">Clue: ${state.clueRead
      ? `true — ${state.quest.target} is in region ${world.targetRegion + 1} (${REGION_NAMES[world.targetRegion]}).`
      : 'unread — find the tablet (?) or the hermit (H). They do not lie.'}</div>`;

  const hearts = '♥'.repeat(Math.max(0, Math.ceil(p.hp / 2))) +
    '·'.repeat(Math.max(0, Math.ceil((p.maxHp - p.hp) / 2)));
  els.vitals.innerHTML = `<h2>ADVENTURER @</h2>
    <div>HP <span class="hpbar">${hearts}</span> ${Math.max(0, p.hp)}/${p.maxHp}
    &nbsp;·&nbsp; Kills ${state.kills}</div>`;

  const slots = [];
  for (let i = 0; i < PACK_SIZE; i++) {
    const kind = p.pack[i];
    if (!kind) { slots.push(`<div class="dim">[${i + 1}] — empty —</div>`); continue; }
    const def = GEAR[kind] || CONSUMABLES[kind];
    slots.push(`<div><span class="slot">[${i + 1}] ${def.glyph} ${def.name}</span>
      <span class="dim">${def.desc}</span></div>`);
  }
  els.pack.innerHTML = `<h2>PACK ${p.pack.length}/${PACK_SIZE} — gear opens gates</h2>` + slots.join('');

  els.encounter.innerHTML = encounterPanel(state);

  els.legend.innerHTML = `<h2>LEGEND</h2>
    <div>I ice wall / axe &nbsp; % dark / torch<br>
    _ chasm / rope &nbsp; &amp; curse-fog / amulet<br>
    X avalanche rubble (dig with axe) &nbsp; E way down<br>
    w wolf &nbsp; s shade &nbsp; G golem &nbsp; ? clue &nbsp; H hermit</div>`;

  els.log.innerHTML = state.log.slice(-5)
    .map((l, i, a) => `<div class="${i < a.length - 2 ? 'old' : l.cls}">${l.text}</div>`)
    .join('');

  if (state.phase === 'won' || state.phase === 'dead') {
    const won = state.phase === 'won';
    els.overlay.hidden = false;
    els.overlay.innerHTML = `<div class="card">
      <h2>${won ? 'THE PASS LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU'}</h2>
      <p>${won
        ? `Quest complete: ${state.quest.title}. You crossed nine regions and came back through a changed pass.`
        : `Death ends the run. ${state.quest.title} goes unfinished — this time.`}</p>
      <p>Seed ${state.seed} · ${state.turn} turns · ${state.kills} kills ·
      HP ${Math.max(0, p.hp)}/${p.maxHp}</p>
      <p class="dim">Press R for a new run (new seed), or reload with ?seed= to retry this pass.</p>
    </div>`;
  } else {
    els.overlay.hidden = true;
  }
}

function encounterPanel(state) {
  const foe = nearestEnemy(state, 4);
  if (!foe || state.phase === 'won' || state.phase === 'dead') return '';
  const spec = BEASTS[foe.type];
  const arrow = foe.face[0] === 1 ? '→' : foe.face[0] === -1 ? '←'
    : foe.face[1] === 1 ? '↓' : '↑';
  const choices = [
    'move beside/behind it (facing ' + arrow + ') and strike: flank +2 damage',
    'strike head-on now: safer position, less damage',
  ];
  if (state.player.pack.includes('oil')) choices.push('press its slot: throw oil (5 fire, any range 4)');
  if (state.player.pack.includes('flare')) choices.push('press its slot: flare — blind it 3 turns and walk past');
  if (foe.type === 'shade' && !hasGear(state, 'torch'))
    choices.push('you cannot hurt a shade without a torch: retreat or go around');
  if (foe.type === 'shade' && hasGear(state, 'torch'))
    choices.push('your torch holds it at bay: it will not close while you carry light');
  if (foe.type === 'golem')
    choices.push('it moves every other turn, slower on snow (,): kite it, never trade blows');
  if (foe.type === 'wolf')
    choices.push('it is fast and fragile: one flanked strike nearly ends it');
  choices.push('retreat through a gate it cannot follow');
  return `<h2>ENCOUNTER — ${spec.name} ${spec.glyph}</h2>
    <div>HP ${foe.hp}/${foe.maxHp} · hits for ${spec.dmg} · ${dist(foe, state.player)} cells away${foe.blind ? ' · BLINDED' : ''}</div>
    ${choices.map(c => `<div class="choice">▸ ${c}</div>`).join('')}`;
}
