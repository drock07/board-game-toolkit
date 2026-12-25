/**
 * The React package: `useScreen`, `useSeat`, `useGameEvent`, `useGameEffect`,
 * and the framework-free `GameScreen` they read.
 *
 * @module @drock07/board-game-toolkit-react
 */
export {
  useGameEffect,
  useGameEvent,
  useScreen,
  useSeat,
  useTableState,
} from "./hooks.js";
export type { UseSeatResult } from "./hooks.js";
export { GameScreen } from "./screen.js";
export type {
  Channel,
  EventHandler,
  EventOfType,
  EventType,
  GameScreenOptions,
  ScreenOf,
  ScreenSnapshot,
  SeatSnapshot,
} from "./screen.js";
