// The React guide's moves with several args: pick a card, then a target if it needs one.
import { useSeat, type ScreenOf } from "@drock07/board-game-toolkit-react";
import { useState } from "react";
import { playCard, type battle } from "./battle";

// #region page
export function Battle({ screen }: { screen: ScreenOf<typeof battle> }) {
  const you = useSeat(screen, "p1");
  const [picked, setPicked] = useState<string>();
  // A card that stops being playable is no longer picked
  const card = you.can(playCard, { card: picked }) ? picked : undefined;

  const pick = (id: string) => {
    if (!you.isLegal(playCard, { card: id })) return setPicked(id);
    setPicked(undefined);
    void you.play(playCard, { card: id });
  };
  const hit = (target: string) => {
    setPicked(undefined);
    void you.play(playCard, { card: card!, target });
  };

  const { hand, enemies } = you.view.vars;
  return (
    <>
      {enemies.map(({ id, hp }) => (
        <button
          key={id}
          disabled={!card || !you.can(playCard, { card, target: id })}
          onClick={() => hit(id)}
        >
          {id} {hp}
        </button>
      ))}
      {hand.map(({ id }) => (
        <button
          key={id}
          disabled={!you.can(playCard, { card: id })}
          aria-pressed={id === card}
          onClick={() => pick(id)}
        >
          {id}
        </button>
      ))}
    </>
  );
}
// #endregion page
