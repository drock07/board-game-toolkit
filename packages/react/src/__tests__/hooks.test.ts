// @vitest-environment jsdom
import { viewEntities } from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { act, renderHook } from "@testing-library/react";
import { createElement, StrictMode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import {
  useGameEffect,
  useGameEvent,
  useScreen,
  useSeat,
  useTableState,
} from "../hooks.js";
import { GameScreen } from "../screen.js";
import { drawGame, drew, hand } from "./games.js";

const open = () => {
  const table = new GameTable(drawGame, { players: ["p1", "p2"], seed: "s" });
  return { table, screen: GameScreen.connect(table) };
};

test("hooks show a seat and play its events, in StrictMode too", async () => {
  const { table, screen } = open();
  const moved: number[] = [];
  const effects: { by: string; count: number }[] = [];
  const { result } = renderHook(
    () => {
      const seat = useSeat(screen, "p1");
      useGameEvent(seat, "moved", (event, view) => {
        // Typed by the event type
        moved.push(
          event.entities.length,
          viewEntities(view, hand.of("p1")).length,
        );
      });
      // Typed by the effect: `d.count` is a number
      useGameEffect(
        seat,
        drew,
        (d) => void effects.push({ by: d.by, count: d.count }),
      );
      return { seat, ...useScreen(screen), state: useTableState(table) };
    },
    { wrapper: StrictMode },
  );
  expect(result.current.seat.legal.map((i) => i.action)).toEqual([
    "draw",
    "drawTwo",
  ]);
  await act(async () => {
    await result.current.seat.submit(drawGame.action("drawTwo").by("p1"));
  });
  expect(moved).toEqual([2, 2]);
  expect(effects).toEqual([{ by: "p1", count: 2 }]);
  const { seat, playing, actors, state } = result.current;
  expect(viewEntities(seat.view, hand.of("p1"))).toHaveLength(2);
  expect([playing, actors, state.inputs]).toEqual([false, ["p2"], 1]);
  expect(seat.log.map((e) => e.type)).toEqual(["moved", "effect", "flow"]);
});

test("passing another player shows that seat, and listens as it", async () => {
  const { screen } = open();
  const effects: unknown[] = [];
  const { result, rerender } = renderHook(
    ({ player }) => {
      const seat = useSeat(screen, player);
      useGameEffect(seat, drew, (d) => void effects.push(d.by));
      return seat;
    },
    { initialProps: { player: "p2" } },
  );
  await act(async () => {
    await result.current.submit(drawGame.action("draw").by("p1"));
  });
  // Whispered to p1, so p2 doesn't hear it
  expect(effects).toEqual([]);
  expect(result.current.legal).toHaveLength(2);
  rerender({ player: "p1" });
  expect(result.current.view.player).toBe("p1");
  expect(result.current.legal).toEqual([]);
  rerender({ player: "p2" });
  await act(async () => {
    await result.current.submit(drawGame.action("draw").by("p2"));
  });
  expect(effects).toEqual(["p2"]);
});

test("useSeat renders on the server", () => {
  const { screen } = open();
  function Count() {
    const { view } = useSeat(screen, "p1");
    return createElement(
      "span",
      null,
      viewEntities(view, hand.of("p1")).length,
    );
  }
  expect(renderToStaticMarkup(createElement(Count))).toBe("<span>0</span>");
});
