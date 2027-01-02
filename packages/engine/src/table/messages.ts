import type { Moves } from "../describe.js";
import type { PlayerId, View, ViewEvent } from "../types.js";

/** Whose eyes: a player's seat, or `"spectator"`, who sees only what's public. */
export type Viewer = PlayerId;

/** A player at the table. */
export interface Player {
  /** Permanent: the game's rules and saves use it. */
  id: PlayerId;
  /** For display only. */
  name?: string;
  /** Whether a bot plays the seat. */
  bot: boolean;
}

/**
 * A player's display name, or their id if they have none. An id that isn't
 * in the list, like `"spectator"`, comes back as it is.
 *
 * @example
 * `${playerName(players, view.vars.winner)} wins!`
 */
export function playerName(
  players: readonly Pick<Player, "id" | "name">[],
  id: Viewer,
): string {
  return players.find((p) => p.id === id)?.name ?? id;
}

/**
 * One engine event, as each seat of a connection sees it. Seats that can't
 * see it are left out, and so is a step nobody on the connection can see.
 */
export type Step<V> = Record<Viewer, ViewEvent<V>>;

/** What a table sends a screen. Plain JSON. */
export type TableMessage<V = unknown, I = unknown> =
  /** The game hasn't started: who has joined, and which seats this connection has. */
  | { type: "waiting"; players: Player[]; seats: Viewer[] }
  /** The game started or restarted, or you joined one: everything to begin from. */
  | {
      type: "start";
      part: number;
      players: Player[];
      seats: Viewer[];
      views: Record<Viewer, View<V>>;
    }
  /** What a move did, or some of it: a `sync` event starts a new part. Numbered in order. */
  | { type: "part"; part: number; steps: Step<V>[] }
  /** Moves are open once `part` has played: who may act, and each seat's legal moves, described. */
  | {
      type: "open";
      part: number;
      actors: PlayerId[];
      moves: Record<Viewer, Moves<I>>;
    }
  /** No move is accepted until these seats' screens catch up, after everyone acted at once. Ends with `open`. */
  | { type: "holding"; for: Viewer[] }
  /** The answer to a `submit`, with why it was rejected, if it was. */
  | { type: "answer"; id: number; reason?: string };

/** What a screen sends its table. Plain JSON. */
export type ScreenMessage<I = unknown> =
  | { type: "submit"; id: number; input: I }
  /** The screen has finished showing everything up to `part`. */
  | { type: "played"; part: number }
  /** Nothing is showing the screen, so don't wait for it until its next `played`. */
  | { type: "paused" };

/**
 * A standard WebSocket, as far as a table or screen uses one: a browser's,
 * the `ws` package's, Deno's or a Cloudflare Worker's.
 */
export interface SocketLike {
  send(data: string): void;
  addEventListener(
    type: "message",
    listener: (event: { data: unknown }) => void,
  ): void;
  addEventListener(type: "close", listener: () => void): void;
}

/** @internal */
export const isSocket = (x: object): x is SocketLike =>
  typeof (x as Partial<SocketLike>).addEventListener === "function";

/** Calls `receive` with each JSON message a socket gets, ignoring anything else. @internal */
export function listen(
  socket: SocketLike,
  receive: (message: unknown) => void,
): void {
  socket.addEventListener("message", ({ data }) => {
    if (typeof data !== "string") return;
    let message: unknown;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    receive(message);
  });
}
