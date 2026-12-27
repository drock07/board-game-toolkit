// The ranges sections of the action args and bots guides: a range that
// depends on the arg beside it, and a bot that chooses a number.
import {
  defaultNodes,
  define,
  range,
  type GameInput,
} from "@drock07/board-game-toolkit-engine";
import { randomMove } from "@drock07/board-game-toolkit-engine/generate";
import type { SyncBot } from "@drock07/board-game-toolkit-engine/testing";
import { placeBet, type blackjack } from "../games/blackjack";
import type { Vars as BlackjackVars } from "../games/blackjack/game";

interface Vars {
  stacks: number[];
}

const { rules, action, loop, turns, prompt, step, seq } =
  define<Vars>().withNodes(defaultNodes);

// #region take
export const take = action("take", {
  legal: (s) =>
    s.vars.stacks.map((size, stack) => ({ stack, count: range(1, size) })),
  execute(tx, { stack, count }) {
    tx.vars.stacks[stack]! -= count;
  },
});
// #endregion take

/** Nim: take from one stack a turn, until they're all empty. */
export const nim = rules({
  players: 2,
  setup: (tx) => void (tx.vars = { stacks: [3, 5, 7] }),
  flow: seq(
    loop(
      { until: (s) => s.vars.stacks.every((n) => n === 0) },
      turns(
        { until: (s) => s.vars.stacks.every((n) => n === 0) },
        prompt({ label: "Take from a stack" }, take),
      ),
    ),
    step((tx) => tx.end()),
  ),
});

// #region bot
export const cautious: SyncBot<BlackjackVars, GameInput<typeof blackjack>> = ({
  player,
  random,
  moves,
  range,
}) => {
  const bet = range(placeBet, "amount");
  if (bet)
    return placeBet.by(player, {
      amount: Math.max(bet.min, Math.floor(bet.max / 10)),
    });
  return randomMove(moves, random);
};
// #endregion bot
