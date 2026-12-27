---
"@drock07/board-game-toolkit-engine": patch
"@drock07/board-game-toolkit-react": patch
---

A table no longer waits for a screen that nothing is showing. Before, `useState(() => GameScreen.connect(table))` stopped the bots, and the result of everyone acting at once, in React's StrictMode, or after its component unmounted and mounted again. A `GameScreen` now sends its table `paused` when nothing is subscribed to it, and is waited for again once it plays.
