import type {
  EffectRef,
  InputOf,
  PlayerId,
  State,
  View,
} from "@drock07/board-game-toolkit-engine";
import type {
  GameTable,
  Viewer,
} from "@drock07/board-game-toolkit-engine/table";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type {
  EventHandler,
  EventType,
  GameScreen,
  ScreenSnapshot,
  SeatSnapshot,
} from "./screen.js";

/**
 * What a screen shows that isn't one seat's: whether the game has started,
 * the players, who may act, and whether events are playing back.
 */
export function useScreen<V, Actions>(
  screen: GameScreen<V, Actions>,
): ScreenSnapshot {
  return useSyncExternalStore(
    screen.subscribe,
    screen.getSnapshot,
    // The same snapshot on the server, so server rendering shows the opening state
    screen.getSnapshot,
  );
}

/** A seat's snapshot, with what's needed to play and listen as that seat. */
export interface UseSeatResult<V, Actions> extends SeatSnapshot<V, Actions> {
  /**
   * Makes a move as this seat's player. Resolves with why it was rejected, or
   * undefined if it was played.
   *
   * @example
   * seat.play(pass);
   * seat.play(placeMark, { index: 4 }); // the same args as `can`
   */
  play: <Args extends readonly unknown[]>(
    action: {
      readonly by: (player: PlayerId, ...args: Args) => InputOf<Actions>;
    },
    ...args: Args
  ) => Promise<string | undefined>;
  /** Plays an input you already have, such as one from `allMoves`. Resolves as `play` does. */
  submit: GameScreen<V, Actions>["submit"];
  /** The screen it's on. */
  screen: GameScreen<V, Actions>;
}

/**
 * One seat's view, legal moves and events, by player id or `"spectator"`.
 * Use it for as many seats as you like at once, and pass another `player`
 * to show another seat. Throws until the screen's status is `"started"`.
 *
 * @example
 * function Hand({ player }: { player: PlayerId }) {
 *   const seat = useSeat(screen, player);
 *   useGameEvent(seat, "moved", () => wait(300));
 *   ...
 * }
 */
export function useSeat<V, Actions>(
  screen: GameScreen<V, Actions>,
  player: Viewer,
): UseSeatResult<V, Actions> {
  const read = () => screen.getSeat(player);
  const snapshot = useSyncExternalStore(screen.subscribe, read, read);
  const play = useCallback<UseSeatResult<V, Actions>["play"]>(
    (action, ...args) => screen.submit(action.by(player, ...args)),
    [screen, player],
  );
  return useMemo(
    () => ({ ...snapshot, play, submit: screen.submit, screen }),
    [screen, snapshot, play],
  );
}

/**
 * The table's full state, with nothing hidden: for devtools and inspectors.
 * It's ahead of what screens show while events play back. Render the game
 * from `useSeat`.
 */
export function useTableState<V, Actions>(
  table: GameTable<V, Actions>,
): State<V> {
  const read = () => table.state;
  return useSyncExternalStore(table.subscribe, read, read);
}

/** Keeps the latest handler without re-registering it on every render. */
function useLatest<F>(fn: F) {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  return latest;
}

/** What `useGameEvent` listens to: a seat, as `useSeat` returns it. */
type ListenTo<V, Actions> = {
  screen: GameScreen<V, Actions>;
  player: PlayerId;
};

/**
 * Runs `handler` as each of the seat's events of `type` plays back (`"*"`
 * for all), with the displayed view, which already includes it. Any number
 * of components can listen, to any seats: the screen plays one event at a
 * time and waits for every returned promise before the next, so animations
 * can finish. Return nothing to not be waited for. The handler may change
 * between renders without re-registering.
 */
export function useGameEvent<V, Actions, K extends EventType | "*">(
  seat: ListenTo<V, Actions>,
  type: K,
  handler: EventHandler<V, K>,
): void {
  const latest = useLatest(handler);
  const { screen, player } = seat;
  useEffect(
    () => screen.on(player, type, (event, view) => latest.current(event, view)),
    [screen, player, type, latest],
  );
}

/**
 * Runs `handler` with an effect's data each time the seat sees it caused,
 * as it plays back: `useGameEffect(seat, damage, (d) => shake(d.to))`. Typed
 * by the effect. Playback waits for a returned promise, as with
 * `useGameEvent`.
 */
export function useGameEffect<V, Actions, T>(
  seat: ListenTo<V, Actions>,
  effect: EffectRef<T>,
  handler: (data: T, view: View<V>) => void | Promise<void>,
): void {
  const { name } = effect;
  const latest = useLatest(handler);
  const { screen, player } = seat;
  useEffect(
    () =>
      screen.on(player, "effect", (event, view) =>
        event.name === name ? latest.current(event.data as T, view) : undefined,
      ),
    [screen, player, name, latest],
  );
}
