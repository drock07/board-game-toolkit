import { viewEntities } from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { fuzz } from "@drock07/board-game-toolkit-engine/testing";
import { GameScreen } from "@drock07/board-game-toolkit-react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { card, choose, down, rockPaperScissors } from "./reveal";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

test("the reveal waits for the slower screen, and starts on both together", async () => {
  const table = new GameTable(rockPaperScissors, { players: ["ann", "bob"] });
  const open = (me: string, ms: number) => {
    const screen = GameScreen.connect(table, { seats: [me] });
    screen.subscribe(() => {});
    const at: number[] = [];
    screen.on(me, "created", () => wait(ms));
    screen.on(me, "flipped", () => void at.push(Date.now()));
    const sees = (p: string) =>
      viewEntities(screen.getSeat(me).view, down.of(p)).filter(card.is).length;
    return { screen, at, sees };
  };
  const ann = open("ann", 0);
  const bob = open("bob", 400);
  await vi.advanceTimersByTimeAsync(0);
  void ann.screen.submit(choose.by("ann", { shape: "rock" }));
  void bob.screen.submit(choose.by("bob", { shape: "paper" }));
  await vi.advanceTimersByTimeAsync(100);
  // The game is over, but Ann's screen doesn't know: Bob's is still animating
  expect(table.state.status).toBe("finished");
  expect(ann.screen.getSnapshot()).toMatchObject({
    playing: false,
    waitingFor: ["bob"],
    actors: [],
  });
  expect(ann.sees("bob")).toBe(0);
  expect(ann.screen.getSeat("ann").view.status).toBe("running");
  await vi.advanceTimersByTimeAsync(1000);
  expect(ann.at).toHaveLength(2);
  expect(ann.at).toEqual(bob.at);
  expect(ann.sees("bob")).toBe(1);
  expect(ann.screen.getSeat("ann").view.vars.winner).toBe("bob");
  expect(ann.screen.getSnapshot().waitingFor).toEqual([]);
});

test("the game plays the same with no screens", () => {
  const { failures, finished } = fuzz(rockPaperScissors, {
    seeds: 20,
    players: ["ann", "bob"],
    maxInputs: 5,
  });
  expect([failures, finished]).toEqual([[], 20]);
});
