/*
 * Tumblewright: the page. Screens, drag and drop, dropping marbles one at a time, and drawing the board.
 */
(function () {
  'use strict';
  const TW = window.TW;
  const Art = window.TWArt;
  const STORE_KEY = 'tumblewright-web-v1';
  const RESULT_DELAY = 0.7; // seconds between the last marble and the result card
  const DRAG_START = 6; // pixels the pointer must move before a press becomes a drag

  const $ = (id) => document.getElementById(id);
  const el = {
    canvas: $('board'), wrap: $('boardWrap'), toast: $('toast'), ghost: $('dragGhost'),
    levelTitle: $('levelTitle'), goalLine: $('goalLine'), counter: $('counter'), hint: $('hintText'),
    tray: $('tray'), go: $('btnGo'), fast: $('btnFast'), restart: $('btnRestart'), clear: $('btnClear'),
    levels: $('btnLevels'), help: $('btnHelp'), help2: $('btnHelp2'), sound: $('btnSound'), reset: $('btnReset'),
    levelsOverlay: $('levelsOverlay'), levelGrid: $('levelGrid'), levelsSummary: $('levelsSummary'),
    helpOverlay: $('helpOverlay'), helpParts: $('helpParts'), helpClose: $('btnHelpClose'),
    resultOverlay: $('resultOverlay'), resultTitle: $('resultTitle'), resultStars: $('resultStars'),
    resultText: $('resultText'), resultButtons: $('resultButtons'),
  };
  const ctx = el.canvas.getContext('2d');

  const levels = TW.parseLevels(window.TW_LEVELS);
  const sounds = new window.TWSounds();
  const progress = loadProgress();
  sounds.on = progress.sound;

  const state = {
    index: 0,
    board: null,
    attempt: null, // this go at the puzzle: how many marbles are left and how many are in the basket
    sim: null, // the marble rolling now, or the last one
    mode: 'build', // build, rolling, result
    facing: {}, // part -> facing for the next one taken from the tray
    fast: false,
    hover: null,
    drag: null, // a press on a tray part or a placed part, which becomes a drag once the pointer moves
    endTimer: -1,
    time: 0,
    particles: [],
    clearArmed: 0,
    demo: null,
    scale: 1,
  };

  // ------------------------------------------------------------------ saving

  function loadProgress() {
    try {
      return new TW.Progress(JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
    } catch (e) {
      return new TW.Progress();
    }
  }

  function saveProgress() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (e) { /* private mode: play on without saving */ }
  }

  // ------------------------------------------------------------------ screens

  function openLevels() {
    cancelDrag();
    closeResult();
    if (state.mode !== 'build') { state.sim = null; state.mode = 'build'; }
    el.levelGrid.innerHTML = '';
    levels.forEach((lv, i) => {
      const open = progress.isOpen(levels, i);
      const solved = progress.isSolved(lv.name);
      const b = document.createElement('button');
      b.className = 'level-tile' + (solved ? ' solved' : '') + (open ? '' : ' locked');
      b.disabled = !open;
      const st = solved ? TW.stars(progress.best[lv.name], lv.par) : 0;
      b.innerHTML = `<span class="num">Puzzle ${i + 1}</span><span class="name"></span>` +
        `<span class="tile-stars">${open ? '★'.repeat(st) + '<span style="opacity:.3">' + '★'.repeat(3 - st) + '</span>' : 'Locked'}</span>`;
      b.querySelector('.name').textContent = lv.name;
      b.title = open ? (solved ? `Solved with ${progress.best[lv.name]} parts (par ${lv.par})` : 'Not solved yet') : 'Solve earlier puzzles to open this one';
      b.addEventListener('click', () => { sounds.wake(); sounds.play('click'); el.levelsOverlay.hidden = true; startLevel(i); });
      el.levelGrid.appendChild(b);
    });
    el.levelsSummary.textContent = `${progress.solvedCount(levels)} of ${levels.length} puzzles solved`;
    el.levelsOverlay.hidden = false;
    if (!state.board) startDemo();
    const first = el.levelGrid.querySelector('button:not([disabled]):not(.solved)') || el.levelGrid.querySelector('button:not([disabled])');
    if (first) first.focus();
  }

  function openHelp() {
    el.helpParts.innerHTML = '';
    for (const p of TW.PARTS) {
      const d = document.createElement('div');
      d.className = 'help-part';
      const cv = document.createElement('canvas');
      const info = TW.PART_INFO[p];
      d.appendChild(cv);
      const t = document.createElement('div');
      t.innerHTML = '<b></b><br><span class="muted"></span>';
      t.querySelector('b').textContent = info.name;
      t.querySelector('span').textContent = info.text;
      d.appendChild(t);
      el.helpParts.appendChild(d);
      requestAnimationFrame(() => Art.drawIcon(cv, p, p === 'spring' ? 1 : 0, false));
    }
    el.helpOverlay.hidden = false;
    el.helpClose.focus();
  }

  function closeHelp() { el.helpOverlay.hidden = true; }

  function closeResult() { el.resultOverlay.hidden = true; }

  // ------------------------------------------------------------------ a puzzle

  function startLevel(i) {
    if (i < 0 || i >= levels.length || !progress.isOpen(levels, i)) return;
    const lv = levels[i];
    state.index = i;
    state.board = new TW.Board(lv);
    state.demo = null;
    const saved = progress.layouts[lv.name];
    if (saved) {
      try { state.board.apply(saved); } catch (e) { state.board.clear(); }
    }
    state.facing = {};
    el.levelTitle.textContent = `Puzzle ${i + 1}: ${lv.name}`;
    el.hint.textContent = lv.hint;
    buildTray();
    newAttempt();
  }

  /** Every marble goes back in the hoppers. The contraption stays as it is. */
  function newAttempt() {
    cancelDrag();
    state.attempt = new TW.Attempt(levels[state.index], state.board.cellsOf(TW.TILE.HOPPER).length);
    state.sim = null;
    state.mode = 'build';
    state.fast = false;
    state.endTimer = -1;
    state.particles = [];
    closeResult();
    updatePanel();
  }

  function buildTray() {
    el.tray.innerHTML = '';
    state.board.trayParts().forEach((p) => {
      const b = document.createElement('button');
      b.className = 'slot';
      b.dataset.part = p;
      b.innerHTML = '<canvas></canvas><span class="slot-name"><span class="slot-title"></span><span class="slot-facing"></span></span><span class="slot-left"></span>';
      b.querySelector('.slot-title').textContent = TW.PART_INFO[p].name;
      b.title = `${TW.PART_INFO[p].text} Drag it onto the board.${TW.PART_INFO[p].turns > 1 ? ' Click it to turn it.' : ''}`;
      b.addEventListener('pointerdown', (e) => trayPointerDown(e, p));
      b.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); turnTray(p, 1); }
      });
      el.tray.appendChild(b);
    });
    requestAnimationFrame(refreshTray);
  }

  function refreshTray() {
    if (!state.board) return;
    for (const b of el.tray.children) {
      const p = b.dataset.part;
      const left = state.board.leftOf(p);
      b.classList.toggle('empty', left === 0);
      b.querySelector('.slot-left').textContent = `×${left}`;
      b.querySelector('.slot-facing').textContent = TW.PART_INFO[p].turns > 1 ? TW.PART_INFO[p].facings[facingOf(p)] : '';
      b.disabled = state.mode !== 'build';
      Art.drawIcon(b.querySelector('canvas'), p, facingOf(p), false);
    }
  }

  function facingOf(p) { return state.facing[p] || 0; }

  function turnTray(p, step) {
    const n = TW.PART_INFO[p].turns;
    if (n < 2) { sounds.play('deny'); toast(`A ${TW.PART_INFO[p].name.toLowerCase()} works the same any way round.`); return; }
    state.facing[p] = (((facingOf(p) + step) % n) + n) % n;
    sounds.play('turn');
    refreshTray();
  }

  function updatePanel() {
    const lv = levels[state.index];
    const board = state.board;
    const at = state.attempt;
    if (!board || !at) return;
    el.goalLine.textContent = lv.need >= at.total
      ? `Get all ${at.total} marbles into the basket.`
      : `Get ${lv.need} of the ${at.total} marbles into the basket.`;
    const best = progress.isSolved(lv.name) ? `, best ${progress.best[lv.name]}` : '';
    el.counter.textContent = `Marbles left: ${at.left}  ·  in the basket: ${at.scored} of ${lv.need}  ·  parts: ${board.partsUsed()} (par ${lv.par}${best})`;
    el.go.textContent = state.mode === 'rolling' ? 'Rolling…' : at.left === 1 ? 'Drop the last marble' : 'Drop a marble';
    el.go.classList.toggle('running', state.mode === 'rolling');
    el.go.disabled = state.mode !== 'build' || at.over;
    el.fast.classList.toggle('on', state.fast);
    el.restart.disabled = state.mode === 'rolling' || at.dropped === 0;
    el.clear.disabled = state.mode !== 'build' || board.partsUsed() === 0;
    el.clear.textContent = state.clearArmed > 0 ? 'Sure? Clear all' : 'Clear';
    refreshTray();
  }

  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.toast.classList.remove('show'), 1900);
  }

  function saveLayout() {
    if (!state.board) return;
    progress.layouts[levels[state.index].name] = state.board.describe();
    state.clearArmed = 0;
    saveProgress();
  }

  function clearBoard() {
    if (!state.board || state.mode !== 'build' || state.board.partsUsed() === 0) return;
    if (state.clearArmed <= 0) {
      state.clearArmed = 2.5;
      sounds.play('click');
      updatePanel();
      return;
    }
    state.board.clear();
    sounds.play('remove');
    saveLayout();
    updatePanel();
  }

  function sayFixed() { sounds.play('deny'); toast("Steel parts come with the puzzle and can't be moved."); }

  // ------------------------------------------------------------------ drag and drop

  function canEdit() {
    return !!state.board && state.mode === 'build' && el.levelsOverlay.hidden && el.helpOverlay.hidden && el.resultOverlay.hidden;
  }

  function trayPointerDown(e, part) {
    sounds.wake();
    if (e.button !== 0 || !canEdit()) return;
    e.preventDefault();
    beginPress(e, { part, turn: facingOf(part), from: null });
  }

  function beginPress(e, d) {
    state.drag = Object.assign(d, { startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId });
  }

  /** The board square under a point on the screen, or null when the point is off the board. */
  function cellAtPoint(x, y) {
    const rect = el.canvas.getBoundingClientRect();
    if (x < rect.left || y < rect.top || x >= rect.left + rect.width || y >= rect.top + rect.height) return null;
    const c = Math.floor(((x - rect.left) / rect.width) * TW.COLS);
    const r = Math.floor(((y - rect.top) / rect.height) * TW.ROWS);
    return TW.Board.inBounds(c, r) ? [c, r] : null;
  }

  function pointerMove(e) {
    const d = state.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.moved && Math.hypot(d.x - d.startX, d.y - d.startY) > DRAG_START) {
      if (!d.from && state.board.leftOf(d.part) <= 0) {
        sounds.play('deny');
        toast(`No ${TW.PART_INFO[d.part].name.toLowerCase()}s left. Drag one off the board to use it somewhere else.`);
        state.drag = null;
        return;
      }
      d.moved = true;
      if (d.from) state.board.remove(d.from[0], d.from[1]); // pick it up off its square
      document.body.classList.add('dragging');
      showGhost();
      sounds.play('click');
      updatePanel();
    }
    if (d.moved) {
      positionGhost();
      state.hover = cellAtPoint(d.x, d.y);
    }
  }

  function pointerUp(e) {
    const d = state.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    state.drag = null;
    hideGhost();
    if (!d.moved) { // a click with no drag turns the part
      if (d.from) turnPlaced(d.from[0], d.from[1], 1);
      else turnTray(d.part, 1);
      return;
    }
    const b = state.board;
    const cell = cellAtPoint(e.clientX, e.clientY);
    if (!cell) {
      sounds.play('remove'); // dropped off the board: back in the tray
    } else if (b.canBuildAt(cell[0], cell[1])) {
      b.place(cell[0], cell[1], d.part, d.turn);
      sounds.play('place');
    } else {
      if (d.from) b.place(d.from[0], d.from[1], d.part, d.turn); // can't go there: back where it was
      sounds.play('deny');
      toast(b.tileAt(cell[0], cell[1]) === TW.TILE.NOBUILD ? 'Nothing can be built on hatched squares.' : 'That square is taken.');
    }
    if (!d.from) state.facing[d.part] = d.turn;
    saveLayout();
    updatePanel();
  }

  function cancelDrag() {
    const d = state.drag;
    state.drag = null;
    hideGhost();
    if (d && d.moved && d.from) state.board.place(d.from[0], d.from[1], d.part, d.turn);
  }

  function turnDrag(step) {
    const d = state.drag;
    const n = TW.PART_INFO[d.part].turns;
    if (n < 2) return;
    d.turn = (((d.turn + step) % n) + n) % n;
    sounds.play('turn');
    showGhost();
  }

  function turnPlaced(c, r, step) {
    const p = state.board.partAt(c, r);
    if (!p) return;
    if (p.fixed) { sayFixed(); return; }
    if (state.board.rotate(c, r, step)) {
      sounds.play('turn');
      saveLayout();
      updatePanel();
    } else {
      sounds.play('deny');
      toast(`A ${TW.PART_INFO[p.part].name.toLowerCase()} works the same any way round. Drag it off the board to put it back.`);
    }
  }

  function takeBack(c, r) {
    const p = state.board.partAt(c, r);
    if (!p) return;
    if (p.fixed) { sayFixed(); return; }
    state.board.remove(c, r);
    sounds.play('remove');
    saveLayout();
    updatePanel();
  }

  function cellSize() { return el.canvas.getBoundingClientRect().width / TW.COLS; }

  function showGhost() {
    const d = state.drag;
    const size = cellSize();
    el.ghost.style.width = `${size}px`;
    el.ghost.style.height = `${size}px`;
    Art.drawIcon(el.ghost, d.part, d.turn, false, size);
    el.ghost.hidden = false;
    positionGhost();
  }

  function positionGhost() {
    const d = state.drag;
    const size = cellSize();
    el.ghost.style.transform = `translate(${d.x - size / 2}px, ${d.y - size / 2}px)`;
  }

  function hideGhost() {
    el.ghost.hidden = true;
    document.body.classList.remove('dragging');
  }

  // ------------------------------------------------------------------ dropping marbles

  function dropMarble() {
    if (!state.board || state.mode !== 'build' || !state.attempt || state.attempt.over) return;
    cancelDrag();
    saveLayout();
    state.sim = state.attempt.drop(state.board);
    state.mode = 'rolling';
    state.endTimer = -1;
    updatePanel();
  }

  function advance(dt) {
    state.time += dt;
    if (state.clearArmed > 0) {
      state.clearArmed -= dt;
      if (state.clearArmed <= 0) updatePanel();
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    if (state.demo) advanceDemo(dt);

    const sim = state.sim;
    if (state.mode === 'rolling' && sim) {
      let steps = Math.round((dt * (state.fast ? 4 : 1)) / TW.DT);
      while (steps-- > 0 && !sim.finished) sim.step();
      handleEvents(sim, true);
      if (sim.finished) {
        state.attempt.record(sim);
        state.mode = 'build';
        if (state.attempt.over) state.endTimer = 0;
        updatePanel();
      }
    }
    if (state.endTimer >= 0 && state.mode === 'build') {
      state.endTimer += dt;
      if (state.endTimer > RESULT_DELAY) { state.endTimer = -1; finishAttempt(); }
    }
  }

  function handleEvents(sim, loud) {
    for (const e of sim.events) {
      if (loud) {
        switch (e.kind) {
          case 'release': sounds.play('release'); break;
          case 'tap': if (e.strength > 140) sounds.play('tap'); break;
          case 'boing': sounds.play('boing'); break;
          case 'scored': sounds.play('scored'); break;
          case 'ground': sounds.play('ground'); break;
          case 'fellout': case 'stuck': sounds.play('lost'); break;
          default: break;
        }
      }
      if (e.kind === 'scored') burst(e.x, e.y - 4, 10, ['#8fdc95', '#f3c64e', '#ffffff'], 60);
      if (e.kind === 'ground') burst(e.x, e.y, 12, ['#b8bec6', '#e2b13c', '#6b6f76'], 90);
    }
    sim.events.length = 0;
  }

  function burst(x, y, n, colors, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.5, life: 0.5 + Math.random() * 0.5, color: colors[i % colors.length], size: 0.8 + Math.random() * 0.9 });
    }
  }

  function finishAttempt() {
    const at = state.attempt;
    const lv = levels[state.index];
    state.mode = 'result';
    el.resultButtons.innerHTML = '';
    const add = (label, fn, cls) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener('click', () => { sounds.play('click'); fn(); });
      el.resultButtons.appendChild(b);
      return b;
    };
    if (at.won) {
      const used = at.mostParts;
      const wasSolved = progress.isSolved(lv.name);
      const newBest = progress.recordSolve(lv.name, used);
      saveProgress();
      sounds.play('win');
      burst(TW.WIDTH / 2, TW.HEIGHT / 2, 50, ['#e4572e', '#2e86de', '#f2c14e', '#38a169', '#9b59b6'], 160);
      const st = TW.stars(used, lv.par);
      el.resultTitle.textContent = 'Solved!';
      el.resultStars.innerHTML = '★'.repeat(st) + '<span class="off">' + '★'.repeat(3 - st) + '</span>';
      let text = `${at.scored} marble${at.scored === 1 ? '' : 's'} in the basket, using ${used} part${used === 1 ? '' : 's'} (par ${lv.par}).`;
      if (wasSolved && newBest) text += ' That beats your best.';
      if (used > lv.par) text += ` It can be done with ${lv.par}.`;
      el.resultText.textContent = text;
      const hasNext = state.index + 1 < levels.length;
      const nextBtn = add(hasNext ? 'Next puzzle' : 'All puzzles', () => {
        if (hasNext && progress.isOpen(levels, state.index + 1)) startLevel(state.index + 1); else openLevels();
      }, 'primary');
      add('Keep tinkering', newAttempt);
      add('Puzzles', openLevels);
      el.resultOverlay.hidden = false;
      nextBtn.focus();
    } else {
      sounds.play('fail');
      el.resultTitle.textContent = at.left > 0 ? 'Not enough marbles left' : 'Out of marbles';
      el.resultStars.innerHTML = '';
      el.resultText.textContent = `${at.scored} of the ${lv.need} needed made it into the basket` +
        (at.left > 0 ? `, and the ${at.left} left can't make up the rest.` : '.') + ' Change the contraption and try again.';
      const again = add('Try again', newAttempt, 'primary');
      add('Puzzles', openLevels);
      el.resultOverlay.hidden = false;
      again.focus();
    }
    updatePanel();
  }

  // ------------------------------------------------------------------ title demo

  function startDemo() {
    const lv = levels[Math.floor(Math.random() * Math.min(levels.length, 8))];
    const b = new TW.Board(lv);
    b.apply(lv.solution);
    state.demo = { board: b, attempt: new TW.Attempt(lv, b.cellsOf(TW.TILE.HOPPER).length), sim: null, wait: 0 };
  }

  function advanceDemo(dt) {
    const d = state.demo;
    if (!d.sim || d.sim.finished) {
      d.wait += dt;
      if (d.wait < 0.5) return;
      d.wait = 0;
      if (d.sim) d.attempt.record(d.sim);
      if (d.attempt.over) { startDemo(); return; }
      d.sim = d.attempt.drop(d.board);
    }
    let n = Math.round(dt / TW.DT);
    while (n-- > 0 && !d.sim.finished) d.sim.step();
    handleEvents(d.sim, false);
  }

  // ------------------------------------------------------------------ drawing

  function render() {
    const k = state.scale;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    Art.drawBackdrop(ctx);
    const view = state.demo || state;
    const board = view.board;
    const sim = view.sim;
    const attempt = view.attempt;
    if (!board) return;
    const t = state.time;
    const rolling = !!state.demo || state.mode === 'rolling';
    for (let r = 0; r < TW.ROWS; r++) {
      for (let c = 0; c < TW.COLS; c++) {
        const tile = board.tileAt(c, r);
        if (tile !== TW.TILE.EMPTY && tile !== TW.TILE.GOAL) Art.drawTile(ctx, tile, c, r, t);
      }
    }
    for (let r = 0; r < TW.ROWS; r++) {
      for (let c = 0; c < TW.COLS; c++) {
        const p = board.partAt(c, r);
        if (p) Art.drawPart(ctx, p.part, p.turn, p.fixed, c, r, t, rolling);
      }
    }
    if (!state.demo) {
      // the hopper the next marble comes from
      if (state.mode === 'build' && attempt && !attempt.over) {
        const hoppers = board.cellsOf(TW.TILE.HOPPER);
        const [hc, hr] = hoppers[attempt.nextDrop().hopper];
        Art.drawNextHopper(ctx, hc, hr, t);
      }
      const d = state.drag;
      if (d && d.moved && state.hover) { // where a dragged part would land
        const [c, r] = state.hover;
        const ok = board.canBuildAt(c, r);
        if (ok) {
          ctx.globalAlpha = 0.45;
          Art.drawPart(ctx, d.part, d.turn, false, c, r, t, false);
          ctx.globalAlpha = 1;
        }
        outline(c, r, ok ? 'rgba(120, 220, 130, 0.95)' : 'rgba(200, 60, 40, 0.85)');
      } else if (!d && state.mode === 'build' && state.hover) {
        const p = board.partAt(state.hover[0], state.hover[1]);
        if (p && !p.fixed) outline(state.hover[0], state.hover[1], 'rgba(255, 245, 210, 0.85)');
      }
    }
    if (sim) for (const m of sim.marbles) Art.drawMarble(ctx, m, sim.time);
    // the basket goes over the marbles so they drop into it
    const goals = board.cellsOf(TW.TILE.GOAL);
    for (const [c, r] of goals) Art.drawTile(ctx, TW.TILE.GOAL, c, r, t);
    if (attempt && goals.length) Art.drawCaught(ctx, goals[0][0], goals[0][1], attempt.scored);
    for (const p of state.particles) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function outline(c, r, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 1.5]);
    ctx.strokeRect(c * TW.CELL + 0.6, r * TW.CELL + 0.6, TW.CELL - 1.2, TW.CELL - 1.2);
    ctx.setLineDash([]);
  }

  function resize() {
    const wide = window.innerWidth > 860;
    const header = document.querySelector('.topbar').offsetHeight;
    let side = wide
      ? Math.min(window.innerHeight - header - 60, window.innerWidth - 300 - 90)
      : Math.min(window.innerWidth - 44, Math.max(300, window.innerHeight * 0.62));
    side = Math.max(240, Math.min(780, Math.floor(side)));
    const dpr = window.devicePixelRatio || 1;
    el.canvas.style.width = `${side}px`;
    el.canvas.style.height = `${side}px`;
    el.canvas.width = Math.round(side * dpr);
    el.canvas.height = Math.round(side * dpr);
    state.scale = el.canvas.width / TW.WIDTH;
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    advance(dt);
    render();
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ input

  el.canvas.addEventListener('pointermove', (e) => { if (!state.drag) state.hover = cellAtPoint(e.clientX, e.clientY); });
  el.canvas.addEventListener('pointerleave', () => { if (!state.drag) state.hover = null; });
  el.canvas.addEventListener('pointerdown', (e) => {
    sounds.wake();
    const cell = cellAtPoint(e.clientX, e.clientY);
    state.hover = e.pointerType === 'mouse' ? cell : null;
    if (!cell || state.mode === 'result') return;
    if (state.mode === 'rolling') { toast('Wait for the marble to stop, then move parts.'); return; }
    if (!canEdit()) return;
    const p = state.board.partAt(cell[0], cell[1]);
    if (!p) return;
    if (p.fixed) { sayFixed(); return; }
    e.preventDefault();
    if (e.button === 2) { takeBack(cell[0], cell[1]); return; } // right-click is a quick way to put a part back
    if (e.button !== 0) return;
    beginPress(e, { part: p.part, turn: p.turn, from: cell });
  });
  el.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  el.canvas.addEventListener('wheel', (e) => {
    if (state.mode !== 'build') return;
    e.preventDefault();
    const step = e.deltaY > 0 ? 1 : -1;
    if (state.drag && state.drag.moved) turnDrag(step);
    else if (state.hover) turnPlaced(state.hover[0], state.hover[1], step);
  }, { passive: false });
  document.addEventListener('pointermove', pointerMove);
  document.addEventListener('pointerup', pointerUp);
  document.addEventListener('pointercancel', () => { cancelDrag(); updatePanel(); });

  el.go.addEventListener('click', () => { sounds.wake(); dropMarble(); });
  el.fast.addEventListener('click', () => { state.fast = !state.fast; sounds.play('click'); updatePanel(); });
  el.restart.addEventListener('click', () => { sounds.wake(); sounds.play('click'); newAttempt(); });
  el.clear.addEventListener('click', () => { sounds.wake(); clearBoard(); });
  el.levels.addEventListener('click', () => { sounds.wake(); openLevels(); });
  el.help.addEventListener('click', () => { sounds.wake(); openHelp(); });
  el.help2.addEventListener('click', () => { sounds.wake(); openHelp(); });
  el.helpClose.addEventListener('click', closeHelp);
  el.sound.addEventListener('click', () => {
    sounds.wake();
    sounds.on = !sounds.on;
    progress.sound = sounds.on;
    saveProgress();
    el.sound.textContent = `Sound: ${sounds.on ? 'on' : 'off'}`;
    sounds.play('click');
  });
  el.reset.addEventListener('click', () => {
    if (!window.confirm('Forget every solved puzzle and saved layout?')) return;
    progress.best = {};
    progress.layouts = {};
    saveProgress();
    openLevels();
  });
  for (const o of [el.helpOverlay, el.levelsOverlay]) {
    o.addEventListener('click', (e) => {
      if (e.target !== o) return;
      if (o === el.helpOverlay) closeHelp();
      else if (state.board) o.hidden = true;
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    sounds.wake();
    const k = e.key;
    if (!el.helpOverlay.hidden) { if (k === 'Escape') { closeHelp(); e.preventDefault(); } return; }
    if (!el.levelsOverlay.hidden) {
      if (k === 'Escape' && state.board) { el.levelsOverlay.hidden = true; e.preventDefault(); }
      return;
    }
    if (!el.resultOverlay.hidden) {
      if (k === 'Escape') { newAttempt(); e.preventDefault(); }
      return;
    }
    if (!state.board) return;
    if (k === ' ' || k === 'Enter') {
      const focused = document.activeElement;
      if (focused && focused.tagName === 'BUTTON') {
        if (k === 'Enter') return; // Enter presses the focused button
        focused.blur(); // so Space doesn't also press it
      }
      e.preventDefault();
      dropMarble();
    } else if (k === 'Escape') {
      e.preventDefault();
      if (state.drag) { cancelDrag(); updatePanel(); } else openLevels();
    } else if (k === 'f' || k === 'F') {
      state.fast = !state.fast;
      updatePanel();
    } else if (k === 's' || k === 'S') {
      if (state.mode === 'build' && state.attempt.dropped > 0) { sounds.play('click'); newAttempt(); }
    } else if (k === 'r' || k === 'R') {
      if (state.drag && state.drag.moved) turnDrag(1);
      else if (state.mode === 'build' && state.hover) turnPlaced(state.hover[0], state.hover[1], 1);
    } else if (k === 'Delete' || k === 'Backspace') {
      if (canEdit() && state.hover && state.board.partAt(state.hover[0], state.hover[1])) { e.preventDefault(); takeBack(state.hover[0], state.hover[1]); }
    } else if (k === 'c' || k === 'C') {
      clearBoard();
    } else if (k === 'h' || k === 'H' || k === '?') {
      openHelp();
    }
  });

  window.addEventListener('resize', resize);

  // ------------------------------------------------------------------ start

  el.sound.textContent = `Sound: ${sounds.on ? 'on' : 'off'}`;
  resize();
  openLevels();
  requestAnimationFrame(frame);

  // for the tests
  window.TWGame = { state, levels, progress, startLevel, dropMarble, newAttempt, openLevels };
})();
