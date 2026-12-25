// The Devtools guide's sample: the flow graph and fiber inspector next to a
// running game, here the simultaneous demo, where each player has a fiber.
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { useTableState } from "@drock07/board-game-toolkit-react";
import {
  FiberInspector,
  FlowGraph,
} from "@drock07/board-game-toolkit-react/devtools";
import { game } from "../demos/simultaneous";

// #region debug
const table = new GameTable(game, { players: ["p1", "p2"], seed: "debug" });

export function Debug() {
  // The full state; a view leaves out the flow's frames
  const state = useTableState(table);
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <FlowGraph game={game} state={state} />
      <FiberInspector game={game} state={state} />
    </div>
  );
}
// #endregion debug
