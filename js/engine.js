/*
 * Tumblewright engine: parts, the board, and the marble physics.
 * No drawing and no browser code here, so the same file runs in the page and in the Node tests.
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ board size

  const COLS = 12;
  const ROWS = 12;
  const CELL = 20; // physics units per cell
  const WIDTH = COLS * CELL;
  const HEIGHT = ROWS * CELL;

  // ------------------------------------------------------------------ parts and tiles

  const PARTS = ['slant', 'lowslant', 'belt', 'crate', 'funnel', 'spring', 'peg'];

  const PART_INFO = {
    slant: {
      code: 'S', name: 'Slant', turns: 2,
      facings: ['down right', 'down left'],
      text: 'A steep plank. Marbles roll down it fast.',
    },
    lowslant: {
      code: 'L', name: 'Low slant', turns: 2,
      facings: ['down right', 'down left'],
      text: 'A gentle plank. Marbles roll slowly and drop off the low end.',
    },
    belt: {
      code: 'B', name: 'Belt', turns: 2,
      facings: ['runs right', 'runs left'],
      text: 'A moving belt that carries marbles along its top.',
    },
    crate: {
      code: 'C', name: 'Crate', turns: 1, facings: [''],
      text: 'A solid wooden crate. Stops marbles and makes a floor.',
    },
    funnel: {
      code: 'F', name: 'Funnel', turns: 1, facings: [''],
      text: 'Catches marbles across its whole cell and drops them out of the middle.',
    },
    spring: {
      code: 'J', name: 'Spring', turns: 3,
      facings: ['straight up', 'kicks right', 'kicks left'],
      text: 'Throws a marble back up. Turn it to kick left or right.',
    },
    peg: {
      code: 'O', name: 'Peg', turns: 1, facings: [''],
      text: 'A small brass peg that marbles bounce off.',
    },
  };

  const PART_BY_CODE = {};
  for (const p of PARTS) PART_BY_CODE[PART_INFO[p].code] = p;

  const TILE = { EMPTY: 0, NOBUILD: 1, WALL: 2, HOPPER: 3, GOAL: 4, GRINDER: 5 };

  // map characters for parts that come fixed with a level
  const FIXED_CHARS = {
    '\\': ['slant', 0], '/': ['slant', 1],
    'r': ['lowslant', 0], 'l': ['lowslant', 1],
    '>': ['belt', 0], '<': ['belt', 1],
    'C': ['crate', 0], 'V': ['funnel', 0], 'o': ['peg', 0],
    '^': ['spring', 0], 'K': ['spring', 1], 'k': ['spring', 2],
  };

  const TILE_CHARS = { '.': TILE.EMPTY, ':': TILE.NOBUILD, '#': TILE.WALL, 'H': TILE.HOPPER, 'G': TILE.GOAL, 'X': TILE.GRINDER };

  function mod(a, n) { return ((a % n) + n) % n; }

  // ------------------------------------------------------------------ levels

  /**
   * Reads levels written as text blocks:
   *   == Name
   *   hint: one line of help
   *   parts: S2 F1          (part code and how many)
   *   marbles: 3 need 3 par 2
   *   sol: 2,1,S0 3,2,S0    (column,row,part code and facing)
   *   map:
   *   ...12 rows of 12...
   */
  function parseLevels(text) {
    const levels = [];
    const lines = text.replace(/\r/g, '').split('\n');
    let i = 0;
    while (i < lines.length) {
      const head = lines[i].trim();
      if (!head.startsWith('==')) { i++; continue; }
      const level = { name: head.slice(2).trim(), hint: '', parts: {}, perHopper: 3, need: 3, par: 99, solution: '', map: [] };
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('==')) {
        const l = lines[i].trim();
        if (l.startsWith('hint:')) level.hint = l.slice(5).trim();
        else if (l.startsWith('sol:')) level.solution = l.slice(4).trim();
        else if (l.startsWith('parts:')) {
          for (const tok of l.slice(6).trim().split(/\s+/)) {
            if (!tok) continue;
            const part = PART_BY_CODE[tok[0]];
            if (!part) throw new Error(`Level '${level.name}' has unknown part code ${tok[0]}`);
            level.parts[part] = parseInt(tok.slice(1), 10);
          }
        } else if (l.startsWith('marbles:')) {
          const w = l.slice(8).trim().split(/\s+/);
          level.perHopper = parseInt(w[0], 10);
          for (let k = 1; k + 1 < w.length; k += 2) {
            if (w[k] === 'need') level.need = parseInt(w[k + 1], 10);
            else if (w[k] === 'par') level.par = parseInt(w[k + 1], 10);
          }
        } else if (l === 'map:') {
          for (let k = 0; k < ROWS && i + 1 < lines.length; k++) level.map.push(lines[++i].trim());
        }
        i++;
      }
      levels.push(level);
    }
    return levels;
  }

  // ------------------------------------------------------------------ board

  class Board {
    constructor(level) {
      if (level.map.length !== ROWS || level.map.some((r) => r.length !== COLS)) {
        throw new Error(`Level '${level.name}' must be ${COLS}x${ROWS}.`);
      }
      this.level = level;
      this.tiles = [];
      this.parts = []; // null or {part, turn, fixed}
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = level.map[r][c];
          const idx = r * COLS + c;
          if (ch in TILE_CHARS) {
            this.tiles[idx] = TILE_CHARS[ch];
            this.parts[idx] = null;
          } else if (ch in FIXED_CHARS) {
            this.tiles[idx] = TILE.EMPTY;
            this.parts[idx] = { part: FIXED_CHARS[ch][0], turn: FIXED_CHARS[ch][1], fixed: true };
          } else {
            throw new Error(`Level '${level.name}' has an unknown map character '${ch}'.`);
          }
        }
      }
      this.left = Object.assign({}, level.parts);
    }

    static inBounds(c, r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS; }

    tileAt(c, r) { return Board.inBounds(c, r) ? this.tiles[r * COLS + c] : TILE.WALL; }

    partAt(c, r) { return Board.inBounds(c, r) ? this.parts[r * COLS + c] : null; }

    leftOf(part) { return this.left[part] || 0; }

    /** Parts this level offers, in tray order. */
    trayParts() { return PARTS.filter((p) => (this.level.parts[p] || 0) > 0); }

    partsUsed() { return this.parts.filter((p) => p && !p.fixed).length; }

    cellsOf(tile) {
      const out = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (this.tiles[r * COLS + c] === tile) out.push([c, r]);
      return out;
    }

    canBuildAt(c, r) { return Board.inBounds(c, r) && this.tileAt(c, r) === TILE.EMPTY && !this.partAt(c, r); }

    place(c, r, part, turn) {
      if (!this.canBuildAt(c, r) || this.leftOf(part) <= 0) return false;
      this.parts[r * COLS + c] = { part, turn: mod(turn || 0, PART_INFO[part].turns), fixed: false };
      this.left[part] = this.leftOf(part) - 1;
      return true;
    }

    remove(c, r) {
      const p = this.partAt(c, r);
      if (!p || p.fixed) return false;
      this.parts[r * COLS + c] = null;
      this.left[p.part] = this.leftOf(p.part) + 1;
      return true;
    }

    /** Turns a placed part to its next facing. False for fixed parts and parts with one facing. */
    rotate(c, r, step) {
      const p = this.partAt(c, r);
      if (!p || p.fixed) return false;
      const n = PART_INFO[p.part].turns;
      if (n < 2) return false;
      p.turn = mod(p.turn + (step || 1), n);
      return true;
    }

    clear() {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) this.remove(c, r);
    }

    /** Places a layout such as "3,4,S0 5,6,B1". Throws if any part can't go where it says. */
    apply(layout) {
      for (const tok of (layout || '').split(/\s+/)) {
        if (!tok) continue;
        const bits = tok.split(',');
        const c = parseInt(bits[0], 10);
        const r = parseInt(bits[1], 10);
        const part = PART_BY_CODE[bits[2][0]];
        const turn = bits[2].length > 1 ? parseInt(bits[2][1], 10) : 0;
        if (!part || !this.place(c, r, part, turn)) {
          throw new Error(`Part ${tok} can't be placed in level '${this.level.name}'.`);
        }
      }
    }

    describe() {
      const out = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const p = this.partAt(c, r);
          if (p && !p.fixed) out.push(`${c},${r},${PART_INFO[p.part].code}${p.turn}`);
        }
      }
      return out.join(' ');
    }
  }

  // ------------------------------------------------------------------ collision shapes

  const BELT_SPEED = 105;
  const SPRING_LAUNCH = 330;

  const WOOD = { bounce: 0.22, belt: 0, launch: 0, front: null };
  const IRON = { bounce: 0.3, belt: 0, launch: 0, front: null };
  const BRASS = { bounce: 0.45, belt: 0, launch: 0, front: null };

  /** Collision outline of a part, in cell units (0..1), turned into physics units for one cell. */
  function buildPart(part, turn, col, row, segs, rounds) {
    const P = (x, y) => ({ x: (col + x) * CELL, y: (row + y) * CELL });
    const seg = (ax, ay, bx, by, s) => segs.push({ a: P(ax, ay), b: P(bx, by), s });
    switch (part) {
      case 'slant':
        if (turn === 0) seg(0, 0, 1, 1, WOOD); else seg(1, 0, 0, 1, WOOD);
        break;
      case 'lowslant':
        if (turn === 0) seg(0, 0.3, 1, 0.7, WOOD); else seg(1, 0.3, 0, 0.7, WOOD);
        break;
      case 'belt': {
        const speed = turn === 0 ? BELT_SPEED : -BELT_SPEED;
        seg(0, 0.35, 1, 0.35, { bounce: 0.1, belt: speed, launch: 0, front: { x: 0, y: -1 } });
        seg(1, 0.35, 1, 0.65, WOOD);
        seg(1, 0.65, 0, 0.65, WOOD);
        seg(0, 0.65, 0, 0.35, WOOD);
        break;
      }
      case 'crate':
        seg(0, 0, 1, 0, WOOD); seg(1, 0, 1, 1, WOOD); seg(1, 1, 0, 1, WOOD); seg(0, 1, 0, 0, WOOD);
        break;
      case 'funnel':
        seg(0, 0.4, 0.3, 0.8, WOOD);
        seg(1, 0.4, 0.7, 0.8, WOOD);
        seg(0.3, 0.8, 0.3, 1, WOOD);
        seg(0.7, 0.8, 0.7, 1, WOOD);
        break;
      case 'spring': {
        const pad = turn === 1 ? [0.1, 0.4, 0.9, 0.8] : turn === 2 ? [0.1, 0.8, 0.9, 0.4] : [0.1, 0.6, 0.9, 0.6];
        const a = P(pad[0], pad[1]);
        const b = P(pad[2], pad[3]);
        let dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        dx /= len; dy /= len;
        const front = { x: dy, y: -dx }; // the side facing up
        segs.push({ a, b, s: { bounce: 0.9, belt: 0, launch: SPRING_LAUNCH, front } });
        seg(pad[2], pad[3], 0.9, 1, WOOD);
        seg(0.9, 1, 0.1, 1, WOOD);
        seg(0.1, 1, pad[0], pad[1], WOOD);
        break;
      }
      case 'peg':
        rounds.push({ c: P(0.5, 0.5), r: 0.22 * CELL, s: BRASS });
        break;
      default:
        break;
    }
  }

  function buildTile(tile, col, row, segs) {
    const P = (x, y) => ({ x: (col + x) * CELL, y: (row + y) * CELL });
    const seg = (ax, ay, bx, by, s) => segs.push({ a: P(ax, ay), b: P(bx, by), s });
    if (tile === TILE.WALL) {
      seg(0, 0, 1, 0, IRON); seg(1, 0, 1, 1, IRON); seg(1, 1, 0, 1, IRON); seg(0, 1, 0, 0, IRON);
    } else if (tile === TILE.GOAL) {
      seg(0.1, 0.25, 0.1, 0.95, WOOD);
      seg(0.9, 0.25, 0.9, 0.95, WOOD);
      seg(0.1, 0.95, 0.9, 0.95, WOOD);
    }
  }

  // ------------------------------------------------------------------ simulation

  const DT = 1 / 240;
  const GRAVITY = 600;
  const RADIUS = 3;
  const MAX_SPEED = 420;
  const RELEASE_DELAY = 0.15;
  const STILL_LIMIT = 1.25;
  const AGE_LIMIT = 25;

  /**
   * Runs one dropped marble. Fixed time steps, so a layout always plays out the same way.
   * drop.hopper picks the hopper; drop.index is the marble's number in the attempt (it sets the
   * marble's colour and a tiny sideways nudge, so not every marble falls on exactly the same line).
   */
  class Sim {
    constructor(board, drop) {
      const d = drop || { hopper: 0, index: 0 };
      this.segs = [];
      this.rounds = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const segs = [];
          const rounds = [];
          buildTile(board.tileAt(c, r), c, r, segs);
          const p = board.partAt(c, r);
          if (p) buildPart(p.part, p.turn, c, r, segs, rounds);
          this.segs[r * COLS + c] = segs;
          this.rounds[r * COLS + c] = rounds;
        }
      }
      // the cabinet's sides and top; the bottom is open
      this.frame = [
        { a: { x: 0, y: -40 }, b: { x: 0, y: HEIGHT }, s: IRON },
        { a: { x: WIDTH, y: -40 }, b: { x: WIDTH, y: HEIGHT }, s: IRON },
        { a: { x: 0, y: 0 }, b: { x: WIDTH, y: 0 }, s: IRON },
      ];
      this.goals = board.cellsOf(TILE.GOAL);
      this.grinders = board.cellsOf(TILE.GRINDER);
      this.hoppers = board.cellsOf(TILE.HOPPER);
      this.schedule = [{ time: RELEASE_DELAY, hopper: d.hopper % this.hoppers.length, index: d.index }];
      this.total = 1;
      this.marbles = [];
      this.events = [];
      this.time = 0;
      this.released = 0;
      this.scored = 0;
      this.lost = 0;
    }

    get finished() { return this.released >= this.total && this.scored + this.lost >= this.total; }

    step() {
      this.time += DT;
      while (this.released < this.schedule.length && this.schedule[this.released].time <= this.time) {
        const rel = this.schedule[this.released];
        const [hc, hr] = this.hoppers[rel.hopper];
        const m = {
          x: (hc + 0.5) * CELL + (((rel.index * 3) % 5) - 2) * 0.4,
          y: (hr + 0.55) * CELL,
          vx: 0, vy: 20,
          state: 'rolling', reason: '', still: 0, age: 0, spin: 0, hue: rel.index, doneTime: 0,
        };
        this.marbles.push(m);
        this.events.push({ kind: 'release', x: m.x, y: m.y, strength: 0 });
        this.released++;
      }
      for (const m of this.marbles) if (m.state === 'rolling') this.move(m);
      this.collide();
      for (const m of this.marbles) if (m.state === 'rolling') this.check(m);
    }

    runToEnd(maxSeconds) {
      const limit = maxSeconds || 120;
      while (!this.finished && this.time < limit) this.step();
      return this;
    }

    move(m) {
      m.age += DT;
      m.vy += GRAVITY * DT;
      const sp = Math.sqrt(m.vx * m.vx + m.vy * m.vy);
      if (sp > MAX_SPEED) { m.vx *= MAX_SPEED / sp; m.vy *= MAX_SPEED / sp; }
      m.x += m.vx * DT;
      m.y += m.vy * DT;
      m.spin += (m.vx * DT) / RADIUS;

      const c0 = Math.floor((m.x - RADIUS) / CELL);
      const c1 = Math.floor((m.x + RADIUS) / CELL);
      const r0 = Math.floor((m.y - RADIUS) / CELL);
      const r1 = Math.floor((m.y + RADIUS) / CELL);
      for (let pass = 0; pass < 2; pass++) {
        for (const s of this.frame) this.hitSegment(m, s);
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            if (!Board.inBounds(c, r)) continue;
            for (const s of this.segs[r * COLS + c]) this.hitSegment(m, s);
            for (const rd of this.rounds[r * COLS + c]) this.hitRound(m, rd);
          }
        }
      }
    }

    hitSegment(m, seg) {
      const abx = seg.b.x - seg.a.x, aby = seg.b.y - seg.a.y;
      let t = ((m.x - seg.a.x) * abx + (m.y - seg.a.y) * aby) / (abx * abx + aby * aby);
      t = Math.min(1, Math.max(0, t));
      const qx = seg.a.x + abx * t, qy = seg.a.y + aby * t;
      const dx = m.x - qx, dy = m.y - qy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= RADIUS * RADIUS || d2 < 1e-12) return;
      const d = Math.sqrt(d2);
      this.respond(m, dx / d, dy / d, qx, qy, seg.s);
    }

    hitRound(m, rd) {
      const dx = m.x - rd.c.x, dy = m.y - rd.c.y;
      const reach = RADIUS + rd.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach || d2 < 1e-12) return;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      this.respond(m, nx, ny, rd.c.x + nx * rd.r, rd.c.y + ny * rd.r, rd.s);
    }

    respond(m, nx, ny, cx, cy, s) {
      m.x = cx + nx * RADIUS;
      m.y = cy + ny * RADIUS;
      let vn = m.vx * nx + m.vy * ny;
      const tx = -ny, ty = nx; // tangent: for an upward normal this points right
      let vt = m.vx * tx + m.vy * ty;
      const front = !s.front || nx * s.front.x + ny * s.front.y > 0.3;

      if (s.launch > 0 && front) {
        const out = Math.max(-vn * s.bounce, s.launch);
        vt *= 0.35;
        m.vx = nx * out + tx * vt;
        m.vy = ny * out + ty * vt;
        if (vn < -5 || m.still > 0) this.events.push({ kind: 'boing', x: cx, y: cy, strength: out });
        return;
      }

      if (vn < 0) {
        let vnOut = -vn * s.bounce;
        if (vnOut < 18) vnOut = 0; // settle instead of buzzing
        if (-vn > 70) this.events.push({ kind: 'tap', x: cx, y: cy, strength: -vn });
        vn = vnOut;
      }

      if (s.belt !== 0 && front) {
        vt += (s.belt - vt) * Math.min(1, 18 * DT); // the belt grips and drags the marble
      } else {
        vt *= 1 - 0.15 * DT; // a touch of rolling drag
      }
      m.vx = nx * vn + tx * vt;
      m.vy = ny * vn + ty * vt;
    }

    collide() {
      const ms = this.marbles;
      const reach = 2 * RADIUS;
      for (let i = 0; i < ms.length; i++) {
        const a = ms[i];
        if (a.state !== 'rolling') continue;
        for (let j = i + 1; j < ms.length; j++) {
          const b = ms[j];
          if (b.state !== 'rolling') continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= reach * reach || d2 < 1e-12) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d;
          const push = (reach - d) / 2;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const j2 = (-(1 + 0.5) * rel) / 2;
            a.vx -= nx * j2; a.vy -= ny * j2;
            b.vx += nx * j2; b.vy += ny * j2;
          }
        }
      }
    }

    check(m) {
      for (const [c, r] of this.goals) {
        const lx = (c + 0.1) * CELL, rx = (c + 0.9) * CELL;
        const ty = (r + 0.4) * CELL, by = (r + 0.96) * CELL;
        if (m.x > lx && m.x < rx && m.y > ty && m.y < by) {
          this.finish(m, 'scored', '');
          this.scored++;
          this.events.push({ kind: 'scored', x: m.x, y: m.y, strength: 0 });
          return;
        }
      }
      const pad = RADIUS * 0.6;
      for (const [c, r] of this.grinders) {
        if (m.x > c * CELL - pad && m.x < (c + 1) * CELL + pad && m.y > r * CELL - pad && m.y < (r + 1) * CELL + pad) {
          this.lose(m, 'ground');
          return;
        }
      }
      if (m.y > HEIGHT + RADIUS * 2) { this.lose(m, 'fellout'); return; }
      if (Math.sqrt(m.vx * m.vx + m.vy * m.vy) < 8) m.still += DT; else m.still = 0;
      if (m.still > STILL_LIMIT) this.lose(m, 'stuck');
      else if (m.age > AGE_LIMIT) this.lose(m, 'toolong');
    }

    lose(m, why) {
      this.finish(m, 'lost', why);
      this.lost++;
      this.events.push({ kind: why === 'toolong' ? 'stuck' : why, x: m.x, y: m.y, strength: 0 });
    }

    finish(m, state, why) {
      m.state = state;
      m.reason = why;
      m.doneTime = this.time;
    }
  }

  // ------------------------------------------------------------------ an attempt at a puzzle

  /**
   * One go at a puzzle: the player drops the marbles one at a time, from the hoppers in turn,
   * and may change the contraption between drops.
   */
  class Attempt {
    constructor(level, hopperCount) {
      this.hoppers = Math.max(1, hopperCount);
      this.total = level.perHopper * this.hoppers;
      this.need = level.need;
      this.dropped = 0;
      this.scored = 0;
      this.lost = 0;
      this.mostParts = 0; // the most parts on the board for any drop
    }

    get left() { return this.total - this.dropped; }

    get won() { return this.scored >= this.need; }

    /** True once so many marbles are lost that the basket can't get enough. */
    get hopeless() { return this.scored + this.left < this.need; }

    get over() { return this.won || this.hopeless || this.left <= 0; }

    /** The hopper and number of the next marble. */
    nextDrop() { return { hopper: this.dropped % this.hoppers, index: this.dropped }; }

    /** Starts the next marble on the board as it stands now. */
    drop(board) {
      if (this.over) return null;
      this.mostParts = Math.max(this.mostParts, board.partsUsed());
      const sim = new Sim(board, this.nextDrop());
      this.dropped++;
      return sim;
    }

    /** Counts a marble whose run has finished. */
    record(sim) {
      this.scored += sim.scored;
      this.lost += sim.lost;
    }
  }

  /**
   * Plays a whole attempt. layouts is one layout for every drop, or a list with one layout per drop
   * (the last one is reused when the list runs out).
   */
  function play(level, layouts, maxSeconds) {
    const plan = Array.isArray(layouts) ? layouts : [layouts];
    const probe = new Board(level);
    const attempt = new Attempt(level, probe.cellsOf(TILE.HOPPER).length);
    while (!attempt.over) {
      const board = new Board(level);
      board.apply(plan[Math.min(attempt.dropped, plan.length - 1)]);
      const sim = attempt.drop(board);
      sim.runToEnd(maxSeconds || 60);
      if (!sim.finished) sim.lost++; // ran out of time: count it as lost
      attempt.record(sim);
      attempt.lastSim = sim;
    }
    return attempt;
  }

  // ------------------------------------------------------------------ progress

  const LOOKAHEAD = 3; // how many unsolved puzzles are open at once

  class Progress {
    constructor(data) {
      const d = data || {};
      this.best = Object.assign({}, d.best || {}); // level name -> fewest parts used
      this.layouts = Object.assign({}, d.layouts || {}); // level name -> last layout
      this.sound = d.sound !== false;
      this.music = d.music !== false;
    }

    isSolved(name) { return Object.prototype.hasOwnProperty.call(this.best, name); }

    solvedCount(levels) { return levels.filter((l) => this.isSolved(l.name)).length; }

    /** A puzzle is open when it's solved or within reach of the solved ones. */
    isOpen(levels, index) {
      return this.isSolved(levels[index].name) || index < this.solvedCount(levels) + LOOKAHEAD;
    }

    /** Records a solve. True if it beat the earlier best (or is the first). */
    recordSolve(name, parts) {
      if (this.isSolved(name) && this.best[name] <= parts) return false;
      this.best[name] = parts;
      return true;
    }

    toJSON() { return { best: this.best, layouts: this.layouts, sound: this.sound, music: this.music }; }
  }

  /** Stars for a solve: 3 at or under par, 2 within two of par, otherwise 1. */
  function stars(parts, par) {
    if (parts <= par) return 3;
    if (parts <= par + 2) return 2;
    return 1;
  }

  const api = {
    COLS, ROWS, CELL, WIDTH, HEIGHT, PARTS, PART_INFO, PART_BY_CODE, TILE, FIXED_CHARS,
    DT, RADIUS, BELT_SPEED, SPRING_LAUNCH, LOOKAHEAD,
    parseLevels, Board, Sim, Attempt, Progress, play, stars, buildPart, buildTile,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TW = api;
})(typeof self !== 'undefined' ? self : this);
