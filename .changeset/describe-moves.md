---
"@drock07/board-game-toolkit-engine": minor
"@drock07/board-game-toolkit-react": minor
---

An action describes its legal moves as plain data, and UIs and bots ask about them instead of searching a list.

- **Breaking: `enumerate` and `validate` become `legal`** for an action with args. It returns exactly the legal moves; any other args are rejected with "That move isn't available". Actions without args keep `validate(s, actor)`.
- **`oneOf(values)` and `range(min, max)`** describe a field with a choice: `legal: (s) => [{ amount: range(1, s.vars.bankroll) }]`. `args.amount` is a `number` in `execute`.
- **Breaking: `seat.legal` is gone.** `seat.can(action, args?)` says whether some legal move has the args picked so far, `seat.isLegal(action, args)` whether a whole move is legal, and `seat.range(action, arg)` the limits of a number.
- **`seat.play(action, args?)`** makes a move as the seat's own player: `seat.play(placeMark, { index })`. `seat.submit(input)` is still there for an input you already have.
- **Breaking: `legalInputs` is gone.** `describeMoves(game, state, player)` gives the description, and `ask(moves)` the same questions. The new `/generate` entry point makes inputs from it: `allMoves`, `randomMove` and `countMoves`.
- **Breaking: a bot takes one object**, `({ view, player, random, moves, can, isLegal, range }) => input`, without a list of legal inputs first.
- `randomBot` and `fuzz` pick an action first, then one of its moves, so they play differently from the same seed. Recorded games still replay the same.
