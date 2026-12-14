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
  const runOne = (layout, drop) => {
    const board = new TW.Board(level());
    board.apply(layout);
    const sim = new TW.Sim(board, drop);
    sim.runToEnd(60);
    return sim;
  };

  it('no_parts_marble_falls_into_the_grinders', () => {
    const sim = runOne('');
    assert.equal(sim.finished, true);
    assert.equal(sim.scored, 0);
    assert.ok(sim.marbles.every((m) => m.reason === 'ground'));
  });

  it('one_drop_released_holds_exactly_one_marble', () => {
    const sim = runOne('');
    assert.equal(sim.total, 1);
    assert.equal(sim.marbles.length, 1);
  });

  it('same_layout_played_twice_ends_the_same_way', () => {
    const a = runOne('1,2,S0 4,6,S0');
    const b = runOne('1,2,S0 4,6,S0');
    assert.deepEqual(a.marbles.map((m) => [m.x, m.y, m.state]), b.marbles.map((m) => [m.x, m.y, m.state]));
  });

  it('marble_dropped_on_crate_stops_and_counts_as_stuck', () => {
    const l = TW.parseLevels(TEXT.replace('S2 B1 J1', 'C1'))[0];
    const board = new TW.Board(l);
    board.apply('1,5,C0');
    const sim = new TW.Sim(board);
    sim.runToEnd(60);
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
});

describe('attempt', () => {
  const twoHoppers = () => TW.parseLevels(TEXT.replace('.H..........', '.H.......H..').replace('marbles: 2 need 2', 'marbles: 2 need 1'))[0];

  it('new_attempt_counts_marbles_per_hopper', () => {
    const at = new TW.Attempt(twoHoppers(), 2);
    assert.equal(at.total, 4);
    assert.equal(at.left, 4);
    assert.equal(at.over, false);
  });

  it('each_drop_takes_one_marble_and_turns_through_the_hoppers', () => {
    const l = twoHoppers();
    const at = new TW.Attempt(l, 2);
    const board = new TW.Board(l);
    const first = at.drop(board);
    const second = at.drop(board);
    const third = at.drop(board);
    assert.equal(at.dropped, 3);
    assert.equal(at.left, 1);
    assert.equal(first.total, 1);
    while (!first.released) first.step();
    while (!second.released) second.step();
    while (!third.released) third.step();
    assert.ok(first.marbles[0].x < 60 && second.marbles[0].x > 160 && third.marbles[0].x < 60);
  });

  it('marbles_lost_beyond_what_can_be_made_up_is_hopeless', () => {
    const l = level(); // 2 marbles, both needed
    const at = new TW.Attempt(l, 1);
    const board = new TW.Board(l);
    const sim = at.drop(board);
    sim.runToEnd(60);
    at.record(sim);
    assert.equal(at.hopeless, true);
    assert.equal(at.over, true);
    assert.equal(at.drop(board), null);
  });

  it('enough_marbles_in_the_basket_is_won', () => {
    const at = new TW.Attempt(level(), 1);
    at.record({ scored: 1, lost: 0 });
    assert.equal(at.won, false);
    at.record({ scored: 1, lost: 0 });
    assert.equal(at.won, true);
    assert.equal(at.over, true);
  });

  it('parts_counted_at_each_drop_keeps_the_most_used', () => {
    const l = TW.parseLevels(TEXT.replace('marbles: 2 need 2', 'marbles: 3 need 1'))[0];
    const at = new TW.Attempt(l, 1);
    const board = new TW.Board(l);
    board.apply('1,2,S0 4,6,S0');
    at.drop(board);
    board.clear();
    at.drop(board);
    assert.equal(at.mostParts, 2);
  });

  it('play_with_a_layout_for_each_drop_moves_parts_between_drops', () => {
    const l = TW.parseLevels(TEXT.replace('marbles: 2 need 2', 'marbles: 3 need 1'))[0];
    const missed = TW.play(l, ['', '', '']);
    assert.equal(missed.scored, 0);
    assert.equal(missed.dropped, 3);
    const fixed = TW.play(l, ['', '1,3,S0 4,7,S0']);
    assert.equal(fixed.lost, 1);
    assert.equal(fixed.scored, 1);
    assert.equal(fixed.dropped, 2);
    assert.equal(fixed.won, true);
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

  it('saved_progress_loaded_keeps_bests_and_sound_but_no_layouts', () => {
    const p = new TW.Progress({ layouts: { a: '1,1,S0' } }); // saved by an earlier version
    p.recordSolve('a', 2);
    p.sound = false;
    const back = new TW.Progress(JSON.parse(JSON.stringify(p)));
    assert.equal(back.best.a, 2);
    assert.equal(back.layouts, undefined);
    assert.equal(JSON.stringify(back).includes('1,1,S0'), false);
    assert.equal(back.sound, false);
  });

  it('parts_compared_to_par_give_three_two_or_one_stars', () => {
    assert.equal(TW.stars(2, 3), 3);
    assert.equal(TW.stars(3, 3), 3);
    assert.equal(TW.stars(5, 3), 2);
    assert.equal(TW.stars(6, 3), 1);
  });
});
