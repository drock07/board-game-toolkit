// The React guide's moves with several args: pick tiles and a line, in either order.
import { useSeat, type ScreenOf } from "@drock07/board-game-toolkit-react";
import { useState } from "react";
import { take, type Color, type draft } from "./draft";

// #region page
type Pick = { factory?: number; color?: Color; line?: number };

export function Draft({
  screen,
  player,
}: {
  screen: ScreenOf<typeof draft>;
  player: string;
}) {
  const you = useSeat(screen, player);
  const [pick, setPick] = useState<Pick>({});

  const choose = (more: Pick) => {
    const { factory, color, line } = { ...pick, ...more };
    if (factory === undefined || color === undefined || line === undefined)
      return setPick({ factory, color, line });
    setPick({});
    void you.play(take, { factory, color, line });
  };

  const { factories, lines } = you.view.vars;
  return (
    <>
      {factories.map((tiles, factory) =>
        [...new Set(tiles)].map((color) => (
          <button
            key={`${factory}${color}`}
            disabled={!you.can(take, { factory, color, line: pick.line })}
            onClick={() => choose({ factory, color })}
          >
            {color} from {factory}
          </button>
        )),
      )}
      {lines[player]!.map((_, line) => (
        <button
          key={line}
          disabled={!you.can(take, { ...pick, line })}
          onClick={() => choose({ line })}
        >
          line {line}
        </button>
      ))}
    </>
  );
}
// #endregion page
