// input.js — keyboard turns. Arrows/WASD move (bump to fight, read, talk),
// '.' waits, 1-6 uses a pack slot, Shift+1-6 drops it, R starts a new run.

import { tryMove, useItem, dropItem, wait } from './game.js';

const DIRS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
};

export function bindInput(getState, redraw, newRun) {
  window.addEventListener('keydown', (ev) => {
    const state = getState();
    const key = ev.key;
    if (key === 'r' || key === 'R') { newRun(); return; }
    if (DIRS[key]) {
      ev.preventDefault();
      tryMove(state, ...DIRS[key]);
    } else if (key === '.' || key === ' ') {
      ev.preventDefault();
      wait(state);
    } else if (/^[1-6]$/.test(key)) {
      useItem(state, Number(key) - 1);
    } else if (/^[!@#$%^]$/.test(key)) {
      dropItem(state, '!@#$%^'.indexOf(key));
    } else {
      return;
    }
    redraw();
  });
}
