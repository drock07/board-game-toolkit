// The server guide's client: High Card over a socket, from joining to play.
import { viewEntities } from "@drock07/board-game-toolkit-engine";
import type { SocketLike } from "@drock07/board-game-toolkit-engine/table";
import {
  GameScreen,
  useScreen,
  useSeat,
  type ScreenOf,
} from "@drock07/board-game-toolkit-react";
import { card, hand, playCard, type highCard } from "./highCard";

// #region connect
export function openOnline(socket: SocketLike) {
  // As soon as the socket is made, so no message is missed
  return GameScreen.connect<typeof highCard>(socket);
}
// #endregion connect

// #region app
export function OnlineGame({ screen }: { screen: ScreenOf<typeof highCard> }) {
  const { status, players, seats } = useScreen(screen);
  if (status === "connecting") return <p>Connecting…</p>;
  if (status === "waiting")
    return (
      <ul aria-label="Joined">
        {players.map((p) => (
          <li key={p.id}>{p.name ?? p.id}</li>
        ))}
      </ul>
    );
  // The seat the server gave this screen, or "spectator"
  return <Hand screen={screen} player={seats[0]!} />;
}

function Hand({
  screen,
  player,
}: {
  screen: ScreenOf<typeof highCard>;
  player: string;
}) {
  const seat = useSeat(screen, player);
  if (player === "spectator") return <p>Watching</p>;
  return viewEntities(seat.view, hand.of(player))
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
    });
}
// #endregion app
