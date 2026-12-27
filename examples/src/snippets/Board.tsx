// The quickstart's React board: Tic-Tac-Toe against a random bot, with no
// site frame. Everything on screen comes from `useSeat` and `useScreen`.
import { randomBot } from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import {
  GameScreen,
  useScreen,
  useSeat,
  type ScreenOf,
} from "@drock07/board-game-toolkit-react";
import { again, placeMark, ticTacToe } from "../games/tic-tac-toe";

// #region setup
export function openGame(seed?: string) {
  const table = new GameTable(ticTacToe, {
    players: ["you", { id: "bot", controller: randomBot("bot") }],
    ...(seed !== undefined && { seed }),
  });
  return GameScreen.connect(table);
}
// #endregion setup

// #region board
export function Board({ screen }: { screen: ScreenOf<typeof ticTacToe> }) {
  const { actors } = useScreen(screen);
  const you = useSeat(screen, "you");
  const { marks, winner, tie } = you.view.vars;
  // #region legal
  // Whether you may place a mark in a cell now
  const canPlace = (index: number) => you.can(placeMark, { index });
  const canReplay = you.can(again);
  // #endregion legal

  return (
    <div>
      <p>
        {winner
          ? `${winner} wins`
          : tie
            ? "A tie"
            : `Waiting on ${actors.join(", ")}`}
      </p>
      <div
        role="grid"
        style={{ display: "grid", gridTemplateColumns: "repeat(3, 3rem)" }}
      >
        {marks.map((mark, index) => {
          return (
            <button
              key={index}
              aria-label={`Cell ${index + 1}`}
              disabled={!canPlace(index)}
              onClick={() => you.play(placeMark, { index })}
            >
              {mark ?? ""}
            </button>
          );
        })}
      </div>
      {canReplay && <button onClick={() => you.play(again)}>Play again</button>}
    </div>
  );
}
// #endregion board
