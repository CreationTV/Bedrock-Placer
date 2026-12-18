/**
 * Minecraft Bedrock runtime adapter.
 *
 * All native @minecraft/server calls live in this file. The decision logic is kept in
 * controller.ts so it can be tested offline with deterministic fakes.
 */

import {
  BlockInventoryComponent,
  BlockPermutation,
  system,
  world,
  type Block,
  type BlockCustomComponent,
  type Container,
  type Dimension,
  type ItemStack,
} from "@minecraft/server";

import {
  PlacerController,
  type GameClock,
  type PlacerInventory,
  type PlacerLogger,
  type PlacerWorld,
  type WorldBlock,
} from "./controller.js";
import {
  aabbIntersectsUnitCell,
  entityCollisionQuery,
  normalizeFacing,
  openingTowardPlayer,
  type Facing,
  type Vec3,
} from "./directions.js";
import {
  PLACER_BLOCK_ID,
  PLACER_COMPONENT_NAME,
  type BlockPlan,
} from "./registry.js";
import {
  HOPPER_BLOCK_ID,
  HOPPER_FACING_STATE_IDS,
  HOPPER_TOGGLE_STATE_IDS,
  HopperTransferService,
  type HopperTickEnvironment,
  type ObservedHopper,
  type TransferAdapter,
  type TransferEndpoint,
} from "./hopper.js";
import { placementSoundFor } from "./placementSounds.js";

const FACING_STATE = "minecraft:facing_direction";

const logger: PlacerLogger = {
  info(message: string): void {
    try {
      console.info(`[Placer] ${message}`);
    } catch {
      // Logging must never break gameplay.
    }
  },
  warn(message: string): void {
    try {
      console.warn(`[Placer] ${message}`);
    } catch {
      // Logging must never break gameplay.
    }
  },
  error(message: string, error?: unknown): void {
    try {
      console.error(`[Placer] ${message}`, error ?? "");
    } catch {
      // Logging must never break gameplay.
    }
  },
};

function resolveDimension(dimensionId: string): Dimension | undefined {
  try {
    return world.getDimension(dimensionId);
  } catch {
    return undefined;
  }
}

function getLoadedBlock(dimensionId: string, location: Vec3): Block | undefined {
  const dimension = resolveDimension(dimensionId);
  if (dimension === undefined) return undefined;
  try {
    if (!dimension.isChunkLoaded(location)) return undefined;
    const block = dimension.getBlock(location);
    if (block === undefined || !block.isValid) return undefined;
    return block;
  } catch {
    return undefined;
  }
}

function rawFacingState(block: Block): string | number | undefined {
  try {
    const value = block.permutation.getState(FACING_STATE);
    if (typeof value === "string" || typeof value === "number") return value;
  } catch {
    // A non-placer or malformed block has no usable facing.
  }
  return undefined;
}

function wrapContainer(container: Container): PlacerInventory {
  return {
    get size(): number {
      try {
        return container.isValid ? container.size : 0;
      } catch {
        return 0;
      }
    },

    getItem(slot: number): { readonly typeId: string; readonly amount: number } | undefined {
      try {
        if (!container.isValid) return undefined;
        const stack = container.getItem(slot);
        if (stack === undefined) return undefined;
        return { typeId: stack.typeId, amount: stack.amount };
      } catch {
        return undefined;
      }
    },

    consumeOne(slot: number, expectedTypeId: string): boolean {
      try {
        if (!container.isValid) return false;
        const liveSlot = container.getSlot(slot);
        if (!liveSlot.isValid || liveSlot.typeId !== expectedTypeId) return false;

        const before = liveSlot.amount;
        if (!Number.isInteger(before) || before < 1) return false;

        if (before === 1) {
          // Never assign amount = 0 (the native setter only accepts 1..255).
          liveSlot.setItem(undefined);
          return container.getItem(slot) === undefined;
        }

        liveSlot.amount = before - 1;
        const after = container.getItem(slot);
        return (
          after !== undefined &&
          after.typeId === expectedTypeId &&
          after.amount === before - 1
        );
      } catch {
        return false;
      }
    },
  };
}

/**
 * Native adapter for hopper transactions. Reads return cloned snapshots;
 * writes replace a live ContainerSlot with a cloned stack (or clear it).
 * Every failure throws to the transaction, which restores original snapshots.
 */
class RuntimeTransferEndpoint implements TransferEndpoint<ItemStack> {
  readonly identity: object;

  constructor(private readonly container: Container) {
    this.identity = container;
  }

  isValid(): boolean {
    return this.container.isValid;
  }

  getSize(): number {
    return this.container.size;
  }

  read(slot: number): ItemStack | undefined {
    if (!this.container.isValid) throw new Error("container is no longer valid");
    const stack = this.container.getItem(slot);
    return stack === undefined ? undefined : stack.clone();
  }

  write(slot: number, stack: ItemStack | undefined): void {
    if (!this.container.isValid) throw new Error("container is no longer valid");
    const liveSlot = this.container.getSlot(slot);
    if (!liveSlot.isValid) throw new Error(`slot ${slot} is no longer valid`);
    liveSlot.setItem(stack === undefined ? undefined : stack.clone());
  }
}

const runtimeStackAdapter: TransferAdapter<ItemStack> = {
  cloneStack(stack: ItemStack): ItemStack {
    return stack.clone();
  },
  setAmount(stack: ItemStack, amount: number): void {
    stack.amount = amount;
  },
  maxAmount(stack: ItemStack): number {
    return stack.maxAmount;
  },
  canStack(first: ItemStack, second: ItemStack): boolean {
    return first.isStackableWith(second);
  },
};

function rawHopperState(block: Block, stateIds: readonly string[]): unknown {
  for (const stateId of stateIds) {
    try {
      const permutation = block.permutation as unknown as {
        getState(name: string): unknown;
      };
      const value = permutation.getState(stateId);
      if (value !== undefined) return value;
    } catch {
      // Try the next spelling; an unreadable state stays undefined and is skipped.
    }
  }
  return undefined;
}

function containerOf(
  block: Block,
  expectedTypeId: string,
): Container | undefined {
  try {
    if (block.typeId !== expectedTypeId) return undefined;
    const component = block.getComponent("minecraft:inventory") as
      | BlockInventoryComponent
      | undefined;
    const container = component?.container;
    return container !== undefined && container.isValid ? container : undefined;
  } catch {
    return undefined;
  }
}

function runtimeHopperEnvironment(
  dimension: Dimension,
): HopperTickEnvironment<ItemStack> {
  return {
    getPlacerInventory(location: Vec3): TransferEndpoint<ItemStack> | undefined {
      const block = getLoadedBlock(dimension.id, location);
      if (block === undefined) return undefined;
      const container = containerOf(block, PLACER_BLOCK_ID);
      return container === undefined ? undefined : new RuntimeTransferEndpoint(container);
    },

    getHopper(location: Vec3): ObservedHopper<ItemStack> | undefined {
      const block = getLoadedBlock(dimension.id, location);
      if (block === undefined || block.typeId !== HOPPER_BLOCK_ID) return undefined;
      const container = containerOf(block, HOPPER_BLOCK_ID);
      return {
        facingDirection: rawHopperState(block, HOPPER_FACING_STATE_IDS),
        toggleBit: rawHopperState(block, HOPPER_TOGGLE_STATE_IDS),
        inventory:
          container === undefined ? undefined : new RuntimeTransferEndpoint(container),
      };
    },
  };
}

const hopperTransfers = new HopperTransferService<ItemStack>(
  runtimeStackAdapter,
  (message) => logger.error(message),
);

function planStatesMatch(block: Block, plan: BlockPlan): boolean {
  if (plan.states === undefined) return true;
  try {
    const permutation = block.permutation as unknown as {
      getState(name: string): string | number | boolean | undefined;
    };
    for (const [state, expected] of Object.entries(plan.states)) {
      const actual = permutation.getState(state);
      if (String(actual) !== String(expected)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

const runtimeWorld: PlacerWorld = {
  getBlock(dimensionId: string, location: Vec3): WorldBlock | undefined {
    const block = getLoadedBlock(dimensionId, location);
    if (block === undefined) return undefined;

    let inventory: PlacerInventory | undefined;
    if (block.typeId === PLACER_BLOCK_ID) {
      const component = block.getComponent("minecraft:inventory") as
        | BlockInventoryComponent
        | undefined;
      if (component?.container !== undefined) {
        inventory = wrapContainer(component.container);
      }
    }

    return {
      typeId: block.typeId,
      isAir: block.isAir,
      facing: rawFacingState(block),
      inventory,
    };
  },

  hasEntityCollision(dimensionId: string, cell: Vec3): boolean {
    const dimension = resolveDimension(dimensionId);
    if (dimension === undefined) return true;
    try {
      if (!dimension.isChunkLoaded(cell)) return true;
      // Bounded query around the target cell. Items and XP orbs are filtered out
      // at the engine level; every remaining entity is checked by exact AABB
      // overlap below, so large mobs outside the cell are still considered.
      const entities = dimension.getEntities(entityCollisionQuery(cell));
      for (const entity of entities) {
        try {
          const bounds = entity.getAABB();
          if (aabbIntersectsUnitCell(bounds, cell)) return true;
        } catch {
          // An entity that cannot be inspected is treated as occupying the space.
          return true;
        }
      }
      return false;
    } catch {
      return true;
    }
  },

  placeBlock(dimensionId: string, cell: Vec3, plan: BlockPlan): boolean {
    try {
      const target = getLoadedBlock(dimensionId, cell);
      if (target === undefined || !target.isAir) return false;

      // Resolve before mutating. Throws on an unknown block or unsupported state.
      const permutation = BlockPermutation.resolve(plan.typeId, plan.states);
      if (permutation.type.id !== plan.typeId) return false;

      target.setPermutation(permutation);

      const after = getLoadedBlock(dimensionId, cell);
      if (after !== undefined && after.typeId === plan.typeId && planStatesMatch(after, plan)) {
        return true;
      }

      // setPermutation already ran. Never report a plain failure without first trying to
      // undo our own write, otherwise the controller would leave the placed block in the
      // world while keeping the item in the container (duplication).
      try {
        const current = getLoadedBlock(dimensionId, cell);
        if (current !== undefined && current.typeId === plan.typeId) {
          current.setPermutation(BlockPermutation.resolve("minecraft:air"));
        }
      } catch (error) {
        logger.error("Placer placement verification failed and rollback threw", error);
      }
      return false;
    } catch {
      return false;
    }
  },

  removeBlockIfMatches(dimensionId: string, cell: Vec3, plan: BlockPlan): boolean {
    try {
      const target = getLoadedBlock(dimensionId, cell);
      if (
        target === undefined ||
        target.isAir ||
        target.typeId !== plan.typeId ||
        !planStatesMatch(target, plan)
      ) {
        return false;
      }
      target.setPermutation(BlockPermutation.resolve("minecraft:air"));
      const after = getLoadedBlock(dimensionId, cell);
      return after !== undefined && after.isAir;
    } catch {
      return false;
    }
  },

  playSuccess(dimensionId: string, cell: Vec3, _facing: Facing, typeId: string): void {
    try {
      const voice = placementSoundFor(typeId);
      if (!voice) return;
      resolveDimension(dimensionId)?.playSound(
        voice.event,
        { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 },
        { volume: voice.volume, pitch: voice.pitch },
      );
    } catch {
      // Sound feedback is best-effort and never changes a placement outcome.
    }
  },

  playFailure(dimensionId: string, cell: Vec3, _facing: Facing): void {
    try {
      resolveDimension(dimensionId)?.playSound(
        "note.bass",
        { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 },
        { volume: 0.8, pitch: 0.8 },
      );
    } catch {
      // Sound feedback is best-effort and never changes a placement outcome.
    }
  },
};

const gameClock: GameClock = {
  currentTick(): number {
    return system.currentTick;
  },
  runTimeout(callback: () => void, delayTicks: number): number {
    return system.runTimeout(callback, delayTicks);
  },
  clearRun(runId: number): void {
    system.clearRun(runId);
  },
};

let controller: PlacerController | undefined;

function getController(): PlacerController {
  if (controller === undefined) {
    controller = new PlacerController(gameClock, runtimeWorld, { log: logger });
  }
  return controller;
}

function eventFacing(value: string | number | boolean | undefined): string | number | undefined {
  if (typeof value === "string" || typeof value === "number") return value;
  return undefined;
}

const placerComponent: BlockCustomComponent = {
  onTick: (event) => {
    try {
      if (event.block.typeId !== PLACER_BLOCK_ID) return;
      hopperTransfers.tick(
        event.dimension.id,
        event.block.location,
        runtimeHopperEnvironment(event.dimension),
      );
    } catch (error) {
      logger.error("onTick hopper bridge adapter failed", error);
    }
  },

  beforeOnPlayerPlace: (event) => {
    try {
      const raw = event.permutationToPlace.getState(FACING_STATE);
      const opening = openingTowardPlayer(raw);
      // The trait handles the four horizontal directions. It has no pitch
      // offset, so reverse up/down here before the block is actually placed.
      // This keeps the stored facing, visible opening, collision shape and
      // redstone output direction identical.
      if (opening !== undefined && opening !== raw) {
        event.permutationToPlace = event.permutationToPlace.withState(FACING_STATE, opening);
      }
    } catch (error) {
      logger.error("beforeOnPlayerPlace adapter failed", error);
    }
  },

  onRedstoneUpdate: (event) => {
    try {
      if (
        event.block.typeId !== PLACER_BLOCK_ID ||
        normalizeFacing(eventFacing(event.block.permutation.getState(FACING_STATE))) === undefined
      ) {
        return;
      }
      getController().onRedstoneUpdate({
        dimensionId: event.dimension.id,
        location: event.block.location,
        previousPowerLevel: event.previousPowerLevel,
        powerLevel: event.powerLevel,
        facing: eventFacing(event.block.permutation.getState(FACING_STATE)),
      });
    } catch (error) {
      logger.error("onRedstoneUpdate adapter failed", error);
    }
  },

  onBreak: (event) => {
    try {
      getController().onBreak({
        dimensionId: event.dimension.id,
        location: event.block.location,
      });
    } catch (error) {
      logger.error("onBreak adapter failed", error);
    }
  },

  onPlace: (event) => {
    try {
      getController().onPlace({
        dimensionId: event.dimension.id,
        location: event.block.location,
      });
    } catch (error) {
      logger.error("onPlace adapter failed", error);
    }
  },
};

try {
  system.beforeEvents.startup.subscribe((startup) => {
    startup.blockComponentRegistry.registerCustomComponent(PLACER_COMPONENT_NAME, placerComponent);
    logger.info("custom component registered");
  });
} catch (error) {
  logger.error("Failed to subscribe to startup; the Placer component was not registered", error);
}
