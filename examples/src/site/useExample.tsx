import type { PlayerId } from "@drock07/board-game-toolkit-engine";
import type { GameTable } from "@drock07/board-game-toolkit-engine/table";
import {
  GameScreen,
  useScreen,
  useSeat,
  useTableState,
} from "@drock07/board-game-toolkit-react";
import { useState } from "react";

/**
 * What every example page needs: a screen on its table showing one seat at
 * a time, for the inspector's "Viewing as" picker. A game of your own would
 * call `useSeat` where it needs a seat.
 */
export function useExample<V, Actions>(table: GameTable<V, Actions>) {
  const [screen] = useState(() => GameScreen.connect(table));
  const [viewer, setViewer] = useState<PlayerId>(
    () => table.players.find((p) => !p.bot)?.id ?? "spectator",
  );
  const seat = useSeat(screen, viewer);
  const { actors, playing } = useScreen(screen);
  const state = useTableState(table);
  return { ...seat, actors, playing, state, table, viewer, setViewer };
}

export type ExampleGame<V, Actions> = ReturnType<typeof useExample<V, Actions>>;
