/**
 * Redstone scheduling for both machines and the Placer's placement logic.
 *
 * The controller receives redstone edge notifications, schedules one delayed attempt per
 * rising edge through an injected clock, and mutates the world only through an injected
 * adapter. This keeps the decision logic deterministic and testable without launching
 * Minecraft.
 */

import {
  blockInFront,
  normalizeFacing,
  type Facing,
  type Vec3,
} from "./directions.js";
import {
  BLOCK_REGISTRY,
  PLACER_BLOCK_ID,
  PLACER_DELAY_TICKS,
  PLACER_INVENTORY_SIZE,
  isSupportedBlockType,
  makePlacementPlan,
  type BlockPlan,
  type BlockSample,
  type BlockStateValue,
  type Horizontal,
  type PlacementContext,
} from "./registry.js";

export interface SlotStack {
  readonly typeId: string;
  readonly amount: number;
  /**
   * Opaque item-stack payload (custom name, lore, container contents...). The controller
   * never rebuilds a stack and never touches this field; consuming one item decrements
   * only `amount` in place, so special data travels with the remaining stack.
   */
  readonly data?: unknown;
}

export interface PlacerInventory {
  readonly size: number;
  getItem(slot: number): SlotStack | undefined;
  /**
   * Atomically removes exactly one item from `slot`, only if it still holds
   * `expectedTypeId`. Returns true only when the mutation is verified.
   */
  consumeOne(slot: number, expectedTypeId: string): boolean;
}

export interface WorldBlock {
  readonly typeId: string;
  readonly isAir: boolean;
  /** Raw minecraft:facing_direction state, normalized by the controller. */
  readonly facing?: string | number;
  /** All readable block states, used by environment-dependent plans. */
  readonly states?: Readonly<Record<string, BlockStateValue>>;
  readonly waterlogged?: boolean;
  readonly horizontal?: string | number;
  readonly light?: number;
  readonly sky?: number;
  readonly inventory?: PlacerInventory;
}

export interface PlacerWorld {
  /** Returns undefined when the chunk is unloaded or the block cannot be resolved. */
  getBlock(dimensionId: string, location: Vec3): WorldBlock | undefined;
  /** True when an entity's collision box overlaps the candidate cell. */
  hasEntityCollision(dimensionId: string, cell: Vec3): boolean;
  /**
   * Places the complete `plan` (base, optional water replacement and optional upper half)
   * transactionally and verifies it; returns false on any failure with no residual part.
   */
  placeBlock(dimensionId: string, cell: Vec3, plan: BlockPlan): boolean;
  /**
   * Removes the block(s) described by `plan` only while they still match and restores the
   * original air/source-water cell. `original` is the pre-placement base snapshot.
   */
  removeBlockIfMatches(
    dimensionId: string,
    cell: Vec3,
    plan: BlockPlan,
    original?: WorldBlock,
  ): boolean;
  playSuccess(dimensionId: string, cell: Vec3, facing: Facing, typeId: string): void;
  playFailure(dimensionId: string, cell: Vec3, facing: Facing): void;
}

export interface GameClock {
  currentTick(): number;
  runTimeout(callback: () => void, delayTicks: number): number;
  clearRun(runId: number): void;
}

export interface PlacerLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string, error?: unknown): void;
}

export interface RedstoneUpdate {
  readonly dimensionId: string;
  readonly location: Vec3;
  readonly previousPowerLevel: number;
  readonly powerLevel: number;
  readonly facing?: string | number | boolean;
}

export interface BlockChange {
  readonly dimensionId: string;
  readonly location: Vec3;
}

export interface ControllerOptions {
  readonly delayTicks?: number;
  readonly rng?: () => number;
  readonly log?: PlacerLogger;
}

interface PendingAttempt {
  readonly token: number;
  readonly dimensionId: string;
  readonly location: Vec3;
  readonly facing: Facing;
  runId: number;
}

const NOOP_LOGGER: PlacerLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

const WATER_TYPE_IDS: ReadonlySet<string> = new Set([
  "minecraft:water",
  "minecraft:flowing_water",
]);

const AIR_TYPE_IDS: ReadonlySet<string> = new Set([
  "minecraft:air",
  "minecraft:cave_air",
  "minecraft:void_air",
]);

export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * True only for a source water cell. Nonzero liquid_depth is flowing water and is never
 * replaced. A plain `minecraft:water` without an exposed depth is treated as its default
 * source depth (0); `flowing_water` without a readable depth fails closed.
 */
export function isWaterSourceBlock(
  block: Pick<BlockSample, "typeId" | "states"> | undefined,
): boolean {
  if (block === undefined || !WATER_TYPE_IDS.has(block.typeId)) return false;
  const depth = block.states?.liquid_depth;
  if (depth === undefined) return block.typeId === "minecraft:water";
  if (typeof depth === "number") return depth === 0;
  if (typeof depth === "string") return depth.trim() === "0";
  return false;
}

export function isAirSample(sample: BlockSample | undefined): boolean {
  return sample !== undefined && AIR_TYPE_IDS.has(sample.typeId);
}

function isStateValue(value: unknown): value is BlockStateValue {
  return (
    typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value)) ||
    typeof value === "boolean"
  );
}

function isValidSpec(
  spec: BlockPlan | undefined,
  allowAboveAndWater: boolean,
): spec is BlockPlan {
  if (spec === null || typeof spec !== "object") return false;
  if (typeof spec.typeId !== "string" || spec.typeId.length === 0) return false;
  if (spec.states !== undefined) {
    if (spec.states === null || typeof spec.states !== "object" || Array.isArray(spec.states)) {
      return false;
    }
    for (const value of Object.values(spec.states)) {
      if (!isStateValue(value)) return false;
    }
  }
  if (spec.waterlogged !== undefined && typeof spec.waterlogged !== "boolean") return false;
  if (spec.replaceWater !== undefined && typeof spec.replaceWater !== "boolean") return false;
  if (spec.above !== undefined) {
    if (!allowAboveAndWater) return false;
    if (!isValidSpec(spec.above, false)) return false;
    // Only the base cell may replace water; the upper half always needs air.
    if (spec.above.replaceWater === true) return false;
  }
  return true;
}

/** Normalizes a horizontal state value; unknown values fall back to the old block default north. */
export function normalizeHorizontal(value: unknown): Horizontal {
  if (typeof value === "string") {
    const lower = value.toLowerCase();
    if (lower === "north" || lower === "east" || lower === "south" || lower === "west") {
      return lower;
    }
  }
  return "north";
}

/** Converts a Minecraft yaw (degrees, 0=south, 90=west, 180=north, 270=east) to horizontal. */
export function horizontalFromYaw(yaw: number): Horizontal {
  if (!Number.isFinite(yaw)) return "north";
  const normalized = ((yaw % 360) + 360) % 360;
  if (normalized >= 45 && normalized < 135) return "west";
  if (normalized >= 135 && normalized < 225) return "north";
  if (normalized >= 225 && normalized < 315) return "east";
  return "south";
}

function sampleOf(block: WorldBlock): BlockSample {
  const sample: {
    typeId: string;
    states?: Readonly<Record<string, BlockStateValue>>;
    waterlogged?: boolean;
    light?: number;
    sky?: number;
  } = { typeId: block.typeId };
  if (block.states !== undefined) sample.states = Object.freeze({ ...block.states });
  if (block.waterlogged !== undefined) sample.waterlogged = block.waterlogged;
  if (block.light !== undefined) sample.light = block.light;
  if (block.sky !== undefined) sample.sky = block.sky;
  return sample;
}

interface CachedContext {
  readonly context: PlacementContext;
  /** Returns the sample for an offset, reading the world at most once per coordinate. */
  sampleAt(dx: number, dy: number, dz: number): BlockSample | undefined;
}

function createPlacementContext(
  world: PlacerWorld,
  dimensionId: string,
  target: Vec3,
  facing: Facing,
  horizontal: Horizontal,
  initialTarget: WorldBlock,
): CachedContext {
  const cache = new Map<string, BlockSample | undefined>();
  const keyFor = (dx: number, dy: number, dz: number): string => `${dx},${dy},${dz}`;
  cache.set(keyFor(0, 0, 0), sampleOf(initialTarget));

  const sampleAt = (dx: number, dy: number, dz: number): BlockSample | undefined => {
    if (
      !Number.isInteger(dx) ||
      !Number.isInteger(dy) ||
      !Number.isInteger(dz) ||
      !Number.isSafeInteger(target.x + dx) ||
      !Number.isSafeInteger(target.y + dy) ||
      !Number.isSafeInteger(target.z + dz)
    ) {
      return undefined;
    }
    const key = keyFor(dx, dy, dz);
    if (cache.has(key)) return cache.get(key);

    let sample: BlockSample | undefined;
    try {
      const block = world.getBlock(dimensionId, {
        x: target.x + dx,
        y: target.y + dy,
        z: target.z + dz,
      });
      sample = block === undefined ? undefined : sampleOf(block);
    } catch {
      // A single unreadable neighbour must fail closed for plans that need it, without
      // turning an ordinary block placement into an error.
      sample = undefined;
    }
    cache.set(key, sample);
    return sample;
  };

  const context: PlacementContext = Object.freeze({
    facing,
    horizontal,
    at(dx: number, dy: number, dz: number): BlockSample | undefined {
      return sampleAt(dx, dy, dz);
    },
  });
  return { context, sampleAt };
}

/** One queue per machine type. Both use the same timing and cancellation rules. */
export abstract class RedstoneController {
  private readonly pending = new Map<string, PendingAttempt>();
  private readonly delayTicks: number;
  protected readonly rng: () => number;
  protected readonly log: PlacerLogger;
  private nextToken = 1;
  private stopped = false;

  protected constructor(
    private readonly clock: GameClock,
    private readonly machine: string,
    options: ControllerOptions = {},
  ) {
    this.delayTicks = options.delayTicks ?? PLACER_DELAY_TICKS;
    this.rng = options.rng ?? Math.random;
    this.log = options.log ?? NOOP_LOGGER;
  }

  /** Number of accepted rising edges that are waiting for their delayed attempt. */
  get pendingCount(): number {
    return this.pending.size;
  }

  /**
   * Accept ONLY the unpowered -> powered transition. Sustained power, repeated high
   * readings and additional edges while an attempt is pending are ignored.
   */
  onRedstoneUpdate(event: RedstoneUpdate): void {
    if (this.stopped) return;
    if (!(event.powerLevel > 0) || event.previousPowerLevel !== 0) return;

    const facing = normalizeFacing(event.facing);
    if (facing === undefined) return;

    const key = this.makeKey(event.dimensionId, event.location);
    if (this.pending.has(key)) return;

    const token = this.nextToken++;
    const pending: PendingAttempt = {
      token,
      dimensionId: event.dimensionId,
      location: { x: event.location.x, y: event.location.y, z: event.location.z },
      facing,
      runId: -1,
    };
    this.pending.set(key, pending);

    try {
      const runId = this.clock.runTimeout(() => this.fire(key, token), this.delayTicks);
      pending.runId = runId;
      // A synchronous callback or a re-entrant shutdown may have removed the entry.
      if (this.pending.get(key) !== pending) {
        this.safeClearRun(runId);
      }
    } catch (error) {
      if (this.pending.get(key) === pending) this.pending.delete(key);
      this.log.error(`${this.machine} could not schedule an attempt: ${describeError(error)}`, error);
    }
  }

  /** Breaking or replacing a machine invalidates any waiting attempt for that position. */
  onBreak(event: BlockChange): void {
    if (this.stopped) return;
    this.cancel(this.makeKey(event.dimensionId, event.location));
  }

  onPlace(event: BlockChange): void {
    if (this.stopped) return;
    // A newly placed machine at this position starts clean even if an older block left state.
    this.cancel(this.makeKey(event.dimensionId, event.location));
  }

  shutdown(): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const pending of this.pending.values()) this.safeClearRun(pending.runId);
    this.pending.clear();
  }

  private makeKey(dimensionId: string, location: Vec3): string {
    return `${dimensionId}|${location.x},${location.y},${location.z}`;
  }

  private cancel(key: string): void {
    const pending = this.pending.get(key);
    if (pending !== undefined) {
      this.safeClearRun(pending.runId);
      this.pending.delete(key);
    }
  }

  private safeClearRun(runId: number): void {
    if (runId < 0) return;
    try {
      this.clock.clearRun(runId);
    } catch (error) {
      this.log.warn(`${this.machine} could not clear a scheduled run: ${describeError(error)}`);
    }
  }

  private fire(key: string, token: number): void {
    const pending = this.pending.get(key);
    if (pending === undefined || pending.token !== token) return;
    this.pending.delete(key);
    if (this.stopped) return;

    this.onPulse(pending.dimensionId, pending.location, pending.facing);
  }

  protected abstract onPulse(dimensionId: string, location: Vec3, facing: Facing): void;
}

export class PlacerController extends RedstoneController {
  constructor(clock: GameClock, private readonly world: PlacerWorld, options: ControllerOptions = {}) {
    super(clock, "Placer", options);
  }

  protected override onPulse(dimensionId: string, location: Vec3, facing: Facing): void {
    let block: WorldBlock | undefined;
    try {
      block = this.world.getBlock(dimensionId, location);
    } catch (error) {
      this.log.error(`Placer could not read its source block: ${describeError(error)}`, error);
      return;
    }
    if (block === undefined) return;
    if (block.typeId !== PLACER_BLOCK_ID) return;
    if (normalizeFacing(block.facing) !== facing) return;

    let success = false;
    try {
      success = this.attempt(dimensionId, location, facing, block.inventory, block.horizontal);
    } catch (error) {
      this.log.error(`Placer attempt threw: ${describeError(error)}`, error);
      success = false;
    }

    if (!success) {
      try {
        this.world.playFailure(dimensionId, blockInFront(location, facing), facing);
      } catch (error) {
        this.log.warn(`Placer failure feedback threw: ${describeError(error)}`);
      }
    }
  }

  private attempt(
    dimensionId: string,
    location: Vec3,
    facing: Facing,
    inventory: PlacerInventory | undefined,
    rawHorizontal: string | number | undefined,
  ): boolean {
    if (inventory === undefined || inventory.size !== PLACER_INVENTORY_SIZE) return false;

    const candidates: Array<{ readonly slot: number; readonly typeId: string }> = [];
    for (let slot = 0; slot < PLACER_INVENTORY_SIZE; slot++) {
      const stack = inventory.getItem(slot);
      if (stack !== undefined && stack.amount > 0 && isSupportedBlockType(stack.typeId)) {
        candidates.push({ slot, typeId: stack.typeId });
      }
    }
    if (candidates.length === 0) return false;

    const targetLocation = blockInFront(location, facing);
    const target = this.world.getBlock(dimensionId, targetLocation);
    if (target === undefined) return false;
    const waterSource = isWaterSourceBlock(target);
    // Only air or a source water cell can ever be a placement target. This keeps the
    // ordinary non-air rejection path cheap and avoids context reads for sealed targets.
    if (!target.isAir && !waterSource) return false;

    const horizontal = normalizeHorizontal(rawHorizontal);
    const { context, sampleAt } = createPlacementContext(
      this.world,
      dimensionId,
      targetLocation,
      facing,
      horizontal,
      target,
    );
    const aboveLocation: Vec3 = { x: targetLocation.x, y: targetLocation.y + 1, z: targetLocation.z };

    const plans = new Map<number, BlockPlan>();
    const eligible: number[] = [];
    for (const candidate of candidates) {
      const plan = makePlacementPlan(candidate.typeId, facing, context);
      if (!isValidSpec(plan, true)) continue;
      if (plan.replaceWater === true) {
        if (!waterSource) continue;
      } else if (!target.isAir) {
        continue;
      }
      if (plan.above !== undefined) {
        // Upper half: loaded, plain air, never water or another replaceable fluid.
        if (!isAirSample(sampleAt(0, 1, 0))) continue;
      }
      plans.set(candidate.slot, plan);
      eligible.push(candidate.slot);
    }
    if (eligible.length === 0) return false;

    const collisions = new Map<string, boolean>();
    const hasCollision = (cell: Vec3): boolean => {
      const cellKey = `${cell.x},${cell.y},${cell.z}`;
      const cached = collisions.get(cellKey);
      if (cached !== undefined) return cached;
      const blocked = this.world.hasEntityCollision(dimensionId, cell);
      collisions.set(cellKey, blocked);
      return blocked;
    };

    // Base-cell collision is checked once, before any random draw or slot consumption.
    if (hasCollision(targetLocation)) return false;

    // Only slots whose complete plan is valid in the current environment take part in
    // the uniform draw. A blocked upper cell removes that stack without disturbing others.
    const drawable = eligible.filter((slot) => {
      const plan = plans.get(slot);
      if (plan?.above === undefined) return true;
      return !hasCollision(aboveLocation);
    });
    if (drawable.length === 0) return false;

    let roll = this.rng();
    if (!Number.isFinite(roll) || roll < 0) roll = 0;
    if (roll >= 1) roll = 1 - Number.EPSILON;
    const pickedIndex = Math.min(drawable.length - 1, Math.floor(roll * drawable.length));
    const slot = drawable[pickedIndex];
    if (slot === undefined) return false;

    // Re-read the chosen slot: it must still hold a supported stack with items left.
    const chosen = inventory.getItem(slot);
    if (chosen === undefined || chosen.amount <= 0) return false;
    const chosenTypeId = chosen.typeId;
    if (!Object.prototype.hasOwnProperty.call(BLOCK_REGISTRY, chosenTypeId)) return false;

    // Recompute the plan from the live item type (the stack may have changed during the
    // draw) and revalidate it against the same cached environment.
    const plan = makePlacementPlan(chosenTypeId, facing, context);
    if (!isValidSpec(plan, true)) return false;
    if (plan.replaceWater === true) {
      if (!waterSource) return false;
    } else if (!target.isAir) {
      return false;
    }
    if (plan.above !== undefined) {
      if (!isAirSample(sampleAt(0, 1, 0))) return false;
      if (hasCollision(aboveLocation)) return false;
    }

    let placed = false;
    try {
      placed = this.world.placeBlock(dimensionId, targetLocation, plan);
    } catch (error) {
      this.log.error(`Placer could not place ${plan.typeId}: ${describeError(error)}`, error);
      placed = false;
    }
    if (!placed) return false;

    let consumed = false;
    try {
      consumed = inventory.consumeOne(slot, chosenTypeId);
    } catch (error) {
      this.log.error(`Placer could not consume from slot ${slot}: ${describeError(error)}`, error);
      consumed = false;
    }
    if (!consumed) {
      // The world changed but the source stack did not. Roll back everything this
      // placement wrote (base, water restoration and optional upper half) so failure never
      // creates a free copy. The item remains in its slot with all of its data.
      let rolledBack = false;
      try {
        rolledBack = this.world.removeBlockIfMatches(dimensionId, targetLocation, plan, target);
      } catch (error) {
        this.log.error(`Placer rollback threw: ${describeError(error)}`, error);
      }
      if (!rolledBack) {
        this.log.error(`Placer CRITICAL: failed to roll back ${plan.typeId} at ${targetLocation.x},${targetLocation.y},${targetLocation.z}; inspect the area.`);
      }
      return false;
    }

    try {
      this.world.playSuccess(dimensionId, targetLocation, facing, plan.typeId);
    } catch (error) {
      this.log.warn(`Placer success feedback threw: ${describeError(error)}`);
    }
    return true;
  }
}
