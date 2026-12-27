// @vitest-environment jsdom
import { randomBot } from "@drock07/board-game-toolkit-engine";
import { allMoves } from "@drock07/board-game-toolkit-engine/generate";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { GameScreen, useSeat } from "@drock07/board-game-toolkit-react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { placeMark, ticTacToe } from "../games/tic-tac-toe";
import { HotSeat, openHighCard, useTurnHolder } from "./HotSeat";

afterEach(cleanup);

const click = (name: RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

test("the hand is covered until the next player takes the screen", async () => {
  render(<HotSeat screen={openHighCard("s1")} />);
  screen.getByRole("region", { name: "ann's hand" });
  await click(/^Play /);
  // Nobody's hand is showing, but the public table still is
  await screen.findByRole("button", { name: "Pass to bob" });
  expect(screen.queryByRole("region")).toBeNull();
  screen.getByText(/^ann played \d+$/);
  await click(/^Pass to bob/);
  screen.getByRole("region", { name: "bob's hand" });
  await click(/^Play /);
  await screen.findByRole("button", { name: "Pass to ann" });
});

const bot = randomBot("p2");
const follow = (p2: "p2" | { id: string; controller: typeof bot }) => {
  const table = new GameTable(ticTacToe, {
    players: ["p1", p2],
    seed: "a",
    botDelay: 0,
  });
  const game = GameScreen.connect(table);
  return renderHook(() => useSeat(game, useTurnHolder(game))).result;
};

test("useTurnHolder follows the turn, and never to a bot", async () => {
  const seat = follow("p2");
  for (let i = 0; i < 4; i++) {
    const mover = seat.current.player;
    await act(async () => {
      await seat.current.submit(
        allMoves(seat.current.moves).find(placeMark.is)!,
      );
    });
    await waitFor(() => expect(seat.current.player).not.toBe(mover));
  }

  const solo = follow({ id: "p2", controller: bot });
  await waitFor(() => expect(solo.current.moves.length).toBeGreaterThan(0));
  await act(async () => {
    await solo.current.submit(allMoves(solo.current.moves).find(placeMark.is)!);
  });
  expect(solo.current.player).toBe("p1");
});
