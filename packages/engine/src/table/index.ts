/**
 * The table: a running game that screens connect to, on one device or over
 * a network.
 *
 * @module @drock07/board-game-toolkit-engine/table
 */
export { isSocket, listen, playerName } from "./messages.js";
export type {
  Player,
  ScreenMessage,
  SocketLike,
  Step,
  TableMessage,
  Viewer,
} from "./messages.js";
export { GameTable } from "./table.js";
export type {
  Bot,
  BotTurn,
  ConnectOptions,
  Controller,
  GameTableOptions,
  PlayerSeat,
  TableClient,
} from "./table.js";
