import {
  actors,
  apply,
  init,
  legalInputs,
  view,
  viewEvents,
} from "../define/play.js";
import type { Game, InputOf } from "../define/types.js";
import { seededRandom, type Random } from "../rng.js";
import type { GameEvent, PlayerId, State, View } from "../types.js";
import {
  isSocket,
  listen,
  type Player,
  type SocketLike,
  type Step,
  type TableMessage,
  type Viewer,
} from "./messages.js";

/**
 * Picks a seat's input from its legal ones. The engine's `randomBot(seed)`
 * is one. May be async, e.g. to think or to call out.
 */
export type Bot<V, I> = (
  legal: readonly I[],
  ctx: { view: View<V>; player: PlayerId; random: Random },
) => I | Promise<I>;

/** Who answers a seat's prompts: a person, or a bot. */
export type Controller<V, I> = "human" | Bot<V, I>;

export interface PlayerSeat<V, I> {
  id: PlayerId;
  /** For display only; screens get it in `players`. */
  name?: string;
  /** Defaults to `"human"`. */
  controller?: Controller<V, I>;
}

export interface GameTableOptions<V, Actions> {
  /**
   * The players in seat order, which starts the game at once. A bare id is a
   * person. Leave it out when you don't know them yet: they join with
   * `connect`, and `start` begins the game.
   */
  players?: readonly (PlayerId | PlayerSeat<V, InputOf<Actions>>)[];
  /** Defaults to a random seed. */
  seed?: string;
  /**
   * Carries on from a saved state instead of starting a new game. `players`
   * then only adds names and bots; it must list the same ids.
   */
  state?: State<V>;
  /** Milliseconds a bot waits before answering, for pacing. Defaults to 500. */
  botDelay?: number;
}

/** Which seats a connection gets. */
export type ConnectOptions =
  /**
   * One player's. Before the start this adds them to the game; after it,
   * someone who isn't in the game watches as a spectator.
   */
  | { player: PlayerId; name?: string }
  /**
   * Several, for a screen that people share. `["spectator"]` only watches,
   * and `"all"` shows every seat and a spectator's.
   */
  | { seats: readonly Viewer[] | "all" };

/** The table's side of one connection. */
export interface TableClient {
  /** Takes a message from the screen. It's checked, so pass on whatever arrives. */
  receive: (message: unknown) => void;
  /** Call when the connection closes. */
  disconnect: () => void;
}

interface Connection<V, I> {
  send: (message: TableMessage<V, I>) => void;
  /** The seats asked for. Which of them it gets depends on who's playing. */
  wants: readonly Viewer[] | "all";
  seats: Viewer[];
  /** The last part sent, and the last the screen says it has finished showing. */
  sent: number;
  played: number;
}

// Only picks a seed; the game itself draws from the seeded generator
// eslint-disable-next-line no-restricted-properties
const randomSeed = () => Math.random().toString(36).slice(2, 10);

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null;

/**
 * A running game: it holds the state, applies inputs, runs the bots, and
 * sends each connected screen what its seats may see. Runs the same in a
 * browser or on a server.
 *
 * @example
 * // On one device: the players are known, so the game starts at once
 * const table = new GameTable(crazyEights, { players: ["ann", "bob"] });
 *
 * @example
 * // On a server: players join as they connect
 * const table = new GameTable(crazyEights);
 * table.connect(socket, { player: user.id, name: user.name });
 * table.start();
 */
export class GameTable<V, Actions> {
  readonly game: Game<V, Actions>;
  private readonly botDelay: number;
  private readonly connections = new Set<Connection<V, InputOf<Actions>>>();
  private readonly listeners = new Set<() => void>();

  private roster: PlayerSeat<V, InputOf<Actions>>[] = [];
  private _players: readonly Player[] = [];
  private _seed: string;
  private _state: State<V> | undefined;
  private _inputs: InputOf<Actions>[] = [];
  /** The number of the last part. Never reset, so an old one can't be mistaken for new. */
  private part = 0;

  /** Messages waiting to go out, so a move made while sending can't overtake them. */
  private outbox: (() => void)[] = [];
  private flushing = false;

  private botRandom!: Random;
  private botTimer: ReturnType<typeof setTimeout> | undefined;
  /** The state a bot has been asked about, so it's asked once. */
  private botAsked: State<V> | undefined;

  constructor(game: Game<V, Actions>, opts: GameTableOptions<V, Actions> = {}) {
    this.game = game;
    this.botDelay = opts.botDelay ?? 500;
    this._seed = opts.seed ?? randomSeed();
    const { state, players } = opts;
    if (state) {
      this.setRoster(players ?? state.players);
      const ids = this.roster.map((p) => p.id);
      if (
        ids.length !== state.players.length ||
        ids.some((id) => !state.players.includes(id))
      )
        throw new Error(
          `The saved game's players are ${state.players.join(", ")}, not ${ids.join(", ")}`,
        );
      const seat = (p: { id: PlayerId }) => state.players.indexOf(p.id);
      this.setRoster([...this.roster].sort((a, b) => seat(a) - seat(b)));
      this.begin(state);
    } else if (players) this.start(players);
  }

  /** Whether the game has begun. */
  get started(): boolean {
    return this._state !== undefined;
  }

  /** Who's playing, in seat order. Before the start, who has joined so far. */
  get players(): readonly Player[] {
    return this._players;
  }

  /** The seed the game started from. */
  get seed(): string {
    return this._seed;
  }

  /**
   * The full state, with nothing hidden: for saving, and for devtools.
   * Throws before the game has started.
   */
  get state(): State<V> {
    if (!this._state) throw new Error("The game hasn't started");
    return this._state;
  }

  /**
   * Every input played since the start, for `replayInputs`. A table made
   * from a saved `state` has only those since then.
   */
  get inputs(): readonly InputOf<Actions>[] {
    return this._inputs;
  }

  /** Calls `listener` whenever the state or the players change, e.g. to save. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // -------------------------------------------------------------------------
  // Playing

  /**
   * Starts the game with everyone who has joined, or with `players` when
   * given, to add bots or set the order:
   * `table.start([...table.players, { id: "bot", controller: randomBot("b") }])`.
   * Throws if the game doesn't take that many players, or has started.
   */
  start(
    players?: readonly (PlayerId | PlayerSeat<V, InputOf<Actions>>)[],
  ): void {
    if (this._state) throw new Error("The game has already started");
    const before = this.roster;
    try {
      if (players) this.setRoster(players);
      this.begin(this.fresh());
    } catch (err) {
      // Whoever joined is still waiting
      this.setRoster(before);
      throw err;
    }
  }

  /** Starts over with the same players: a new seed unless one is given. */
  restart(seed?: string): void {
    void this.state; // throws if there's no game to restart
    this._seed = seed ?? randomSeed();
    this.begin(this.fresh());
  }

  /** Plays an input. Returns why it was rejected, or undefined if it was played. */
  submit(input: InputOf<Actions>): string | undefined {
    if (!this._state) return "The game hasn't started";
    const out = apply(this.game, this._state, input);
    if (!out.ok) return out.reason;
    this._state = out.state;
    this._inputs.push(input);
    this.part++;
    const stepsFor = this.steps(out.events);
    for (const c of this.connections) {
      c.sent = this.part;
      this.post(c, { type: "part", part: this.part, steps: stepsFor(c.seats) });
    }
    this.postOpen(this.connections);
    this.flush();
    this.notify();
    this.scheduleBots();
    return undefined;
  }

  // -------------------------------------------------------------------------
  // Connections

  /**
   * Connects a screen, over a WebSocket or anything that can `send`. The
   * screen is sent what it needs at once: the players while the game hasn't
   * started, or its seats' views when it has.
   *
   * Decide who's connecting yourself, from your own sign-in: the table
   * trusts the seats you give it, and nothing the screen says.
   */
  connect(socket: SocketLike, opts: ConnectOptions): TableClient;
  connect(
    to: { send: (message: TableMessage<V, InputOf<Actions>>) => void },
    opts: ConnectOptions,
  ): TableClient;
  connect(
    to:
      | SocketLike
      | { send: (message: TableMessage<V, InputOf<Actions>>) => void },
    opts: ConnectOptions,
  ): TableClient {
    const wants = "player" in opts ? [opts.player] : opts.seats;
    const connection: Connection<V, InputOf<Actions>> = {
      send: isSocket(to)
        ? (m) => to.send(JSON.stringify(m))
        : (m) => to.send(m),
      wants,
      seats: [],
      sent: 0,
      played: -1,
    };
    if (!this._state && wants !== "all") {
      const name = "player" in opts ? opts.name : undefined;
      const joined = wants
        .filter((id) => id !== "spectator")
        .map((id) => ({ id, ...(name !== undefined && { name }) }));
      this.setRoster([
        // Joining twice, e.g. from a second tab, keeps the seat
        ...this.roster.map((p) => ({
          ...p,
          ...joined.find((j) => j.id === p.id),
        })),
        ...joined.filter((j) => !this.roster.some((p) => p.id === j.id)),
      ]);
    }
    this.connections.add(connection);
    if (this._state) this.postStart([connection]);
    else this.postWaiting();
    this.flush();
    if (!this._state) this.notify();

    const client: TableClient = {
      receive: (message) => {
        if (this.connections.has(connection)) this.receive(connection, message);
      },
      disconnect: () => this.disconnect(connection),
    };
    if (isSocket(to)) {
      listen(to, client.receive);
      to.addEventListener("close", client.disconnect);
    }
    return client;
  }

  /** Stops the bots and drops every connection. */
  close(): void {
    clearTimeout(this.botTimer);
    this.connections.clear();
    this.listeners.clear();
  }

  private disconnect(connection: Connection<V, InputOf<Actions>>) {
    if (!this.connections.delete(connection)) return;
    if (this._state) return this.scheduleBots();
    // Before the start, leaving gives the seat up, unless another screen has it
    const holds = (c: typeof connection, id: PlayerId) =>
      c.wants !== "all" && c.wants.includes(id);
    this.setRoster(
      this.roster.filter(
        (p) =>
          !holds(connection, p.id) ||
          [...this.connections].some((c) => holds(c, p.id)),
      ),
    );
    this.postWaiting();
    this.flush();
    this.notify();
  }

  /** Handles what a screen sent, which may be anything. */
  private receive(c: Connection<V, InputOf<Actions>>, message: unknown) {
    if (!isRecord(message)) return;
    if (message.type === "played" && Number.isInteger(message.part)) {
      c.played = Math.max(c.played, Math.min(message.part as number, c.sent));
      this.scheduleBots();
    }
    if (message.type === "submit" && typeof message.id === "number") {
      const reason = this.submitFrom(c, message.input);
      this.post(c, {
        type: "answer",
        id: message.id,
        ...(reason !== undefined && { reason }),
      });
      this.flush();
    }
  }

  private submitFrom(
    c: Connection<V, InputOf<Actions>>,
    input: unknown,
  ): string | undefined {
    if (
      !isRecord(input) ||
      typeof input.player !== "string" ||
      typeof input.action !== "string"
    )
      return "That isn't a move";
    if (!this.answersFor(c.seats).includes(input.player))
      return "Not your seat";
    const { player, action, args } = input;
    try {
      return this.submit({ player, action, args } as InputOf<Actions>);
    } catch (err) {
      // Malformed args, or a bug in the rules: the state is as it was
      console.error(`${player}'s "${action}" failed`, err);
      return "That move couldn't be played";
    }
  }

  // -------------------------------------------------------------------------
  // Messages

  /** Of these seats, the ones a person answers for. */
  private answersFor(seats: readonly Viewer[]) {
    return seats.filter((s) => this._players.some((p) => p.id === s && !p.bot));
  }

  private seatsOf(wants: readonly Viewer[] | "all"): Viewer[] {
    const ids = this._players.map((p) => p.id);
    if (wants === "all") return [...ids, "spectator"];
    // Someone who isn't in the game watches
    return [...new Set(wants.map((w) => (ids.includes(w) ? w : "spectator")))];
  }

  /** Each event as every seat sees it, worked out once per seat. */
  private steps(events: readonly GameEvent<V>[]) {
    const seen = new Map<Viewer, (Step<V>[string] | undefined)[]>();
    const by = (seat: Viewer) => {
      let list = seen.get(seat);
      if (!list)
        seen.set(
          seat,
          (list = events.map((e) => viewEvents(this.game, [e], seat)[0])),
        );
      return list;
    };
    return (seats: readonly Viewer[]): Step<V>[] =>
      events.flatMap((_, i) => {
        const step: Step<V> = {};
        for (const seat of seats) {
          const event = by(seat)[i];
          if (event) step[seat] = event;
        }
        return Object.keys(step).length ? [step] : [];
      });
  }

  private post(
    c: Connection<V, InputOf<Actions>>,
    message: TableMessage<V, InputOf<Actions>>,
  ) {
    this.outbox.push(() => {
      if (!this.connections.has(c)) return;
      try {
        c.send(message);
      } catch (err) {
        console.error("Sending to a screen failed", err);
      }
    });
  }

  private flush() {
    if (this.flushing) return;
    this.flushing = true;
    for (let send = this.outbox.shift(); send; send = this.outbox.shift())
      send();
    this.flushing = false;
  }

  private postWaiting() {
    for (const c of this.connections) {
      c.seats = this.seatsOf(c.wants);
      this.post(c, {
        type: "waiting",
        players: [...this._players],
        seats: c.seats,
      });
    }
  }

  private postStart(to: Iterable<Connection<V, InputOf<Actions>>>) {
    const targets = [...to];
    for (const c of targets) {
      c.seats = this.seatsOf(c.wants);
      c.sent = this.part;
      c.played = -1;
      this.post(c, {
        type: "start",
        part: this.part,
        players: [...this._players],
        seats: c.seats,
        views: Object.fromEntries(
          c.seats.map((s) => [s, view(this.game, this.state, s)]),
        ),
      });
    }
    this.postOpen(targets);
  }

  private postOpen(to: Iterable<Connection<V, InputOf<Actions>>>) {
    const over = this.state.status === "finished";
    const who = over ? [] : actors(this.game, this.state);
    const legal = new Map(
      who.map((p) => [p, legalInputs(this.game, this.state, p)]),
    );
    for (const c of to)
      this.post(c, {
        type: "open",
        part: this.part,
        actors: who,
        legal: Object.fromEntries(
          this.answersFor(c.seats)
            .filter((s) => legal.has(s))
            .map((s) => [s, legal.get(s)!]),
        ),
      });
  }

  // -------------------------------------------------------------------------

  private setRoster(
    players: readonly (PlayerId | PlayerSeat<V, InputOf<Actions>>)[],
  ) {
    const roster = players.map((p) => (typeof p === "string" ? { id: p } : p));
    const ids = roster.map((p) => p.id);
    if (ids.includes("spectator"))
      throw new Error(`A player can't be called "spectator"`);
    if (new Set(ids).size !== ids.length)
      throw new Error(`Two players have the same id: ${ids.join(", ")}`);
    this.roster = roster;
    this._players = roster.map(({ id, name, controller }) => ({
      id,
      ...(name !== undefined && { name }),
      bot: typeof controller === "function",
    }));
  }

  private fresh(): State<V> {
    return init(this.game, {
      players: this.roster.map((p) => p.id),
      seed: this._seed,
    });
  }

  private begin(state: State<V>) {
    clearTimeout(this.botTimer);
    this.botAsked = undefined;
    this.botRandom = seededRandom(`bots:${this._seed}`);
    this._state = state;
    this._inputs = [];
    this.part++;
    this.postStart(this.connections);
    this.flush();
    this.notify();
  }

  private notify() {
    for (const l of [...this.listeners]) {
      try {
        l();
      } catch (err) {
        // The move was played, whatever a listener made of it
        console.error("A table listener failed", err);
      }
    }
  }

  /**
   * Whether the screens have shown everything so far. Players' screens
   * count, or whoever is watching when no player is connected. With no
   * screens at all the bots rest.
   */
  private caughtUp() {
    const all = [...this.connections];
    const playing = all.filter((c) => c.seats.some((s) => s !== "spectator"));
    const counted = playing.length ? playing : all;
    return counted.length > 0 && counted.every((c) => c.played >= c.sent);
  }

  /** The first bot seat that may act now and has something legal to do. */
  private nextBotTurn() {
    if (!this._state || this._state.status === "finished") return undefined;
    for (const player of actors(this.game, this._state)) {
      const bot = this.roster.find((p) => p.id === player)?.controller;
      if (typeof bot !== "function") continue;
      const legal = legalInputs(this.game, this._state, player);
      if (legal.length) return { player, bot, legal };
    }
    return undefined;
  }

  private scheduleBots() {
    if (this.botAsked === this._state || !this.caughtUp()) return;
    clearTimeout(this.botTimer);
    const turn = this.nextBotTurn();
    if (!turn) return;
    const at = this.state;
    this.botAsked = at;
    this.botTimer = setTimeout(() => {
      // A screen joined since; asked again once it has caught up
      if (!this.caughtUp()) this.botAsked = undefined;
      else void this.askBot(turn, at);
    }, this.botDelay);
  }

  private async askBot(
    {
      player,
      bot,
      legal,
    }: NonNullable<ReturnType<GameTable<V, Actions>["nextBotTurn"]>>,
    at: State<V>,
  ) {
    try {
      const input = await bot(legal, {
        view: view(this.game, at, player),
        player,
        random: this.botRandom,
      });
      // A restart, or another input, made this answer stale
      if (at !== this._state) return;
      const reason = this.submit(input);
      if (reason)
        console.error(`Bot for ${player} gave a rejected input: ${reason}`);
    } catch (err) {
      console.error(`Bot for ${player} failed`, err);
    }
  }
}
