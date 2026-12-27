// The React guide's moves with several args: several enemies, and cards that do or don't need a target.
import {
  defaultNodes,
  define,
  oneOf,
} from "@drock07/board-game-toolkit-engine";

export type Kind = "strike" | "finish" | "block";
export interface Vars {
  energy: number;
  block: number;
  hand: { id: string; kind: Kind; cost: number }[];
  enemies: { id: string; hp: number }[];
}

const { rules, action, loop, turn } = define<Vars>().withNodes(defaultNodes);

// #region play
export const playCard = action("playCard", {
  legal: (s) => {
    const alive = s.vars.enemies.filter((e) => e.hp > 0);
    // Finish only reaches an enemy that's nearly down
    const targets = {
      strike: alive.map((e) => e.id),
      finish: alive.filter((e) => e.hp <= 5).map((e) => e.id),
    };
    return s.vars.hand
      .filter((c) => c.cost <= s.vars.energy)
      .map((c) =>
        c.kind === "block"
          ? { card: c.id }
          : { card: c.id, target: oneOf(targets[c.kind]) },
      );
  },
  execute(tx, { card, target }) {
    const played = tx.vars.hand.find((c) => c.id === card)!;
    tx.vars.hand = tx.vars.hand.filter((c) => c !== played);
    tx.vars.energy -= played.cost;
    const enemy = tx.vars.enemies.find((e) => e.id === target);
    if (enemy) enemy.hp = Math.max(0, enemy.hp - 6);
    else tx.vars.block += 5;
  },
});
// #endregion play
export const endTurn = action("endTurn", { execute: () => "end" });

export const battle = rules({
  players: 1,
  setup: (tx) => {
    tx.vars = {
      energy: 3,
      block: 0,
      hand: [
        { id: "s1", kind: "strike", cost: 1 },
        { id: "f1", kind: "finish", cost: 1 },
        { id: "b1", kind: "block", cost: 1 },
        { id: "s2", kind: "strike", cost: 3 },
      ],
      enemies: [
        { id: "rat", hp: 10 },
        { id: "bat", hp: 5 },
      ],
    };
  },
  flow: loop({}, turn({}, playCard, endTurn)),
});
