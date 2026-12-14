'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const TW = require('../js/engine.js');
const levels = TW.parseLevels(require('../js/levels.js'));

describe('built-in puzzles', () => {
  it('puzzle_list_loaded_has_sixteen_with_unique_names_and_hints', () => {
    assert.equal(levels.length, 16);
    assert.equal(new Set(levels.map((l) => l.name)).size, levels.length);
    for (const l of levels) assert.ok(l.hint.length > 0, `${l.name} has no hint`);
  });

  for (const level of levels) {
    describe(level.name, () => {
      it('stored_solution_played_gets_enough_marbles_in', () => {
        const sim = TW.play(level, level.solution, 120);
        assert.ok(sim.won, `${sim.scored}/${sim.total}, need ${level.need}`);
      });

      it('board_with_no_parts_played_is_not_solved', () => {
        const sim = TW.play(level, '', 120);
        assert.equal(sim.won, false, 'solves itself with no parts placed');
        assert.ok(sim.scored < level.need);
      });

      it('stored_solution_counted_uses_no_more_parts_than_par', () => {
        const board = new TW.Board(level);
        board.apply(level.solution);
        assert.ok(board.partsUsed() > 0);
        assert.ok(board.partsUsed() <= level.par, `uses ${board.partsUsed()}, par ${level.par}`);
      });

      it('map_read_has_hopper_basket_and_enough_marbles', () => {
        const board = new TW.Board(level);
        const hoppers = board.cellsOf(TW.TILE.HOPPER).length;
        assert.ok(hoppers > 0);
        assert.ok(board.cellsOf(TW.TILE.GOAL).length > 0);
        assert.ok(level.need <= hoppers * level.perHopper);
        assert.ok(Object.keys(level.parts).length > 0);
      });
    });
  }
});
