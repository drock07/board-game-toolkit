/**
 * Whole moves from a description of them: list every one, or pick one at
 * random. Optional: the engine doesn't need it to run a game, and it needs
 * nothing from the engine but the description.
 *
 * @module @drock07/board-game-toolkit-engine/generate
 */
import { entrySize, expandEntry, fillEntry, type Moves } from "./describe.js";
import type { Random } from "./rng.js";
import type { RawInput } from "./types.js";

/** How many legal moves there are, without listing them. */
export const countMoves = (moves: Moves<never> | Moves): number =>
  moves.reduce((n, m) => n + entrySize(m.args), 0);

/**
 * Every legal move, ready to submit. Throws if there are more than `limit`,
 * 10,000 unless you say: a wide range has too many to be worth listing.
 */
export function allMoves<I = RawInput>(
  moves: Moves<I>,
  { limit = 10_000 }: { limit?: number } = {},
): I[] {
  const count = countMoves(moves as Moves<never>);
  if (count > limit)
    throw new RangeError(
      `There are ${count} legal moves, over the limit of ${limit}`,
    );
  return moves.flatMap((m) =>
    expandEntry(m.args).map((args) => ({ ...m, args }) as I),
  );
}

/**
 * A random legal move, ready to submit: an action first, so one with
 * thousands of moves doesn't crowd out the rest, then any of its moves
 * equally. Throws if there are none.
 */
export function randomMove<I = RawInput>(moves: Moves<I>, random: Random): I {
  const action = random.pick([...new Set(moves.map((m) => m.action))]);
  const mine = moves.filter((m) => m.action === action);
  const counts = mine.map((m) => entrySize(m.args));
  let at =
    mine.length === 1
      ? 0
      : random.float() * counts.reduce((sum, n) => sum + n, 0);
  let i = 0;
  while (i < mine.length - 1 && at >= counts[i]!) at -= counts[i++]!;
  const chosen = mine[i]!;
  return {
    ...chosen,
    args: fillEntry(chosen.args, (n) => random.int(n)),
  } as I;
}
