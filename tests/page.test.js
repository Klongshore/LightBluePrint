'use strict';
/*
 * Loads the real page scripts into a small stand-in for a browser (fake elements and a canvas that
 * draws nothing) and plays through them, so a typo in the page code fails the tests.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

function fakeContext() {
  const gradient = { addColorStop() {} };
  const target = { calls: 0 };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      return () => { t.calls++; };
    },
    set(t, prop, value) { t[prop] = value; return true; },
  });
}

class FakeElement {
  constructor(tag, id) {
    this.tagName = (tag || 'div').toUpperCase();
    this.id = id || '';
    this.hidden = false;
    this.disabled = false;
    this.textContent = '';
    this.className = '';
    this.title = '';
    this.dataset = {};
    this.style = {};
    this.children = [];
    this.handlers = {};
    this.parts = {};
    this.width = 0;
    this.height = 0;
    this.clientWidth = 40;
    this.offsetHeight = 50;
    const cls = new Set();
    this.classList = {
      add: (c) => cls.add(c),
      remove: (c) => cls.delete(c),
      toggle: (c, on) => { if (on === undefined ? !cls.has(c) : on) cls.add(c); else cls.delete(c); },
      contains: (c) => cls.has(c),
    };
    this._ctx = null;
  }
  set innerHTML(v) { this._html = v; this.children = []; this.parts = {}; }
  get innerHTML() { return this._html || ''; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); }
  fire(type, evt) { for (const fn of this.handlers[type] || []) fn(Object.assign({ preventDefault() {}, target: this }, evt)); }
  querySelector(sel) {
    if (sel.startsWith('button')) return this.children.find((c) => !c.disabled) || null;
    if (!this.parts[sel]) this.parts[sel] = new FakeElement(sel === 'canvas' ? 'canvas' : 'span');
    return this.parts[sel];
  }
  getContext() { if (!this._ctx) this._ctx = fakeContext(); return this._ctx; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 480, height: 480 }; }
  focus() {}
}

function loadPage(saved) {
  const elements = {};
  const frames = [];
  const storage = saved || {};
  const document = {
    getElementById: (id) => {
      if (!elements[id]) {
        elements[id] = new FakeElement(id === 'board' ? 'canvas' : 'div', id);
        elements[id].hidden = id.endsWith('Overlay'); // as in index.html
      }
      return elements[id];
    },
    createElement: (tag) => new FakeElement(tag),
    querySelector: () => new FakeElement('header'),
    addEventListener: (type, fn) => { (document.handlers[type] = document.handlers[type] || []).push(fn); },
    handlers: {},
    activeElement: null,
    body: new FakeElement('body'),
  };
  const win = {
    document,
    innerWidth: 1280,
    innerHeight: 820,
    devicePixelRatio: 1,
    localStorage: { getItem: (k) => storage[k] ?? null, setItem: (k, v) => { storage[k] = String(v); } },
    performance: { now: () => 0 },
    requestAnimationFrame: (fn) => frames.push(fn),
    addEventListener() {},
    confirm: () => true,
    setTimeout: () => 0,
    clearTimeout() {},
    console,
    Math, JSON, Object, Array, Set, Map, String, Number, Error, parseInt, parseFloat, isNaN, Proxy,
  };
  win.window = win;
  win.self = win;
  const context = vm.createContext(win);
  for (const f of ['js/engine.js', 'js/levels.js', 'js/audio.js', 'js/art.js', 'js/game.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f });
  }
  let now = 0;
  const tick = (seconds) => {
    // run animation frames until the requested time has passed
    const until = now + seconds * 1000;
    while (now < until) {
      now += 1000 / 60;
      const batch = frames.splice(0);
      for (const fn of batch) fn(now);
    }
  };
  const fireDoc = (type, evt) => (document.handlers[type] || []).forEach((fn) => fn(Object.assign({ preventDefault() {} }, evt)));
  // the canvas is 480 px on screen in the fake, so one square is 40 px; x 600 is off the board
  const sq = (c, r) => ({ clientX: c * 40 + 20, clientY: r * 40 + 20 });
  const drag = (startEl, from, to) => {
    startEl.fire('pointerdown', Object.assign({ button: 0, pointerId: 1, pointerType: 'mouse' }, from));
    fireDoc('pointermove', Object.assign({ pointerId: 1 }, { clientX: (from.clientX + to.clientX) / 2, clientY: (from.clientY + to.clientY) / 2 + 9 }));
    fireDoc('pointermove', Object.assign({ pointerId: 1 }, to));
    fireDoc('pointerup', Object.assign({ pointerId: 1 }, to));
  };
  const click = (startEl, at, button) => {
    startEl.fire('pointerdown', Object.assign({ button: button || 0, pointerId: 1, pointerType: 'mouse' }, at));
    fireDoc('pointerup', Object.assign({ pointerId: 1 }, at));
  };
  return {
    win, elements, tick, storage, sq, drag, click, document,
    el: (id) => document.getElementById(id),
    key: (k) => fireDoc('keydown', { key: k }),
  };
}

const TRAY = { clientX: 600, clientY: 100 };

function openPuzzle(p, i) {
  const g = p.win.TWGame;
  g.levels.slice(0, i).forEach((l) => { if (!g.progress.isSolved(l.name)) g.progress.recordSolve(l.name, 99); });
  g.startLevel(i);
  p.el('levelsOverlay').hidden = true;
  return g;
}

/** Presses Drop and waits for each marble until the result card shows. */
function dropAll(p, seconds) {
  const g = p.win.TWGame;
  let guard = 0;
  while (p.el('resultOverlay').hidden && guard++ < 20) {
    p.el('btnGo').fire('click');
    p.tick(seconds || 6);
  }
  return g;
}

describe('page', () => {
  it('page_loaded_shows_the_puzzle_picker_with_sixteen_puzzles', () => {
    const p = loadPage();
    p.tick(0.5);
    assert.equal(p.el('levelsOverlay').hidden, false);
    assert.equal(p.el('levelGrid').children.length, 16);
    assert.equal(p.el('levelGrid').children.filter((b) => !b.disabled).length, 3);
    assert.ok(p.el('board').getContext().calls > 100, 'title demo draws');
  });

  it('tray_has_no_eraser_and_part_dragged_onto_the_board_is_placed', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    const tray = p.el('tray').children;
    assert.deepEqual(tray.map((b) => b.dataset.part), ['slant']);
    p.drag(tray[0], TRAY, p.sq(3, 9));
    assert.equal(p.win.TWGame.state.board.describe(), '3,9,S0');
    assert.equal(p.el('dragGhost').hidden, true);
    assert.equal(p.document.body.classList.contains('dragging'), false);
  });

  it('placed_part_dragged_to_another_square_moves_there', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(5, 5));
    p.drag(p.el('board'), p.sq(5, 5), p.sq(3, 9));
    assert.equal(p.win.TWGame.state.board.describe(), '3,9,S0');
  });

  it('placed_part_dragged_off_the_board_goes_back_to_the_tray', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(5, 5));
    assert.equal(p.win.TWGame.state.board.leftOf('slant'), 2);
    p.drag(p.el('board'), p.sq(5, 5), TRAY);
    assert.equal(p.win.TWGame.state.board.describe(), '');
    assert.equal(p.win.TWGame.state.board.leftOf('slant'), 3);
  });

  it('placed_part_dropped_on_a_blocked_square_returns_where_it_was', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    const g = p.win.TWGame;
    p.drag(p.el('tray').children[0], TRAY, p.sq(5, 5));
    const hopper = g.state.board.cellsOf(p.win.TW.TILE.HOPPER)[0];
    p.drag(p.el('board'), p.sq(5, 5), p.sq(hopper[0], hopper[1]));
    assert.equal(g.state.board.describe(), '5,5,S0');
  });

  it('part_with_none_left_in_the_tray_does_not_drag', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    for (const c of [1, 3, 5]) p.drag(p.el('tray').children[0], TRAY, p.sq(c, 5));
    p.drag(p.el('tray').children[0], TRAY, p.sq(3, 9));
    assert.equal(p.win.TWGame.state.board.partsUsed(), 3);
    assert.equal(p.win.TWGame.state.board.partAt(3, 9), null);
  });

  it('placed_part_clicked_turns_and_right_clicked_comes_off', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(5, 5));
    p.click(p.el('board'), p.sq(5, 5));
    assert.equal(p.win.TWGame.state.board.describe(), '5,5,S1');
    p.click(p.el('board'), p.sq(5, 5), 2);
    assert.equal(p.win.TWGame.state.board.describe(), '');
  });

  it('tray_part_clicked_turns_the_next_one_dragged_out', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.click(p.el('tray').children[0], TRAY);
    p.drag(p.el('tray').children[0], TRAY, p.sq(1, 1));
    assert.equal(p.win.TWGame.state.board.describe(), '1,1,S1');
  });

  it('drop_pressed_once_drops_exactly_one_marble', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    const g = p.win.TWGame;
    assert.equal(g.state.attempt.total, 3);
    p.el('btnGo').fire('click');
    p.el('btnGo').fire('click'); // pressed again while it rolls: ignored
    assert.equal(g.state.mode, 'rolling');
    assert.equal(g.state.attempt.dropped, 1);
    p.tick(8);
    assert.equal(g.state.mode, 'build');
    assert.equal(g.state.attempt.left, 2);
    assert.equal(p.el('resultOverlay').hidden, true);
  });

  it('board_locked_while_a_marble_rolls', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.el('btnGo').fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(3, 9));
    assert.equal(p.win.TWGame.state.board.describe(), '');
  });

  it('marble_missed_then_part_added_between_drops_solves_the_puzzle', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    const g = p.win.TWGame;
    p.el('btnGo').fire('click');
    p.tick(8);
    assert.equal(g.state.attempt.scored, 0);
    p.drag(p.el('tray').children[0], TRAY, p.sq(3, 9));
    p.key(' ');
    p.tick(8);
    assert.equal(p.el('resultTitle').textContent, 'Solved!');
    assert.equal(g.state.attempt.dropped, 2);
  });

  it('first_puzzle_built_by_dragging_and_dropped_marble_by_marble_is_solved', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(3, 9));
    dropAll(p, 8);
    assert.equal(p.el('resultTitle').textContent, 'Solved!');
    assert.match(p.storage['tumblewright-web-v1'], /First Tumble/);
  });

  it('every_puzzle_stored_answer_dropped_marble_by_marble_in_the_page_is_solved', () => {
    const p = loadPage();
    p.tick(0.1);
    const g = p.win.TWGame;
    for (let i = 0; i < g.levels.length; i++) {
      openPuzzle(p, i);
      g.state.board.clear();
      g.state.board.apply(g.levels[i].solution);
      g.state.fast = true;
      dropAll(p, 8);
      assert.equal(p.el('resultTitle').textContent, 'Solved!', g.levels[i].name);
    }
  });

  it('empty_board_dropped_until_out_of_marbles_shows_try_again', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[1].fire('click');
    const g = p.win.TWGame;
    g.state.fast = true;
    dropAll(p, 8);
    assert.equal(p.el('resultTitle').textContent, 'Out of marbles');
    assert.equal(g.state.attempt.left, 0);
    p.el('resultButtons').children[0].fire('click');
    assert.equal(g.state.mode, 'build');
    assert.equal(g.state.attempt.dropped, 0);
    assert.equal(p.el('resultOverlay').hidden, true);
  });

  it('first_marble_in_the_basket_solves_the_puzzle_at_once', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(3, 9));
    p.el('btnGo').fire('click');
    p.tick(8);
    assert.equal(p.el('resultTitle').textContent, 'Solved!');
    assert.equal(p.win.TWGame.state.attempt.dropped, 1);
  });

  it('start_over_brings_the_marbles_back_and_clears_the_parts', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    const g = p.win.TWGame;
    p.el('btnGo').fire('click');
    p.tick(8);
    p.drag(p.el('tray').children[0], TRAY, p.sq(5, 5));
    assert.equal(g.state.attempt.dropped, 1);
    p.el('btnRestart').fire('click');
    assert.equal(g.state.attempt.dropped, 0);
    assert.equal(g.state.board.describe(), '');
  });

  it('try_again_after_running_out_starts_on_a_clear_board', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    const g = p.win.TWGame;
    p.drag(p.el('tray').children[0], TRAY, p.sq(5, 5));
    g.state.fast = true;
    dropAll(p, 8);
    assert.equal(p.el('resultTitle').textContent, 'Out of marbles');
    p.el('resultButtons').children[0].fire('click');
    assert.equal(g.state.board.describe(), '');
  });

  it('page_refreshed_after_placing_parts_opens_the_puzzle_with_a_clear_board', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(3, 9));
    p.el('btnGo').fire('click');
    p.tick(8); // solved, so progress is saved
    const again = loadPage(p.storage);
    again.tick(0.1);
    again.el('levelGrid').children[0].fire('click');
    assert.equal(again.win.TWGame.state.board.describe(), '');
    assert.equal(again.win.TWGame.progress.isSolved('First Tumble'), true);
  });

  it('old_saved_layout_from_an_earlier_version_is_not_put_back_on_the_board', () => {
    const p = loadPage({ 'tumblewright-web-v1': JSON.stringify({ best: {}, layouts: { 'First Tumble': '3,9,S0 5,5,S1' }, sound: true }) });
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    assert.equal(p.win.TWGame.state.board.describe(), '');
  });

  it('next_puzzle_opened_after_a_solve_starts_on_a_clear_board', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.drag(p.el('tray').children[0], TRAY, p.sq(3, 9));
    p.el('btnGo').fire('click');
    p.tick(8);
    p.el('resultButtons').children[0].fire('click');
    assert.equal(p.win.TWGame.state.index, 1);
    assert.equal(p.win.TWGame.state.board.describe(), '');
  });

  it('help_opened_lists_all_seven_parts', () => {
    const p = loadPage();
    p.el('btnHelp').fire('click');
    p.tick(0.1);
    assert.equal(p.el('helpOverlay').hidden, false);
    assert.equal(p.el('helpParts').children.length, 7);
  });
});
