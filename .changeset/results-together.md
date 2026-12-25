---
"@drock07/board-game-toolkit-engine": minor
"@drock07/board-game-toolkit-react": minor
---

When everyone has acted at once, everyone sees the result together. As an `everyone` or `simultaneous` ends, a `GameTable` holds what follows until every player's screen has caught up, then accepts no move until they've all shown it. The rules, saves and one-device games don't change, apart from a new `sync` event at that point.

- **`syncTimeout`** on a table limits how long it waits for a screen that's behind, for this and for bots. Set it on a server.
- **`waitFor`** on `table.connect` chooses whether a screen is waited for, e.g. a TV that only watches.
- **`waitingFor`** from `useScreen` lists the seats everyone is waiting for.
