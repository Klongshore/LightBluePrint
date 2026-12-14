/*
 * Tumblewright: the page. Screens, input, the run loop and drawing the board.
 */
(function () {
  'use strict';
  const TW = window.TW;
  const Art = window.TWArt;
  const STORE_KEY = 'tumblewright-web-v1';
  const RESULT_DELAY = 0.8;
  const RUN_LIMIT = 90; // seconds of game time before a run is called off

  const $ = (id) => document.getElementById(id);
  const el = {
    canvas: $('board'), wrap: $('boardWrap'), toast: $('toast'),
    levelTitle: $('levelTitle'), goalLine: $('goalLine'), counter: $('counter'), hint: $('hintText'),
    tray: $('tray'), facing: $('facingName'), turn: $('btnTurn'),
    go: $('btnGo'), fast: $('btnFast'), clear: $('btnClear'),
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
    sim: null,
    mode: 'build', // build, run, result
    selected: null, // a part name or 'eraser'
    facing: {}, // part -> facing used for the next placement
    fast: false,
    hover: null,
    accum: 0,
    endTimer: 0,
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
    if (state.mode === 'run') stopRun(true);
    closeResult();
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
    const done = progress.solvedCount(levels);
    el.levelsSummary.textContent = `${done} of ${levels.length} puzzles solved`;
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
    state.sim = null;
    state.mode = 'build';
    state.fast = false;
    state.particles = [];
    state.facing = {};
    const tray = state.board.trayParts();
    state.selected = tray.find((p) => state.board.leftOf(p) > 0) || tray[0] || 'eraser';
    closeResult();
    el.levelTitle.textContent = `Puzzle ${i + 1}: ${lv.name}`;
    el.hint.textContent = lv.hint;
    buildTray();
    updatePanel();
  }

  function buildTray() {
    el.tray.innerHTML = '';
    const items = state.board.trayParts().concat(['eraser']);
    items.forEach((p, k) => {
      const b = document.createElement('button');
      b.className = 'slot' + (p === 'eraser' ? ' eraser' : '');
      b.dataset.part = p;
      b.innerHTML = '<canvas></canvas><span class="slot-name"></span><span class="slot-left"></span>';
      b.querySelector('.slot-name').textContent = p === 'eraser' ? 'Eraser' : TW.PART_INFO[p].name;
      b.title = (p === 'eraser' ? 'Take parts off the board' : TW.PART_INFO[p].text) + ` (${p === 'eraser' ? 'E' : k + 1})`;
      b.addEventListener('click', () => { sounds.wake(); selectPart(p); });
      el.tray.appendChild(b);
    });
    requestAnimationFrame(refreshTray);
  }

  function refreshTray() {
    if (!state.board) return;
    for (const b of el.tray.children) {
      const p = b.dataset.part;
      const left = p === 'eraser' ? '' : state.board.leftOf(p);
      b.classList.toggle('selected', p === state.selected);
      b.classList.toggle('empty', left === 0);
      b.querySelector('.slot-left').textContent = p === 'eraser' ? '' : `×${left}`;
      b.disabled = state.mode !== 'build';
      Art.drawIcon(b.querySelector('canvas'), p, p === 'eraser' ? 0 : facingOf(p), false);
    }
    const p = state.selected;
    const facings = p && p !== 'eraser' ? TW.PART_INFO[p].facings : [''];
    el.facing.textContent = p === 'eraser' ? 'click a part to take it off' : (facings[facingOf(p)] || 'any way');
    el.turn.disabled = state.mode !== 'build' || !p || p === 'eraser' || TW.PART_INFO[p].turns < 2;
  }

  function facingOf(p) { return state.facing[p] || 0; }

  function selectPart(p) {
    if (state.mode !== 'build') return;
    if (state.selected === p && p !== 'eraser') turnSelected(1);
    else { state.selected = p; sounds.play('click'); }
    refreshTray();
  }

  function turnSelected(step) {
    const p = state.selected;
    if (!p || p === 'eraser') return;
    const n = TW.PART_INFO[p].turns;
    if (n < 2) return;
    state.facing[p] = (((facingOf(p) + step) % n) + n) % n;
    sounds.play('turn');
    refreshTray();
  }

  function updatePanel() {
    const lv = levels[state.index];
    const board = state.board;
    if (!board) return;
    const hoppers = board.cellsOf(TW.TILE.HOPPER).length;
    const total = hoppers * lv.perHopper;
    el.goalLine.textContent = lv.need >= total
      ? `Get all ${total} marbles into the basket.`
      : `Get ${lv.need} of the ${total} marbles into the basket.`;
    const used = board.partsUsed();
    const best = progress.isSolved(lv.name) ? `  ·  best ${progress.best[lv.name]}` : '';
    if (state.sim) {
      el.counter.textContent = `In the basket: ${state.sim.scored} of ${lv.need}   ·   lost: ${state.sim.lost}`;
    } else {
      el.counter.textContent = `Parts used: ${used}  ·  par ${lv.par}${best}`;
    }
    const running = state.mode !== 'build';
    el.go.textContent = running ? 'Stop and tinker' : 'Drop marbles';
    el.go.classList.toggle('running', running);
    el.fast.classList.toggle('on', state.fast);
    el.fast.disabled = !running;
    el.clear.disabled = running || used === 0;
    el.clear.textContent = state.clearArmed > 0 ? 'Sure? Clear all' : 'Clear';
    refreshTray();
  }

  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.toast.classList.remove('show'), 1800);
  }

  // ------------------------------------------------------------------ building

  function clickCell(c, r, right) {
    const b = state.board;
    if (!b || state.mode !== 'build') return;
    const placed = b.partAt(c, r);
    if (right || state.selected === 'eraser') {
      if (placed && !placed.fixed) { b.remove(c, r); sounds.play('remove'); saveLayout(); }
      else if (placed) { sounds.play('deny'); toast("Steel parts come with the puzzle and can't be moved."); }
      updatePanel();
      return;
    }
    if (placed) {
      if (placed.fixed) { sounds.play('deny'); toast("Steel parts come with the puzzle and can't be moved."); return; }
      if (b.rotate(c, r, 1)) { sounds.play('turn'); state.facing[placed.part] = placed.turn; saveLayout(); }
      else { sounds.play('deny'); toast(`A ${TW.PART_INFO[placed.part].name.toLowerCase()} works the same any way round. Right-click to take it off.`); }
      updatePanel();
      return;
    }
    const p = state.selected;
    if (!p) return;
    const tile = b.tileAt(c, r);
    if (tile !== TW.TILE.EMPTY) {
      sounds.play('deny');
      toast(tile === TW.TILE.NOBUILD ? "Nothing can be built on hatched squares." : "That square is taken.");
      return;
    }
    if (b.leftOf(p) <= 0) {
      sounds.play('deny');
      toast(`No ${TW.PART_INFO[p].name.toLowerCase()}s left. Take one off the board to move it.`);
      return;
    }
    b.place(c, r, p, facingOf(p));
    sounds.play('place');
    saveLayout();
    if (b.leftOf(p) === 0) {
      const next = b.trayParts().find((q) => b.leftOf(q) > 0);
      if (next) state.selected = next;
    }
    updatePanel();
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

  // ------------------------------------------------------------------ running

  function go() {
    if (!state.board) return;
    if (state.mode !== 'build') { stopRun(); return; }
    saveLayout();
    state.sim = new TW.Sim(state.board);
    state.mode = 'run';
    state.accum = 0;
    state.endTimer = 0;
    state.particles = [];
    sounds.play('click');
    updatePanel();
  }

  function stopRun(quiet) {
    state.sim = null;
    state.mode = 'build';
    state.fast = false;
    state.particles = [];
    closeResult();
    if (!quiet) sounds.play('click');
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
    if (state.mode === 'run' && sim) {
      state.accum += dt * (state.fast ? 4 : 1);
      let guard = 0;
      while (state.accum >= TW.DT && guard++ < 4000) {
        sim.step();
        state.accum -= TW.DT;
      }
      handleEvents(sim, true);
      updateCounter();
      if (sim.finished || sim.hopeless || sim.time > RUN_LIMIT) {
        state.endTimer += dt;
        if (state.endTimer > RESULT_DELAY || (sim.finished && sim.won)) finishRun();
      }
    }
  }

  let lastCounter = '';
  function updateCounter() {
    const lv = levels[state.index];
    const t = `In the basket: ${state.sim.scored} of ${lv.need}   ·   lost: ${state.sim.lost}`;
    if (t !== lastCounter) { el.counter.textContent = t; lastCounter = t; }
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

  function finishRun() {
    const sim = state.sim;
    const lv = levels[state.index];
    state.mode = 'result';
    const won = sim.scored >= lv.need;
    const used = state.board.partsUsed();
    el.resultButtons.innerHTML = '';
    const add = (label, fn, cls) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener('click', () => { sounds.play('click'); fn(); });
      el.resultButtons.appendChild(b);
      return b;
    };
    if (won) {
      const wasSolved = progress.isSolved(lv.name);
      const newBest = progress.recordSolve(lv.name, used);
      saveProgress();
      sounds.play('win');
      burst(TW.WIDTH / 2, TW.HEIGHT / 2, 50, ['#e4572e', '#2e86de', '#f2c14e', '#38a169', '#9b59b6'], 160);
      const st = TW.stars(used, lv.par);
      el.resultTitle.textContent = 'Solved!';
      el.resultStars.innerHTML = '★'.repeat(st) + '<span class="off">' + '★'.repeat(3 - st) + '</span>';
      let text = `${sim.scored} of ${sim.total} marbles in the basket, using ${used} part${used === 1 ? '' : 's'} (par ${lv.par}).`;
      if (wasSolved && newBest) text += ' That beats your best.';
      if (used > lv.par) text += ` It can be done with ${lv.par}.`;
      el.resultText.textContent = text;
      const hasNext = state.index + 1 < levels.length;
      const nextBtn = add(hasNext ? 'Next puzzle' : 'All puzzles', () => {
        if (hasNext && progress.isOpen(levels, state.index + 1)) startLevel(state.index + 1); else openLevels();
      }, 'primary');
      add('Keep tinkering', () => stopRun(true));
      add('Puzzles', openLevels);
      el.resultOverlay.hidden = false;
      nextBtn.focus();
    } else {
      sounds.play('fail');
      const why = {};
      for (const m of sim.marbles) if (m.state === 'lost') why[m.reason] = (why[m.reason] || 0) + 1;
      const unreleased = sim.total - sim.released;
      const parts = [];
      const say = (n, one, many) => parts.push(`${n} ${n === 1 ? one : many}`);
      if (why.fellout) say(why.fellout, 'fell out of the bottom', 'fell out of the bottom');
      if (why.ground) say(why.ground, 'hit a grinder', 'hit a grinder');
      if (why.stuck || why.toolong) say((why.stuck || 0) + (why.toolong || 0), 'got stuck', 'got stuck');
      el.resultTitle.textContent = 'Not quite';
      el.resultStars.innerHTML = '';
      el.resultText.textContent = `${sim.scored} of ${lv.need} needed made it in. ` +
        (parts.length ? `${capitalize(joinList(parts))}.` : '') + (unreleased > 0 ? ' The run was stopped early.' : '');
      const again = add('Back to building', () => stopRun(true), 'primary');
      add('Puzzles', openLevels);
      el.resultOverlay.hidden = false;
      again.focus();
    }
    updatePanel();
  }

  function joinList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ------------------------------------------------------------------ title demo

  function startDemo() {
    const lv = levels[Math.floor(Math.random() * Math.min(levels.length, 8))];
    const b = new TW.Board(lv);
    b.apply(lv.solution);
    state.demo = { board: b, sim: new TW.Sim(b), wait: 0 };
  }

  function advanceDemo(dt) {
    const d = state.demo;
    let n = Math.round(dt / TW.DT);
    while (n-- > 0) d.sim.step();
    handleEvents(d.sim, false);
    if (d.sim.finished) {
      d.wait += dt;
      if (d.wait > 1.2) startDemo();
    }
  }

  // ------------------------------------------------------------------ drawing

  function render() {
    const k = state.scale;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    Art.drawBackdrop(ctx);
    const board = state.demo ? state.demo.board : state.board;
    const sim = state.demo ? state.demo.sim : state.sim;
    if (!board) return;
    const running = !!sim;
    const t = state.time;
    for (let r = 0; r < TW.ROWS; r++) {
      for (let c = 0; c < TW.COLS; c++) {
        const tile = board.tileAt(c, r);
        if (tile !== TW.TILE.EMPTY && tile !== TW.TILE.GOAL) Art.drawTile(ctx, tile, c, r, t);
      }
    }
    for (let r = 0; r < TW.ROWS; r++) {
      for (let c = 0; c < TW.COLS; c++) {
        const p = board.partAt(c, r);
        if (p) Art.drawPart(ctx, p.part, p.turn, p.fixed, c, r, t, running);
      }
    }
    // build cursor
    if (!state.demo && state.mode === 'build' && state.hover) {
      const [c, r] = state.hover;
      const placed = board.partAt(c, r);
      const sel = state.selected;
      let ok = false;
      if (sel === 'eraser') ok = !!(placed && !placed.fixed);
      else if (placed) ok = !placed.fixed;
      else ok = board.canBuildAt(c, r) && sel && board.leftOf(sel) > 0;
      if (!placed && ok && sel !== 'eraser') {
        ctx.globalAlpha = 0.5;
        Art.drawPart(ctx, sel, facingOf(sel), false, c, r, t, false);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = ok ? (sel === 'eraser' ? 'rgba(200, 60, 40, 0.9)' : 'rgba(255, 245, 210, 0.95)') : 'rgba(200, 60, 40, 0.7)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 1.5]);
      ctx.strokeRect(c * TW.CELL + 0.6, r * TW.CELL + 0.6, TW.CELL - 1.2, TW.CELL - 1.2);
      ctx.setLineDash([]);
    }
    if (sim) for (const m of sim.marbles) Art.drawMarble(ctx, m, sim.time);
    // the basket goes over the marbles so they drop into it
    for (const [c, r] of board.cellsOf(TW.TILE.GOAL)) Art.drawTile(ctx, TW.TILE.GOAL, c, r, t);
    for (const p of state.particles) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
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

  function cellAt(evt) {
    const rect = el.canvas.getBoundingClientRect();
    const x = ((evt.clientX - rect.left) / rect.width) * TW.WIDTH;
    const y = ((evt.clientY - rect.top) / rect.height) * TW.HEIGHT;
    const c = Math.floor(x / TW.CELL), r = Math.floor(y / TW.CELL);
    return TW.Board.inBounds(c, r) ? [c, r] : null;
  }

  el.canvas.addEventListener('pointermove', (e) => { state.hover = cellAt(e); });
  el.canvas.addEventListener('pointerleave', () => { state.hover = null; });
  el.canvas.addEventListener('pointerdown', (e) => {
    sounds.wake();
    const cell = cellAt(e);
    state.hover = e.pointerType === 'mouse' ? cell : null;
    if (!cell) return;
    if (state.mode === 'result') return;
    if (state.mode === 'run') { toast('Stop the run to change the contraption.'); return; }
    clickCell(cell[0], cell[1], e.button === 2);
  });
  el.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  el.canvas.addEventListener('wheel', (e) => {
    if (state.mode !== 'build') return;
    e.preventDefault();
    const step = e.deltaY > 0 ? 1 : -1;
    const h = state.hover && state.board && state.board.partAt(state.hover[0], state.hover[1]);
    if (h && !h.fixed) {
      if (state.board.rotate(state.hover[0], state.hover[1], step)) { sounds.play('turn'); saveLayout(); updatePanel(); }
    } else {
      turnSelected(step);
    }
  }, { passive: false });

  el.go.addEventListener('click', () => { sounds.wake(); go(); });
  el.fast.addEventListener('click', () => { state.fast = !state.fast; sounds.play('click'); updatePanel(); });
  el.clear.addEventListener('click', () => { sounds.wake(); clearBoard(); });
  el.turn.addEventListener('click', () => { sounds.wake(); turnSelected(1); });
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
      if (k === 'Escape' || k === ' ') { stopRun(true); e.preventDefault(); }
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
      go();
    } else if (k === 'Escape') {
      e.preventDefault();
      if (state.mode !== 'build') stopRun(); else openLevels();
    } else if (k === 'f' || k === 'F') {
      if (state.mode === 'run') { state.fast = !state.fast; updatePanel(); }
    } else if (k === 'r' || k === 'R') {
      if (state.mode !== 'build') return;
      const h = state.hover && state.board.partAt(state.hover[0], state.hover[1]);
      if (h && !h.fixed && TW.PART_INFO[h.part].turns > 1) { state.board.rotate(state.hover[0], state.hover[1], 1); sounds.play('turn'); saveLayout(); updatePanel(); }
      else turnSelected(1);
    } else if (k === 'Delete' || k === 'Backspace') {
      if (state.hover) { e.preventDefault(); clickCell(state.hover[0], state.hover[1], true); }
    } else if (k === 'c' || k === 'C') {
      clearBoard();
    } else if (k === 'e' || k === 'E') {
      selectPart('eraser');
    } else if (k === 'h' || k === 'H' || k === '?') {
      openHelp();
    } else if (/^[1-9]$/.test(k)) {
      const tray = state.board.trayParts();
      const p = tray[parseInt(k, 10) - 1];
      if (p) selectPart(p);
    }
  });

  window.addEventListener('resize', resize);

  // ------------------------------------------------------------------ start

  el.sound.textContent = `Sound: ${sounds.on ? 'on' : 'off'}`;
  resize();
  openLevels();
  requestAnimationFrame(frame);

  // for the browser smoke test
  window.TWGame = { state, levels, progress, startLevel, go, clickCell, selectPart, openLevels, finishRun };
})();
