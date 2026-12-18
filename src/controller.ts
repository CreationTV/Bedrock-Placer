/**
 * Runtime-independent state machine for the Placer block.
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
} from "./registry.js";

export interface SlotStack {
  readonly typeId: string;
  readonly amount: number;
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
  readonly inventory?: PlacerInventory;
}

export interface PlacerWorld {
  /** Returns undefined when the chunk is unloaded or the block cannot be resolved. */
  getBlock(dimensionId: string, location: Vec3): WorldBlock | undefined;
  /** True when an entity's collision box overlaps the candidate cell. */
  hasEntityCollision(dimensionId: string, cell: Vec3): boolean;
  /** Places `plan` in an air cell and verifies it; returns false on any failure. */
  placeBlock(dimensionId: string, cell: Vec3, plan: BlockPlan): boolean;
  /** Removes the freshly placed block only if it still matches `plan`. */
  removeBlockIfMatches(dimensionId: string, cell: Vec3, plan: BlockPlan): boolean;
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
  readonly facing?: string | number;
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

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export class PlacerController {
  private readonly pending = new Map<string, PendingAttempt>();
  private readonly delayTicks: number;
  private readonly rng: () => number;
  private readonly log: PlacerLogger;
  private nextToken = 1;
  private stopped = false;

  constructor(
    private readonly clock: GameClock,
    private readonly world: PlacerWorld,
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
      this.log.error(`Placer could not schedule an attempt: ${describeError(error)}`, error);
    }
  }

  /** Breaking or replacing the placer invalidates any waiting attempt for that position. */
  onBreak(event: BlockChange): void {
    if (this.stopped) return;
    this.cancel(this.makeKey(event.dimensionId, event.location));
  }

  onPlace(event: BlockChange): void {
    if (this.stopped) return;
    // A newly placed placer at this position starts clean even if an older block left state.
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
      this.log.warn(`Placer could not clear a scheduled run: ${describeError(error)}`);
    }
  }

  private fire(key: string, token: number): void {
    const pending = this.pending.get(key);
    if (pending === undefined || pending.token !== token) return;
    this.pending.delete(key);
    if (this.stopped) return;

    const { dimensionId, location, facing } = pending;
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
      success = this.attempt(dimensionId, location, facing, block.inventory);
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
  ): boolean {
    if (inventory === undefined || inventory.size !== PLACER_INVENTORY_SIZE) return false;

    const candidateSlots: number[] = [];
    for (let slot = 0; slot < PLACER_INVENTORY_SIZE; slot++) {
      const stack = inventory.getItem(slot);
      if (stack !== undefined && stack.amount > 0 && isSupportedBlockType(stack.typeId)) {
        candidateSlots.push(slot);
      }
    }
    if (candidateSlots.length === 0) return false;

    const targetLocation = blockInFront(location, facing);
    const target = this.world.getBlock(dimensionId, targetLocation);
    if (target === undefined || !target.isAir) return false;
    if (this.world.hasEntityCollision(dimensionId, targetLocation)) return false;

    let roll = this.rng();
    if (!Number.isFinite(roll) || roll < 0) roll = 0;
    if (roll >= 1) roll = 1 - Number.EPSILON;
    const pickedIndex = Math.min(candidateSlots.length - 1, Math.floor(roll * candidateSlots.length));
    const slot = candidateSlots[pickedIndex];
    if (slot === undefined) return false;

    // Re-read the chosen slot: it must still hold the same supported block type.
    const chosen = inventory.getItem(slot);
    if (chosen === undefined || chosen.amount <= 0) return false;
    const chosenTypeId = chosen.typeId;
    if (!Object.prototype.hasOwnProperty.call(BLOCK_REGISTRY, chosenTypeId)) return false;
    const plan = makePlacementPlan(chosenTypeId, facing);
    if (plan === undefined) return false;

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
      // The world changed but the source stack did not. Roll back the placed block so that
      // failure never creates a free copy. The item remains in its slot.
      let rolledBack = false;
      try {
        rolledBack = this.world.removeBlockIfMatches(dimensionId, targetLocation, plan);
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
