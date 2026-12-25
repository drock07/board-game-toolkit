// @vitest-environment jsdom
import { randomBot } from "@drock07/board-game-toolkit-engine";
import { useGame } from "@drock07/board-game-toolkit-react";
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
import { again, placeMark, ticTacToe } from "../games/tic-tac-toe";
import { HotSeat, useFollowTurn } from "./HotSeat";

afterEach(cleanup);

const click = (name: RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

test("the hand is covered until the next player takes the screen", async () => {
  render(<HotSeat seed="s1" />);
  screen.getByRole("region", { name: "ann's hand" });
  await click(/^Play /);
  // Nobody's hand is showing
  const pass = await screen.findByRole("button", { name: "Pass to bob" });
  expect(screen.queryByRole("region")).toBeNull();
  expect(pass).toBeTruthy();
  await click(/^Pass to bob/);
  screen.getByRole("region", { name: "bob's hand" });
  await click(/^Play /);
  await screen.findByRole("button", { name: "Pass to ann" });
});

test("useFollowTurn moves the viewer with the turn, and never to a bot", async () => {
  const { result } = renderHook(() => {
    const g = useGame(ticTacToe, {
      players: ["p1", "p2"],
      seed: "a",
    });
    useFollowTurn(g);
    return g;
  });
  for (let i = 0; i < 4; i++) {
    const g = result.current;
    expect(g.actors).toEqual([g.viewer]);
    const mover = g.viewer;
    await act(async () => {
      g.submit(g.legal.find(placeMark.is)!);
    });
    await waitFor(() => expect(result.current.viewer).not.toBe(mover));
  }

  const solo = renderHook(() => {
    const g = useGame(ticTacToe, {
      players: ["p1", { id: "p2", controller: randomBot("p2") }],
      seed: "a",
      botDelay: 0,
    });
    useFollowTurn(g);
    return g;
  });
  await waitFor(() =>
    expect(solo.result.current.legal.length).toBeGreaterThan(0),
  );
  await act(async () => {
    solo.result.current.submit(
      solo.result.current.legal.find((i) => !again.is(i))!,
    );
  });
  expect(solo.result.current.viewer).toBe("p1");
});
