// Ranges: an arg that may be any whole number between two bounds, for moves
// with too many values to list.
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
 * `enumerate` lists. With `max` below `min` there are none, so the move isn't
 * offered.
 *
 * @example
 * enumerate: (s) => [{ amount: range(1, s.vars.bankroll) }],
 */
export function range(min: number, max: number): Range {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max))
    throw new RulesError(`range needs whole numbers, not ${min} and ${max}`);
  return { $range: true, min, max };
}

type Value<T> = T extends Range ? number : T;

/** The args a player sends for an entry of `enumerate`: each range becomes a number. */
export type ArgsOf<P> = { [K in keyof P]: Value<P[K]> };

/** The entries of `enumerate` that have a range in them. */
export type Ranged<P> = P extends unknown
  ? [Extract<P[keyof P], Range>] extends [never]
    ? never
    : P
  : never;

/** A move with a range in its args: not ready to submit until `fillRanges` picks a number for each. */
export interface RangedInput<N extends string = string, P = unknown> {
  player: string;
  action: N;
  /** An entry of `enumerate`: fixed values, and a `Range` for each arg to choose. */
  args: P;
}

const isRange = (v: unknown): v is Range =>
  typeof v === "object" && v !== null && (v as Partial<Range>).$range === true;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const within = (r: Range, v: unknown) =>
  Number.isSafeInteger(v) && (v as number) >= r.min && (v as number) <= r.max;

/** Whether a value is a range, or has one anywhere in it. */
const holdsRange = (v: unknown): boolean =>
  isRange(v) ||
  (typeof v === "object" && v !== null && Object.values(v).some(holdsRange));

/** Whether an entry has a range among its fields. Throws if one is anywhere else, where it would be taken for a plain value. */
export function hasRange(entry: unknown): boolean {
  const fields = isObject(entry) && !isRange(entry) ? Object.values(entry) : [];
  if (
    holdsRange(entry) &&
    (!fields.length || fields.some((v) => !isRange(v) && holdsRange(v)))
  )
    throw new RulesError(
      "enumerate can only use a range as a field of the args, like { amount: range(1, 10) }",
    );
  return fields.some(isRange);
}

/** Whether every range in an entry holds at least one number. */
export const isOpen = (entry: unknown): boolean =>
  !isObject(entry) ||
  Object.values(entry).every((v) => !isRange(v) || v.min <= v.max);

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
    if (!hasRange(entry)) {
      if (jsonEqual(entry, args)) return true;
      continue;
    }
    if (!isOpen(entry) || !isObject(args)) continue;
    const fields = Object.entries(entry as Record<string, unknown>);
    const ranges = fields.filter((f): f is [string, Range] => isRange(f[1]));
    // Everything but the ranges must be equal, with no extra fields
    const blank = Object.fromEntries(ranges.map(([k]) => [k, null]));
    if (!jsonEqual({ ...(entry as object), ...blank }, { ...args, ...blank }))
      continue;
    const wrong = ranges.find(([k, r]) => !within(r, args[k]));
    if (!wrong) return true;
    const [name, { min, max }] = wrong;
    reason ??= `"${name}" must be a whole number from ${min} to ${max}`;
  }
  return reason;
}

/**
 * Makes a ranged move ready to submit, asking `choose` for each number.
 *
 * @example
 * fillRanges(input, (r) => r.max); // all in
 */
export function fillRanges<N extends string, P>(
  input: RangedInput<N, P>,
  choose: (range: Range, name: string) => number,
): RawInput & { action: N; args: ArgsOf<P> } {
  return {
    ...input,
    args: Object.fromEntries(
      Object.entries(input.args as object).map(([k, v]) => [
        k,
        isRange(v) ? choose(v, k) : (v as unknown),
      ]),
    ) as ArgsOf<P>,
  };
}
