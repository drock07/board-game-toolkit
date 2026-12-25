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
  // The legal input that places a mark in a cell, if there is one
  const placeAt = (index: number) =>
    you.legal.filter(placeMark.is).find((i) => i.args.index === index);
  const replay = you.legal.find(again.is);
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
          const input = placeAt(index);
          return (
            <button
              key={index}
              aria-label={`Cell ${index + 1}`}
              disabled={!input}
              onClick={() => input && you.submit(input)}
            >
              {mark ?? ""}
            </button>
          );
        })}
      </div>
      {replay && <button onClick={() => you.submit(replay)}>Play again</button>}
    </div>
  );
}
// #endregion board
