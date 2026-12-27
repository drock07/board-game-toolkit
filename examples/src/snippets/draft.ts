// The React guide's moves with several args: an Azul-style draft. Take every tile of one color from a
// factory, and put them in a line that's empty or already that color.
import {
  defaultNodes,
  define,
  oneOf,
  type PlayerId,
} from "@drock07/board-game-toolkit-engine";

export type Color = "blue" | "red" | "gold";
export interface Line {
  color: Color | null;
  count: number;
}
export interface Vars {
  factories: Color[][];
  lines: Record<PlayerId, Line[]>;
}

const { rules, action, loop, seq, step, turns, prompt } =
  define<Vars>().withNodes(defaultNodes);

// #region take
export const take = action("take", {
  legal: (s, actor) =>
    s.vars.factories.flatMap((tiles, factory) =>
      [...new Set(tiles)].map((color) => ({
        factory,
        color,
        line: oneOf(
          s.vars.lines[actor]!.flatMap((l, i) =>
            // Line `i` holds `i + 1` tiles
            l.count <= i && (l.color ?? color) === color ? [i] : [],
          ),
        ),
      })),
    ),
  execute(tx, { factory, color, line }, actor) {
    const tiles = tx.vars.factories[factory]!;
    const taken = tiles.filter((t) => t === color).length;
    tx.vars.factories[factory] = tiles.filter((t) => t !== color);
    const l = tx.vars.lines[actor]![line]!;
    l.color = color;
    l.count = Math.min(line + 1, l.count + taken);
  },
});
// #endregion take
/** Only when no tile fits anywhere. */
export const pass = action("pass", { execute: () => {} });

const empty = (s: { vars: { factories: readonly (readonly Color[])[] } }) =>
  s.vars.factories.every((f) => !f.length);

export const draft = rules({
  players: 2,
  setup: (tx) => {
    tx.vars = {
      factories: [
        ["blue", "blue", "red"],
        ["gold", "red", "red"],
      ],
      lines: Object.fromEntries(
        tx.players.map((p) => [
          p,
          [0, 1, 2].map(() => ({ color: null, count: 0 })),
        ]),
      ),
    };
  },
  flow: seq(
    loop(
      { until: empty },
      turns({ until: empty }, prompt({ label: "Take tiles" }, take, pass)),
    ),
    step((tx) => tx.end()),
  ),
});
