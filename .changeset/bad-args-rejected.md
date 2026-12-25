---
"@drock07/board-game-toolkit-engine": patch
---

An input whose args name a zone or entity that doesn't exist is rejected with "That move isn't available", where `apply` and `check` used to throw a `RulesError` out of the action's `validate`. If `enumerate` lists those args, it still throws, since that's a bug in the rules.
