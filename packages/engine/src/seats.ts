import { RulesError } from "./errors.js";
import type { PlayerId } from "./types.js";

/**
 * The player `by` seats after `player`, going around the table; before them
 * when `by` is negative. Works on any list in seat order: `s.players`,
 * `tx.players` or `view.players`. Throws on a player who isn't in it.
 *
 * It only looks at seats: a `turns` with an `order` or `among` may give the
 * next turn to someone else.
 *
 * @example
 * tx.cause(attack, { target: nextPlayer(tx.players, actor) });
 * nextPlayer(s.players, actor, -1); // the seat before
 */
export function nextPlayer(
  players: readonly PlayerId[],
  player: PlayerId,
  by = 1,
): PlayerId {
  const seat = players.indexOf(player);
  if (seat < 0) throw new RulesError(`Unknown player "${player}"`);
  const n = players.length;
  return players[(((seat + by) % n) + n) % n]!;
}
