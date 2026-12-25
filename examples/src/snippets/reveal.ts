// Seeing a result together: Rock Paper Scissors, whose reveal starts on every screen
// at once. Everyone's card goes down where only they can see it.
import {
  defaultNodes,
  define,
  entity,
  zone,
  type PlayerId,
} from "@drock07/board-game-toolkit-engine";

export const SHAPES = ["rock", "paper", "scissors"] as const;
export type Shape = (typeof SHAPES)[number];

export const card = entity<{ shape: Shape }>("card");
export const down = zone("down", {
  holds: card,
  perPlayer: true,
  visibility: "owner",
});

const { rules, action, seq, step, everyone } = define<{
  winner: PlayerId | null;
}>({ zones: [down] }).withNodes(defaultNodes);

export const choose = action("choose", {
  enumerate: () => SHAPES.map((shape) => ({ shape })),
  execute: (tx, { shape }, actor) =>
    void tx.create(card, { shape }, down.of(actor)),
});

const beats = (a: Shape, b: Shape) =>
  (SHAPES.indexOf(a) - SHAPES.indexOf(b) + 3) % 3 === 1;

export const rockPaperScissors = rules({
  players: 2,
  setup: (tx) => void (tx.vars = { winner: null }),
  // #region flow
  flow: seq(
    everyone({ label: "Choose" }, choose),
    // Everyone has chosen, so everyone sees this together
    step((tx) => {
      const [a, b] = tx.players.map((p) => tx.entities(down.of(p))[0]!);
      tx.flip(a!.id, true);
      tx.flip(b!.id, true);
      tx.vars.winner = beats(a!.props.shape, b!.props.shape)
        ? tx.players[0]!
        : beats(b!.props.shape, a!.props.shape)
          ? tx.players[1]!
          : null;
      tx.end();
    }),
  ),
  // #endregion flow
});
