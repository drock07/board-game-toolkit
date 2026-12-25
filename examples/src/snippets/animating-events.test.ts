// The Animating events guide's claims, on a screen without React: events play
// back one at a time, the view lags the table until they're done, and the
// flow event is where what nodes show (`view.shown`) catches up.
import { turnNode, view as viewOf } from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { GameScreen } from "@drock07/board-game-toolkit-react";
import { expect, test, vi } from "vitest";
import { roll, rollFive } from "../games/roll-five";

test("events play back one at a time, and the flow event updates what nodes show", async () => {
  // #region screen
  const table = new GameTable(rollFive, { players: ["p1"], seed: "anim" });
  const screen = GameScreen.connect(table);
  const seen: string[] = [];
  screen.on("p1", "*", async (event, view) => {
    // The view already includes this event; the roll count is the turn's
    const rolls = turnNode.shown(view)?.counts.roll ?? 0;
    seen.push(`${event.type}: ${view.vars.dice.length} dice, ${rolls} rolls`);
    await new Promise((r) => setTimeout(r, 10)); // an animation
  });
  // Playback runs while something is subscribed
  const unsubscribe = screen.subscribe(() => {
    /* render screen.getSeat("p1") */
  });

  await screen.submit(roll.by("p1"));
  // The first event (the vars) is on screen, and its handler is running. The
  // rest wait for it.
  screen.getSnapshot().playing; // true
  // #endregion screen
  const { playing, actors } = screen.getSnapshot();
  const during = screen.getSeat("p1");
  expect([playing, actors]).toEqual([true, []]);
  expect(during.view.vars.dice).toHaveLength(5);
  expect(turnNode.shown(during.view)?.counts.roll ?? 0).toBe(0);
  expect(seen).toEqual(["vars: 5 dice, 0 rolls"]);
  expect(during.view.waiting).toEqual([]);
  expect(during.legal).toEqual([]);
  expect(turnNode.shown(viewOf(rollFive, table.state, "p1"))?.counts.roll).toBe(
    1,
  );

  await vi.waitFor(() => expect(screen.getSnapshot().playing).toBe(false));
  // The vars arrive first; the turn's count catches up with the flow event
  expect(seen).toEqual(["vars: 5 dice, 0 rolls", "flow: 5 dice, 1 rolls"]);
  const after = screen.getSeat("p1");
  expect(after.view.waiting).toEqual([
    { label: "Roll or score", actors: ["p1"] },
  ]);
  expect(after.legal.length).toBeGreaterThan(0);
  unsubscribe();
});

test("events with no handler apply without waiting", async () => {
  const table = new GameTable(rollFive, { players: ["p1"], seed: "quiet" });
  const screen = GameScreen.connect(table);
  screen.subscribe(() => {});
  await screen.submit(roll.by("p1"));
  await vi.waitFor(() => expect(screen.getSnapshot().playing).toBe(false));
  const { view } = screen.getSeat("p1");
  expect(view.vars.dice).toHaveLength(5);
  expect(turnNode.shown(view)?.counts.roll).toBe(1);
});
