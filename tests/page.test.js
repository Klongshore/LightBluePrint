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

function loadPage() {
  const elements = {};
  const frames = [];
  const storage = {};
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
  return { win, elements, tick, storage, el: (id) => document.getElementById(id), key: (k) => (document.handlers.keydown || []).forEach((fn) => fn({ key: k, preventDefault() {} })) };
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

  it('first_puzzle_built_by_clicking_and_dropped_is_solved', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    assert.equal(p.el('levelsOverlay').hidden, true);
    // tray: slant then eraser
    const tray = p.el('tray').children;
    assert.equal(tray.length, 2);
    assert.equal(p.win.TWGame.state.selected, 'slant');
    // the canvas is 480 px on screen in the fake, so one square is 40 px
    p.el('board').fire('pointerdown', { clientX: 3 * 40 + 20, clientY: 9 * 40 + 20, button: 0, pointerType: 'mouse' });
    assert.equal(p.win.TWGame.state.board.describe(), '3,9,S0');
    p.el('btnGo').fire('click');
    p.tick(12);
    assert.equal(p.el('resultOverlay').hidden, false);
    assert.equal(p.el('resultTitle').textContent, 'Solved!');
    assert.match(p.storage['tumblewright-web-v1'], /First Tumble/);
  });

  it('placed_part_clicked_turns_and_right_clicked_comes_off', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    const board = p.el('board');
    const at = (c, r, button) => board.fire('pointerdown', { clientX: c * 40 + 20, clientY: r * 40 + 20, button, pointerType: 'mouse' });
    at(5, 5, 0);
    at(5, 5, 0);
    assert.equal(p.win.TWGame.state.board.describe(), '5,5,S1');
    at(5, 5, 2);
    assert.equal(p.win.TWGame.state.board.describe(), '');
  });

  it('selected_tray_part_clicked_again_turns_the_next_placement', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[0].fire('click');
    p.el('tray').children[0].fire('click');
    p.el('board').fire('pointerdown', { clientX: 60, clientY: 60, button: 0, pointerType: 'mouse' });
    assert.equal(p.win.TWGame.state.board.describe(), '1,1,S1');
  });

  it('every_puzzle_stored_answer_run_in_the_page_is_solved', () => {
    const p = loadPage();
    const g = p.win.TWGame;
    p.tick(0.1);
    for (let i = 0; i < g.levels.length; i++) {
      g.levels.slice(0, i).forEach((l) => { if (!g.progress.isSolved(l.name)) g.progress.recordSolve(l.name, 99); });
      g.startLevel(i);
      g.state.board.clear();
      g.state.board.apply(g.levels[i].solution);
      g.go();
      g.state.fast = true;
      p.tick(25);
      assert.equal(p.el('resultTitle').textContent, 'Solved!', g.levels[i].name);
    }
  });

  it('empty_board_dropped_shows_not_quite_and_goes_back_to_building', () => {
    const p = loadPage();
    p.tick(0.1);
    p.el('levelGrid').children[1].fire('click');
    p.key(' ');
    p.tick(15);
    assert.equal(p.el('resultTitle').textContent, 'Not quite');
    p.el('resultButtons').children[0].fire('click');
    assert.equal(p.win.TWGame.state.mode, 'build');
    assert.equal(p.el('resultOverlay').hidden, true);
  });

  it('help_opened_lists_all_seven_parts', () => {
    const p = loadPage();
    p.el('btnHelp').fire('click');
    p.tick(0.1);
    assert.equal(p.el('helpOverlay').hidden, false);
    assert.equal(p.el('helpParts').children.length, 7);
  });
});
