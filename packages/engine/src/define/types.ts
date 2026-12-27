// The typed authoring layer: readers and transactions, actions, authored
// nodes, games, the node-builder registry, abilities and `Core`.
import type { ArgsOf, Ranged, RangedInput } from "../ranges.js";
import type {
  AbilityNode,
  ActionImpl,
  Entity,
  EntityId,
  Exit,
  GameDef,
  GameEvent,
  Kind,
  PlayerId,
  Reader,
  Scoped,
  Node as SpecNode,
  Tx,
} from "../types.js";
import type { Before, Effect, EntityType, ZoneFamily } from "./handles.js";

// --- Typed state access ----------------------------------------------------

// One `Reader` and one `Tx`: the engine's, which are typed by the handles
export type { Reader, Scoped, Tx };

// --- Actions ----------------------------------------------------------------

/**
 * One move: what a client sends, a replay stores and a bot picks. Build one
 * with an action's `by`. `N` is the action's name and `A` its args.
 *
 * @example
 * placeMark.by("p1", { index: 4 });
 * // { player: "p1", action: "placeMark", args: { index: 4 } }
 */
export interface Input<N extends string, A> {
  /** Who makes the move. */
  player: PlayerId;
  /** The action's name. */
  action: N;
  /** What `enumerate` lists one of. Undefined for an action without args. */
  args: A;
}

type By<N extends string, A> = [A] extends [void]
  ? (player: PlayerId) => Input<N, void>
  : (player: PlayerId, args: A) => Input<N, A>;

/**
 * A named action. Get one back from a game with `game.action(name)`. `P` is
 * what `enumerate` lists, which differs from the args `A` where it has ranges.
 */
export interface Action<V, N extends string, A, P = A> {
  readonly name: N;
  /** The input that plays this action, by `player`. */
  readonly by: By<N, A>;
  /**
   * Narrows an input to this action, so its args are typed.
   *
   * @example
   * seat.legal.filter(placeMark.is).find((i) => i.args.index === 4);
   */
  readonly is: (input: { action: string }) => input is Input<N, A>;
  /**
   * Narrows a move from `seat.ranges` to this action, so its ranges are typed.
   *
   * @example
   * seat.ranges.find(placeBet.isRanged)?.args.amount.max;
   */
  readonly isRanged: (input: RangedInput) => input is RangedInput<N, Ranged<P>>;
  readonly impl: ActionImpl<V>;
  readonly __vars?: V;
}

/** What `execute` may return: a result for the node that holds the prompt. */
export type ActionResult = void | "end" | Exit;

/** An action without args. `V` is your vars. */
export interface PlainActionDef<V> {
  /** Returns `true`, or the reason the player can't do this now. Without it, they always can. */
  validate?(s: Reader<V>, actor: PlayerId): true | string;
  /** Changes the state through `tx`, once the input is known to be legal. */
  execute(tx: Tx<V>, actor: PlayerId): ActionResult;
}

/**
 * An action with args. `V` is your vars, and `P` whatever `enumerate` returns
 * an array of. The args are the same shape, with a number for each `range`.
 */
export interface ActionDef<V, P> {
  /**
   * Lists the legal moves: exactly the args the player may pass now, one
   * element per move. An input is legal when its args equal one of them, and
   * bots, `fuzz` and `legalInputs` find moves here.
   *
   * Its return type is also the type of `args` in `execute` and `by`. The
   * shape is yours, but an input is sent and saved, so keep it to small JSON:
   * indexes, ids and names, not entities.
   *
   * For a number with too many values to list, make the field a `range`.
   *
   * @param s - The game as it is now, read-only.
   * @param actor - The player who would act.
   *
   * @example
   * enumerate: (s, actor) => s.entities(hand.of(actor)).map((c) => ({ id: c.id })),
   *
   * @example
   * enumerate: (s) => [{ amount: range(1, s.vars.bankroll) }],
   */
  enumerate(s: Reader<V>, actor: PlayerId): P[];
  /** Only for an action without args. Here, `enumerate` decides what's legal. */
  validate?: never;
  /**
   * Changes the state through `tx`, once the input is known to be legal.
   *
   * @param tx - The transaction: reads like `s`, and changes the game.
   * @param args - The legal args.
   * @param actor - The player acting.
   */
  execute(tx: Tx<V>, args: ArgsOf<P>, actor: PlayerId): ActionResult;
}

/**
 * What a prompt needs from an action. Deliberately minimal: using the full
 * `Action` here would contextually type inline `action(...)` calls through
 * `by`'s conditional type and break their args inference.
 */
export type ActionLike<V> = { readonly name: string; readonly __vars?: V };

// --- Authored flow ----------------------------------------------------------

/** What a node's `lower` may use to produce its spec node and impl entries. */
export interface Lowerer<V> {
  /** A unique node id: the kind's name, numbered when repeated. */
  id(kind: string): string;
  /** Registers a condition under `name` and returns the name. */
  cond(name: string, fn: (s: Reader<V>) => boolean): string;
  /** Registers a step under `name` and returns the name. */
  step(name: string, fn: (tx: Tx<V>) => void): string;
  /** Registers a read-only query under `name` and returns the name. */
  query(name: string, fn: (s: Reader<V>) => unknown): string;
  /** Registers an action handle and returns its name. */
  action(handle: ActionLike<V>): string;
  readonly visit: (child: Node<V, unknown>) => SpecNode;
}

/**
 * An authored node: its kind module, the actions inside (phantom), and how
 * to lower it. `rules` collects every node's module into the game's kinds.
 */
export interface Node<V, Actions> {
  readonly module: Kind;
  readonly __actions?: Actions;
  lower(l: Lowerer<V>): SpecNode;
}

/** The action handles inside a node, from its phantom. */
export type ActionsIn<N> = N extends { readonly __actions?: infer Actions }
  ? Exclude<Actions, undefined>
  : never;

/**
 * Makes an authored node. For kind authors. Returns `Node<V, never>`, which
 * fits any `Node<V, Actions>`; the builder's declared type supplies `Actions`.
 */
export const node = <V>(
  module: Kind<never>,
  lower: (l: Lowerer<V>) => SpecNode,
): Node<V, never> => ({
  module: module,
  lower,
});

/**
 * What `rules` returns: a game to run with `init` and `apply`. `V` is its
 * vars, and `Actions` the union of its action handles, collected from its flow.
 */
export interface Game<V, Actions> extends GameDef<V> {
  /** The typed handle of one of the game's actions. */
  readonly action: <N extends NameOf<Actions>>(
    name: N,
  ) => Extract<Actions, { name: N }>;
  readonly __actions?: Actions;
}

type NameOf<Actions> = Actions extends { name: infer N extends string }
  ? N
  : never;
/**
 * Any input of a game with these actions: a union with one `Input` per
 * action, told apart by `action`.
 *
 * @example
 * // For Tic-Tac-Toe, whose actions are `placeMark` and `again`:
 * | { player: string; action: "placeMark"; args: { index: number } }
 * | { player: string; action: "again"; args: void }
 */
export type InputOf<Actions> =
  Actions extends Action<infer _V, infer N, infer A, infer _P>
    ? Input<N, A>
    : never;
/** Any input of a game: `GameInput<typeof ticTacToe>`. See `InputOf`. */
export type GameInput<G> =
  G extends Game<infer _V, infer Actions> ? InputOf<Actions> : never;

// --- Node definitions -------------------------------------------------------

/**
 * The registry of node builders by kind name, each a generic alias over the
 * game's vars. A kind adds itself with one augmentation:
 *
 *     declare module "../define/types.js" { interface NodeBuilders<V> { turn: TurnBuilder<V> } }
 *
 * `withNodes` reads a game's builders out of it; `defineNode` checks a kind's
 * implementation against it with `unknown` vars. This is the one place
 * TypeScript needs help: it can't produce a vars-bound builder type from a
 * generic function value, so the registry declares it instead.
 */
export interface NodeBuilders<V> {
  readonly __vars?: V;
}

export type KindName = Exclude<keyof NodeBuilders<unknown>, "__vars">;

/**
 * A node builder by name. The nodes it builds carry their kind modules
 * (`node(kind, lower)`), so a builder may also be shorthand that composes
 * other builders, with no kind of its own. The builder is checked with
 * `unknown` vars: it only moves functions into the impl and never looks
 * inside them, so that check holds for every game.
 */
export interface NodeDef<N extends KindName, S = never> {
  readonly name: N;
  readonly build: NodeBuilders<unknown>[N];
  /**
   * What the innermost node of this kind shows players (its kind's `show`),
   * read from a view: `turnNode.shown(view)?.counts.roll`. Undefined when
   * no such node is running, or the kind shows nothing.
   */
  readonly shown: (view: {
    readonly shown: Record<string, unknown>;
  }) => S | undefined;
}

/**
 * Defines a node builder: `defineNode("turn", { build, kind })`. The name is
 * a separate argument so it's inferred before `build` is checked against the
 * registry's type. Pass the `kind` when it shows players something, so
 * `shown` is typed; the kind's spec nodes must use the builder's name.
 */
export function defineNode<N extends KindName, S = never>(
  name: N,
  def: { build: NodeBuilders<unknown>[N]; kind?: Kind<never, S> },
): NodeDef<N, S> {
  return {
    name,
    build: def.build,
    shown: (view) => view.shown[name] as S | undefined,
  };
}

/** The builders a list of definitions gives, by name, bound to `V`. */
export type Extended<V, Ds extends readonly NodeDef<KindName, unknown>[]> = {
  [D in Ds[number] as D["name"]]: NodeBuilders<V>[D["name"]];
};

// --- Abilities --------------------------------------------------------------

/** What fired an ability: its entity, the entity's owner, and the event's data. */
export interface Fired<P, T> {
  self: Entity<P>;
  owner: PlayerId | undefined;
  data: T;
}

/** Reads the running ability's `Fired` from any reader or transaction inside its handler. */
export interface Trigger<P, T> {
  readonly self: (s: Scoped & { entity(id: EntityId): Entity }) => Entity<P>;
  readonly owner: (s: Scoped) => PlayerId | undefined;
  /** An effect's data is live, and in a transaction a draft whose changes are kept. */
  readonly data: (s: Scoped) => T;
}

/** An authored ability: lowered by `rules` next to the flow. */
export interface Ability<V, A> {
  readonly __actions?: A;
  lower(l: Lowerer<V>): {
    node: AbilityNode;
    matches: (s: never, event: GameEvent, self: Entity) => boolean;
    /** The effect it reacts to, if `on` is one. */
    effect?: Effect<V, unknown>;
    /** A game-wide ability's `who`. */
    who?: (s: never, event: GameEvent) => PlayerId | undefined;
  };
}

/** What `define` gives: the game's types, `action`, `rules`, and `withNodes` for node kinds. */
export interface Core<V> {
  readonly __vars?: V;
  // The args overload must come first: overload resolution skips lambdas on
  // its first pass, so a def with `enumerate` would otherwise match the plain
  // overload and have `execute`'s parameters fixed as (tx, actor).
  readonly action: {
    /**
     * Something a player can do, with args typed by what `enumerate` returns.
     * If a def matches no overload, the error under "Overload 1" is the one
     * that names the problem.
     *
     * @example
     * const playCard = action("playCard", {
     *   enumerate: (s, actor) => s.entities(hand.of(actor)).map((c) => ({ id: c.id })),
     *   execute: (tx, { id }) => tx.move(id, table),
     * });
     */
    <N extends string, P>(
      name: N,
      def: ActionDef<V, P>,
    ): Action<V, N, ArgsOf<P>, P>;
    /** Something a player can do, without args: `action("pass", { execute: () => {} })`. */
    <N extends string>(name: N, def: PlainActionDef<V>): Action<V, N, void>;
  };
  // The abilities are inferred as a tuple: one type parameter for their
  // actions would be fixed by the first ability and reject the rest
  readonly rules: <
    Actions extends ActionLike<V>,
    const As extends readonly Ability<V, unknown>[] = [],
  >(def: {
    players?: number | [number, number];
    setup(tx: Tx<V>): void;
    flow: Node<V, Actions>;
    abilities?: As;
  }) => Game<V, Actions | ActionsIn<As[number]>>;
  /**
   * An effect, with how it resolves and who sees it:
   * `effect("damage", { resolve: (tx, d: Damage) => ... })`. A game gets
   * every effect declared before its `rules`.
   */
  readonly effect: <T>(
    name: string,
    def?: {
      resolve?: (tx: Tx<V>, data: T) => void;
      /** Who sees it in their events; everyone when absent. */
      to?: (data: T) => readonly PlayerId[];
    },
  ) => Effect<V, T>;
  readonly ability: {
    /**
     * An ability of entities of type `of` (narrowed by `where`), live while
     * one is in a zone of family `in`. It fires on `on`: an effect (after it
     * resolves), an effect's `.before` (before it resolves, and may change
     * its data), or `"enters"` (this entity arrived in its zone), when `when` holds, both when the event
     * happens and again when the ability's turn comes. `then` builds the
     * handler from `t`, which reads the running ability's entity, owner and
     * event data; an effect's data is live, and changes to it in a
     * transaction are kept. `pause: "everyone"` holds every other fiber while
     * it runs.
     */
    <P, T = void, A = never>(def: {
      of: EntityType<P>;
      where?: (self: Entity<P>) => boolean;
      in: ZoneFamily<P>;
      on: Effect<V, T> | Before<V, T> | "enters";
      pause?: "everyone";
      when?: (s: Reader<V>, t: Fired<P, T>) => boolean;
      then: (t: Trigger<P, T>) => Node<V, A>;
    }): Ability<V, A>;
    /**
     * A game-wide ability: a rule, carried by no entity. `who` answers its
     * prompts; without it (or when it returns undefined), the player bound
     * where the effect was caused answers, else the first seat. Use it for a
     * reaction that must not depend on hidden cards, e.g. always asking an
     * Attack's target.
     */
    <T, A = never>(def: {
      on: Effect<V, T> | Before<V, T>;
      pause?: "everyone";
      who?: (s: Reader<V>, data: T) => PlayerId | undefined;
      when?: (s: Reader<V>, data: T) => boolean;
      then: (t: Trigger<never, T>) => Node<V, A>;
    }): Ability<V, A>;
  };
  /** Adds node builders, bound to this game's types: `withNodes([...defaultNodes, turnNode])`. */
  readonly withNodes: <const Ds extends readonly NodeDef<KindName, unknown>[]>(
    defs: Ds,
  ) => Core<V> & Extended<V, Ds>;
}

// --- The built-in node kinds -------------------------------------------------

export type SeqBuilder<V> = <const C extends Node<V, ActionLike<V>>[]>(
  ...children: C
) => Node<V, ActionsIn<C[number]>>;
/** A step may return `{ exit: outcome }` to raise an outcome. */
export type StepBuilder<V> = (
  run: (tx: Tx<V>) => void | Exit,
) => Node<V, never>;
/** Players take turns at `body`, until `until` holds or `rounds` passes are done. */
export type TurnsBuilder<V> = <Actions>(
  opts: {
    order?: "clockwise" | "counterclockwise";
    until?: (s: Reader<V>) => boolean;
    rounds?: number;
    /** The player who takes the first turn. Defaults to the first seat. */
    from?: (s: Reader<V>) => PlayerId;
    /** Who may take a turn now; the others are skipped. Defaults to everyone. */
    among?: (s: Reader<V>) => readonly PlayerId[];
  },
  body: Node<V, Actions>,
) => Node<V, Actions>;
/** Repeats `body` until `until` holds (forever when absent), checked before each pass. */
export type LoopBuilder<V> = <Actions>(
  opts: { until?: (s: Reader<V>) => boolean },
  body: Node<V, Actions>,
) => Node<V, Actions>;
/** Options for a node that waits for input. */
export interface WaitOptions {
  /** What players are told it's waiting for: "Roll the dice". In `view.waiting`. */
  label?: string;
}

/** Waits for the current player to take one of the actions. Options may come first: `prompt({ label }, ...actions)`. */
export type PromptBuilder<V> = {
  <const Actions extends ActionLike<V>[]>(
    opts: WaitOptions,
    ...actions: Actions
  ): Node<V, Actions[number]>;
  <const Actions extends ActionLike<V>[]>(
    ...actions: Actions
  ): Node<V, Actions[number]>;
};
/** Runs `body` once per player, all at once, each on its own fiber. */
export type SimultaneousBuilder<V> = <Actions>(
  body: Node<V, Actions>,
) => Node<V, Actions>;
/** Waits for every player to take one of the actions, in any order, once each. Options may come first. */
export type EveryoneBuilder<V> = PromptBuilder<V>;
/** Waits for the first answer from any of `who` (every player when absent). */
export type AnyoneBuilder<V> = <const Actions extends ActionLike<V>[]>(
  opts: WaitOptions & { who?: (s: Reader<V>) => PlayerId[] },
  ...actions: Actions
) => Node<V, Actions[number]>;
/** Runs the first case whose condition holds, or `otherwise`. */
export type BranchBuilder<V> = <
  const C extends { when: (s: Reader<V>) => boolean; then: Node<V, unknown> }[],
  E extends Node<V, unknown> | undefined = undefined,
>(
  cases: C,
  otherwise?: E,
) => Node<V, ActionsIn<C[number]["then"]> | ActionsIn<E>>;
/**
 * The ways `body` may end early: each outcome has an optional guard `when`
 * (checked after every transaction) and an optional handler `then`. Any
 * outcome may also be raised from inside by returning `{ exit: name }`.
 */
export type OutcomesBuilder<V> = <
  const O extends Record<
    string,
    { when?: (s: Reader<V>) => boolean; then?: Node<V, unknown> }
  >,
  Actions,
>(
  outcomes: O,
  body: Node<V, Actions>,
) => Node<V, Actions | ActionsIn<O[keyof O]["then"]>>;

/**
 * Holds a prompt open for the current player across several answers. It ends
 * when an action returns "end" or `until` holds. `limits` caps how often each
 * action may be taken this turn, and `first` lists the only actions allowed
 * as the first answer. Players see its counts as `turnNode.shown(view)`.
 */
export type TurnBuilder<V> = <const Actions extends ActionLike<V>[]>(
  opts: WaitOptions & {
    until?: (s: Reader<V>) => boolean;
    /** How many times each action may be taken this turn. */
    limits?: { [K in Actions[number]["name"]]?: number };
    /** The only actions allowed as the turn's first answer. */
    first?: Actions[number]["name"][];
  },
  ...actions: Actions
) => Node<V, Actions[number]>;

export interface NodeBuilders<V> {
  seq: SeqBuilder<V>;
  turn: TurnBuilder<V>;
  step: StepBuilder<V>;
  turns: TurnsBuilder<V>;
  loop: LoopBuilder<V>;
  branch: BranchBuilder<V>;
  outcomes: OutcomesBuilder<V>;
  prompt: PromptBuilder<V>;
  everyone: EveryoneBuilder<V>;
  anyone: AnyoneBuilder<V>;
  simultaneous: SimultaneousBuilder<V>;
}
