// The React guide's form for a move with a range.
import { useSeat, type ScreenOf } from "@drock07/board-game-toolkit-react";
import { useState } from "react";
import { placeBet, type blackjack } from "../games/blackjack";

// #region form
export function BetForm({ screen }: { screen: ScreenOf<typeof blackjack> }) {
  const you = useSeat(screen, "p1");
  const [amount, setAmount] = useState(10);
  const [error, setError] = useState<string>();
  const bet = you.ranges.find(placeBet.isRanged);
  if (!bet) return null;
  const { min, max } = bet.args.amount;
  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setError(await you.submit(placeBet.by("p1", { amount })));
      }}
    >
      <label>
        Your bet, up to {max}
        <input
          type="number"
          min={min}
          max={max}
          value={amount}
          onChange={(e) => setAmount(e.target.valueAsNumber)}
        />
      </label>
      <button>Bet</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
// #endregion form
