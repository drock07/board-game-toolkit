// The Boards guide's claims: a family's instances, their ids and order, and
// a counted family sized by the player count.
import {
  check,
  init,
  view,
  viewZones,
} from "@drock07/board-game-toolkit-engine";
import { applyOrThrow, fuzz } from "@drock07/board-game-toolkit-engine/testing";
import { expect, test } from "vitest";
import { bag, factory, factoryColors, line, market, take } from "./boards";

test("handles name instances; the count follows the player count", () => {
  expect(factory.at(2).id).toBe("factory:2");
  expect(line.of("ann", 3).id).toBe("line:ann:3");
  for (const [n, factories] of [
    [2, 5],
    [3, 7],
    [4, 9],
  ] as const) {
    const players = ["ann", "bob", "cat", "dan"].slice(0, n);
    const s = init(market, { players, seed: "f" });
    const ids = Object.keys(s.zones);
    expect(ids.filter((z) => z.startsWith("factory:"))).toHaveLength(factories);
    expect(ids.filter((z) => z.startsWith("line:"))).toHaveLength(5 * n);
    // Each factory got four tiles from the bag
    for (let i = 0; i < factories; i++)
      expect(s.zones[`factory:${i}`]).toHaveLength(4);
    expect(s.zones[bag.id]).toHaveLength(36 - 4 * factories);
  }
});

test("taking moves a factory's tiles into one of your lines", () => {
  let s = init(market, { players: ["ann", "bob"], seed: "t" });
  s = applyOrThrow(market, s, take.by("ann", { factory: 3, line: 1 }));
  expect(s.zones["factory:3"]).toEqual([]);
  expect(s.zones["line:ann:1"]).toHaveLength(4);
  expect(s.vars.taken.ann).toBe(4);
  // An empty factory, and one that doesn't exist
  expect(check(market, s, take.by("bob", { factory: 3, line: 0 }))).toBe(
    "Take from a factory with tiles",
  );
  expect(check(market, s, take.by("bob", { factory: 99, line: 0 }))).toBe(
    "That move isn't available",
  );
});

test("viewZones lists a family's instances from a view, as s.zones does", () => {
  const s = init(market, { players: ["bob", "ann"], seed: "v" });
  const v = view(market, s, "ann");
  const ids = (zones: { id: string }[]) => zones.map((z) => z.id);
  expect(ids(viewZones(v, factory))).toEqual(
    [0, 1, 2, 3, 4].map((i) => `factory:${i}`),
  );
  // Seat order, then index order
  expect(ids(viewZones(v, line))).toEqual(
    ["bob", "ann"].flatMap((p) => [0, 1, 2, 3, 4].map((i) => `line:${p}:${i}`)),
  );
  expect(ids(viewZones(v, line, "ann"))).toEqual(
    [0, 1, 2, 3, 4].map((i) => `line:ann:${i}`),
  );
  expect(ids(viewZones(v, bag))).toEqual(["bag"]);
  expect(factoryColors(v).map((f) => f.length)).toEqual([4, 4, 4, 4, 4]);
});

test("fuzz: every game drains the factories and ends", () => {
  const report = fuzz(market, {
    seeds: 30,
    players: ["ann", "bob", "cat"],
    maxInputs: 20,
  });
  expect(report.failures).toEqual([]);
  expect(report.finished).toBe(30);
});
