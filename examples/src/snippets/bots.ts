// The Bots guide's sample: a Roll Five bot that reads its view and asks
// what it may do.
import type { GameInput } from "@drock07/board-game-toolkit-engine";
import { randomMove } from "@drock07/board-game-toolkit-engine/generate";
import type { SyncBot } from "@drock07/board-game-toolkit-engine/testing";
import { roll, score, type rollFive } from "../games/roll-five";
import {
  CATEGORIES,
  scoreFor,
  type Category,
  type Vars,
} from "../games/roll-five/game";

// #region greedy
/**
 * Scores the best category for its dice, rolling again first if the best is
 * worth less than 20 and it has a roll left.
 */
export const greedyBot: SyncBot<Vars, GameInput<typeof rollFive>> = ({
  view,
  player,
  random,
  moves,
  can,
}) => {
  const open = CATEGORIES.filter((category) => can(score, { category }));
  // The first answer of a turn must be a roll; between games, "again"
  if (!open.length) return randomMove(moves, random);

  const value = (c: Category) => scoreFor(c, view.vars.dice);
  const best = open.reduce((a, b) => (value(b) > value(a) ? b : a));
  return value(best) < 20 && can(roll)
    ? roll.by(player)
    : score.by(player, { category: best });
};
// #endregion greedy
