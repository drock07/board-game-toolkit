// @vitest-environment jsdom
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { fuzz } from "@drock07/board-game-toolkit-engine/testing";
import { GameScreen } from "@drock07/board-game-toolkit-react";
import {
  act,
  cleanup,
  fireEvent,
  screen as page,
  render,
} from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { Battle } from "./BattlePage";
import { Draft } from "./DraftPage";
import { battle } from "./battle";
import { draft, take } from "./draft";

afterEach(cleanup);
const button = (name: string | RegExp) =>
  page.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string | RegExp) =>
  act(async () => void fireEvent.click(button(name)));
const lit = () =>
  page
    .getAllByRole<HTMLButtonElement>("button")
    .filter((b) => !b.disabled)
    .map((b) => b.textContent);

test("the draft fuzzes clean", () => {
  const report = fuzz(draft, {
    seeds: 50,
    players: ["a", "b"],
    maxInputs: 200,
  });
  expect(report.failures).toEqual([]);
});

describe("pages", () => {
  test("a card lights its targets, and one without a target plays at once", async () => {
    const table = new GameTable(battle, { players: ["p1"], seed: "s" });
    render(<Battle screen={GameScreen.connect(table)} />);
    expect(lit()).toEqual(["s1", "f1", "b1", "s2"]);
    await click("f1");
    expect(lit()).toEqual(["bat 5", "s1", "f1", "b1", "s2"]);
    await click("s1");
    expect(lit()).toEqual(["rat 10", "bat 5", "s1", "f1", "b1", "s2"]);
    await click(/rat/);
    // One energy gone: s2 costs 3. The rat is now low enough to finish
    expect(lit()).toEqual(["f1", "b1"]);
    await click("b1");
    expect(table.state.vars.block).toBe(5);
    await click("f1");
    expect(lit()).toEqual(["rat 4", "bat 5", "f1"]);
  });

  test("the draft can be picked in either order", async () => {
    const table = new GameTable(draft, { players: ["a", "b"], seed: "s" });
    render(<Draft screen={GameScreen.connect(table)} player="a" />);
    await click("line 1");
    await click("blue from 0");
    expect(table.state.vars.lines.a![1]).toEqual({ color: "blue", count: 2 });
    await act(async () => {
      table.submit(take.by("b", { factory: 0, color: "red", line: 0 }));
    });
    // Line 1 is full, so it's out whatever you take
    expect(lit()).toEqual(["gold from 1", "red from 1", "line 0", "line 2"]);
    await click("gold from 1");
    await click("line 2");
    expect(table.state.vars.lines.a![2]).toEqual({ color: "gold", count: 1 });
  });
});
