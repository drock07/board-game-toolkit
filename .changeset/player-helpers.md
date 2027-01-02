---
"@drock07/board-game-toolkit-engine": minor
---

Two helpers for players:

- **`nextPlayer(players, player, by?)`** is the player in the next seat, going around the table: `nextPlayer(tx.players, actor)`. Pass `-1` for the seat before. It works in rules, bots and UIs, and throws on an unknown player.
- **`playerName(players, id)`**, from `/table`, is a player's display name, or their id if they have none: `playerName(useScreen(screen).players, winner)`.
