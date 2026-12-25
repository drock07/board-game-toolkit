// The React UI guide's hot seat: High Card on one screen, passed around.
import { viewEntities } from "@drock07/board-game-toolkit-engine";
import { useGame, type UseGameResult } from "@drock07/board-game-toolkit-react";
import { useEffect } from "react";
import { card, hand, highCard, playCard } from "./highCard";

// #region next
/** The person to hand the screen to, or undefined if the viewer may act. */
export function nextSeat<V, Actions>(g: UseGameResult<V, Actions>) {
  // Bots answer for themselves, so only people get the screen
  const people = g.actors.filter(
    (p) => !g.seats.some((s) => s.id === p && s.bot),
  );
  return people.includes(g.viewer) ? undefined : people[0];
}
// #endregion next

// #region follow
/** For a game with nothing to hide: always shows whoever's turn it is. */
export function useFollowTurn<V, Actions>(g: UseGameResult<V, Actions>) {
  const next = nextSeat(g);
  const { setViewer } = g;
  useEffect(() => {
    if (next !== undefined) setViewer(next);
  }, [next, setViewer]);
}
// #endregion follow

// #region pass
export function HotSeat({ seed }: { seed?: string }) {
  const g = useGame(highCard, {
    players: ["ann", "bob"],
    ...(seed !== undefined && { seed }),
  });
  const next = nextSeat(g);
  // Cover the table until the next player has the screen
  if (next !== undefined)
    return <button onClick={() => g.setViewer(next)}>Pass to {next}</button>;

  return (
    <section aria-label={`${g.viewer}'s hand`}>
      {viewEntities(g.view, hand.of(g.viewer))
        .filter(card.is)
        .map((c) => {
          const input = g.legal
            .filter(playCard.is)
            .find((i) => i.args.id === c.id);
          return (
            <button
              key={c.ref}
              disabled={!input}
              onClick={() => input && g.submit(input)}
            >
              Play {c.props.rank}
            </button>
          );
        })}
    </section>
  );
}
// #endregion pass
