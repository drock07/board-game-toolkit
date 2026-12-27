import {
  replay,
  type Game,
  type InputOf,
  type PlayerId,
  type RangedInput,
  type View,
  type ViewEvent,
} from "@drock07/board-game-toolkit-engine";
import {
  isSocket,
  listen,
  type GameTable,
  type Player,
  type ScreenMessage,
  type SocketLike,
  type Step,
  type TableClient,
  type TableMessage,
  type Viewer,
} from "@drock07/board-game-toolkit-engine/table";

export type EventType = ViewEvent["type"];

/** The seat's event with the given type. */
export type EventOfType<V, K extends EventType | "*"> = K extends EventType
  ? Extract<ViewEvent<V>, { type: K }>
  : ViewEvent<V>;

/** Called with each of a seat's events as it plays back. */
export type EventHandler<V, K extends EventType | "*" = "*"> = (
  event: EventOfType<V, K>,
  /** The seat's displayed view, which already includes the event. */
  view: View<V>,
) => void | Promise<void>;

/** What a screen shows that isn't one seat's. */
export interface ScreenSnapshot {
  /**
   * `"connecting"` until the table answers, `"waiting"` while players join,
   * and `"started"` once there's a game to show. On one device it's
   * `"started"` from the first render.
   */
  status: "connecting" | "waiting" | "started";
  /** Everyone in the game, in seat order. While waiting, who has joined. */
  players: readonly Player[];
  /** The seats this screen has: the ones `useSeat` can show. */
  seats: readonly Viewer[];
  /** Who may act now. Empty while events play back. */
  actors: readonly PlayerId[];
  /** True while events are playing back. */
  playing: boolean;
  /**
   * The seats on other screens that everyone is waiting for. When a round of
   * everyone acting at once ends, all the screens catch up before the result
   * shows, and again before the next move. Empty while this screen is still
   * playing back itself.
   */
  waitingFor: readonly Viewer[];
}

/** What one seat shows now. */
export interface SeatSnapshot<V, Actions> {
  player: Viewer;
  /**
   * The displayed view. Lags the table's state while events play back, one
   * event at a time (`shown` included). Its `waiting` is empty then, and
   * while the table waits for another screen, since nothing can be
   * answered yet.
   */
  view: View<V>;
  /**
   * The seat's legal inputs, if a person plays it: one per move, ready to
   * `submit`. Empty while events play back, while a submitted move is on
   * its way, and when it's someone else's turn. Narrow them with an
   * action's `is`.
   *
   * @example
   * // [{ player: "p1", action: "placeMark", args: { index: 0 } },
   * //  { player: "p1", action: "placeMark", args: { index: 4 } }]
   * seat.legal.filter(placeMark.is).find((i) => i.args.index === 4);
   */
  legal: readonly InputOf<Actions>[];
  /**
   * The seat's moves with a number to choose, such as a bet: each arg that
   * takes one is a `Range`, with its `min` and `max`. Not in `legal`, and
   * empty whenever that is closed. Narrow them with an action's `isRanged`,
   * and submit one with the action's `by`.
   */
  ranges: readonly RangedInput[];
  /** The seat's events so far, oldest first, up to `logLimit`. */
  log: readonly ViewEvent<V>[];
}

export interface GameScreenOptions {
  /** How many of each seat's events `log` keeps. Defaults to 200. */
  logLimit?: number;
}

/** A way to reach a table that isn't a plain WebSocket, e.g. a socket shared with chat. */
export interface Channel {
  send(message: ScreenMessage): void;
  /** Registers what to call with each message from the table. */
  receive(handler: (message: unknown) => void): void;
}

type VarsOf<G> = G extends Game<infer V, infer _A> ? V : unknown;
type ActionsOf<G> = G extends Game<infer _V, infer A> ? A : never;

/**
 * The screen of a game, for typing a prop: `ScreenOf<typeof crazyEights>`.
 */
export type ScreenOf<G> = GameScreen<VarsOf<G>, ActionsOf<G>>;

interface Listener<V> {
  player: Viewer;
  type: EventType | "*";
  handler: EventHandler<V>;
  /** Resolves when the listener is removed, so it can't hold playback up. */
  removed: Promise<void>;
}

interface Seat<V, Actions> {
  view: View<V>;
  log: readonly ViewEvent<V>[];
  snapshot?: SeatSnapshot<V, Actions>;
  /** What `snapshot` was made from, to keep it while nothing changes. */
  from?: { view: View<V>; closed: boolean };
}

const NONE: readonly never[] = [];

/**
 * Shows a table's game on one screen: plays each move's events back one at
 * a time onto its seats' views, all together, waiting for any handlers.
 * Framework-free; `useScreen`, `useSeat` and `useGameEvent` read it.
 *
 * It plays while something is subscribed, and pauses otherwise. The table
 * doesn't wait for a paused screen, so one that's never used, like the extra
 * one React's StrictMode makes, holds nothing up.
 */
export class GameScreen<V, Actions> {
  private readonly logLimit: number;
  private send: (message: ScreenMessage) => void = () => {};
  private hangUp: () => void = () => {};
  private connected = true;

  private status: ScreenSnapshot["status"] = "connecting";
  private players: readonly Player[] = [];
  private seats = new Map<Viewer, Seat<V, Actions>>();
  private seatIds: readonly Viewer[] = [];
  /** The latest `open` message: stale once a later part arrives. */
  private open:
    | Extract<TableMessage<V, InputOf<Actions>>, { type: "open" }>
    | undefined;

  /** The seats the table is waiting for, until the next `open`. */
  private holding: readonly Viewer[] | undefined;

  /** Parts still to play, and the last one received and acknowledged. */
  private queue: { part: number; steps: Step<V>[] }[] = [];
  private received = -1;
  private acknowledged = -1;

  private nextSubmit = 1;
  private readonly submits = new Map<
    number,
    { player: PlayerId; answer: (reason?: string) => void }
  >();

  private readonly subscribers = new Set<() => void>();
  private readonly listeners = new Set<Listener<V>>();
  private snapshot!: ScreenSnapshot;

  /** Whether anything is subscribed, updated a microtask late. */
  private active = false;
  private pumping = false;
  /** Whether the table has been told that this screen is paused. */
  private toldPaused = false;
  /** Bumped by a restart or a pause, so stale playback stops. */
  private generation = 0;

  private constructor(opts: GameScreenOptions) {
    this.logLimit = opts.logLimit ?? 200;
    this.emit();
  }

  /**
   * Opens a screen on a table on this device, showing every seat and a
   * spectator's unless `seats` narrows it. The game is there at once.
   *
   * @example
   * const screen = GameScreen.connect(table);
   */
  static connect<V, Actions>(
    table: GameTable<V, Actions>,
    opts?: GameScreenOptions & { seats?: readonly Viewer[] },
  ): GameScreen<V, Actions>;
  /**
   * Opens a screen on a table elsewhere, over a WebSocket or a `Channel`.
   * Name the game's type, which a connection can't tell. Call it as soon as
   * you make the socket, so no message is missed.
   *
   * @example
   * const screen = GameScreen.connect<typeof crazyEights>(new WebSocket(url));
   */
  static connect<G>(
    connection: SocketLike | Channel,
    opts?: GameScreenOptions,
  ): ScreenOf<G>;
  static connect<V, Actions>(
    to: GameTable<V, Actions> | SocketLike | Channel,
    opts: GameScreenOptions & { seats?: readonly Viewer[] } = {},
  ): GameScreen<V, Actions> {
    const screen = new GameScreen<V, Actions>(opts);
    if ("connect" in to) {
      const table = to;
      const client: TableClient = table.connect(
        { send: (m) => screen.receive(m) },
        { seats: opts.seats ?? "all" },
      );
      screen.send = (m) => client.receive(m);
      screen.hangUp = () => client.disconnect();
    } else if (isSocket(to)) {
      screen.send = (m) => to.send(JSON.stringify(m));
      listen(to, (m) => screen.receive(m as TableMessage<V, InputOf<Actions>>));
      to.addEventListener("close", () => screen.disconnect());
    } else {
      screen.send = (m) => to.send(m);
      to.receive((m) => screen.receive(m as TableMessage<V, InputOf<Actions>>));
    }
    return screen;
  }

  /**
   * Stops listening to the table. The screen keeps showing what it has, and
   * moves are refused. A socket's `close` does this for you; closing the
   * socket is up to you.
   */
  disconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    this.hangUp();
    this.open = undefined;
    for (const { answer } of this.submits.values()) answer("Disconnected");
    this.submits.clear();
    this.emit();
  }

  // -------------------------------------------------------------------------
  // Reading

  subscribe = (subscriber: () => void): (() => void) => {
    this.subscribers.add(subscriber);
    this.updateActive();
    return () => {
      this.subscribers.delete(subscriber);
      this.updateActive();
    };
  };

  getSnapshot = (): ScreenSnapshot => this.snapshot;

  /** One seat's view, legal inputs and log. Throws before the start, or if the screen doesn't have the seat. */
  getSeat(player: Viewer): SeatSnapshot<V, Actions> {
    const snapshot = this.seats.get(player)?.snapshot;
    if (snapshot) return snapshot;
    throw new Error(
      this.status === "started"
        ? `This screen doesn't have the seat "${player}", only ${this.seatIds.join(", ")}`
        : `There is no game to show yet: check that the screen's status is "started"`,
    );
  }

  /** Registers a playback handler for one seat's events. Playback waits for what it returns. */
  on<K extends EventType | "*">(
    player: Viewer,
    type: K,
    handler: EventHandler<V, K>,
  ): () => void {
    let remove!: () => void;
    const removed = new Promise<void>((resolve) => (remove = resolve));
    const listener: Listener<V> = {
      player,
      type,
      handler: handler as unknown as EventHandler<V>,
      removed,
    };
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      remove();
    };
  }

  // -------------------------------------------------------------------------
  // Playing

  /** Plays an input. Resolves with why it was rejected, or undefined if it was played. */
  submit = (input: InputOf<Actions>): Promise<string | undefined> => {
    if (!this.connected) return Promise.resolve("Disconnected");
    return new Promise((answer) => {
      const id = this.nextSubmit++;
      this.submits.set(id, { player: input.player, answer });
      this.emit();
      this.send({ type: "submit", id, input });
    });
  };

  private receive(message: TableMessage<V, InputOf<Actions>>) {
    if (!this.connected) return;
    switch (message.type) {
      case "waiting":
        this.status = "waiting";
        this.players = message.players;
        this.seatIds = message.seats;
        this.emit();
        break;
      case "start":
        this.generation++;
        this.pumping = false;
        this.queue = [];
        this.open = undefined;
        this.holding = undefined;
        this.status = "started";
        this.players = message.players;
        this.seatIds = message.seats;
        this.received = message.part;
        this.seats = new Map(
          message.seats.map((s) => [s, { view: message.views[s]!, log: NONE }]),
        );
        this.emit();
        void this.pump();
        // Late, so whatever is about to subscribe can, and `send` is ready
        queueMicrotask(() => this.tellIfPaused());
        break;
      case "part":
        this.received = message.part;
        this.queue.push({ part: message.part, steps: [...message.steps] });
        this.emit();
        void this.pump();
        break;
      case "holding":
        this.holding = message.for;
        this.open = undefined;
        this.emit();
        break;
      case "open":
        this.open = message;
        this.holding = undefined;
        this.emit();
        break;
      case "answer": {
        const submit = this.submits.get(message.id);
        this.submits.delete(message.id);
        this.emit();
        submit?.answer(message.reason);
        break;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Playback

  /**
   * Starts or pauses playback to match whether anything is subscribed. It
   * looks a microtask later, so handlers mounted along with the first
   * subscriber are ready, and an unmount straight into a remount goes on.
   */
  private updateActive() {
    queueMicrotask(() => {
      const active = this.subscribers.size > 0;
      if (active === this.active) return;
      this.active = active;
      if (active) return void this.pump();
      this.generation++;
      this.pumping = false;
      this.emit();
      this.tellIfPaused();
    });
  }

  /** Tells the table not to wait for this screen. The next `played` undoes it. */
  private tellIfPaused() {
    if (this.active || this.toldPaused || !this.connected) return;
    if (this.status !== "started") return;
    this.toldPaused = true;
    this.send({ type: "paused" });
  }

  /** Plays queued parts, telling the table as each is done. */
  private async pump() {
    if (!this.active || this.pumping || this.status !== "started") return;
    this.pumping = true;
    const gen = this.generation;
    for (let next = this.queue[0]; next; next = this.queue[0]) {
      for (let step = next.steps.shift(); step; step = next.steps.shift()) {
        const shown = this.show(step);
        if (!shown) continue;
        await shown;
        if (gen !== this.generation) return;
      }
      this.queue.shift();
      this.acknowledge(next.part);
      if (gen !== this.generation) return;
    }
    this.pumping = false;
    this.emit();
    this.acknowledge(this.received);
  }

  private acknowledge(part: number) {
    if (!this.connected) return;
    // After a pause, say it again: that's how the table knows it's over
    if (part <= this.acknowledged && !this.toldPaused) return;
    this.acknowledged = part;
    this.toldPaused = false;
    this.send({ type: "played", part });
  }

  /** Shows a step on every seat at once. Returns what to wait for, if any handler is listening. */
  private show(step: Step<V>): Promise<unknown> | undefined {
    const calls: { listener: Listener<V>; event: ViewEvent<V> }[] = [];
    for (const [player, seat] of this.seats) {
      const event = step[player];
      if (!event) continue;
      seat.view = replay(seat.view, [event]);
      seat.log = [...seat.log, event].slice(-this.logLimit);
      for (const listener of this.listeners)
        if (
          listener.player === player &&
          (listener.type === "*" || listener.type === event.type)
        )
          calls.push({ listener, event });
    }
    if (!calls.length) return undefined;
    this.emit();
    return Promise.all(
      calls.map(async ({ listener, event }) => {
        try {
          const { view } = this.getSeat(listener.player);
          await Promise.race([listener.handler(event, view), listener.removed]);
        } catch (err) {
          console.error("useGameEvent handler failed", err);
        }
      }),
    );
  }

  private emit() {
    const playing = this.pumping || this.queue.length > 0;
    const open =
      !playing && this.open?.part === this.received ? this.open : undefined;
    // Nothing can be answered now, whatever the flow is waiting on
    const closed = playing || this.holding !== undefined;
    const moving = new Set([...this.submits.values()].map((s) => s.player));
    for (const [player, seat] of this.seats) {
      const legal =
        (!moving.has(player) && open?.legal[player]) ||
        (NONE as readonly InputOf<Actions>[]);
      const ranges =
        (!moving.has(player) && open?.ranges[player]) ||
        (NONE as readonly RangedInput[]);
      const was = seat.snapshot;
      if (
        was &&
        seat.from?.view === seat.view &&
        seat.from.closed === closed &&
        was.legal === legal &&
        was.ranges === ranges &&
        was.log === seat.log
      )
        continue;
      seat.from = { view: seat.view, closed };
      seat.snapshot = {
        player,
        view: closed ? { ...seat.view, waiting: [] } : seat.view,
        legal,
        ranges,
        log: seat.log,
      };
    }
    this.snapshot = {
      status: this.status,
      players: this.players,
      seats: this.seatIds,
      actors: open?.actors ?? NONE,
      playing,
      waitingFor:
        playing || !this.holding
          ? NONE
          : this.holding.filter((s) => !this.seats.has(s)),
    };
    for (const s of [...this.subscribers]) s();
  }
}
