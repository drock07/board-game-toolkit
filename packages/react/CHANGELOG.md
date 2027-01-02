# @drock07/board-game-toolkit-react

## 0.2.0

### Minor Changes

- [#67](https://github.com/drock07/board-game-toolkit/pull/67) [`118ee71`](https://github.com/drock07/board-game-toolkit/commit/118ee7125a209e7932c7becdb731f956081bb4aa) Thanks [@drock07](https://github.com/drock07)! - An action describes its legal moves as plain data, and UIs and bots ask about them instead of searching a list.
  - **Breaking: `enumerate` and `validate` become `legal`** for an action with args. It returns exactly the legal moves; any other args are rejected with "That move isn't available". Actions without args keep `validate(s, actor)`.
  - **`oneOf(values)` and `range(min, max)`** describe a field with a choice: `legal: (s) => [{ amount: range(1, s.vars.bankroll) }]`. `args.amount` is a `number` in `execute`.
  - **Breaking: `seat.legal` is gone.** `seat.can(action, args?)` says whether some legal move has the args picked so far, `seat.isLegal(action, args)` whether a whole move is legal, and `seat.range(action, arg)` the limits of a number.
  - **`seat.play(action, args?)`** makes a move as the seat's own player: `seat.play(placeMark, { index })`. `seat.submit(input)` is still there for an input you already have.
  - **Breaking: `legalInputs` is gone.** `describeMoves(game, state, player)` gives the description, and `ask(moves)` the same questions. The new `/generate` entry point makes inputs from it: `allMoves`, `randomMove` and `countMoves`.
  - **Breaking: a bot takes one object**, `({ view, player, random, moves, can, isLegal, range }) => input`, without a list of legal inputs first.
  - `randomBot` and `fuzz` pick an action first, then one of its moves, so they play differently from the same seed. Recorded games still replay the same.

- [#60](https://github.com/drock07/board-game-toolkit/pull/60) [`447b284`](https://github.com/drock07/board-game-toolkit/commit/447b284dcda0a83f49b5cf0a2fe0903ba11eeda1) Thanks [@drock07](https://github.com/drock07)! - Zones can have `visibility: "top"`: everyone sees only the top entity, and the engine manages `faceUp` as the top changes. `move` and `moveTop` take `{ at: "bottom" }`. A `flow` event at the end of each input carries what the flow waits on and what its kinds show, so views replay exactly and a host's view stays in step during playback. `turns` shows `{ player, turn, round }` and `loop` shows `{ pass }` (`turnsNode.shown(view)`, `loopNode.shown(view)`). A kind's `show` receives a read context.

- [#60](https://github.com/drock07/board-game-toolkit/pull/60) [`e769da3`](https://github.com/drock07/board-game-toolkit/commit/e769da356711cd80dcb20f0248ff86628fadf74e) Thanks [@drock07](https://github.com/drock07)! - The React host runs on the rewritten engine. `useGame` returns `actors` (who may act now) and what the viewer may do instead of `prompts`. Events play back onto the viewer's view, and `submit` returns a rejection reason. Bots answer whenever their seat may act. New `useGameEffect(g, effect, (data, view) => …)` is typed by the effect. The devtools draw any spec, custom kinds included, through each kind's `children()`; `FiberInspector` shows the root stack, the fibers and the pending interrupt queue. In the engine, views gain `waiting` (open prompts with optional labels) and `shown` (what kinds publish, such as `turnNode.shown(view)`). `turn` is a built-in kind, and `viewEntities(view, zone)` reads a zone from a view. Setup `options` and the `pause` prompt kind are gone.

- [#63](https://github.com/drock07/board-game-toolkit/pull/63) [`718a3ff`](https://github.com/drock07/board-game-toolkit/commit/718a3ff25072716aee6f82f0723cb7d8f8b191db) Thanks [@drock07](https://github.com/drock07)! - When everyone has acted at once, everyone sees the result together. As an `everyone` or `simultaneous` ends, a `GameTable` holds what follows until every player's screen has caught up, then accepts no move until they've all shown it. The rules, saves and one-device games don't change, apart from a new `sync` event at that point.
  - **`syncTimeout`** on a table limits how long it waits for a screen that's behind, for this and for bots. Set it on a server.
  - **`waitFor`** on `table.connect` chooses whether a screen is waited for, e.g. a TV that only watches.
  - **`waitingFor`** from `useScreen` lists the seats everyone is waiting for.

- [#62](https://github.com/drock07/board-game-toolkit/pull/62) [`28ac9d7`](https://github.com/drock07/board-game-toolkit/commit/28ac9d71a19723c98be2d82d85540a4f6655ad47) Thanks [@drock07](https://github.com/drock07)! - Games are set up outside React, shown from any number of seats at once, and can be played online. This replaces `useGame` and `GameHost`.
  - **`GameTable`**, from the new `@drock07/board-game-toolkit-engine/table`, runs a game: its state, its bots and its connections. Give it `players` to start at once, or let them join with `table.connect(socket, { player, name })` and call `table.start()`.
  - **`GameScreen.connect(table)`** shows it, and `GameScreen.connect<typeof game>(socket)` shows a table on a server.
  - **`useSeat(screen, player)`** gives one player's `view`, `can`, `play` and `log`. Use it for several players at once; pass another player instead of calling `setViewer`.
  - **`useScreen(screen)`** gives `status`, `players`, `seats`, `actors` and `playing`.
  - **`useGameEvent` and `useGameEffect`** take a seat. Every handler on every seat shares one timeline, and one whose component unmounts no longer holds playback up.
  - **`submit` is now async**: it resolves with the reason if the move was rejected.
  - `state`, `seed` and `restart` moved to the table. `useTableState(table)` gives devtools the state.
  - The `Bot`, `Controller`, `PlayerSeat` and `Viewer` types moved to the engine's `/table`.

### Patch Changes

- [#65](https://github.com/drock07/board-game-toolkit/pull/65) [`294f3cd`](https://github.com/drock07/board-game-toolkit/commit/294f3cd7cb31399fe018314c73cbf3d6bc67a615) Thanks [@drock07](https://github.com/drock07)! - A table no longer waits for a screen that nothing is showing. Before, `useState(() => GameScreen.connect(table))` stopped the bots, and the result of everyone acting at once, in React's StrictMode, or after its component unmounted and mounted again. A `GameScreen` now sends its table `paused` when nothing is subscribed to it, and is waited for again once it plays.

- [#61](https://github.com/drock07/board-game-toolkit/pull/61) [`cabc277`](https://github.com/drock07/board-game-toolkit/commit/cabc277f75bf3a16ce8de9a5db692240b7d7dc7c) Thanks [@drock07](https://github.com/drock07)! - Doc comments on the core API say what each member does, with examples: actions, zones, `Reader`, `Tx`, `InputOf` and the `useGame` result. The type parameter for a game's actions is called `Actions` instead of `H`.

- Updated dependencies [[`cabc277`](https://github.com/drock07/board-game-toolkit/commit/cabc277f75bf3a16ce8de9a5db692240b7d7dc7c), [`118ee71`](https://github.com/drock07/board-game-toolkit/commit/118ee7125a209e7932c7becdb731f956081bb4aa), [`d59510f`](https://github.com/drock07/board-game-toolkit/commit/d59510f77b754800b57c38135e9703610e4d2152), [`c2a2a36`](https://github.com/drock07/board-game-toolkit/commit/c2a2a360ee523e465b2a462c22b6c0cb0d488d8a), [`e6317fe`](https://github.com/drock07/board-game-toolkit/commit/e6317feb3817143503df114a00854737ccd1519e), [`3faf41c`](https://github.com/drock07/board-game-toolkit/commit/3faf41ce2c62fe38600afc6a23d6b0abf11467e5), [`cc2f136`](https://github.com/drock07/board-game-toolkit/commit/cc2f136b315374b366c649e28d14edeab11fb4b4), [`1277960`](https://github.com/drock07/board-game-toolkit/commit/1277960edcc20b6979b7dba9b74537e3faa5ef20), [`04430bc`](https://github.com/drock07/board-game-toolkit/commit/04430bce80f4f8ea27e1f210b858f152de7b8a71), [`447b284`](https://github.com/drock07/board-game-toolkit/commit/447b284dcda0a83f49b5cf0a2fe0903ba11eeda1), [`294f3cd`](https://github.com/drock07/board-game-toolkit/commit/294f3cd7cb31399fe018314c73cbf3d6bc67a615), [`7bdc1f8`](https://github.com/drock07/board-game-toolkit/commit/7bdc1f8c9fe02eae62551e9f87a7d79e1ca6568f), [`e769da3`](https://github.com/drock07/board-game-toolkit/commit/e769da356711cd80dcb20f0248ff86628fadf74e), [`718a3ff`](https://github.com/drock07/board-game-toolkit/commit/718a3ff25072716aee6f82f0723cb7d8f8b191db), [`cabc277`](https://github.com/drock07/board-game-toolkit/commit/cabc277f75bf3a16ce8de9a5db692240b7d7dc7c), [`6b81c95`](https://github.com/drock07/board-game-toolkit/commit/6b81c9588f76021c2a8871b273e4d3901d3aba64), [`28ac9d7`](https://github.com/drock07/board-game-toolkit/commit/28ac9d71a19723c98be2d82d85540a4f6655ad47), [`cabc277`](https://github.com/drock07/board-game-toolkit/commit/cabc277f75bf3a16ce8de9a5db692240b7d7dc7c)]:
  - @drock07/board-game-toolkit-engine@0.2.0

## 0.1.1

### Patch Changes

- [#52](https://github.com/drock07/board-game-toolkit/pull/52) [`e1b1cf7`](https://github.com/drock07/board-game-toolkit/commit/e1b1cf7f82780a307ab285d4a7cfb3c6948a5466) Thanks [@drock07](https://github.com/drock07)! - `useGame` renders on the server: it passes the host's snapshot as the server snapshot, so server rendering (Next.js, Astro, `renderToString`) shows the opening state instead of throwing.

- Updated dependencies []:
  - @drock07/board-game-toolkit-engine@0.1.1

## 0.1.0

### Minor Changes

- [#43](https://github.com/drock07/board-game-toolkit/pull/43) [`95b24b0`](https://github.com/drock07/board-game-toolkit/commit/95b24b002364cd9f7647d459b8417395dc8163cf) Thanks [@drock07](https://github.com/drock07)! - Replace the state-machine core with a new engine built around a data-first flow spec. This first step adds the state model, transactions and their events, `reduceEvents`, the seeded RNG and dice data. `@drock07/board-game-toolkit-core` is retired, and the React package is being rebuilt as a host for the new engine.

- [#43](https://github.com/drock07/board-game-toolkit/pull/43) [`1f0d865`](https://github.com/drock07/board-game-toolkit/commit/1f0d8656756125cee5cfb84489b438421d469d86) Thanks [@drock07](https://github.com/drock07)! - Add `@drock07/board-game-toolkit-react/devtools`: `FlowGraph` draws a game's flow and triggers as nested boxes and highlights the running and waiting nodes, and `FiberInspector` lists fibers with their frame stacks.

- [#43](https://github.com/drock07/board-game-toolkit/pull/43) [`d6b0c66`](https://github.com/drock07/board-game-toolkit/commit/d6b0c66a09409b604769f33628a80047f907e002) Thanks [@drock07](https://github.com/drock07)! - Add the React host: `useGame` runs a game in a component, with the viewer's view, prompts and legal inputs, event playback that awaits `useGameEvent` handlers, and bots that answer their own prompts after a delay. `GameHost` is the framework-free class behind it.

### Patch Changes

- [#43](https://github.com/drock07/board-game-toolkit/pull/43) [`7ab053d`](https://github.com/drock07/board-game-toolkit/commit/7ab053d90b8b2607a576669d8d6c2157b10defde) Thanks [@drock07](https://github.com/drock07)! - The engine is now a regular dependency rather than a peer dependency, so it's installed with the React host. Publishing uses `changeset publish`, which tags each release and creates GitHub Releases.

- Updated dependencies [[`9a2b46c`](https://github.com/drock07/board-game-toolkit/commit/9a2b46c26a190553d8bec7085ee053db086d7f99), [`4129500`](https://github.com/drock07/board-game-toolkit/commit/4129500c405d7b243523145e8cf8e2925792942b), [`11ee375`](https://github.com/drock07/board-game-toolkit/commit/11ee37500cf326f9c39fca8cd26f389c442072b0), [`386789c`](https://github.com/drock07/board-game-toolkit/commit/386789cbf976bdb23370a9f7614850ad4ff74e19), [`1f0d865`](https://github.com/drock07/board-game-toolkit/commit/1f0d8656756125cee5cfb84489b438421d469d86), [`462cc1a`](https://github.com/drock07/board-game-toolkit/commit/462cc1ac92e0e14035294c66cdf5c3e1e6053b88), [`4da752b`](https://github.com/drock07/board-game-toolkit/commit/4da752b094d923b1683cc46534616c12c6c00806), [`8606524`](https://github.com/drock07/board-game-toolkit/commit/8606524541b7259c86c034b92aaffab88741a5f9), [`95b24b0`](https://github.com/drock07/board-game-toolkit/commit/95b24b002364cd9f7647d459b8417395dc8163cf), [`4c409ca`](https://github.com/drock07/board-game-toolkit/commit/4c409cadd756a16cdeeabd1d6c098457c241f280), [`cefe549`](https://github.com/drock07/board-game-toolkit/commit/cefe54913cc51aa08ca3fdcda6dcb76aba7c658f), [`d6b0c66`](https://github.com/drock07/board-game-toolkit/commit/d6b0c66a09409b604769f33628a80047f907e002)]:
  - @drock07/board-game-toolkit-engine@0.1.0
