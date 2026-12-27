// The engine entry points, typed by the game's actions.
import type { Moves } from "../describe.js";
import {
  actors as actorsOf,
  check as checkInput,
  describeMoves as described,
  apply as run,
  init as start,
  current as whose,
  type InitOptions,
} from "../play.js";
import type { Applied, PlayerId, State } from "../types.js";
import {
  viewEvents as eventsFor,
  replay as fold,
  view as viewOf,
} from "../views.js";
import type { Game, InputOf } from "./types.js";

// --- Typed engine entry points ---------------------------------------------

export function init<V, Actions>(
  game: Game<V, Actions>,
  opts: InitOptions,
): State<V> {
  return start(game, opts);
}

/** The new state and its events, or `{ ok: false, reason }` for an illegal input. */
export function apply<V, Actions>(
  game: Game<V, Actions>,
  state: State<V>,
  input: InputOf<Actions>,
): Applied<V> {
  return run(game, state, input);
}

export function check<V, Actions>(
  game: Game<V, Actions>,
  state: State<V>,
  input: InputOf<Actions>,
): true | string {
  return checkInput(game, state, input);
}

/**
 * What `player` may do now, or every actor when no player is given, as plain
 * data. Ask about it with `ask`, or make whole moves with
 * `/generate`'s `allMoves` and `randomMove`.
 */
export function describeMoves<V, Actions>(
  game: Game<V, Actions>,
  state: State<V>,
  player?: PlayerId,
): Moves<InputOf<Actions>> {
  return described(game, state, player) as Moves<InputOf<Actions>>;
}

export const current = whose;
export const actors = actorsOf;
export const view = viewOf;
export const viewEvents = eventsFor;
export const replay = fold;
