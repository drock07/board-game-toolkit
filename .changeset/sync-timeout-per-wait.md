---
"@drock07/board-game-toolkit-engine": patch
---

`syncTimeout` now times each screen and each wait separately. Before, time spent waiting for one part counted against the next, so a screen within the limit could be treated as late.
