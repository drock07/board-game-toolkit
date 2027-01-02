import { expect, test } from "vitest";
import { nextPlayer, RulesError } from "../index.js";
import { playerName } from "../table/index.js";

const players = ["ann", "bob", "cat"];

test("nextPlayer goes around the table, either way", () => {
  expect(players.map((p) => nextPlayer(players, p))).toEqual([
    "bob",
    "cat",
    "ann",
  ]);
  expect(players.map((p) => nextPlayer(players, p, -1))).toEqual([
    "cat",
    "ann",
    "bob",
  ]);
  expect(nextPlayer(players, "ann", 0)).toBe("ann");
  expect(nextPlayer(players, "ann", 5)).toBe("cat");
  expect(nextPlayer(players, "ann", -7)).toBe("cat");
  expect(nextPlayer(["ann"], "ann")).toBe("ann");
});

test("nextPlayer throws on an unknown player", () => {
  expect(() => nextPlayer(players, "dan")).toThrow(RulesError);
  expect(() => nextPlayer(players, "dan")).toThrow('Unknown player "dan"');
});

test("playerName falls back to the id", () => {
  const seats = [{ id: "p1", name: "Ann" }, { id: "p2" }];
  expect(playerName(seats, "p1")).toBe("Ann");
  expect(playerName(seats, "p2")).toBe("p2");
  expect(playerName(seats, "spectator")).toBe("spectator");
});
