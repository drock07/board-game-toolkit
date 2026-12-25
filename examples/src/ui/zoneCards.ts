import {
  viewEntities,
  type Entity,
  type View,
  type ZoneRef,
} from "@drock07/board-game-toolkit-engine";

/** A zone's entities as the viewer sees them: visible ones, or `null` for hidden, keyed by ref. */
export function zoneCards<V, P>(
  view: View<V>,
  zone: ZoneRef<P>,
): { ref: string; entity: Entity<P> | null }[] {
  return viewEntities(view, zone).map((e) => ({
    ref: e.ref,
    entity: "hidden" in e ? null : e,
  }));
}
