---
"@drock07/board-game-toolkit-engine": minor
"@drock07/board-game-toolkit-react": minor
---

`enumerate` alone decides which args are legal, and can describe a number with too many values to list.

- **Breaking: an action with args has no `validate`.** Have `enumerate` list exactly the legal moves; any other args are rejected with "That move isn't available". Actions without args keep `validate(s, actor)`.
- **`range(min, max)`** as a field of the args means any whole number between the two: `enumerate: (s) => [{ amount: range(1, s.vars.bankroll) }]`. `args.amount` is a `number` in `execute`, and a number outside it is rejected with a reason that gives the limits.
- **Moves with a range are kept apart**, since they aren't ready to submit: in `seat.ranges`, a bot's `ranges`, and `legalMoves(game, state, player)`. Narrow one with an action's `isRanged` to read its `min` and `max`, then build the input with `by` or `fillRanges`. `legalInputs` and `seat.legal` hold only complete inputs.
- `randomBot` and `fuzz` play moves with a range, and `fuzz` checks both ends of each.
