# @drock07/board-game-toolkit-react

React hooks for games made with
[`@drock07/board-game-toolkit-engine`](../engine), which it depends on and
installs for you (the two are always released together). A table runs the
game, a screen plays its events back one at a time so the UI can animate them,
and hooks read the screen.

```tsx
import { randomBot, viewEntities } from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import {
  GameScreen,
  useGameEvent,
  useSeat,
} from "@drock07/board-game-toolkit-react";

const table = new GameTable(myGame, {
  players: ["p1", { id: "p2", controller: randomBot("p2") }],
});
const screen = GameScreen.connect(table);

function Hand({ player }: { player: string }) {
  const seat = useSeat(screen, player);
  // Playback waits for the promise, so each card lands before the next moves
  useGameEvent(seat, "moved", () => new Promise((r) => setTimeout(r, 250)));

  return viewEntities(seat.view, hand.of(player)).map(({ ref, id }) => (
    <button
      key={ref}
      disabled={!seat.can(playCard, { id })}
      onClick={() => seat.play(playCard, { id })}
    >
      Play
    </button>
  ));
}
```

- **`useSeat(screen, player)`**: one player's `view` and `log`, `can` to ask what
  they may do now, and `play` to do it. Use it for as many players at once as you like, or `"spectator"`.
- **`useScreen(screen)`**: `status`, `players`, `seats`, `actors` and `playing`.
- **`useGameEvent(seat, type, handler)`** and
  **`useGameEffect(seat, effect, handler)`**: run as the seat's events play
  back. Playback waits for every promise returned, across all seats.
- **`useTableState(table)`**: the full state, for devtools.
- **`GameScreen.connect(table | socket)`**: framework-free. With a WebSocket,
  the table can be on a server.

## Devtools

`@drock07/board-game-toolkit-react/devtools` has two components for
inspecting a running game. Both use inline styles, themed by `--bgt-dt-*`
CSS variables (`--bgt-dt-bg`, `--bgt-dt-fg`, `--bgt-dt-accent`, …) so they
fit light or dark pages.

```tsx
import { FiberInspector, FlowGraph } from "@drock07/board-game-toolkit-react/devtools";

const state = useTableState(table);
<FlowGraph game={game} state={state} />
<FiberInspector game={game} state={state} />
```

- `FlowGraph` draws the flow and its triggers as nested boxes: sequences run
  left to right; branch cases, parallel lanes, actions' `then` flows and
  `on` flows stack; loops are marked ↻. Each box lists its guards,
  conditions (via `describeCond`), actors and refs. Given a flow state,
  running nodes are outlined and nodes waiting for input are filled.
- `FiberInspector` lists live fibers with their frame stacks: node, phase,
  binding, locals and open prompt.
