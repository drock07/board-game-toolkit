import {
  viewEntities,
  type GameInput,
  type ViewEvent,
} from "@drock07/board-game-toolkit-engine";
import {
  GameTable,
  type Bot,
  type GameTableOptions,
  type SocketLike,
} from "@drock07/board-game-toolkit-engine/table";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GameScreen } from "../screen.js";
import { drawGame, hand } from "./games.js";

type V = { rounds: number };
type In = GameInput<typeof drawGame>;
type Actions = typeof drawGame extends { __actions?: infer A } ? A : never;
const draw = drawGame.action("draw");
const drawTwo = drawGame.action("drawTwo");
const open = (
  opts: Partial<GameTableOptions<V, NonNullable<Actions>>> = {},
) => {
  const table = new GameTable(drawGame, {
    players: ["p1", "p2"],
    seed: "s",
    ...opts,
  });
  const screen = GameScreen.connect(table);
  return { table, screen };
};
type Shown = ReturnType<typeof open>["screen"];
const handSize = (s: Shown, seat: string, of = seat) =>
  viewEntities(s.getSeat(seat).view, hand.of(of)).length;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** Subscribes, which starts playback, as mounting a hook does. */
const watch = (s: Shown) => s.subscribe(() => {});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("GameScreen", () => {
  test("shows every seat at once, each with its own view and legal moves", () => {
    const { screen } = open();
    expect(screen.getSnapshot()).toEqual({
      status: "started",
      players: [
        { id: "p1", bot: false },
        { id: "p2", bot: false },
      ],
      seats: ["p1", "p2", "spectator"],
      actors: ["p1"],
      playing: false,
      waitingFor: [],
    });
    const legal = (p: string) => screen.getSeat(p).moves.map((i) => i.action);
    expect(legal("p1")).toEqual(["draw", "drawTwo"]);
    expect(legal("p2")).toEqual([]);
    expect(legal("spectator")).toEqual([]);
    expect(screen.getSeat("p2").view.player).toBe("p2");
    expect(() => screen.getSeat("p3")).toThrow(/doesn't have the seat "p3"/);
  });

  test("resolves with a rejected input's reason", async () => {
    const { screen } = open();
    const before = screen.getSeat("p1").view;
    expect(await screen.submit(draw.by("p2"))).toMatch(/p1's turn/);
    expect(screen.getSeat("p1").view).toBe(before);
    expect(screen.getSeat("p1").moves).toHaveLength(2);
  });

  test("every seat's handlers run on one timeline, which waits for all of them", async () => {
    const { screen } = open();
    watch(screen);
    await tick();
    const seen: string[] = [];
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    screen.on("p1", "moved", (e) => {
      seen.push(`p1 sees ${"hidden" in e.entities[0]! ? "backs" : "cards"}`);
      return wait(300);
    });
    screen.on("p2", "moved", (e) => {
      seen.push(`p2 sees ${"hidden" in e.entities[0]! ? "backs" : "cards"}`);
      return wait(300);
    });
    screen.on("p2", "flow", () => void seen.push("flow"));
    expect(await screen.submit(drawTwo.by("p1"))).toBeUndefined();
    expect(seen).toEqual(["p1 sees cards", "p2 sees backs"]);
    // Both seats' views moved on together
    expect([handSize(screen, "p1"), handSize(screen, "p2", "p1")]).toEqual([
      2, 2,
    ]);
    expect(screen.getSnapshot()).toMatchObject({ playing: true, actors: [] });
    expect(screen.getSeat("p2").moves).toEqual([]);
    expect(screen.getSeat("p2").view.waiting).toEqual([]);
    await tick(299);
    expect(seen).toHaveLength(2);
    // At once, not one after the other
    await tick(1);
    expect(seen).toHaveLength(3);
    expect(screen.getSnapshot()).toMatchObject({
      playing: false,
      actors: ["p2"],
    });
    expect(screen.getSeat("p2").moves).toHaveLength(2);
  });

  test("a seat's handlers and log get only what it may see", async () => {
    const { screen } = open();
    watch(screen);
    await tick();
    const events: ViewEvent[] = [];
    screen.on("p2", "*", (e) => void events.push(e));
    await screen.submit(draw.by("p1"));
    await tick();
    expect(events.map((e) => e.type)).toEqual(["moved", "flow"]);
    expect(screen.getSeat("p2").log).toEqual(events);
    // The drawer also sees the effect whispered to them
    expect(screen.getSeat("p1").log.map((e) => e.type)).toEqual([
      "moved",
      "effect",
      "flow",
    ]);
  });

  test("a removed handler stops holding playback up", async () => {
    const { screen } = open();
    watch(screen);
    await tick();
    const remove = screen.on("p1", "moved", () => new Promise(() => {}));
    await screen.submit(draw.by("p1"));
    await tick();
    expect(screen.getSnapshot().playing).toBe(true);
    remove();
    await tick();
    expect(screen.getSnapshot().playing).toBe(false);
  });

  test("a second submit waits for the first: moves is empty in between", async () => {
    const { screen } = open();
    const sent = screen.submit(draw.by("p1"));
    expect(screen.getSeat("p1").moves).toEqual([]);
    await sent;
  });

  test("keeps a seat's snapshot while nothing about it changes", async () => {
    const { screen } = open();
    const before = screen.getSeat("p2");
    await screen.submit(draw.by("p2"));
    expect(screen.getSeat("spectator")).toBe(screen.getSeat("spectator"));
    expect(screen.getSeat("p2").view).toBe(before.view);
  });

  test("plays only while subscribed, and bots wait for it", async () => {
    const bot = vi.fn<Bot<V, In>>(({ player }) => draw.by(player));
    const { screen } = open({
      players: ["p1", { id: "p2", controller: bot }],
      botDelay: 10,
    });
    await screen.submit(draw.by("p1"));
    await tick(100);
    expect(screen.getSnapshot().playing).toBe(true);
    expect(bot).not.toHaveBeenCalled();
    const unsubscribe = watch(screen);
    await tick(20);
    expect(bot).toHaveBeenCalledOnce();
    // Unsubscribed straight into another subscription goes on as before
    unsubscribe();
    watch(screen);
    await tick();
    expect(screen.getSnapshot().playing).toBe(false);
    expect(handSize(screen, "p2")).toBe(1);
  });

  test("bots don't move until an animation has finished", async () => {
    const bot = vi.fn<Bot<V, In>>(({ player }) => draw.by(player));
    const { screen } = open({
      players: ["p1", { id: "p2", controller: bot }],
      botDelay: 10,
    });
    watch(screen);
    screen.on("p1", "moved", () => new Promise((r) => setTimeout(r, 500)));
    await tick();
    void screen.submit(draw.by("p1"));
    await tick(499);
    expect(bot).not.toHaveBeenCalled();
    await tick(11);
    expect(bot).toHaveBeenCalledOnce();
  });

  test("restart starts every seat over, dropping playback", async () => {
    const { table, screen } = open();
    watch(screen);
    await tick();
    screen.on("p1", "moved", () => new Promise(() => {}));
    await screen.submit(draw.by("p1"));
    expect(screen.getSnapshot().playing).toBe(true);
    table.restart("t");
    expect(table.seed).toBe("t");
    expect(screen.getSnapshot()).toMatchObject({
      playing: false,
      actors: ["p1"],
    });
    expect(handSize(screen, "p1")).toBe(0);
    expect(screen.getSeat("p1").log).toEqual([]);
  });

  test("two screens on one table play back independently", async () => {
    const { table, screen: slow } = open();
    const fast = GameScreen.connect(table, { seats: ["p2"] });
    watch(slow);
    watch(fast);
    await tick();
    slow.on("p1", "moved", () => new Promise((r) => setTimeout(r, 500)));
    void slow.submit(draw.by("p1"));
    await tick();
    expect(slow.getSnapshot().playing).toBe(true);
    expect(fast.getSnapshot()).toMatchObject({ playing: false, seats: ["p2"] });
    // Without a sync point, p2 may move while the slow screen animates
    expect(await fast.submit(draw.by("p2"))).toBeUndefined();
    await tick(1000);
    expect(slow.getSeat("p2").view).toEqual(fast.getSeat("p2").view);
  });

  test("bots rest while the only screen is paused, and go on when it's back", async () => {
    const { table, screen } = open({
      players: [
        "p1",
        { id: "p2", controller: ({ player }) => draw.by(player) },
      ],
      botDelay: 10,
    });
    const stop = watch(screen);
    await tick();
    stop();
    await tick();
    table.submit(draw.by("p1"));
    await tick(1000);
    expect(table.inputs).toHaveLength(1);
    watch(screen);
    await tick(10);
    expect(table.inputs).toHaveLength(2);
    // And with nothing new to show on its return
    const { table: other, screen: again } = open({
      players: [
        { id: "p1", controller: ({ player }) => draw.by(player) },
        "p2",
      ],
      botDelay: 10,
    });
    const leave = watch(again);
    await tick(); // caught up, but the bot is still thinking
    leave();
    await tick(1000);
    expect(other.inputs).toHaveLength(0);
    watch(again);
    await tick(10);
    expect(other.inputs).toHaveLength(1);
  });
});

/** Two ends of an in-memory WebSocket, which carry only strings. */
function socketPair() {
  const end = () => {
    const on = { message: [], close: [] } as Record<
      string,
      ((e: { data: unknown }) => void)[]
    >;
    return {
      on,
      emit: (type: string, data?: unknown) =>
        on[type]!.forEach((l) => l({ data })),
      addEventListener: (type: string, l: (e: { data: unknown }) => void) =>
        void on[type]!.push(l),
      send: (_: string) => {},
    };
  };
  const [client, server] = [end(), end()];
  client.send = (d) => void setTimeout(() => server.emit("message", d));
  server.send = (d) => void setTimeout(() => client.emit("message", d));
  const close = () => [client, server].forEach((s) => s.emit("close"));
  return { client: client as SocketLike, server: server as SocketLike, close };
}

describe("over a socket", () => {
  test("a screen nothing shows doesn't hold up the others", async () => {
    const table = new GameTable(drawGame, {
      players: [
        "p1",
        { id: "p2", controller: ({ player }) => draw.by(player) },
      ],
      seed: "s",
      botDelay: 10,
    });
    const [shown] = [0, 1].map(() => {
      const pair = socketPair();
      const screen = GameScreen.connect<typeof drawGame>(pair.client);
      table.connect(pair.server, { player: "p1" });
      return screen;
    });
    watch(shown!);
    await tick(10);
    void shown!.submit(draw.by("p1"));
    await tick(100);
    expect(table.inputs).toHaveLength(2);
  });

  test("players join, wait for the start, and play", async () => {
    const table = new GameTable(drawGame, { seed: "s" });
    const join = (player: string, name: string) => {
      const pair = socketPair();
      const screen = GameScreen.connect<typeof drawGame>(pair.client);
      watch(screen);
      table.connect(pair.server, { player, name });
      return { ...pair, screen };
    };
    const ann = join("u1", "Ann");
    expect(ann.screen.getSnapshot().status).toBe("connecting");
    expect(() => ann.screen.getSeat("u1")).toThrow(/no game to show yet/);
    const bob = join("u2", "Bob");
    await tick(1);
    expect(ann.screen.getSnapshot()).toMatchObject({
      status: "waiting",
      seats: ["u1"],
      players: [
        { id: "u1", name: "Ann", bot: false },
        { id: "u2", name: "Bob", bot: false },
      ],
    });
    table.start();
    await tick(1);
    expect(ann.screen.getSnapshot()).toMatchObject({
      status: "started",
      actors: ["u1"],
    });
    const played = ann.screen.submit(ann.screen.getSeat("u1").moves[0] as In);
    await tick(5);
    expect(await played).toBeUndefined();
    expect(bob.screen.getSeat("u2").moves).toHaveLength(2);
    // Bob's screen never had Ann's card
    expect(JSON.stringify(bob.screen.getSeat("u2"))).not.toContain('"props"');

    // A dropped connection answers what was in flight
    const lost = bob.screen.submit(draw.by("u2"));
    bob.close();
    expect(await lost).toBe("Disconnected");
    // Coming back shows the game as it is now
    const back = join("u2", "Bob");
    await tick(1);
    expect(back.screen.getSeat("u2").view.player).toBe("u2");
    expect(table.players).toHaveLength(2);
  });
});

test("a browser's WebSocket is accepted, and types the seat by the game", () => {
  const typed = (socket: WebSocket) => {
    new GameTable(drawGame).connect(socket, { player: "p1" });
    const screen = GameScreen.connect<typeof drawGame>(socket);
    const rounds: number = screen.getSeat("p1").view.vars.rounds;
    return rounds;
  };
  expect(typed).toBeTypeOf("function");
});
