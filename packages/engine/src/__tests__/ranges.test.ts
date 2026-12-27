// An entry of `enumerate` may hold a `range`, so a move with too
// many values to list is still described exactly.
import { assert, expect, expectTypeOf, test } from "vitest";
import {
  apply,
  check,
  defaultNodes,
  define,
  fillRanges,
  init,
  legalInputs,
  legalMoves,
  randomBot,
  range,
  type PlayerId,
  type Range,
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
  enumerate: (s) => [{ amount: range(1, s.vars.bankroll) }],
  execute(tx, { amount }) {
    expectTypeOf(amount).toEqualTypeOf<number>();
    tx.vars.bankroll -= amount;
  },
});

// Strike needs a target and Thorns doesn't: args that depend on each other
const play = action("play", {
  enumerate: (s, actor) =>
    s.vars.hand.flatMap((c): { card: string; target?: PlayerId }[] =>
      c.needsTarget
        ? s.players
            .filter((p) => p !== actor)
            .map((target) => ({ card: c.id, target }))
        : [{ card: c.id }],
    ),
  execute(tx, { card, target }) {
    expectTypeOf(target).toEqualTypeOf<PlayerId | undefined>();
    tx.vars.hand = tx.vars.hand.filter((c) => c.id !== card);
  },
});

// How many you may take depends on which stack
const take = action("take", {
  enumerate: (s) =>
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

test("legal inputs are all complete, and ranges are listed apart", () => {
  const { legal, ranges } = legalMoves(game, start(), "a");
  assert.deepEqual(legal, legalInputs(game, start(), "a"));
  assert.deepEqual(
    legal.map((i) => i.action),
    ["play", "play", "pass"],
  );
  assert.deepEqual(
    ranges.map((r) => r.args),
    [
      { amount: { $range: true, min: 1, max: 5000 } },
      { stack: "small", count: { $range: true, min: 1, max: 2 } },
      { stack: "big", count: { $range: true, min: 1, max: 9 } },
    ],
  );
  assert.ok(isPlain(ranges));
});

test("a UI gets typed bounds, and submits with `by`", () => {
  const s = start();
  const found = legalMoves(game, s, "a").ranges.find(bet.isRanged)!;
  expectTypeOf(found.args).toEqualTypeOf<{ amount: Range }>();
  const input = bet.by("a", { amount: found.args.amount.max });
  const out = apply(game, s, input);
  assert.ok(out.ok);
  assert.equal(out.state.vars.bankroll, 0);
  // With nothing left to bet, there's no bet
  assert.equal(
    legalMoves(game, out.state, "a").ranges.some(bet.isRanged),
    false,
  );
  assert.deepEqual(
    fillRanges(found, (r) => r.max),
    input,
  );
  // @ts-expect-error -- a number is sent, not a range
  bet.by("a", { amount: range(1, 2) });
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
    const odd = action("odd", { enumerate: () => [entry()], execute() {} });
    const g = rules({
      players: 1,
      setup: (tx) => {
        tx.vars = { bankroll: 0, hand: [], stacks: {} };
      },
      flow: loop({}, prompt(odd)),
    });
    return () => legalMoves(g, init(g, { players: ["a"], seed: "s" }));
  };
  const re = /only use a range as a field/;
  expect(offering(() => range(1, 3))).toThrow(re);
  expect(offering(() => ({ to: { x: range(1, 3) } }))).toThrow(re);
  expect(offering(() => ({ n: range(1, 3), all: [range(1, 3)] }))).toThrow(re);
  expect(offering(() => ({ n: range(1, 3), to: { x: 1 } }))).not.toThrow();
  expect(() => range(1, 2.5)).toThrow(/whole numbers/);
});
