import { RulesError } from "./errors.js";
import type {
  Entity,
  EntityId,
  FamilyRef,
  GameDef,
  PlayerId,
  Spec,
  State,
  ZoneDef,
  ZoneId,
  ZoneRef,
} from "./types.js";

/** A zone instance id: `name`, `name:owner`, `name:index` or `name:owner:index`. */
export function zoneId(name: string, owner?: PlayerId, index?: number): ZoneId {
  return [name, owner, index].filter((x) => x !== undefined).join(":");
}

export function parseZone(
  spec: Spec,
  id: ZoneId,
): { name: string; owner?: PlayerId; index?: number } {
  return parseZoneId(spec.zones[id.split(":")[0]!], id);
}

function parseZoneId(
  def: ZoneDef | undefined,
  id: ZoneId,
): { name: string; owner?: PlayerId; index?: number } {
  const [name, ...rest] = id.split(":") as [string, ...string[]];
  const out: { name: string; owner?: PlayerId; index?: number } = { name };
  if (def?.perPlayer) {
    const owner = rest.shift();
    if (owner !== undefined) out.owner = owner;
  }
  if (def?.count !== undefined) {
    const index = rest.shift();
    if (index !== undefined) out.index = Number(index);
  }
  return out;
}

/** A family's instances in seat order then index order; only `player`'s when given. */
export function zonesOf<V, P>(
  game: GameDef<V>,
  state: State<V>,
  family: FamilyRef<P>,
  player?: PlayerId,
): ZoneRef<P>[] {
  const def = game.spec.zones[family.name];
  if (!def) throw new RulesError(`Unknown zone "${family.name}"`);
  return instancesOf({ name: family.name, def }, state, player);
}

/** A family's instances in a state or a view, in seat order then index order. */
export function instancesOf<P>(
  family: FamilyRef<P> & { readonly def: ZoneDef },
  s: { players: readonly PlayerId[]; zones: Record<ZoneId, unknown> },
  player?: PlayerId,
): ZoneRef<P>[] {
  const seat = (owner?: PlayerId) =>
    owner === undefined ? -1 : s.players.indexOf(owner);
  return Object.keys(s.zones)
    .map((id) => ({ id, ...parseZoneId(family.def, id) }))
    .filter(
      (z) =>
        z.name === family.name && (player === undefined || z.owner === player),
    )
    .sort(
      (a, b) =>
        seat(a.owner) - seat(b.owner) || (a.index ?? 0) - (b.index ?? 0),
    )
    .map((z) => ({ id: z.id }));
}

export function itemsOf<V>(state: State<V>, zone: ZoneRef): EntityId[] {
  const items = state.zones[zone.id];
  if (!items) throw new RulesError(`Unknown zone "${zone.id}"`);
  return items;
}

/**
 * A zone's entities, top first, typed by what its handle says it holds. This
 * is where a handle's type is trusted: zones only receive entities of their
 * type through `create` and `moveTop`, which the types check.
 */
export function entitiesOf<V, P>(
  state: State<V>,
  zone: ZoneRef<P>,
): Entity<P>[] {
  return itemsOf(state, zone).map((id) => state.entities[id] as Entity<P>);
}

export function entityOf<V>(state: State<V>, id: EntityId): Entity {
  const e = state.entities[id];
  if (!e) throw new RulesError(`Unknown entity "${id}"`);
  return e;
}

/** Whether `viewer` may see `entity`'s props. */
export function canSee<V>(
  game: GameDef<V>,
  entity: Entity,
  viewer: PlayerId,
): boolean {
  if (entity.faceUp !== undefined) return entity.faceUp;
  const { name, owner } = parseZone(game.spec, entity.zone);
  const def = game.spec.zones[name]!;
  if (def.visibility === "public") return true;
  if (def.visibility === "owner") return owner === viewer;
  return false;
}
