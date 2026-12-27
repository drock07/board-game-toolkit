// Describing legal moves, asking about them, and making them. An entry of `legal` may hold a `range`, so a move with too
// many values to list is still described exactly.
import { assert, expect, expectTypeOf, test } from "vitest";
import { allMoves, countMoves, randomMove } from "../generate.js";
import {
  ask,
  check,
  defaultNodes,
  define,
  describeMoves,
  init,
  oneOf,
  randomBot,
  range,
  seededRandom,
  type PlayerId,
} from "../index.js";
import { isPlainJson as isPlain } from "../json.js";
import { applyOrThrow, fuzz, playBots } from "../testing/index.js";

interface Vars {
  bankroll: number;
  hand: { id: string; needsTarget: boolean }[];
  stacks: Record<string, number>;
}

const { rules, action, loop, prompt } = define<Vars>({
  zones: [],
}).withNodes(defaultNodes);

// Blackjack's bet: too many to list
const bet = action("bet", {
  legal: (s) => [{ amount: range(1, s.vars.bankroll) }],
  execute(tx, { amount }) {
    expectTypeOf(amount).toEqualTypeOf<number>();
    tx.vars.bankroll -= amount;
  },
});

// Strike needs a target and Thorns doesn't: args that depend on each other
const play = action("play", {
  legal: (s, actor) =>
    s.vars.hand.map((c) =>
      c.needsTarget
        ? { card: c.id, target: oneOf(s.players.filter((p) => p !== actor)) }
        : { card: c.id },
    ),
  execute(tx, { card, target }) {
    expectTypeOf(target).toEqualTypeOf<PlayerId | undefined>();
    tx.vars.hand = tx.vars.hand.filter((c) => c.id !== card);
  },
});

// How many you may take depends on which stack
const take = action("take", {
  legal: (s) =>
    Object.entries(s.vars.stacks).map(([stack, size]) => ({
      stack,
      count: range(1, size),
    })),
  execute(tx, { stack, count }) {
    expectTypeOf(stack).toEqualTypeOf<string>();
    expectTypeOf(count).toEqualTypeOf<number>();
    tx.vars.stacks[stack]! -= count;
  },
});
const pass = action("pass", { execute: () => {} });

const game = rules({
  players: 2,
  setup(tx) {
    tx.vars = {
      bankroll: 5000,
      hand: [
        { id: "strike", needsTarget: true },
        { id: "thorns", needsTarget: false },
      ],
      stacks: { small: 2, big: 9, empty: 0 },
    };
  },
  flow: loop({}, prompt(bet, play, take, pass)),
});
const start = () => init(game, { players: ["a", "b"], seed: "s" });
const send = (action: string, args: unknown) =>
  check(game, start(), { player: "a", action, args } as never);

test("a range accepts exactly its whole numbers, and says what they are", () => {
  const why = '"amount" must be a whole number from 1 to 5000';
  for (const n of [1, 137, 5000])
    assert.equal(send("bet", { amount: n }), true);
  for (const n of [0, 5001, -1, 1.5, NaN, Infinity, "5", null, undefined, {}])
    assert.equal(send("bet", { amount: n }), why);
});

test("args of the wrong shape are rejected, not thrown", () => {
  const no = "That move isn't available";
  for (const args of [undefined, null, 5, [], [5], { amount: 5, extra: 1 }])
    assert.equal(send("bet", args), no);
  // A client can't send the range itself back
  assert.notEqual(send("bet", { amount: range(1, 5000) }), true);
});

test("a range depends on the args beside it", () => {
  assert.equal(send("take", { stack: "big", count: 9 }), true);
  assert.equal(
    send("take", { stack: "small", count: 9 }),
    '"count" must be a whole number from 1 to 2',
  );
  assert.equal(
    send("take", { stack: "nope", count: 1 }),
    "That move isn't available",
  );
  // An empty range offers nothing
  assert.equal(
    send("take", { stack: "empty", count: 0 }),
    "That move isn't available",
  );
});

test("a target is needed only by the card that takes one", () => {
  assert.equal(send("play", { card: "strike", target: "b" }), true);
  assert.equal(send("play", { card: "thorns" }), true);
  assert.notEqual(send("play", { card: "strike" }), true);
  assert.notEqual(send("play", { card: "strike", target: "a" }), true);
  assert.notEqual(send("play", { card: "thorns", target: "b" }), true);
});

const asking = () => ask(describeMoves(game, start(), "a"));

test("moves are described as plain data, without the impossible ones", () => {
  const moves = describeMoves(game, start(), "a");
  assert.deepEqual(moves, [
    {
      player: "a",
      action: "bet",
      args: { amount: { $range: true, min: 1, max: 5000 } },
    },
    {
      player: "a",
      action: "play",
      args: { card: "strike", target: { $oneOf: ["b"] } },
    },
    { player: "a", action: "play", args: { card: "thorns" } },
    // The empty stack isn't here
    {
      player: "a",
      action: "take",
      args: { stack: "small", count: { $range: true, min: 1, max: 2 } },
    },
    {
      player: "a",
      action: "take",
      args: { stack: "big", count: { $range: true, min: 1, max: 9 } },
    },
    { player: "a", action: "pass", args: undefined },
  ]);
  assert.deepEqual(describeMoves(game, start(), "b"), []);
  assert.ok(isPlain(moves));
});

test("can asks about the args picked so far, and isLegal about a whole move", () => {
  const { can, isLegal } = asking();
  assert.ok(can(play));
  assert.ok(can(play, { card: "strike" }));
  assert.ok(can(play, { target: "b" }));
  assert.ok(can(play, { card: undefined, target: "b" }));
  assert.ok(!can(play, { card: "thorns", target: "b" }));
  assert.ok(!can(play, { card: "nope" }));
  assert.ok(can(take, { count: 9 }));
  assert.ok(!can(take, { stack: "small", count: 9 }));
  assert.ok(!isLegal(play, { card: "strike" }));
  assert.ok(isLegal(play, { card: "strike", target: "b" }));
  assert.ok(isLegal(play, { card: "thorns" }));
  assert.ok(isLegal(pass));
  // @ts-expect-error -- a card is a string
  can(play, { card: 1 });
  // @ts-expect-error -- there's no such arg
  can(play, { crad: "strike" });
});

test("range gives a number's bounds, given the args picked so far", () => {
  const { range } = asking();
  assert.deepEqual(range(bet, "amount"), { min: 1, max: 5000 });
  assert.deepEqual(range(take, "count"), { min: 1, max: 9 });
  assert.deepEqual(range(take, "count", { stack: "small" }), {
    min: 1,
    max: 2,
  });
  assert.equal(range(take, "count", { stack: "empty" }), undefined);
  // @ts-expect-error -- a stack isn't a number
  range(take, "stack");
  // @ts-expect-error -- a number is sent, not a range
  bet.by("a", { amount: { $range: true, min: 1, max: 2 } });
});

test("allMoves lists every move, or refuses", () => {
  const moves = describeMoves(game, start(), "a");
  assert.equal(countMoves(moves), 5000 + 1 + 1 + 2 + 9 + 1);
  const all = allMoves(moves);
  assert.equal(all.length, countMoves(moves));
  for (const m of all.filter((m) => !bet.is(m)))
    assert.equal(check(game, start(), m), true);
  expect(() => allMoves(moves, { limit: 5013 })).toThrow(/5014 legal moves/);
});

test("randomMove picks an action first, then any of its moves equally", () => {
  const moves = describeMoves(game, start(), "a").filter((m) => !bet.is(m));
  const random = seededRandom("r");
  const seen = new Map<string, number>();
  const n = 9000;
  for (let i = 0; i < n; i++) {
    const m = randomMove(moves, random);
    const key = JSON.stringify([m.action, m.args]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  assert.equal(seen.size, 1 + 1 + 2 + 9 + 1);
  const share = { play: 1 / 6, take: 1 / 33, pass: 1 / 3 };
  for (const [key, count] of seen) {
    const [action] = JSON.parse(key) as [keyof typeof share];
    expect(Math.abs(count / n - share[action]), key).toBeLessThan(0.02);
  }
  expect(() => randomMove([], random)).toThrow(/empty/);
});

test("fuzz and bots play ranged moves", () => {
  const run = fuzz(game, { seeds: 20, players: ["a", "b"], maxInputs: 40 });
  assert.deepEqual(run.failures, []);
  const { inputs } = playBots(game, {
    players: ["a", "b"],
    seed: "s",
    bots: randomBot("r"),
    maxInputs: 60,
  });
  assert.ok(inputs.some(bet.is));
  assert.ok(inputs.some(take.is));
  let s = start();
  for (const i of inputs) s = applyOrThrow(game, s, i);
});

test("a range anywhere but a field of the args is an error", () => {
  const offering = (entry: () => object) => {
    const odd = action("odd", { legal: () => [entry()], execute() {} });
    const g = rules({
      players: 1,
      setup: (tx) => {
        tx.vars = { bankroll: 0, hand: [], stacks: {} };
      },
      flow: loop({}, prompt(odd)),
    });
    return () => describeMoves(g, init(g, { players: ["a"], seed: "s" }));
  };
  const re = /only use range or oneOf as a field/;
  expect(offering(() => range(1, 3))).toThrow(re);
  expect(offering(() => ({ to: { x: range(1, 3) } }))).toThrow(re);
  expect(offering(() => oneOf([1, 2]))).toThrow(re);
  expect(offering(() => ({ n: oneOf([range(1, 3)]) }))).toThrow(re);
  expect(offering(() => ({ n: range(1, 3), all: [range(1, 3)] }))).toThrow(re);
  expect(offering(() => ({ n: range(1, 3), to: { x: 1 } }))).not.toThrow();
  expect(() => range(1, 2.5)).toThrow(/whole numbers/);
});
