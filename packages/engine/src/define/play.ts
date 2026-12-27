// The engine entry points, typed by the game's actions.
import {
  actors as actorsOf,
  check as checkInput,
  legalInputs as legal,
  legalMoves as moves,
  apply as run,
  init as start,
  current as whose,
  type InitOptions,
} from "../play.js";
import type { RangedInput } from "../ranges.js";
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

/** Every input `player` could give now, or every actor's when no player is given. */
export function legalInputs<V, Actions>(
  game: Game<V, Actions>,
  state: State<V>,
  player?: PlayerId,
): InputOf<Actions>[] {
  return legal(game, state, player) as InputOf<Actions>[];
}

/**
 * What `player` could do now, or every actor when no player is given: `legal`
 * is ready to submit, and `ranges` holds the moves with a number to choose.
 */
export function legalMoves<V, Actions>(
  game: Game<V, Actions>,
  state: State<V>,
  player?: PlayerId,
): { legal: InputOf<Actions>[]; ranges: RangedInput[] } {
  return moves(game, state, player) as {
    legal: InputOf<Actions>[];
    ranges: RangedInput[];
  };
}

export const current = whose;
export const actors = actorsOf;
export const view = viewOf;
export const viewEvents = eventsFor;
export const replay = fold;
