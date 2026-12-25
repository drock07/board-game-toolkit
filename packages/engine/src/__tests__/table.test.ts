import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  init,
  legalInputs,
  randomBot,
  replay,
  replayInputs,
  view,
  type View,
} from "../index.js";
import { jsonEqual } from "../json.js";
import { GameTable, type Bot, type TableMessage } from "../table/index.js";
import { azul } from "./azul.js";
import { crazyEights } from "./crazyEights.js";
import { duel } from "./duel.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A screen that shows everything at once, over JSON as on a network. */
function join<V, A>(
  table: GameTable<V, A>,
  opts: Parameters<GameTable<V, A>["connect"]>[1],
  { acks = true } = {},
) {
  const got: TableMessage<V>[] = [];
  const views: Record<string, View<V>> = {};
  const client = table.connect(
    {
      send(m) {
        const message = JSON.parse(JSON.stringify(m)) as TableMessage<V>;
        got.push(message);
        if (message.type === "start") Object.assign(views, message.views);
        if (message.type === "part")
          for (const step of message.steps)
            for (const [seat, event] of Object.entries(step))
              views[seat] = replay(views[seat]!, [event]);
        if (acks && (message.type === "start" || message.type === "part"))
          queueMicrotask(() => say({ type: "played", part: message.part }));
      },
    },
    opts,
  );
  const say = (m: unknown) => client.receive(m);
  const last = <T extends TableMessage["type"]>(type: T) =>
    got.filter((m) => m.type === type).at(-1) as Extract<
      TableMessage<V>,
      { type: T }
    >;
  return { got, views, last, say, leave: () => client.disconnect() };
}

test.each([
  ["Crazy Eights", crazyEights],
  ["Azul", azul],
  ["the Duel", duel],
] as const)(
  "%s: replaying the parts gives each seat its view, and leaks nothing",
  (_, game) => {
    const table = new GameTable(game as typeof crazyEights, {
      players: ["a", "b"],
      seed: "parts",
    });
    const all = join(table, { seats: "all" });
    const one = join(table, { player: "a" });
    const bot = randomBot("parts");
    for (let i = 0; i < 60 && table.state.status === "running"; i++) {
      expect(
        table.submit(bot(legalInputs(table.game, table.state))),
      ).toBeUndefined();
      for (const [seat, shown] of Object.entries(all.views))
        expect(jsonEqual(shown, view(table.game, table.state, seat))).toBe(
          true,
        );
      expect(jsonEqual(one.views.a, all.views.a)).toBe(true);
    }
    // Only a's own version was ever sent to a's screen
    for (const m of one.got) {
      if (m.type === "part")
        for (const s of m.steps) expect(Object.keys(s)).toEqual(["a"]);
      if (m.type === "open")
        expect(Object.keys(m.legal).filter((p) => p !== "a")).toEqual([]);
    }
    const { players } = table.state;
    expect(
      replayInputs(table.game, { players, seed: "parts" }, table.inputs),
    ).toEqual(table.state);
  },
);

test("players join and leave until the start, which fixes the seats", () => {
  const table = new GameTable(crazyEights, { seed: "s" });
  const ann = join(table, { player: "ann", name: "Ann" });
  const bob = join(table, { player: "bob" });
  const bobsPhone = join(table, { player: "bob" });
  const watcher = join(table, { seats: ["spectator"] });
  const ids = () => table.players.map((p) => p.id);
  expect(ids()).toEqual(["ann", "bob"]);
  expect(ann.last("waiting").players).toEqual([
    { id: "ann", name: "Ann", bot: false },
    { id: "bob", bot: false },
  ]);
  bob.leave();
  expect(ids()).toEqual(["ann", "bob"]); // still on his phone
  bobsPhone.leave();
  expect(ids()).toEqual(["ann"]);
  expect(() => table.state).toThrow(/hasn't started/);
  expect(table.submit({} as never)).toBe("The game hasn't started");
  expect(() => table.start()).toThrow(/players/);
  expect([table.started, ids()]).toEqual([false, ["ann"]]);

  // A bot fills the empty seat
  table.start([...table.players, { id: "bot", controller: randomBot("b") }]);
  expect(ann.last("start")).toMatchObject({
    seats: ["ann"],
    players: [{ id: "ann" }, { id: "bot", bot: true }],
  });
  expect(ann.last("start").players[0]!.name).toBe("Ann");
  expect(watcher.last("start").seats).toEqual(["spectator"]);
  expect(() => table.start()).toThrow(/already started/);
  // Too late to play, so they watch
  expect(join(table, { player: "cy" }).last("start").seats).toEqual([
    "spectator",
  ]);
  // Leaving keeps the seat
  ann.leave();
  expect(join(table, { player: "ann" }).last("start").seats).toEqual(["ann"]);
  expect(() => new GameTable(crazyEights).start(["a", "a"])).toThrow(/same id/);
  expect(
    () => new GameTable(crazyEights, { players: ["spectator", "b"] }),
  ).toThrow(/spectator/);
});

test("a screen may only submit for its own seats, and junk is refused", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const table = new GameTable(crazyEights, {
    players: ["a", "b"],
    seed: "s",
  });
  const mover = legalInputs(crazyEights, table.state)[0]!;
  const other = mover.player === "a" ? "b" : "a";
  const them = join(table, { player: other });
  const before = table.state;
  const refused = (input: unknown) => {
    them.say({ type: "submit", id: 7, input });
    expect(them.last("answer").id).toBe(7);
    expect(table.state).toBe(before);
    return them.last("answer").reason;
  };
  expect(refused(mover)).toBe("Not your seat");
  expect(refused(null)).toBe("That isn't a move");
  expect(refused({ player: other })).toBe("That isn't a move");
  expect(refused({ ...mover, player: other })).toMatch(/turn|nothing to do/);
  for (const junk of [null, 1, "x", {}, { type: "submit" }, { type: "played" }])
    them.say(junk);
  const me = join(table, { player: mover.player });
  me.say({ type: "submit", id: 1, input: { ...mover, args: null } });
  expect(me.last("answer").reason).toBeTruthy();
  expect(table.state).toBe(before);
  me.say({ type: "submit", id: 2, input: mover });
  expect(me.last("answer")).toEqual({ type: "answer", id: 2 });
  expect(table.state).not.toBe(before);
  log.mockRestore();
});

test("bots wait for the screens to catch up, and rest with none", async () => {
  const bot = vi.fn<Bot<unknown, never>>((legal) => legal[0]!);
  const table = new GameTable(crazyEights, {
    players: ["a", "b"].map((id) => ({ id, controller: bot as never })),
    seed: "s",
    botDelay: 100,
  });
  const moves = () => table.inputs.length;
  await vi.advanceTimersByTimeAsync(1000);
  expect(moves()).toBe(0);
  const slow = join(table, { player: "a" }, { acks: false });
  const watcher = join(table, { seats: ["spectator"] }, { acks: false });
  await vi.advanceTimersByTimeAsync(1000);
  expect(moves()).toBe(0);
  // Claiming a part that wasn't sent doesn't count ahead
  slow.say({ type: "played", part: 999 });
  await vi.advanceTimersByTimeAsync(99);
  expect(moves()).toBe(0);
  await vi.advanceTimersByTimeAsync(1000);
  expect(moves()).toBe(1);
  // Only the watcher is left, so the bots play for them
  slow.leave();
  watcher.say({ type: "played", part: 999 });
  await vi.advanceTimersByTimeAsync(100);
  expect(moves()).toBe(2);
  watcher.leave();
  await vi.advanceTimersByTimeAsync(1000);
  expect(moves()).toBe(2);
});

test("restart cancels a bot's pending answer", async () => {
  let answer!: (i: never) => void;
  const bot = vi.fn(() => new Promise<never>((r) => (answer = r)));
  const table = new GameTable(crazyEights, {
    players: ["a", "b"].map((id) => ({ id, controller: bot })),
    seed: "s",
    botDelay: 0,
  });
  join(table, { seats: "all" });
  await vi.advanceTimersByTimeAsync(1);
  expect(bot).toHaveBeenCalledOnce();
  const stale = legalInputs(crazyEights, table.state)[0]!;
  table.restart("t");
  answer(stale as never);
  await vi.advanceTimersByTimeAsync(1);
  expect(table.inputs).toEqual([]);
  expect(bot).toHaveBeenCalledTimes(2);
});

test("carries on from a saved state", () => {
  const state = init(crazyEights, { players: ["a", "b"], seed: "s" });
  const table = new GameTable(crazyEights, {
    state,
    players: [{ id: "b", name: "Bea" }, "a"],
  });
  expect(table.state).toBe(state);
  expect(table.players.map((p) => p.name ?? p.id)).toEqual(["a", "Bea"]);
  expect(
    () => new GameTable(crazyEights, { state, players: ["a", "c"] }),
  ).toThrow(/players are a, b, not a, c/);
});

test("a move made while messages go out doesn't overtake them", () => {
  const table = new GameTable(crazyEights, { players: ["a", "b"], seed: "s" });
  const parts: number[] = [];
  let moved = false;
  table.connect(
    {
      send(m) {
        if (m.type !== "part" || moved) return;
        moved = true;
        table.submit(legalInputs(crazyEights, table.state)[0]!);
      },
    },
    { seats: "all" },
  );
  table.connect(
    { send: (m) => void (m.type === "part" && parts.push(m.part)) },
    { seats: "all" },
  );
  table.submit(legalInputs(crazyEights, table.state)[0]!);
  expect(parts).toEqual([2, 3]);
});

test("a listener that throws doesn't undo the move", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const table = new GameTable(crazyEights, { players: ["a", "b"], seed: "s" });
  table.subscribe(() => {
    throw new Error("disk full");
  });
  expect(
    table.submit(legalInputs(crazyEights, table.state)[0]!),
  ).toBeUndefined();
  expect(table.inputs).toHaveLength(1);
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});
