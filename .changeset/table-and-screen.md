---
"@drock07/board-game-toolkit-engine": minor
"@drock07/board-game-toolkit-react": minor
---

Games are set up outside React, shown from any number of seats at once, and can be played online. This replaces `useGame` and `GameHost`.

- **`GameTable`**, from the new `@drock07/board-game-toolkit-engine/table`, runs a game: its state, its bots and its connections. Give it `players` to start at once, or let them join with `table.connect(socket, { player, name })` and call `table.start()`.
- **`GameScreen.connect(table)`** shows it, and `GameScreen.connect<typeof game>(socket)` shows a table on a server.
- **`useSeat(screen, player)`** gives one player's `view`, `legal`, `log` and `submit`. Use it for several players at once; pass another player instead of calling `setViewer`.
- **`useScreen(screen)`** gives `status`, `players`, `seats`, `actors` and `playing`.
- **`useGameEvent` and `useGameEffect`** take a seat. Every handler on every seat shares one timeline, and one whose component unmounts no longer holds playback up.
- **`submit` is now async**: it resolves with the reason if the move was rejected.
- `state`, `seed` and `restart` moved to the table. `useTableState(table)` gives devtools the state.
- The `Bot`, `Controller`, `PlayerSeat` and `Viewer` types moved to the engine's `/table`.
