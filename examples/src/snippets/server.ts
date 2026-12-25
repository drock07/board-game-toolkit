// The server guide's room: one table, and the few decisions that are yours.
// No server here: `user` stands in for your sign-in, `store` for your
// database, and the test plays the sockets.
import {
  load,
  save,
  type Game,
  type PlayerId,
} from "@drock07/board-game-toolkit-engine";
import {
  GameTable,
  type SocketLike,
} from "@drock07/board-game-toolkit-engine/table";

export interface User {
  id: PlayerId;
  name: string;
}

// #region join
/** Someone opened a socket. `user` comes from your sign-in, never from a message. */
export function join<V, Actions>(
  table: GameTable<V, Actions>,
  socket: SocketLike,
  user: User,
) {
  table.connect(socket, { player: user.id, name: user.name });
}
// #endregion join

// #region start
/** The first to join starts the game, once there are enough players. */
export function start<V, Actions>(table: GameTable<V, Actions>, user: User) {
  const { min, max } = table.game.spec.players;
  const { players, started } = table;
  if (started) return "The game has already started";
  if (players[0]?.id !== user.id) return `Only ${players[0]?.name} can start`;
  if (players.length < min || players.length > max)
    return `This game takes ${min} to ${max} players`;
  table.start();
  return undefined;
}
// #endregion start

// #region save
export interface Store {
  write(saved: { game: string; players: User[] }): void;
}

/** Saves after every move. */
export function persist<V, Actions>(
  table: GameTable<V, Actions>,
  store: Store,
) {
  table.subscribe(() => {
    if (!table.started) return;
    store.write({
      game: save(table.game, table.state),
      players: table.players.map(({ id, name }) => ({ id, name: name ?? id })),
    });
  });
}

/** Opens a saved game, e.g. after the server restarts. */
export function reopen<V, Actions>(
  game: Game<V, Actions>,
  saved: { game: string; players: User[] },
) {
  return new GameTable(game, {
    state: load(game, saved.game),
    players: saved.players,
  });
}
// #endregion save
