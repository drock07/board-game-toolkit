# @drock07/board-game-toolkit-engine

Write a board game's rules in TypeScript, and run them anywhere: in a browser, on
a server or in a test. The game's state is plain JSON, and the same seed and
moves always give the same game.

- **[Quickstart](https://drock07.github.io/board-game-toolkit/start/quickstart/)**:
  build a whole game, step by step.
- **[Examples](https://drock07.github.io/board-game-toolkit/examples/)**: games to
  play, with their source.
- **[API reference](https://drock07.github.io/board-game-toolkit/api/engine/readme/)**

To put a game on screen, use
[`@drock07/board-game-toolkit-react`](https://github.com/drock07/board-game-toolkit/tree/main/packages/react).

> The engine is pre-1.0. Expect breaking changes between minor versions.

## Install

```sh
pnpm add @drock07/board-game-toolkit-engine
```

The package is on GitHub Packages, which needs a token and a line in your
`.npmrc`: see
[Installation](https://drock07.github.io/board-game-toolkit/start/installation/).
It's ESM only, and needs Node 22 or newer.

## A game

Everyone gets three cards and plays one each round. The highest card played wins.

```ts
import {
  defaultNodes,
  define,
  entity,
  zone,
  type PlayerId,
} from "@drock07/board-game-toolkit-engine";

// The pieces, and the places they can be
const card = entity<{ rank: number }>("card");
const deck = zone("deck", { holds: card, visibility: "hidden" });
const hand = zone("hand", {
  holds: card,
  perPlayer: true,
  visibility: "owner",
});
const table = zone("table", { holds: card });

// Everything else the game keeps track of
interface Vars {
  best: { player: PlayerId; rank: number } | null;
}

const { rules, action, seq, step, turns, prompt } = define<Vars>({
  zones: [deck, hand, table],
}).withNodes(defaultNodes);

// What a player can do
export const playCard = action("playCard", {
  legal: (s, actor) => s.entities(hand.of(actor)).map((c) => ({ id: c.id })),
  execute(tx, { id }, actor) {
    const { rank } = tx
      .entities(hand.of(actor))
      .find((c) => c.id === id)!.props;
    tx.move(id, table);
    if (rank > (tx.vars.best?.rank ?? 0))
      tx.vars.best = { player: actor, rank };
  },
});

// The order things happen in
export const highestCard = rules({
  players: [2, 4],
  setup(tx) {
    tx.vars = { best: null };
    for (let rank = 1; rank <= 13; rank++) tx.create(card, { rank }, deck);
    tx.shuffle(deck);
    for (const p of tx.players) tx.moveTop(deck, hand.of(p), 3);
  },
  flow: seq(
    turns({ rounds: 3 }, prompt({ label: "Play a card" }, playCard)),
    step((tx) => tx.end({ winners: [tx.vars.best!.player] })),
  ),
});
```

- **Entities and zones** are the pieces and where they are. A zone says who sees
  what's in it: `hidden` is nobody, `owner` is the player whose hand it is.
- **An action** says which moves are `legal`, and what one does. The type of `id`
  comes from what `legal` returns.
- **`tx`** is the only way to change the game. Each change is recorded as an event,
  which a UI can animate.
- **The flow** is a tree of nodes. It runs until it needs a player, and waits there.

## Play it

`init` starts a game, and `apply` makes a move:

```ts
import {
  actors,
  apply,
  describeMoves,
  init,
  view,
  viewEvents,
} from "@drock07/board-game-toolkit-engine";
import { allMoves } from "@drock07/board-game-toolkit-engine/generate";

const state = init(highestCard, { players: ["ann", "bob"], seed: "abc" });
actors(highestCard, state); // ["ann"]

const [move] = allMoves(describeMoves(highestCard, state, "ann"));
// { player: "ann", action: "playCard", args: { id: "card#…" } }

const result = apply(highestCard, state, move!);
if (result.ok) {
  // What Bob may see: the table and his own hand, but not Ann's
  view(highestCard, result.state, "bob");
  viewEvents(highestCard, result.events, "bob");
} else {
  console.log(result.reason);
}
```

- **`apply` returns a new state** and leaves the old one alone, so you can keep
  earlier states for undo. An illegal move changes nothing and gives a `reason`.
- **`view` and `viewEvents`** leave out what a player can't see, so what they
  return is safe to send to their browser.
- **`playCard.by("ann", { id })`** builds a move yourself.

Usually you don't call these directly: a `GameTable` runs a game for its players
and bots, on one device or over a network.

## Test it

`fuzz` plays random games, and checks that every move offered is accepted, that no
view shows a hidden card, and that the events add up to the new state:

```ts
import { fuzz } from "@drock07/board-game-toolkit-engine/testing";

const { failures } = fuzz(highestCard, {
  seeds: 50,
  players: ["ann", "bob"],
  maxInputs: 100,
}); // []
```

## Entry points

| Import      | What's in it                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------- |
| the package | Writing a game, running it, views, saves, dice and `randomBot`.                                               |
| `/table`    | `GameTable`, which runs a game with its players and bots.                                                     |
| `/generate` | `allMoves`, `randomMove` and `countMoves`, which make moves from what's legal.                                |
| `/testing`  | `fuzz`, `playBots`, and `record` and `hashState` for golden replays.                                          |
| `/kinds`    | What you need to [write your own node kind](https://drock07.github.io/board-game-toolkit/guides/node-kinds/). |

## Learn more

- [The model](https://drock07.github.io/board-game-toolkit/concepts/model/) and
  [flow](https://drock07.github.io/board-game-toolkit/concepts/flow/): how a game
  fits together.
- [Every flow node](https://drock07.github.io/board-game-toolkit/reference/flow/overview/):
  loops, turns, prompts, and everyone acting at once.
- [Effects](https://drock07.github.io/board-game-toolkit/concepts/effects/): cards
  that react to what happens.
- [Hidden information](https://drock07.github.io/board-game-toolkit/guides/hidden-information/),
  [bots](https://drock07.github.io/board-game-toolkit/guides/bots/),
  [saving and replays](https://drock07.github.io/board-game-toolkit/guides/saving-and-replays/)
  and [playing online](https://drock07.github.io/board-game-toolkit/guides/server/).
