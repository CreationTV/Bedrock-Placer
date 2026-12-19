import type {
  GameClock,
  PlacerInventory,
  PlacerLogger,
  PlacerWorld,
  RedstoneUpdate,
  SlotStack,
  WorldBlock,
} from "../src/controller.js";
import { PlacerController, isWaterSourceBlock } from "../src/controller.js";
import { locationKey, type Facing, type Vec3 } from "../src/directions.js";
import {
  PLACER_BLOCK_ID,
  PLACER_INVENTORY_SIZE,
  type BlockPlan,
  type BlockStateValue,
} from "../src/registry.js";

export const OVERWORLD = "minecraft:overworld";
export const NETHER = "minecraft:nether";
export const SOURCE: Vec3 = { x: 0, y: 64, z: 0 };

export const TARGET_FOR_FACING: Readonly<Record<Facing, Vec3>> = {
  down: { x: 0, y: 63, z: 0 },
  up: { x: 0, y: 65, z: 0 },
  north: { x: 0, y: 64, z: -1 },
  south: { x: 0, y: 64, z: 1 },
  west: { x: -1, y: 64, z: 0 },
  east: { x: 1, y: 64, z: 0 },
};

export interface ScheduledTask {
  readonly id: number;
  readonly at: number;
  readonly delay: number;
  readonly callback: () => void;
}

export class FakeClock implements GameClock {
  tick = 0;
  private nextId = 1;
  readonly tasks = new Map<number, ScheduledTask>();
  readonly scheduleLog: ScheduledTask[] = [];
  readonly cleared: number[] = [];
  failNextSchedule = false;
  clearRunThrows = false;
  synchronousNext = false;

  currentTick(): number {
    return this.tick;
  }

  runTimeout(callback: () => void, delayTicks: number): number {
    if (this.failNextSchedule) {
      this.failNextSchedule = false;
      throw new Error("simulated schedule failure");
    }
    const id = this.nextId++;
    const task = { id, at: this.tick + delayTicks, delay: delayTicks, callback };
    this.scheduleLog.push(task);
    if (this.synchronousNext) {
      this.synchronousNext = false;
      callback();
      return id;
    }
    this.tasks.set(id, task);
    return id;
  }

  clearRun(runId: number): void {
    this.cleared.push(runId);
    if (this.clearRunThrows) throw new Error("simulated clearRun failure");
    this.tasks.delete(runId);
  }

  advance(ticks: number): void {
    this.advanceTo(this.tick + ticks);
  }

  advanceTo(targetTick: number): void {
    if (!Number.isInteger(targetTick) || targetTick < this.tick) {
      throw new RangeError(`Cannot move FakeClock from ${this.tick} to ${targetTick}`);
    }
    for (;;) {
      let next: ScheduledTask | undefined;
      for (const task of this.tasks.values()) {
        if (task.at > targetTick) continue;
        if (
          next === undefined ||
          task.at < next.at ||
          (task.at === next.at && task.id < next.id)
        ) {
          next = task;
        }
      }
      if (next === undefined) break;
      this.tasks.delete(next.id);
      this.tick = next.at;
      next.callback();
    }
    this.tick = targetTick;
  }
}

export interface StoredBlock extends WorldBlock {
  readonly states?: Readonly<Record<string, BlockStateValue>>;
}

export interface PlacementRecord {
  readonly dimensionId: string;
  readonly cell: Vec3;
  readonly plan: BlockPlan;
}

export type CollisionRule = boolean | ((dimensionId: string, cell: Vec3) => boolean);

export class FakeWorld implements PlacerWorld {
  readonly blocks = new Map<string, StoredBlock>();
  readonly unloaded = new Set<string>();
  readonly getBlockCalls: Array<{ dimensionId: string; cell: Vec3 }> = [];
  readonly collisionCalls: Array<{ dimensionId: string; cell: Vec3 }> = [];
  readonly placeCalls: PlacementRecord[] = [];
  readonly removeCalls: PlacementRecord[] = [];
  readonly successSounds: Array<{ dimensionId: string; cell: Vec3; facing: Facing; typeId: string }> = [];
  readonly failureSounds: Array<{ dimensionId: string; cell: Vec3; facing: Facing }> = [];
  collision: CollisionRule = false;
  throwOnGetBlock: ((dimensionId: string, cell: Vec3) => boolean) | undefined;
  throwOnPlace = false;
  placeReturnsFalse = false;
  rollbackReturnsFalse = false;
  rollbackThrows = false;
  abovePlaceReturnsFalse = false;
  successSoundThrows = false;
  failureSoundThrows = false;
  rolledBack = 0;

  constructor(private readonly defaultInventory?: PlacerInventory) {}

  static key(dimensionId: string, cell: Vec3): string {
    return locationKey(dimensionId, cell);
  }

  setBlock(dimensionId: string, cell: Vec3, block: StoredBlock): void {
    this.blocks.set(FakeWorld.key(dimensionId, cell), block);
    this.unloaded.delete(FakeWorld.key(dimensionId, cell));
  }

  setAir(dimensionId: string, cell: Vec3): void {
    this.blocks.delete(FakeWorld.key(dimensionId, cell));
    this.unloaded.delete(FakeWorld.key(dimensionId, cell));
  }

  setUnloaded(dimensionId: string, cell: Vec3, unloaded = true): void {
    if (unloaded) this.unloaded.add(FakeWorld.key(dimensionId, cell));
    else this.unloaded.delete(FakeWorld.key(dimensionId, cell));
  }

  inspect(dimensionId: string, cell: Vec3): StoredBlock | undefined {
    return this.blocks.get(FakeWorld.key(dimensionId, cell));
  }

  placePlacer(
    dimensionId = OVERWORLD,
    cell: Vec3 = SOURCE,
    facing: string | number = "north",
    inventory: PlacerInventory | undefined = this.defaultInventory,
    horizontal: string | number = "north",
  ): StoredBlock {
    const block: StoredBlock = {
      typeId: PLACER_BLOCK_ID,
      isAir: false,
      facing,
      horizontal,
      inventory,
    };
    this.setBlock(dimensionId, cell, block);
    return block;
  }

  getBlock(dimensionId: string, location: Vec3): WorldBlock | undefined {
    const cell = { ...location };
    this.getBlockCalls.push({ dimensionId, cell });
    if (this.throwOnGetBlock?.(dimensionId, cell)) {
      throw new Error("simulated getBlock failure");
    }
    const key = FakeWorld.key(dimensionId, cell);
    if (this.unloaded.has(key)) return undefined;
    const block = this.blocks.get(key);
    if (block === undefined) return { typeId: "minecraft:air", isAir: true };
    return { ...block };
  }

  hasEntityCollision(dimensionId: string, cell: Vec3): boolean {
    this.collisionCalls.push({ dimensionId, cell: { ...cell } });
    if (typeof this.collision === "function") return this.collision(dimensionId, cell);
    return this.collision;
  }

  placeBlock(dimensionId: string, cell: Vec3, plan: BlockPlan): boolean {
    this.placeCalls.push({ dimensionId, cell: { ...cell }, plan });
    if (this.throwOnPlace) throw new Error("simulated placeBlock throw");
    if (this.placeReturnsFalse) return false;
    const key = FakeWorld.key(dimensionId, cell);
    const existing = this.blocks.get(key);
    if (plan.replaceWater === true) {
      if (existing === undefined || existing.isAir || !isWaterSourceBlock(existing)) return false;
    } else if (existing !== undefined && !existing.isAir) {
      return false;
    }

    let aboveKey: string | undefined;
    if (plan.above !== undefined) {
      if (plan.above.replaceWater === true || plan.above.above !== undefined) return false;
      const aboveCell: Vec3 = { x: cell.x, y: cell.y + 1, z: cell.z };
      aboveKey = FakeWorld.key(dimensionId, aboveCell);
      const aboveExisting = this.blocks.get(aboveKey);
      if (aboveExisting !== undefined && !aboveExisting.isAir) return false;
    }

    const blockFromSpec = (spec: BlockPlan): StoredBlock => ({
      typeId: spec.typeId,
      isAir: false,
      states: spec.states === undefined ? undefined : { ...spec.states },
      waterlogged:
        spec.waterlogged !== undefined
          ? spec.waterlogged
          : spec.replaceWater === true
            ? true
            : undefined,
    });

    if (plan.above !== undefined && this.abovePlaceReturnsFalse) return false;
    // Both halves are committed together; the fake never leaves a partial upper half.
    this.blocks.set(key, blockFromSpec(plan));
    if (plan.above !== undefined && aboveKey !== undefined) {
      this.blocks.set(aboveKey, blockFromSpec(plan.above));
    }
    return true;
  }

  removeBlockIfMatches(
    dimensionId: string,
    cell: Vec3,
    plan: BlockPlan,
    original?: WorldBlock,
  ): boolean {
    this.removeCalls.push({ dimensionId, cell: { ...cell }, plan });
    if (this.rollbackThrows) throw new Error("simulated rollback throw");
    if (this.rollbackReturnsFalse) return false;
    const key = FakeWorld.key(dimensionId, cell);
    const existing = this.blocks.get(key);
    const specMatches = (block: StoredBlock | undefined, spec: BlockPlan): boolean => {
      if (block === undefined || block.isAir || block.typeId !== spec.typeId) return false;
      if (spec.states !== undefined) {
        for (const [state, value] of Object.entries(spec.states)) {
          if (block.states?.[state] !== value) return false;
        }
      }
      const expectedWaterlogged =
        spec.waterlogged !== undefined
          ? spec.waterlogged
          : spec.replaceWater === true
            ? true
            : undefined;
      if (expectedWaterlogged !== undefined && block.waterlogged !== expectedWaterlogged) {
        return false;
      }
      return true;
    };

    const aboveKey =
      plan.above === undefined
        ? undefined
        : FakeWorld.key(dimensionId, { x: cell.x, y: cell.y + 1, z: cell.z });
    const baseMatches = specMatches(existing, plan);
    const aboveMatches =
      plan.above === undefined ||
      (aboveKey !== undefined && specMatches(this.blocks.get(aboveKey), plan.above));
    if (!baseMatches && !(plan.above !== undefined && aboveMatches)) return false;

    if (plan.above !== undefined && aboveMatches && aboveKey !== undefined) {
      this.blocks.delete(aboveKey);
    }

    if (baseMatches) {
      if (plan.replaceWater === true) {
        const restored: StoredBlock =
          original !== undefined && isWaterSourceBlock(original)
            ? {
                typeId: original.typeId,
                isAir: false,
                states: original.states === undefined ? undefined : { ...original.states },
              }
            : {
                typeId: "minecraft:water",
                isAir: false,
                states: { liquid_depth: 0 },
              };
        this.blocks.set(key, restored);
      } else if (original !== undefined && original.isAir) {
        this.blocks.set(key, { ...original });
      } else {
        this.blocks.delete(key);
      }
    } else {
      return false;
    }
    const complete = baseMatches && aboveMatches;
    if (complete) this.rolledBack++;
    return complete;
  }

  playSuccess(dimensionId: string, cell: Vec3, facing: Facing, typeId: string): void {
    if (this.successSoundThrows) throw new Error("simulated success sound failure");
    this.successSounds.push({ dimensionId, cell: { ...cell }, facing, typeId });
  }

  playFailure(dimensionId: string, cell: Vec3, facing: Facing): void {
    if (this.failureSoundThrows) throw new Error("simulated failure sound failure");
    this.failureSounds.push({ dimensionId, cell: { ...cell }, facing });
  }
}

export type ConsumeMode = "ok" | "return-false" | "throw" | "no-mutation";

export class FakeInventory implements PlacerInventory {
  readonly slots: Array<SlotStack | undefined>;
  readonly getItemLog: number[] = [];
  readonly consumeLog: Array<{ slot: number; expectedTypeId: string }> = [];
  consumeMode: ConsumeMode = "ok";
  throwOnGetSlot: number | undefined;

  constructor(size = PLACER_INVENTORY_SIZE) {
    this.slots = Array.from({ length: size }, () => undefined);
  }

  get size(): number {
    return this.slots.length;
  }

  set(slot: number, typeId: string, amount = 1): this {
    this.slots[slot] = amount === 0 ? undefined : { typeId, amount };
    return this;
  }

  clear(slot: number): this {
    this.slots[slot] = undefined;
    return this;
  }

  getItem(slot: number): SlotStack | undefined {
    this.getItemLog.push(slot);
    if (this.throwOnGetSlot === slot) throw new Error("simulated getItem failure");
    const stack = this.slots[slot];
    return stack === undefined ? undefined : { ...stack };
  }

  consumeOne(slot: number, expectedTypeId: string): boolean {
    this.consumeLog.push({ slot, expectedTypeId });
    if (this.consumeMode === "throw") throw new Error("simulated consume failure");
    if (this.consumeMode === "return-false" || this.consumeMode === "no-mutation") return false;
    const stack = this.slots[slot];
    if (stack === undefined || stack.typeId !== expectedTypeId || stack.amount < 1) return false;
    if (stack.amount === 1) this.slots[slot] = undefined;
    // Spread the original stack so opaque special data survives decrementing.
    else this.slots[slot] = { ...stack, amount: stack.amount - 1 };
    return true;
  }
}

export class RecordingLog implements PlacerLogger {
  readonly infos: string[] = [];
  readonly warns: string[] = [];
  readonly errors: Array<{ message: string; error: unknown }> = [];

  info(message: string): void {
    this.infos.push(message);
  }

  warn(message: string): void {
    this.warns.push(message);
  }

  error(message: string, error?: unknown): void {
    this.errors.push({ message, error });
  }
}

export interface HarnessOptions {
  readonly facing?: string | number;
  readonly rng?: () => number;
  readonly inventory?: FakeInventory;
  readonly dimensionId?: string;
  readonly sourceLocation?: Vec3;
  readonly horizontal?: string | number;
}

export interface Harness {
  readonly clock: FakeClock;
  readonly world: FakeWorld;
  readonly inventory: FakeInventory;
  readonly controller: PlacerController;
  readonly logs: RecordingLog;
  readonly dimensionId: string;
  readonly source: Vec3;
  readonly placerBlock: StoredBlock;
}

export function makeHarness(options: HarnessOptions = {}): Harness {
  const clock = new FakeClock();
  const inventory = options.inventory ?? new FakeInventory();
  const world = new FakeWorld(inventory);
  const logs = new RecordingLog();
  const dimensionId = options.dimensionId ?? OVERWORLD;
  const source = options.sourceLocation ?? SOURCE;
  const facing = options.facing ?? "north";
  const placerBlock = world.placePlacer(
    dimensionId,
    source,
    facing,
    inventory,
    options.horizontal ?? "north",
  );
  const controller = new PlacerController(clock, world, {
    rng: options.rng,
    log: logs,
  });
  return { clock, world, inventory, controller, logs, dimensionId, source, placerBlock };
}

export function updateFor(
  h: Harness,
  overrides: Partial<RedstoneUpdate> = {},
): RedstoneUpdate {
  return {
    dimensionId: h.dimensionId,
    location: h.source,
    previousPowerLevel: 0,
    powerLevel: 1,
    facing: h.placerBlock.facing,
    ...overrides,
  };
}

export function rise(h: Harness, overrides: Partial<RedstoneUpdate> = {}): void {
  h.controller.onRedstoneUpdate(updateFor(h, overrides));
}

export function drop(h: Harness, overrides: Partial<RedstoneUpdate> = {}): void {
  h.controller.onRedstoneUpdate(
    updateFor(h, { previousPowerLevel: 15, powerLevel: 0, ...overrides }),
  );
}

export function changeBlock(
  h: Harness,
  dimensionId: string,
  cell: Vec3,
  block: StoredBlock,
): void {
  h.world.setBlock(dimensionId, cell, block);
}
