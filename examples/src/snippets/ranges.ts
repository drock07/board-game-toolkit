// The ranges sections of the action args and bots guides: a range that
// depends on the arg beside it, and a bot that chooses a number.
import {
  defaultNodes,
  define,
  range,
  type GameInput,
} from "@drock07/board-game-toolkit-engine";
import type { SyncBot } from "@drock07/board-game-toolkit-engine/testing";
import { next, placeBet, type blackjack } from "../games/blackjack";
import type { Vars as BlackjackVars } from "../games/blackjack/game";

interface Vars {
  stacks: number[];
}

const { rules, action, loop, turns, prompt, step, seq } =
  define<Vars>().withNodes(defaultNodes);

// #region take
export const take = action("take", {
  enumerate: (s) =>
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
export const cautious: SyncBot<BlackjackVars, GameInput<typeof blackjack>> = (
  legal,
  { player, random, ranges },
) => {
  const bet = ranges.find(placeBet.isRanged);
  if (bet) {
    const { min, max } = bet.args.amount;
    return placeBet.by(player, { amount: Math.max(min, Math.floor(max / 10)) });
  }
  return legal.find(next.is) ?? random.pick(legal);
};
// #endregion bot
