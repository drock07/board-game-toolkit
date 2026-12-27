// Describing legal moves as plain data, and asking about them. Rules give the
// description, a table sends it to each seat, and everything here needs only
// that: no game and no state. `generate.ts` makes whole moves from one.
import { RulesError } from "./errors.js";
import { jsonEqual } from "./json.js";
import type { RawInput } from "./types.js";

/** Any whole number from `min` to `max`, both included. Plain JSON. Make one with `range`. */
export interface Range {
  readonly $range: true;
  readonly min: number;
  readonly max: number;
}

/**
 * Any whole number from `min` to `max`, both included, as a field of what
 * `legal` lists. With `max` below `min` there are none, so the move isn't
 * offered.
 *
 * @example
 * legal: (s) => [{ amount: range(1, s.vars.bankroll) }],
 */
export function range(min: number, max: number): Range {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max))
    throw new RulesError(`range needs whole numbers, not ${min} and ${max}`);
  return { $range: true, min, max };
}

/** Any one of `values`. Plain JSON. Make one with `oneOf`. */
export interface OneOf<T = unknown> {
  readonly $oneOf: readonly T[];
}

/**
 * Any one of `values`, as a field of what `legal` lists. With no values, the
 * move isn't offered.
 *
 * @example
 * legal: (s) => [{ card: oneOf(strikes(s)), target: oneOf(enemies(s)) }],
 */
export const oneOf = <const T>(values: readonly T[]): OneOf<T> => ({
  $oneOf: values,
});

type Value<T> = T extends Range ? number : T extends OneOf<infer U> ? U : T;

/** The args a player sends for an entry of `legal`: each range becomes a number, and each `oneOf` one of its values. */
export type ArgsOf<P> = { [K in keyof P]: Value<P[K]> };

const isRange = (v: unknown): v is Range =>
  typeof v === "object" && v !== null && (v as Partial<Range>).$range === true;

const isOneOf = (v: unknown): v is OneOf =>
  typeof v === "object" &&
  v !== null &&
  Array.isArray((v as Partial<OneOf>).$oneOf);

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether a value is a `range` or `oneOf`, or has one anywhere in it. */
const holdsChoice = (v: unknown): boolean =>
  isRange(v) ||
  isOneOf(v) ||
  (typeof v === "object" && v !== null && Object.values(v).some(holdsChoice));

/** Throws if a `range` or `oneOf` is anywhere but a field of the args, where it would be taken for a plain value. */
export function checkEntry(entry: unknown): void {
  if (!holdsChoice(entry)) return;
  const ok =
    isObject(entry) &&
    !isRange(entry) &&
    !isOneOf(entry) &&
    Object.values(entry).every((v) =>
      isOneOf(v) ? !v.$oneOf.some(holdsChoice) : isRange(v) || !holdsChoice(v),
    );
  if (!ok)
    throw new RulesError(
      "legal can only use range or oneOf as a field of the args, like { amount: range(1, 10) }",
    );
}

/** How many values a field allows. */
const size = (v: unknown): number =>
  isRange(v)
    ? Math.max(0, v.max - v.min + 1)
    : isOneOf(v)
      ? v.$oneOf.length
      : 1;

/** How many moves an entry describes. */
export const entrySize = (entry: unknown): number =>
  isObject(entry)
    ? Object.values(entry).reduce<number>((n, v) => n * size(v), 1)
    : 1;

/** The field's value at `i`, from 0 to its size. */
const valueAt = (v: unknown, i: number): unknown =>
  isRange(v) ? v.min + i : isOneOf(v) ? v.$oneOf[i] : v;

/** One move of an entry, asking `choose` for an index below each field's size. */
export const fillEntry = (
  entry: unknown,
  choose: (size: number) => number,
): unknown =>
  isObject(entry)
    ? Object.fromEntries(
        Object.entries(entry).map(([k, v]) => {
          const n = size(v);
          return [k, n === 1 ? valueAt(v, 0) : valueAt(v, choose(n))];
        }),
      )
    : entry;

/** Every move of an entry, or with `ends`, only those with each range at its lowest or highest. */
export function expandEntry(entry: unknown, ends = false): unknown[] {
  if (!isObject(entry)) return [entry];
  let out: Record<string, unknown>[] = [{}];
  for (const [k, v] of Object.entries(entry)) {
    const values =
      ends && isRange(v) && v.max > v.min
        ? [v.min, v.max]
        : Array.from({ length: size(v) }, (_, i) => valueAt(v, i));
    out = out.flatMap((o) => values.map((x) => ({ ...o, [k]: x })));
  }
  return out;
}

/** Whether an entry has a range among its fields. */
export const hasRange = (entry: unknown): boolean =>
  isObject(entry) && Object.values(entry).some(isRange);

/** Whether a field allows a value. */
const allows = (field: unknown, v: unknown): boolean =>
  isRange(field)
    ? Number.isSafeInteger(v) &&
      (v as number) >= field.min &&
      (v as number) <= field.max
    : isOneOf(field)
      ? field.$oneOf.some((x) => jsonEqual(x, v))
      : jsonEqual(field, v);

/**
 * Whether `args` is one of the moves `entries` describe. If only a ranged
 * field is wrong, says what it may be; otherwise `undefined` for no match.
 */
export function matchArgs(
  entries: readonly unknown[],
  args: unknown,
): true | string | undefined {
  let reason: string | undefined;
  for (const entry of entries) {
    if (!isObject(entry) || !isObject(args)) {
      if (jsonEqual(entry, args)) return true;
      continue;
    }
    if (entrySize(entry) === 0) continue;
    if (Object.keys(args).some((k) => args[k] !== undefined && !(k in entry)))
      continue;
    const wrong = Object.entries(entry).filter(([k, v]) => !allows(v, args[k]));
    if (!wrong.length) return true;
    const [name, field] = wrong[0]!;
    if (wrong.every(([, v]) => isRange(v)) && isRange(field))
      reason ??= `"${name}" must be a whole number from ${field.min} to ${field.max}`;
  }
  return reason;
}

// --- A seat's description ------------------------------------------------------

/** Some legal moves of one action: `args` is an entry of its `legal`. */
export interface DescribedMove {
  player: string;
  action: string;
  args: unknown;
}

/**
 * Every legal move, described: plain JSON, with a `range` or `oneOf` where an
 * arg has a choice. Ask about it with `ask`, or make whole moves from it with
 * the `/generate` entry point. `I` is the type of those moves.
 */
export type Moves<I = RawInput> = readonly DescribedMove[] & {
  readonly __input?: I;
};

/** An action, as far as asking about it goes: its name, and its args `A`. */
type Named<A> = {
  readonly name: string;
  readonly by: (...args: never[]) => { args: A };
};
type NumberKeys<A> = A extends unknown
  ? {
      [K in keyof A]-?: NonNullable<A[K]> extends number ? K : never;
    }[keyof A]
  : never;

/** Questions about a seat's legal moves. */
export interface Ask {
  /**
   * Whether some legal move of `action` has these args. Give only what the
   * player has picked so far: an arg left out, or `undefined`, may be anything.
   *
   * @example
   * seat.can(play); // is there any card to play?
   * seat.can(play, { card }); // this one, at some target?
   * seat.can(play, { card, target }); // at this target?
   */
  readonly can: <A>(action: Named<A>, args?: Partial<NoInfer<A>>) => boolean;
  /**
   * Whether this is a whole legal move, ready to submit. Where `can` says a
   * Strike is playable, this says it still needs a target.
   */
  readonly isLegal: <A>(
    action: Named<A>,
    ...args: [A] extends [void] ? [] : [args: Partial<NoInfer<A>>]
  ) => boolean;
  /**
   * The lowest and highest number an arg may be, given the others picked so
   * far, or undefined if there's none. If moves allow separate ranges, not
   * every number between is legal: `isLegal` is exact.
   *
   * @example
   * seat.range(placeBet, "amount"); // { min: 1, max: 100 }
   */
  readonly range: <A>(
    action: Named<A>,
    arg: NumberKeys<NoInfer<A>>,
    args?: Partial<NoInfer<A>>,
  ) => { min: number; max: number } | undefined;
}

/** Answers questions about described moves. A seat and a bot already have these. */
export function ask(moves: Moves<never> | Moves): Ask {
  const matching = (action: { name: string }, args: unknown = {}) =>
    moves.filter(
      (m) =>
        m.action === action.name &&
        Object.entries(args as object).every(
          ([k, v]) =>
            v === undefined ||
            (isObject(m.args) && k in m.args && allows(m.args[k], v)),
        ),
    );
  return {
    can: (action, args) => matching(action, args).length > 0,
    isLegal: (action, ...[args]) =>
      matchArgs(
        moves.filter((m) => m.action === action.name).map((m) => m.args),
        args,
      ) === true,
    range(action, arg, args) {
      const numbers = matching(action, args).flatMap((m) => {
        const v = (m.args as Record<PropertyKey, unknown>)[arg];
        return isRange(v)
          ? [v.min, v.max]
          : isOneOf(v)
            ? (v.$oneOf as number[])
            : v === undefined
              ? []
              : [v as number];
      });
      return numbers.length
        ? { min: Math.min(...numbers), max: Math.max(...numbers) }
        : undefined;
    },
  };
}
