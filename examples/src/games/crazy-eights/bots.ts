import {
  viewEntities,
  type GameInput,
} from "@drock07/board-game-toolkit-engine";
import { randomMove } from "@drock07/board-game-toolkit-engine/generate";
import type { SyncBot } from "@drock07/board-game-toolkit-engine/testing";
import {
  card,
  COLORS,
  hand,
  playCard,
  setColor,
  type Color,
  type crazyEights,
  type Vars,
} from "./game";

/**
 * Plays its first playable card, preferring non-eights; after an eight, calls
 * the color it holds most of. Draws or passes when it must. It sees only its
 * own view: its hand is the one zone it can see into.
 */
export const simpleBot: SyncBot<Vars, GameInput<typeof crazyEights>> = ({
  view,
  player,
  random,
  moves,
  can,
}) => {
  const mine = viewEntities(view, hand.of(player)).filter(card.is);
  if (can(setColor)) {
    const counts = new Map<Color, number>(COLORS.map((c) => [c, 0]));
    for (const { props } of mine)
      counts.set(props.color, counts.get(props.color)! + 1);
    const best = [...counts].sort((a, b) => b[1] - a[1])[0]![0];
    return setColor.by(player, { color: best });
  }
  // A turn: play a non-eight if it can, else an eight, else draw or pass
  const plays = mine.filter((c) => can(playCard, { card: c.id }));
  const best = plays.find((c) => c.props.value !== 8) ?? plays[0];
  if (best) return playCard.by(player, { card: best.id });
  // Drawing, passing or playing again is all that's left, one at a time
  return randomMove(moves, random);
};
