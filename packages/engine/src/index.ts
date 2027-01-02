/**
 * The engine: declare a game with `define`, run it with `init` and
 * `apply`, and show it with `view` and `viewEvents`.
 *
 * @module @drock07/board-game-toolkit-engine
 */

// Authoring
export { define } from "./define/define.js";
export { entity, zone } from "./define/handles.js";
export type {
  AnyZone,
  Before,
  CountedZone,
  Effect,
  EntityType,
  PerPlayerCountedZone,
  PerPlayerZone,
  SharedZone,
  ZoneFamily,
  ZoneRef,
} from "./define/handles.js";
export { defaultNodes, loopNode, turnNode, turnsNode } from "./define/nodes.js";
export type {
  Ability,
  Action,
  ActionDef,
  ActionLike,
  ActionResult,
  ActionsIn,
  AnyoneBuilder,
  BranchBuilder,
  Core,
  EveryoneBuilder,
  Fired,
  Game,
  GameInput,
  Input,
  InputOf,
  LoopBuilder,
  Node,
  NodeBuilders,
  OutcomesBuilder,
  PlainActionDef,
  PromptBuilder,
  Reader,
  Scoped,
  SeqBuilder,
  SimultaneousBuilder,
  StepBuilder,
  Trigger,
  TurnBuilder,
  TurnsBuilder,
  Tx,
  WaitOptions,
} from "./define/types.js";
export type { LoopShown } from "./kinds/flow.js";
export type { TurnShown } from "./kinds/turn.js";
export type { TurnsShown } from "./kinds/turns.js";

export { ask, oneOf, range } from "./describe.js";
export type {
  ArgsOf,
  Ask,
  DescribedMove,
  Moves,
  OneOf,
  Range,
} from "./describe.js";

// Running and viewing
export {
  actors,
  apply,
  check,
  current,
  describeMoves,
  init,
  replay,
  view,
  viewEvents,
} from "./define/play.js";
export type { InitOptions } from "./play.js";
export { nextPlayer } from "./seats.js";
export { viewEntities, viewZones } from "./views.js";
export { canSee } from "./zones.js";

// Errors
export {
  AbilityLoopError,
  FlowEndedWithoutEndError,
  FlowStuckError,
  GameDefinitionError,
  RulesError,
  UnhandledOutcomeError,
} from "./errors.js";

// Saving and loading
export { stableStringify } from "./json.js";
export type { Json, JsonCompatible } from "./json.js";
export {
  FORMAT_VERSION,
  SAVE_FORMAT,
  SPEC_FORMAT,
  SaveError,
  fromJSON,
  hashJson,
  load,
  replayInputs,
  save,
  specHash,
  toJSON,
} from "./serialize.js";

// Bots
export { randomBot } from "./testing/index.js";

// Randomness
export { D10, D100, D12, D20, D4, D6, D8, Fudge } from "./dice.js";
export { seededRandom } from "./rng.js";
export type { Die, Random, RngState } from "./rng.js";

// The engine's data
export type {
  Applied,
  DeepReadonly,
  EffectRef,
  Entity,
  EntityId,
  Exit,
  GameEvent,
  HiddenEntity,
  MoveOptions,
  PlayerId,
  Ref,
  Spec,
  State,
  View,
  ViewEvent,
  Visibility,
  Waiting,
  ZoneId,
} from "./types.js";
