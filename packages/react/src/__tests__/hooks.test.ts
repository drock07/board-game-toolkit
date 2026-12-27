// @vitest-environment jsdom
import { randomBot, viewEntities } from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { act, renderHook } from "@testing-library/react";
import { createElement, StrictMode, useState } from "react";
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
import { atOnceGame, drawGame, drew, hand } from "./games.js";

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
  expect(result.current.seat.moves.map((i) => i.action)).toEqual([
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

/** Connects inside the component, to a table from outside it. */
const useOwnScreen = <V, A>(table: GameTable<V, A>) => {
  const [screen] = useState(() => GameScreen.connect(table));
  return useScreen(screen);
};
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

test.each([
  ["StrictMode's extra screen", true],
  ["an unmounted component's screen", false],
])("%s doesn't stop the bots", async (_, strict) => {
  const table = new GameTable(drawGame, {
    players: ["p1", { id: "p2", controller: randomBot("b") }],
    seed: "s",
    botDelay: 0,
  });
  if (strict) renderHook(() => useOwnScreen(table), { wrapper: StrictMode });
  else {
    const first = renderHook(() => useOwnScreen(table));
    await settle();
    first.unmount();
    renderHook(() => useOwnScreen(table));
  }
  await settle();
  table.submit(drawGame.action("draw").by("p1"));
  await settle();
  expect(table.inputs).toHaveLength(2);
});

test("StrictMode's extra screen doesn't hold back a shared result", async () => {
  const table = new GameTable(atOnceGame, { players: ["a", "b"] });
  const { result } = renderHook(() => useOwnScreen(table), {
    wrapper: StrictMode,
  });
  await settle();
  const stop = atOnceGame.action("stop");
  table.submit(stop.by("a"));
  table.submit(stop.by("b"));
  await settle();
  expect(table.state.status).toBe("finished");
  expect(result.current).toMatchObject({ playing: false, waitingFor: [] });
  // Nothing is held: the next refusal is the game's own
  expect(table.submit(stop.by("a"))).not.toMatch(/^Waiting for/);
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
  expect(result.current.moves).toHaveLength(2);
  rerender({ player: "p1" });
  expect(result.current.view.player).toBe("p1");
  expect(result.current.moves).toEqual([]);
  rerender({ player: "p2" });
  await act(async () => {
    await result.current.submit(drawGame.action("draw").by("p2"));
  });
  expect(effects).toEqual(["p2"]);
});

test("play makes a move as the seat's own player", async () => {
  const { table, screen } = open();
  const { result, rerender } = renderHook(
    ({ player }) => useSeat(screen, player),
    { initialProps: { player: "p1" } },
  );
  const { play } = result.current;
  let refused: string | undefined;
  await act(async () => {
    expect(await play(drawGame.action("drawTwo"))).toBeUndefined();
    refused = await play(drawGame.action("draw"));
  });
  expect(refused).toMatch(/p2's turn/);
  expect(table.inputs).toEqual([{ player: "p1", action: "drawTwo" }]);
  // The same function while the seat is, so it's safe in a dependency list
  expect(result.current.play).toBe(play);
  rerender({ player: "p2" });
  await act(async () => {
    await result.current.play(drawGame.action("draw"));
  });
  expect(table.inputs.at(-1)).toMatchObject({ player: "p2", action: "draw" });

  // Typed by the action's args and the screen's game: never called
  const typed = (seat: typeof result.current) => {
    // @ts-expect-error -- draw takes no args
    void seat.play(drawGame.action("draw"), { n: 1 });
    // @ts-expect-error -- an action of another game
    void seat.play(atOnceGame.action("stop"));
  };
  expect(typed).toBeTypeOf("function");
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
