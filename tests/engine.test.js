'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const TW = require('../js/engine.js');

const MAP = [
  '.H..........',
  '............',
  '...::.......',
  '...##.......',
  '.....\\......',
  '............',
  '............',
  '............',
  '............',
  '............',
  '............',
  'XXXXXXXGXXXX',
];
const TEXT = `== Test Bench
hint: for tests
parts: S2 B1 J1
marbles: 2 need 2 par 1
sol: 1,2,S0
map:
${MAP.join('\n')}
`;
const level = () => TW.parseLevels(TEXT)[0];

describe('level text', () => {
  it('block_parsed_reads_name_parts_counts_and_map', () => {
    const l = level();
    assert.equal(l.name, 'Test Bench');
    assert.deepEqual(l.parts, { slant: 2, belt: 1, spring: 1 });
    assert.equal(l.perHopper, 2);
    assert.equal(l.need, 2);
    assert.equal(l.par, 1);
    assert.equal(l.map.length, 12);
  });

  it('unknown_part_code_parsed_throws', () => {
    assert.throws(() => TW.parseLevels(TEXT.replace('S2 B1', 'Q2 B1')));
  });

  it('short_map_row_built_throws', () => {
    const l = level();
    l.map[3] = '##';
    assert.throws(() => new TW.Board(l));
  });

  it('unknown_map_character_built_throws', () => {
    const l = level();
    l.map[5] = '....?.......';
    assert.throws(() => new TW.Board(l));
  });
});

describe('board', () => {
  it('empty_square_placing_uses_one_from_the_tray', () => {
    const b = new TW.Board(level());
    assert.ok(b.place(5, 5, 'slant', 1));
    assert.equal(b.leftOf('slant'), 1);
    assert.deepEqual(b.partAt(5, 5), { part: 'slant', turn: 1, fixed: false });
  });

  it('hatched_wall_hopper_or_grinder_square_placing_is_refused', () => {
    const b = new TW.Board(level());
    assert.equal(b.place(3, 2, 'slant', 0), false);
    assert.equal(b.place(3, 3, 'slant', 0), false);
    assert.equal(b.place(1, 0, 'slant', 0), false);
    assert.equal(b.place(0, 11, 'slant', 0), false);
    assert.equal(b.leftOf('slant'), 2);
  });

  it('no_parts_left_placing_is_refused', () => {
    const b = new TW.Board(level());
    assert.ok(b.place(4, 4, 'belt', 0));
    assert.equal(b.place(5, 4, 'belt', 0), false);
    assert.equal(b.place(5, 4, 'crate', 0), false);
  });

  it('placed_part_removed_goes_back_to_the_tray', () => {
    const b = new TW.Board(level());
    b.place(5, 5, 'spring', 0);
    assert.ok(b.remove(5, 5));
    assert.equal(b.partAt(5, 5), null);
    assert.equal(b.leftOf('spring'), 1);
  });

  it('placed_spring_turned_cycles_through_three_facings', () => {
    const b = new TW.Board(level());
    b.place(5, 5, 'spring', 0);
    b.rotate(5, 5);
    assert.equal(b.partAt(5, 5).turn, 1);
    b.rotate(5, 5);
    b.rotate(5, 5);
    assert.equal(b.partAt(5, 5).turn, 0);
    b.rotate(5, 5, -1);
    assert.equal(b.partAt(5, 5).turn, 2);
  });

  it('fixed_part_removed_or_turned_is_refused', () => {
    const b = new TW.Board(level());
    assert.equal(b.partAt(5, 4).fixed, true);
    assert.equal(b.remove(5, 4), false);
    assert.equal(b.rotate(5, 4), false);
    assert.equal(b.partsUsed(), 0);
  });

  it('layout_described_then_applied_gives_the_same_board', () => {
    const b = new TW.Board(level());
    b.place(3, 3, 'slant', 1);
    b.place(6, 8, 'belt', 1);
    const copy = new TW.Board(level());
    copy.apply(b.describe());
    assert.equal(copy.describe(), b.describe());
    assert.equal(copy.leftOf('belt'), 0);
  });

  it('layout_with_a_blocked_square_applied_throws', () => {
    const b = new TW.Board(level());
    assert.throws(() => b.apply('3,2,S0'));
  });

  it('board_cleared_keeps_fixed_parts_and_refills_the_tray', () => {
    const b = new TW.Board(level());
    b.apply('6,6,S0 7,7,S1 8,8,J2');
    b.clear();
    assert.equal(b.partsUsed(), 0);
    assert.equal(b.leftOf('slant'), 2);
    assert.ok(b.partAt(5, 4).fixed);
  });
});

describe('marble run', () => {
  it('no_parts_marbles_fall_into_the_grinders', () => {
    const sim = TW.play(level(), '');
    assert.equal(sim.finished, true);
    assert.equal(sim.scored, 0);
    assert.ok(sim.marbles.every((m) => m.reason === 'ground'));
  });

  it('same_layout_played_twice_ends_the_same_way', () => {
    const a = TW.play(level(), '1,2,S0 4,6,S0');
    const b = TW.play(level(), '1,2,S0 4,6,S0');
    assert.deepEqual(a.marbles.map((m) => [m.x, m.y, m.state]), b.marbles.map((m) => [m.x, m.y, m.state]));
  });

  it('marbles_released_two_per_hopper_spaced_in_time', () => {
    const board = new TW.Board(level());
    const sim = new TW.Sim(board);
    while (sim.released < 1) sim.step();
    const first = sim.time;
    while (sim.released < 2) sim.step();
    assert.ok(sim.time - first > 0.8);
    assert.equal(sim.total, 2);
  });

  it('marble_dropped_on_crate_stops_and_counts_as_stuck', () => {
    const sim = TW.play(TW.parseLevels(TEXT.replace('S2 B1 J1', 'C1').replace('marbles: 2 need 2', 'marbles: 1 need 1'))[0], '1,5,C0');
    assert.ok(sim.marbles.some((m) => m.reason === 'stuck'));
  });

  it('marble_on_belt_running_right_moves_right', () => {
    const l = TW.parseLevels(TEXT.replace('S2 B1 J1', 'B1'))[0];
    const board = new TW.Board(l);
    board.place(1, 5, 'belt', 0);
    const sim = new TW.Sim(board);
    while (sim.time < 1.2) sim.step();
    const m = sim.marbles[0];
    assert.ok(m.vx > 50, `vx ${m.vx}`);
  });

  it('marble_hitting_spring_is_thrown_upward', () => {
    const l = TW.parseLevels(TEXT.replace('S2 B1 J1', 'J1'))[0];
    const board = new TW.Board(l);
    board.place(1, 6, 'spring', 0);
    const sim = new TW.Sim(board);
    let rose = false;
    while (sim.time < 2 && !rose) { sim.step(); if (sim.marbles[0] && sim.marbles[0].vy < -200) rose = true; }
    assert.ok(rose);
  });

  it('too_many_lost_run_is_hopeless', () => {
    const sim = TW.play(level(), '');
    assert.equal(sim.hopeless, true);
    assert.equal(sim.won, false);
  });
});

describe('progress', () => {
  const names = ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name }));

  it('nothing_solved_opens_only_the_first_three', () => {
    const p = new TW.Progress();
    assert.deepEqual(names.map((_, i) => p.isOpen(names, i)), [true, true, true, false, false]);
  });

  it('one_solved_opens_one_more', () => {
    const p = new TW.Progress();
    p.recordSolve('a', 3);
    assert.equal(p.isOpen(names, 3), true);
    assert.equal(p.isOpen(names, 4), false);
  });

  it('solve_with_fewer_parts_recorded_is_a_new_best', () => {
    const p = new TW.Progress();
    assert.equal(p.recordSolve('a', 4), true);
    assert.equal(p.recordSolve('a', 5), false);
    assert.equal(p.recordSolve('a', 2), true);
    assert.equal(p.best.a, 2);
  });

  it('saved_progress_loaded_keeps_bests_layouts_and_sound', () => {
    const p = new TW.Progress();
    p.recordSolve('a', 2);
    p.layouts.a = '1,1,S0';
    p.sound = false;
    const back = new TW.Progress(JSON.parse(JSON.stringify(p)));
    assert.equal(back.best.a, 2);
    assert.equal(back.layouts.a, '1,1,S0');
    assert.equal(back.sound, false);
  });

  it('parts_compared_to_par_give_three_two_or_one_stars', () => {
    assert.equal(TW.stars(2, 3), 3);
    assert.equal(TW.stars(3, 3), 3);
    assert.equal(TW.stars(5, 3), 2);
    assert.equal(TW.stars(6, 3), 1);
  });
});
