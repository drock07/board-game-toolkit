import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import { useState } from "react";
import { crazyEights, simpleBot } from ".";
import { GameFrame } from "../../site/GameFrame";
import { useExample } from "../../site/useExample";
import { NAMES, useCrazyEightsTable } from "./Table";

export default function CrazyEights() {
  // #region host
  const [table] = useState(
    () =>
      new GameTable(crazyEights, {
        players: [
          "p1",
          { id: "p2", controller: simpleBot },
          { id: "p3", controller: simpleBot },
        ],
      }),
  );
  // This site's own: a screen on the table, showing the seat you're viewing
  const g = useExample(table);
  // #endregion host
  const { stats, table: board, actions } = useCrazyEightsTable(g);
  return (
    <GameFrame
      g={g}
      names={NAMES}
      stats={stats}
      actions={actions}
      stageClassName="justify-between"
    >
      {board}
    </GameFrame>
  );
}
