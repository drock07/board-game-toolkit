import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { allMoves } from "../generate.js";
import {
  defaultNodes,
  define,
  describeMoves,
  entity,
  init,
  randomBot,
  replay,
  replayInputs,
  view,
  zone,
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
        table.submit(bot({ moves: describeMoves(table.game, table.state) })),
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
        expect(Object.keys(m.moves).filter((p) => p !== "a")).toEqual([]);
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
  const mover = allMoves(describeMoves(crazyEights, table.state))[0]!;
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
  const bot = vi.fn<Bot<unknown, never>>(({ moves }) => allMoves(moves)[0]!);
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
  const stale = allMoves(describeMoves(crazyEights, table.state))[0]!;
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
        table.submit(allMoves(describeMoves(crazyEights, table.state))[0]!);
      },
    },
    { seats: "all" },
  );
  table.connect(
    { send: (m) => void (m.type === "part" && parts.push(m.part)) },
    { seats: "all" },
  );
  table.submit(allMoves(describeMoves(crazyEights, table.state))[0]!);
  expect(parts).toEqual([2, 3]);
});

test("a listener that throws doesn't undo the move", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const table = new GameTable(crazyEights, { players: ["a", "b"], seed: "s" });
  table.subscribe(() => {
    throw new Error("disk full");
  });
  expect(
    table.submit(allMoves(describeMoves(crazyEights, table.state))[0]!),
  ).toBeUndefined();
  expect(table.inputs).toHaveLength(1);
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});

// `go` puts down a secret card, which is revealed, and then cheered
const secret = entity<{ n: number }>("secret");
const pile = zone("pile", { holds: secret, visibility: "hidden" });
const core = define<{ turn: number; down: string | null }>({
  zones: [pile],
}).withNodes(defaultNodes);
const cheer = core.effect("cheer");
const go = core.action("go", {
  execute(tx) {
    tx.vars.down = tx.create(secret, { n: 777 }, pile);
    tx.vars.turn++;
  },
});
const quiet = core.action("quiet", {
  execute: (tx) => void tx.vars.turn++,
});
// Everyone at once, with nothing to do: over in a moment
const allAtOnce = () => core.simultaneous(core.step(() => {}));
const syncGame = core.rules({
  players: [2, 3],
  setup: (tx) => void (tx.vars = { turn: 0, down: null }),
  flow: core.turns(
    {},
    core.seq(
      core.prompt({ label: "Go" }, go, quiet),
      core.branch([
        {
          when: (s) => s.vars.down !== null,
          then: core.seq(
            allAtOnce(),
            core.step((tx) => {
              tx.flip(tx.vars.down!, true);
              tx.vars.down = null;
            }),
            allAtOnce(),
            core.step((tx) => tx.cause(cheer, undefined)),
          ),
        },
      ]),
    ),
  ),
});
const slow = { acks: false };
const steps = (s: { got: TableMessage[] }) =>
  s.got.flatMap((m) =>
    m.type === "part"
      ? m.steps
          .map((x) => Object.values(x)[0]!)
          .map((e) => ("name" in e ? e.name : e.type))
      : [],
  );
const caughtUp = (s: ReturnType<typeof join>) => {
  const { part } = s.got
    .filter((m) => m.type === "part" || m.type === "start")
    .at(-1)!;
  s.say({ type: "played", part });
};

test("what follows everyone acting at once is held until every screen catches up, then blocks moves until all have shown it", () => {
  const table = new GameTable(syncGame, {
    players: [
      { id: "a", name: "Ann" },
      { id: "b", name: "Bob" },
    ],
  });
  const a = join(table, { player: "a" }, slow);
  const b = join(table, { player: "b" }, slow);
  [a, b].forEach(caughtUp);
  expect(table.submit(go.by("a"))).toBeUndefined();

  // What came before it is out, and only that
  expect(steps(a)).toEqual(["created", "vars"]);
  expect(a.last("holding").for).toEqual(["a", "b"]);
  caughtUp(a);
  expect(a.last("holding").for).toEqual(["b"]);
  expect(steps(a)).toEqual(["created", "vars"]);

  // Joining now shows no more than the others have
  const late = join(table, { seats: ["spectator"] }, slow);
  expect(late.views.spectator!.vars.turn).toBe(1);
  expect(late.last("holding").for).toEqual(["b"]);
  for (const s of [a, b, late]) {
    expect(JSON.stringify(s.got)).not.toContain("777");
    expect(s.last("open")?.actors ?? []).not.toContain("b");
  }
  expect(table.submit(quiet.by("b"))).toBe("Waiting for Bob");

  // Each time lines everyone up again
  caughtUp(b);
  expect(steps(a).slice(2)).toEqual(["sync", "flipped", "vars"]);
  caughtUp(b);
  caughtUp(a);
  expect(steps(a).slice(5)).toEqual(["sync", "cheer", "flow"]);
  expect(table.submit(quiet.by("b"))).toBe("Waiting for Ann, Bob");
  caughtUp(a);
  expect(b.last("open").actors).toEqual(["a"]);
  caughtUp(b);
  expect(b.last("open").actors).toEqual(["b"]);
  expect(a.views.a).toEqual(view(syncGame, table.state, "a"));
  expect(late.views.spectator).toEqual(
    view(syncGame, table.state, "spectator"),
  );

  // Without one, nobody waits
  expect(table.submit(quiet.by("b"))).toBeUndefined();
  expect(table.submit(quiet.by("a"))).toBeUndefined();
  // But the next one starts by letting everyone catch up on those
  expect(table.submit(go.by("b"))).toBeUndefined();
  a.leave();
  expect(b.last("holding").for).toEqual(["b"]);
  // Nobody left to wait for
  b.leave();
  late.leave();
  expect(table.submit(go.by("a"))).toBeUndefined();
  // A restart forgets the hold
  join(table, { player: "a" }, slow);
  table.submit(go.by("b"));
  expect(table.submit(quiet.by("a"))).toMatch(/^Waiting for/);
  table.restart();
  expect(table.submit(quiet.by("a"))).toBeUndefined();
});

test("a screen that takes too long isn't waited for until it catches up", async () => {
  const table = new GameTable(syncGame, {
    players: ["a", "b", { id: "c", controller: () => quiet.by("c") }],
    syncTimeout: 1000,
    botDelay: 10,
  });
  join(table, { player: "a" });
  const stuck = join(table, { player: "b" }, slow);
  await vi.advanceTimersByTimeAsync(5000); // nothing is waiting yet
  table.submit(go.by("a"));
  await vi.advanceTimersByTimeAsync(999);
  expect(table.submit(quiet.by("b"))).toBe("Waiting for b");
  await vi.advanceTimersByTimeAsync(1);
  // Once is enough: neither the second time nor the bot waits again
  expect(table.submit(quiet.by("b"))).toBeUndefined();
  await vi.advanceTimersByTimeAsync(10);
  expect(table.inputs).toHaveLength(3);
  caughtUp(stuck);
  table.submit(go.by("a"));
  await vi.advanceTimersByTimeAsync(0);
  expect(table.submit(quiet.by("b"))).toBe("Waiting for b");
});

test("waitFor chooses which screens count", () => {
  const table = new GameTable(syncGame, { players: ["a", "b"] });
  const tv = join(table, { seats: ["spectator"], waitFor: true }, slow);
  join(table, { player: "a", waitFor: false }, slow);
  join(table, { seats: ["spectator"] }, slow);
  table.submit(go.by("a"));
  expect(tv.last("holding").for).toEqual(["spectator"]);
  for (let i = 0; i < 3; i++) caughtUp(tv);
  expect(table.submit(quiet.by("b"))).toBeUndefined();
});

test("a paused screen isn't waited for until it plays again", async () => {
  const table = new GameTable(syncGame, {
    players: ["a", "b", { id: "c", controller: () => quiet.by("c") }],
    botDelay: 10,
  });
  const a = join(table, { player: "a" }, slow);
  const b = join(table, { player: "b" }, slow);
  [a, b].forEach(caughtUp);
  table.submit(go.by("a"));
  caughtUp(a);
  expect(a.last("holding").for).toEqual(["b"]);
  // Pausing lets go of what was held for it
  b.say({ type: "paused" });
  caughtUp(a);
  caughtUp(a);
  expect(table.submit(quiet.by("b"))).toBeUndefined();
  // With every screen paused, the bot rests
  a.say({ type: "paused" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(table.inputs).toHaveLength(2);
  caughtUp(a);
  await vi.advanceTimersByTimeAsync(10);
  expect(table.inputs).toHaveLength(3);
  // Back again, so it's waited for
  caughtUp(b);
  table.submit(go.by("a"));
  caughtUp(a);
  expect(a.last("holding").for).toEqual(["b"]);
});

test("a round inside one player's own flow doesn't hold the others", () => {
  const c = define<{ n: number }>().withNodes(defaultNodes);
  const ok = c.action("ok", { execute: (tx) => void tx.vars.n++ });
  const game = c.rules({
    players: 2,
    setup: (tx) => void (tx.vars = { n: 0 }),
    flow: c.seq(
      c.simultaneous(
        c.seq(
          c.prompt(ok),
          c.simultaneous(c.step(() => {})),
          c.prompt({ label: "Again" }, ok),
        ),
      ),
      c.step((tx) => tx.end()),
    ),
  });
  const table = new GameTable(game, { players: ["a", "b"] });
  const a = join(table, { player: "a" });
  for (const p of ["a", "a", "b"])
    expect(table.submit(ok.by(p))).toBeUndefined();
  expect(steps(a)).not.toContain("sync");
  table.submit(ok.by("b"));
  expect(table.state.status).toBe("finished");
  expect(a.last("holding")).toBeDefined();
});

test("each wait gets the whole syncTimeout, for the reveal and for a screen that joins", () => {
  vi.useFakeTimers();
  const table = new GameTable(syncGame, {
    players: ["a", "b"],
    syncTimeout: 1000,
  });
  const a = join(table, { player: "a" }, slow);
  const b = join(table, { player: "b" }, slow);
  [a, b].forEach(caughtUp);
  table.submit(go.by("a"));
  caughtUp(a);
  vi.advanceTimersByTime(700);
  caughtUp(b); // in time, so the next part goes out
  caughtUp(a);
  expect(a.last("holding").for).toEqual(["b"]);
  vi.advanceTimersByTime(700);
  expect(table.submit(quiet.by("b"))).toBe("Waiting for b");

  // A second screen has its own limit
  const again = join(table, { player: "a" }, slow);
  vi.advanceTimersByTime(400); // b is late now
  expect(table.submit(quiet.by("b"))).toBe("Waiting for a");
  caughtUp(again);
  caughtUp(a);
  vi.useRealTimers();
});
