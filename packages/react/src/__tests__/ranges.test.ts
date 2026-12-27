// A move with a range reaches the seat that may make it, and a bot can play it.
import {
  defaultNodes,
  define,
  randomBot,
  range,
} from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GameScreen } from "../screen.js";

const { rules, action, loop, turns, prompt } = define<{ pot: number }>({
  zones: [],
}).withNodes(defaultNodes);
const bet = action("bet", {
  enumerate: () => [{ amount: range(1, 100) }],
  execute: (tx, { amount }) => void (tx.vars.pot += amount),
});
const game = rules({
  players: 2,
  setup: (tx) => {
    tx.vars = { pot: 0 };
  },
  flow: loop({}, turns({ rounds: 1 }, prompt(bet))),
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("a seat gets its bounds, and a bot with only ranges still moves", async () => {
  const table = new GameTable(game, {
    players: ["you", { id: "bot", controller: randomBot("b") }],
    seed: "s",
    botDelay: 10,
  });
  const screen = GameScreen.connect(table);
  screen.subscribe(() => {});
  await vi.advanceTimersByTimeAsync(0);

  const you = screen.getSeat("you");
  expect(you.legal).toEqual([]);
  expect(you.ranges.find(bet.isRanged)?.args.amount).toMatchObject({
    min: 1,
    max: 100,
  });
  expect(screen.getSeat("bot").ranges).toEqual([]);
  expect(screen.getSnapshot().actors).toEqual(["you"]);

  expect(await screen.submit(bet.by("you", { amount: 101 }))).toBe(
    '"amount" must be a whole number from 1 to 100',
  );
  expect(await screen.submit(bet.by("you", { amount: 37 }))).toBeUndefined();
  await vi.advanceTimersByTimeAsync(0);
  expect(table.state.vars.pot).toBe(37);
  expect(screen.getSeat("you").ranges).toEqual([]);

  await vi.advanceTimersByTimeAsync(20);
  expect(table.state.vars.pot).toBeGreaterThan(37);
  expect(screen.getSeat("you").ranges).toHaveLength(1);
});
