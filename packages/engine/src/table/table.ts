import {
  actors,
  apply,
  describeMoves,
  init,
  replay,
  view,
  viewEvents,
} from "../define/play.js";
import type { Game, InputOf } from "../define/types.js";
import { ask, type Ask, type Moves } from "../describe.js";
import { seededRandom, type Random } from "../rng.js";
import type { GameEvent, PlayerId, State, View } from "../types.js";
import {
  isSocket,
  listen,
  playerName,
  type Player,
  type SocketLike,
  type Step,
  type TableMessage,
  type Viewer,
} from "./messages.js";

/** What a bot gets when its seat may act. Has `can`, `isLegal` and `range`, as a seat does. */
export interface BotTurn<V, I> extends Ask {
  /** The seat's legal moves, described. `/generate`'s `allMoves` and `randomMove` make whole ones. */
  moves: Moves<I>;
  /** The game as the seat may see it. */
  view: View<V>;
  player: PlayerId;
  /** Seeded, apart from the game's own. */
  random: Random;
}

/**
 * Chooses a seat's input. The engine's `randomBot(seed)` is one. May be
 * async, e.g. to think or to call out.
 */
export type Bot<V, I> = (turn: BotTurn<V, I>) => I | Promise<I>;

/** Who answers a seat's prompts: a person, or a bot. */
export type Controller<V, I> = "human" | Bot<V, I>;

export interface PlayerSeat<V, I> {
  id: PlayerId;
  /** For display only; screens get it in `players`. Read it with `playerName`. */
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
  /**
   * How many milliseconds to wait for a screen that's behind, when the
   * end of an `everyone` or a bot is waiting for it. After that the game goes on without
   * it until it catches up. Defaults to waiting forever, which suits one
   * device; set it on a server, where a connection can stall.
   */
  syncTimeout?: number;
}

/**
 * Which seats a connection gets: one `player`'s, or several `seats`, for a
 * screen that people share.
 */
export type ConnectOptions = (PlayerSeats | SharedSeats) & {
  /**
   * Whether the game waits for this screen. Defaults to whether
   * it has a player's seat. Say `true` for a shared display that only
   * watches, like a TV.
   */
  waitFor?: boolean;
};

interface PlayerSeats {
  /**
   * Before the start this adds them to the game; after it, someone who
   * isn't in the game watches as a spectator.
   */
  player: PlayerId;
  name?: string;
}

interface SharedSeats {
  /** `["spectator"]` only watches, and `"all"` shows every seat and a spectator's. */
  seats: readonly Viewer[] | "all";
}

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
  waitFor: boolean | undefined;
  /** Nothing is showing it, so nothing waits for it until it plays again. */
  paused: boolean;
  /** It took too long, so nothing waits for it until it catches up. */
  late: boolean;
  /** Runs while something waits for it, and makes it late. */
  timer?: ReturnType<typeof setTimeout> | undefined;
}

/** A stretch of a move's events, sent to screens together. */
interface Part<V> {
  events: GameEvent<V>[];
  /** Starts at a `sync`, so it's held until the screens catch up. */
  sync: boolean;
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
  private readonly syncTimeout: number | undefined;
  private readonly connections = new Set<Connection<V, InputOf<Actions>>>();
  private readonly listeners = new Set<() => void>();

  private roster: PlayerSeat<V, InputOf<Actions>>[] = [];
  private _players: readonly Player[] = [];
  private _seed: string;
  private _state: State<V> | undefined;
  private _inputs: InputOf<Actions>[] = [];
  /** The number of the last part. Never reset, so an old one can't be mistaken for new. */
  private part = 0;
  /**
   * A move with a `sync` in it that some screen hasn't finished showing: its
   * parts still to send, and what a screen joining now should see, which is
   * the state before it plus the events sent so far.
   */
  private hold:
    | { parts: Part<V>[]; before: State<V>; sent: GameEvent<V>[]; told: string }
    | undefined;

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
    this.syncTimeout = opts.syncTimeout;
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
    const before = this._state;
    if (!before) return "The game hasn't started";
    if (this.hold) return `Waiting for ${this.behindNames().join(", ")}`;
    const out = apply(this.game, before, input);
    if (!out.ok) return out.reason;
    this._state = out.state;
    this._inputs.push(input);
    const parts = this.cut(out.events);
    if (parts.some((p) => p.sync))
      this.hold = { parts, before, sent: [], told: "" };
    if (!parts[0]!.sync) this.postPart(parts.shift()!);
    if (!this.hold) this.postOpen(this.connections);
    this.advance();
    this.notify();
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
      waitFor: opts.waitFor,
      paused: false,
      late: false,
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
    if (this._state) {
      this.postStart([connection]);
      this.advance();
    } else {
      this.postWaiting();
      this.flush();
      this.notify();
    }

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
    for (const c of this.connections) this.stopTimer(c);
    this.connections.clear();
    this.listeners.clear();
  }

  private disconnect(connection: Connection<V, InputOf<Actions>>) {
    if (!this.connections.delete(connection)) return;
    this.stopTimer(connection);
    if (this._state) return this.advance();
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
    if (message.type === "paused") {
      c.paused = true;
      this.advance();
    }
    if (message.type === "played" && Number.isInteger(message.part)) {
      c.paused = false;
      c.played = Math.max(c.played, Math.min(message.part as number, c.sent));
      if (c.played >= c.sent) {
        c.late = false;
        // The next wait gets the whole limit again
        this.stopTimer(c);
      }
      this.advance();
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
      c.late = false;
      this.stopTimer(c);
      this.post(c, {
        type: "start",
        part: this.part,
        players: [...this._players],
        seats: c.seats,
        views: Object.fromEntries(c.seats.map((s) => [s, this.viewNow(s)])),
      });
    }
    if (!this.hold) this.postOpen(targets);
    else this.hold.told = ""; // tell the newcomer too
  }

  /** What a seat may see so far, which leaves out anything held back. */
  private viewNow(seat: Viewer): View<V> {
    if (!this.hold) return view(this.game, this.state, seat);
    const { before, sent } = this.hold;
    return replay(
      view(this.game, before, seat),
      viewEvents(this.game, sent, seat),
    );
  }

  /** Splits a move's events at each `sync`. */
  private cut(events: readonly GameEvent<V>[]): Part<V>[] {
    const parts: Part<V>[] = [];
    for (const e of events) {
      const sync = e.type === "sync";
      if (sync || !parts.length) parts.push({ events: [e], sync });
      else parts.at(-1)!.events.push(e);
    }
    return parts.length ? parts : [{ events: [], sync: false }];
  }

  private postPart({ events }: Part<V>) {
    this.part++;
    this.hold?.sent.push(...events);
    const stepsFor = this.steps(events);
    for (const c of this.connections) {
      c.sent = this.part;
      this.post(c, { type: "part", part: this.part, steps: stepsFor(c.seats) });
    }
  }

  private postOpen(to: Iterable<Connection<V, InputOf<Actions>>>) {
    const over = this.state.status === "finished";
    const who = over ? [] : actors(this.game, this.state);
    const moves = new Map(
      who.map((p) => [p, describeMoves(this.game, this.state, p)]),
    );
    for (const c of to) {
      const mine = this.answersFor(c.seats).filter((s) => moves.has(s));
      this.post(c, {
        type: "open",
        part: this.part,
        actors: who,
        moves: Object.fromEntries(mine.map((s) => [s, moves.get(s)!])),
      });
    }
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
    this.hold = undefined;
    this.botAsked = undefined;
    this.botRandom = seededRandom(`bots:${this._seed}`);
    this._state = state;
    this._inputs = [];
    this.part++;
    this.postStart(this.connections);
    this.advance();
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
   * The screens that count: those with a player's seat, unless `waitFor`
   * says otherwise, or whoever is watching when there are none. A paused
   * screen never counts.
   */
  private counted() {
    const all = [...this.connections].filter(
      (c) => c.waitFor !== false && !c.paused,
    );
    const main = all.filter(
      (c) => c.waitFor ?? c.seats.some((s) => s !== "spectator"),
    );
    return main.length ? main : all;
  }

  /** The screens that count and haven't shown everything sent to them. */
  private behind() {
    return this.counted().filter((c) => !c.late && c.played < c.sent);
  }

  private behindNames() {
    const seats = new Set(this.behind().flatMap((c) => c.seats));
    return [...seats].map((s) => playerName(this._players, s));
  }

  /**
   * Does whatever was waiting for the screens to catch up: sends the next
   * held part, opens the moves again, and asks the bots. Run whenever a
   * screen might have caught up, joined or left.
   */
  private advance() {
    while (this.hold && !this.behind().length) {
      const next = this.hold.parts.shift();
      if (next) this.postPart(next);
      else {
        this.hold = undefined;
        this.postOpen(this.connections);
      }
    }
    if (this.hold) {
      const seats = [...new Set(this.behind().flatMap((c) => c.seats))];
      const told = JSON.stringify(seats);
      if (told !== this.hold.told) {
        this.hold.told = told;
        for (const c of this.connections)
          this.post(c, { type: "holding", for: seats });
      }
    }
    this.flush();
    this.scheduleBots();
    this.watchForLate();
  }

  /** Stops waiting for a screen that takes longer than `syncTimeout`, each on its own timer. */
  private watchForLate() {
    if (this.syncTimeout === undefined) return;
    const waiting = this.hold !== undefined || this.nextBotTurn() !== undefined;
    const behind = waiting ? this.behind() : [];
    for (const c of this.connections)
      if (!behind.includes(c)) this.stopTimer(c);
      else
        c.timer ??= setTimeout(() => {
          c.timer = undefined;
          c.late = true;
          this.advance();
        }, this.syncTimeout);
  }

  private stopTimer(c: Connection<V, InputOf<Actions>>) {
    clearTimeout(c.timer);
    c.timer = undefined;
  }

  /** With no screens at all, or only paused ones, the bots rest. */
  private botsMayMove() {
    return !this.hold && this.counted().length > 0 && !this.behind().length;
  }

  /** The first bot seat that may act now and has something legal to do. */
  private nextBotTurn() {
    if (!this._state || this._state.status === "finished") return undefined;
    for (const player of actors(this.game, this._state)) {
      const bot = this.roster.find((p) => p.id === player)?.controller;
      if (typeof bot !== "function") continue;
      const moves = describeMoves(this.game, this._state, player);
      if (moves.length) return { player, bot, moves };
    }
    return undefined;
  }

  private scheduleBots() {
    if (this.botAsked === this._state || !this.botsMayMove()) return;
    clearTimeout(this.botTimer);
    const turn = this.nextBotTurn();
    if (!turn) return;
    const at = this.state;
    this.botAsked = at;
    this.botTimer = setTimeout(() => {
      // A screen joined since; asked again once it has caught up
      if (!this.botsMayMove()) this.botAsked = undefined;
      else void this.askBot(turn, at);
    }, this.botDelay);
  }

  private async askBot(
    {
      player,
      bot,
      moves,
    }: NonNullable<ReturnType<GameTable<V, Actions>["nextBotTurn"]>>,
    at: State<V>,
  ) {
    try {
      const input = await bot({
        view: view(this.game, at, player),
        player,
        random: this.botRandom,
        moves,
        ...ask(moves),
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
