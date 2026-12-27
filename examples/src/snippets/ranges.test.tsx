// @vitest-environment jsdom
import {
  ask,
  check,
  describeMoves,
  init,
} from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import {
  applyOrThrow,
  fuzz,
  playBots,
} from "@drock07/board-game-toolkit-engine/testing";
import { GameScreen } from "@drock07/board-game-toolkit-react";
import {
  act,
  cleanup,
  fireEvent,
  screen as page,
  render,
} from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { blackjack, placeBet } from "../games/blackjack";
import { BetForm } from "./BetForm";
import { cautious, nim, take } from "./ranges";

afterEach(cleanup);

test("how many you may take depends on the stack", () => {
  const players = ["a", "b"];
  let s = init(nim, { players, seed: "s" });
  expect(check(nim, s, take.by("a", { stack: 2, count: 7 }))).toBe(true);
  expect(check(nim, s, take.by("a", { stack: 0, count: 7 }))).toBe(
    '"count" must be a whole number from 1 to 3',
  );
  s = applyOrThrow(nim, s, take.by("a", { stack: 0, count: 3 }));
  // An empty stack isn't offered
  const { can } = ask(describeMoves(nim, s, "b"));
  expect([0, 1, 2].filter((stack) => can(take, { stack }))).toEqual([1, 2]);
  const report = fuzz(nim, { seeds: 30, players, maxInputs: 20 });
  expect(report).toMatchObject({ failures: [], finished: 30 });
});

test("the cautious bot bets a tenth", () => {
  const { inputs } = playBots(blackjack, {
    players: ["p1"],
    seed: "s",
    bots: cautious,
    maxInputs: 20,
  });
  expect(inputs[0]).toEqual(placeBet.by("p1", { amount: 10 }));
  expect(inputs.filter(placeBet.is).length).toBeGreaterThan(1);
});

test("the form shows the limit, explains a bad bet and plays a good one", async () => {
  const table = new GameTable(blackjack, { players: ["p1"], seed: "s" });
  render(<BetForm screen={GameScreen.connect(table)} />);
  const box = page.getByLabelText("Your bet, up to 100");
  const bet = async (value: string) => {
    fireEvent.change(box, { target: { value } });
    await act(async () => {
      fireEvent.click(page.getByRole("button", { name: "Bet" }));
    });
  };
  await bet("101");
  expect(page.getByRole("alert").textContent).toBe(
    '"amount" must be a whole number from 1 to 100',
  );
  await bet("37");
  expect(table.state.vars.bet).toBe(37);
});
