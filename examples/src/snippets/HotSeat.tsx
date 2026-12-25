// The React UI guide's hot seat: High Card on one screen, passed around.
import {
  viewEntities,
  type PlayerId,
} from "@drock07/board-game-toolkit-engine";
import { GameTable } from "@drock07/board-game-toolkit-engine/table";
import {
  GameScreen,
  useScreen,
  useSeat,
  type ScreenOf,
  type ScreenSnapshot,
} from "@drock07/board-game-toolkit-react";
import { useState } from "react";
import { card, hand, highCard, playCard } from "./highCard";

// #region setup
export function openHighCard(seed?: string) {
  const table = new GameTable(highCard, { players: ["ann", "bob"], seed });
  return GameScreen.connect(table);
}
// #endregion setup

// #region next
/** The person to hand the screen to, or undefined if `holder` may act. */
export function nextPlayer(
  { actors, players }: ScreenSnapshot,
  holder: PlayerId,
) {
  // Bots answer for themselves, so only people get the screen
  const people = actors.filter((id) =>
    players.some((p) => p.id === id && !p.bot),
  );
  return people.includes(holder) ? undefined : people[0];
}
// #endregion next

// #region follow
/** For a game with nothing to hide: always whoever's turn it is. */
export function useTurnHolder<V, Actions>(screen: GameScreen<V, Actions>) {
  const snapshot = useScreen(screen);
  const [holder, setHolder] = useState(snapshot.players[0]!.id);
  const next = nextPlayer(snapshot, holder);
  // Switch before anything is drawn, with no effect needed
  if (next !== undefined) setHolder(next);
  return next ?? holder;
}
// #endregion follow

// #region pass
type HighCardScreen = ScreenOf<typeof highCard>;

export function HotSeat({ screen }: { screen: HighCardScreen }) {
  const [holder, setHolder] = useState("ann");
  const next = nextPlayer(useScreen(screen), holder);
  return (
    <>
      {/* Public, so it stays up while the screen changes hands */}
      <Table screen={screen} />
      {next === undefined ? (
        <Hand screen={screen} player={holder} />
      ) : (
        // Cover the hand until the next player has the screen
        <button onClick={() => setHolder(next)}>Pass to {next}</button>
      )}
    </>
  );
}

function Table({ screen }: { screen: HighCardScreen }) {
  const { view } = useSeat(screen, "spectator");
  return (
    <ul aria-label="Played">
      {Object.entries(view.vars.played).map(([player, rank]) => (
        <li key={player}>
          {player} played {rank}
        </li>
      ))}
    </ul>
  );
}

function Hand({
  screen,
  player,
}: {
  screen: HighCardScreen;
  player: PlayerId;
}) {
  const seat = useSeat(screen, player);
  return (
    <section aria-label={`${player}'s hand`}>
      {viewEntities(seat.view, hand.of(player))
        .filter(card.is)
        .map((c) => {
          const input = seat.legal
            .filter(playCard.is)
            .find((i) => i.args.id === c.id);
          return (
            <button
              key={c.ref}
              disabled={!input}
              onClick={() => input && seat.submit(input)}
            >
              Play {c.props.rank}
            </button>
          );
        })}
    </section>
  );
}
// #endregion pass
