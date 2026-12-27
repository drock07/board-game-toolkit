---
"@drock07/board-game-toolkit-engine": patch
---

An input whose args name something that doesn't exist is rejected with "That move isn't available", where `apply` and `check` used to throw a `RulesError`.
