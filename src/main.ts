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
  type Entity,
  GameMode,
  ItemStack,
} from "@minecraft/server";

import {
  PlacerController,
  horizontalFromYaw,
  isWaterSourceBlock,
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
  PLACER_INVENTORY_SIZE,
  type BlockPlan,
  type BlockStateValue,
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
import { breakingSoundFor, placementSoundFor } from "./placementSounds.js";
import {
  DESTROYER_BLOCK_ID,
  DestroyerController,
  canPreviewHandLoot,
  canUseToolFor,
  decideToolWear,
  type DestroyerBlock,
  type DestroyerBreakResult,
  type DestroyerInventory,
  type DestroyerToolStack,
  type DestroyerWorld,
} from "./destroyer.js";
import { registerEnhancedCrafter } from "./crafterRuntime.js";

const FACING_STATE = "minecraft:facing_direction";
const HORIZONTAL_STATE = "mineblyat:horizontal";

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

function rawHorizontalState(block: Block): string | number | undefined {
  try {
    const permutation = block.permutation as unknown as {
      getState(name: string): unknown;
    };
    const value = permutation.getState(HORIZONTAL_STATE);
    if (typeof value === "string" || typeof value === "number") return value;
  } catch {
    // Older placer permutations may not carry the custom horizontal state.
  }
  return undefined;
}

function isBlockStateValue(value: unknown): value is BlockStateValue {
  return (
    typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value)) ||
    typeof value === "boolean"
  );
}

function readBlockStates(block: Block): Readonly<Record<string, BlockStateValue>> | undefined {
  try {
    const raw = block.permutation.getAllStates() as Record<string, unknown>;
    const out: Record<string, BlockStateValue> = {};
    let any = false;
    for (const [name, value] of Object.entries(raw)) {
      if (isBlockStateValue(value)) {
        out[name] = value;
        any = true;
      }
    }
    return any ? Object.freeze(out) : undefined;
  } catch {
    return undefined;
  }
}

function readWaterlogged(block: Block): boolean | undefined {
  try {
    const value = (block as unknown as { isWaterlogged?: unknown }).isWaterlogged;
    return typeof value === "boolean" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Environment brightness and sky brightness for a loaded block. */
function readLightLevels(block: Block): { readonly light?: number; readonly sky?: number } {
  const out: { light?: number; sky?: number } = {};
  try {
    const light = block.getLightLevel();
    if (typeof light === "number" && Number.isFinite(light)) out.light = light;
  } catch {
    // Light is optional context; an unavailable reading stays undefined.
  }
  try {
    const sky = block.getSkyLightLevel();
    if (typeof sky === "number" && Number.isFinite(sky)) out.sky = sky;
  } catch {
    // Sky light is optional context; an unavailable reading stays undefined.
  }
  return out;
}

function worldBlockOf(block: Block): WorldBlock {
  let inventory: PlacerInventory | undefined;
  if (block.typeId === PLACER_BLOCK_ID) {
    try {
      const component = block.getComponent("minecraft:inventory") as
        | BlockInventoryComponent
        | undefined;
      if (component?.container !== undefined) inventory = wrapContainer(component.container);
    } catch {
      inventory = undefined;
    }
  }
  const states = readBlockStates(block);
  const waterlogged = readWaterlogged(block);
  const { light, sky } = readLightLevels(block);
  const out: {
    typeId: string;
    isAir: boolean;
    facing?: string | number;
    states?: Readonly<Record<string, BlockStateValue>>;
    waterlogged?: boolean;
    horizontal?: string | number;
    light?: number;
    sky?: number;
    inventory?: PlacerInventory;
  } = { typeId: block.typeId, isAir: block.isAir };
  const facing = rawFacingState(block);
  if (facing !== undefined) out.facing = facing;
  const horizontal = rawHorizontalState(block);
  if (horizontal !== undefined) out.horizontal = horizontal;
  if (states !== undefined) out.states = states;
  if (waterlogged !== undefined) out.waterlogged = waterlogged;
  if (light !== undefined) out.light = light;
  if (sky !== undefined) out.sky = sky;
  if (inventory !== undefined) out.inventory = inventory;
  return out;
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
  machineTypeId: string = PLACER_BLOCK_ID,
): HopperTickEnvironment<ItemStack> {
  return {
    getPlacerInventory(location: Vec3): TransferEndpoint<ItemStack> | undefined {
      const block = getLoadedBlock(dimension.id, location);
      if (block === undefined) return undefined;
      const container = containerOf(block, machineTypeId);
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

// The controller checks the slot and calls these two operations synchronously.
// Keep the exact native stacks: a second loot roll would change Fortune drops.
interface NativeDestroyerLootPlan {
  readonly targetTypeId: string;
  readonly stacks: readonly ItemStack[];
}

function nativeToolSummary(stack: ItemStack): DestroyerToolStack {
  const component = stack.getComponent("minecraft:durability");
  const enchantments = stack.getComponent("minecraft:enchantable")?.getEnchantments() ?? [];
  return {
    typeId: stack.typeId,
    amount: stack.amount,
    tags: stack.getTags(),
    enchantments: enchantments.map(({ type, level }) => ({ id: type.id, level })),
    durability: component && {
      damage: component.damage,
      maxDurability: component.maxDurability,
      unbreakable: component.unbreakable,
      damageChance: (level) => component.getDamageChance(level),
    },
  };
}

function nativeDestroyerBlock(block: Block): DestroyerBlock {
  return {
    typeId: block.typeId,
    isAir: block.isAir,
    isLiquid: block.isLiquid,
    tags: block.getTags(),
    facing: rawFacingState(block),
  };
}

function destroyerContainer(dimensionId: string, location: Vec3): Container | undefined {
  const block = getLoadedBlock(dimensionId, location);
  return block && containerOf(block, DESTROYER_BLOCK_ID);
}

function playDestroyerBreakSound(dimension: Dimension, center: Vec3, typeId: string): void {
  try {
    const voice = breakingSoundFor(typeId);
    if (voice) dimension.playSound(voice.event, center, { volume: voice.volume, pitch: voice.pitch });
  } catch {
    // Feedback must never undo a successful harvest.
  }
}

// Hand and tool harvests share the same loot, water, sound and rollback rules.
// Only a tool harvest can modify a slot.
function commitDestroyerBreak(
  target: Block,
  cell: Vec3,
  container: Container,
  plan: NativeDestroyerLootPlan,
  rng: () => number,
  use?: { slot: number; tool: ItemStack; summary: DestroyerToolStack },
): DestroyerBreakResult {
  const wear = use && decideToolWear(use.summary, rng);
  const dimension = target.dimension;
  const replacement = readWaterlogged(target) ? "minecraft:water" : "minecraft:air";
  const center = { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 };
  const spawned: Entity[] = [];
  let slotTouched = false;
  try {
    // Stage all reversible operations in this tick before removing the block.
    // Restoring a permutation could never restore a chest's inventory or a sign's text.
    for (const stack of plan.stacks) {
      const entity = dimension.spawnItem(stack, center);
      spawned.push(entity);
      if (!entity.isValid) throw new Error("could not spawn loot");
    }
    if (use && wear && wear.kind !== "none") {
      const { slot, tool } = use;
      let updated: ItemStack | undefined;
      if (wear.kind === "damage") {
        updated = tool.clone();
        const durability = updated.getComponent("minecraft:durability");
        if (!durability) throw new Error("durability missing");
        durability.damage = wear.damage;
      }
      slotTouched = true;
      container.setItem(slot, updated);
      const written = container.getItem(slot);
      if (wear.kind === "break" ? written !== undefined :
          written?.typeId !== tool.typeId || written.getComponent("minecraft:durability")?.damage !== wear.damage) {
        throw new Error("tool update failed");
      }
    }
    // Bedrock ejects normal inventory contents here. Do not spawn a second copy.
    target.setType(replacement);
    if (target.typeId === plan.targetTypeId) throw new Error("target was not removed");
    playDestroyerBreakSound(dimension, center, plan.targetTypeId);
    return { ok: true };
  } catch (error) {
    let rolledBack = true;
    if (slotTouched && use) {
      try { container.setItem(use.slot, use.tool); } catch { rolledBack = false; }
    }
    for (const entity of spawned) {
      try { entity.remove(); } catch { rolledBack = false; }
    }
    return { ok: false, reason: String(error), rolledBack };
  }
}

const destroyerWorld: DestroyerWorld<NativeDestroyerLootPlan> = {
  getBlock(dimensionId, location) {
    const block = getLoadedBlock(dimensionId, location);
    return block && nativeDestroyerBlock(block);
  },

  getInventory(dimensionId, location): DestroyerInventory | undefined {
    const container = destroyerContainer(dimensionId, location);
    if (!container) return undefined;
    return {
      size: container.size,
      getTool(slot) {
        const stack = container.getItem(slot);
        if (!stack || stack.amount !== 1 || !stack.hasComponent("minecraft:durability")) return undefined;
        return nativeToolSummary(stack);
      },
    };
  },

  previewLoot(dimensionId, source, cell, slot, expectedToolTypeId) {
    const target = getLoadedBlock(dimensionId, cell);
    const tool = destroyerContainer(dimensionId, source)?.getItem(slot);
    if (!target || target.isAir || !tool || tool.typeId !== expectedToolTypeId) return undefined;
    // Undefined means insufficient tool. An empty list is a valid harvest (e.g. leaves).
    const stacks = world.getLootTableManager().generateLootFromBlock(target, tool);
    if (stacks === undefined) return undefined;
    return { targetTypeId: target.typeId, stacks: world.gameRules.doTileDrops ? stacks : [] };
  },

  previewHandLoot(dimensionId, source, cell) {
    const container = destroyerContainer(dimensionId, source);
    if (!container || container.size !== PLACER_INVENTORY_SIZE) return undefined;
    const target = getLoadedBlock(dimensionId, cell);
    if (!target || !canPreviewHandLoot(nativeDestroyerBlock(target))) return undefined;
    // No tool argument: vanilla alone decides whether bare hands harvest this block.
    const stacks = world.getLootTableManager().generateLootFromBlock(target);
    if (stacks === undefined) return undefined;
    return { targetTypeId: target.typeId, stacks: world.gameRules.doTileDrops ? stacks : [] };
  },

  executeBreak(dimensionId, source, cell, slot, expectedToolTypeId, plan, rng): DestroyerBreakResult {
    const target = getLoadedBlock(dimensionId, cell);
    const container = destroyerContainer(dimensionId, source);
    const tool = container?.getItem(slot);
    if (!target || target.typeId !== plan.targetTypeId || !container || container.size !== PLACER_INVENTORY_SIZE ||
        !tool || tool.typeId !== expectedToolTypeId || tool.amount !== 1) {
      return { ok: false, reason: "target, machine or tool changed" };
    }
    const summary = nativeToolSummary(tool);
    if (!summary.durability || !canUseToolFor(summary, nativeDestroyerBlock(target))) {
      return { ok: false, reason: "tool no longer valid" };
    }

    return commitDestroyerBreak(target, cell, container, plan, rng, { slot, tool, summary });
  },

  executeHandBreak(dimensionId, source, cell, plan, rng): DestroyerBreakResult {
    const target = getLoadedBlock(dimensionId, cell);
    const container = destroyerContainer(dimensionId, source);
    if (!target || target.typeId !== plan.targetTypeId || !container ||
        container.size !== PLACER_INVENTORY_SIZE) {
      return { ok: false, reason: "target or machine changed" };
    }
    if (!canPreviewHandLoot(nativeDestroyerBlock(target))) {
      return { ok: false, reason: "target is no longer hand-breakable" };
    }

    return commitDestroyerBreak(target, cell, container, plan, rng);
  },
};

type BlockSpec = Pick<BlockPlan, "typeId" | "states" | "waterlogged" | "replaceWater">;

function expectedWaterlogged(spec: BlockSpec): boolean | undefined {
  if (spec.waterlogged !== undefined) return spec.waterlogged;
  return spec.replaceWater === true ? true : undefined;
}

function permutationMatchesStates(
  permutation: BlockPermutation,
  states: BlockSpec["states"],
): boolean {
  if (states === undefined) return true;
  try {
    const raw = permutation.getAllStates() as Record<string, unknown>;
    for (const [state, expected] of Object.entries(states)) {
      if (!Object.prototype.hasOwnProperty.call(raw, state)) return false;
      if (String(raw[state]) !== String(expected)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function resolvePlanPermutation(spec: BlockSpec): BlockPermutation | undefined {
  try {
    const permutation = BlockPermutation.resolve(spec.typeId as never, spec.states as never);
    if (permutation.type.id !== spec.typeId) return undefined;
    // Resolve fills omitted states with defaults. Check every explicitly requested state
    // before mutating anything, so an unsupported value can never be half-applied.
    if (!permutationMatchesStates(permutation, spec.states)) return undefined;
    return permutation;
  } catch {
    return undefined;
  }
}

function blockStatesMatch(block: Block, states: BlockSpec["states"]): boolean {
  if (states === undefined) return true;
  try {
    const raw = block.permutation.getAllStates() as Record<string, unknown>;
    for (const [state, expected] of Object.entries(states)) {
      if (!Object.prototype.hasOwnProperty.call(raw, state)) return false;
      if (String(raw[state]) !== String(expected)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Vanilla can absorb water or turn on a lamp during setPermutation itself.
// These are successful placements, including for post-write verification.
function placedTypeMatches(actual: string, requested: string): boolean {
  return actual === requested ||
    (requested === "minecraft:sponge" && actual === "minecraft:wet_sponge") ||
    (requested === "minecraft:redstone_lamp" && actual === "minecraft:lit_redstone_lamp");
}

function blockMatchesSpec(block: Block, spec: BlockSpec): boolean {
  if (!placedTypeMatches(block.typeId, spec.typeId) || !blockStatesMatch(block, spec.states)) return false;
  const waterlogged = expectedWaterlogged(spec);
  if (waterlogged !== undefined && readWaterlogged(block) !== waterlogged) return false;
  return true;
}

function blockTypeAndStatesMatch(block: Block, spec: BlockSpec): boolean {
  return (
    placedTypeMatches(block.typeId, spec.typeId) &&
    blockStatesMatch(block, spec.states)
  );
}

function resolveWaterRestorePermutation(original?: WorldBlock): BlockPermutation {
  if (original !== undefined && isWaterSourceBlock(original)) {
    try {
      const permutation = BlockPermutation.resolve(
        original.typeId as never,
        original.states as never,
      );
      if (permutation.type.id === original.typeId) return permutation;
    } catch {
      // Fall through to the canonical source-water permutation.
    }
  }
  return BlockPermutation.resolve("minecraft:water", { liquid_depth: 0 } as never);
}

/**
 * Restores the pre-placement cell: air for an ordinary placement, the original source
 * water (type and state snapshot) for a water replacement. Returns true only after a
 * verified readback.
 */
function restoreOriginalCell(
  dimension: Dimension,
  cell: Vec3,
  original: WorldBlock | undefined,
  replaceWater: boolean,
): boolean {
  try {
    const current = getLoadedBlock(dimension.id, cell);
    if (current === undefined) return false;
    if (!replaceWater) {
      current.setPermutation(BlockPermutation.resolve("minecraft:air"));
      const after = getLoadedBlock(dimension.id, cell);
      return after !== undefined && after.isAir;
    }
    const permutation = resolveWaterRestorePermutation(original);
    current.setPermutation(permutation);
    const after = getLoadedBlock(dimension.id, cell);
    if (after === undefined) return false;
    const expectedType = permutation.type.id;
    return after.typeId === expectedType && !after.isAir;
  } catch {
    return false;
  }
}

const runtimeWorld: PlacerWorld = {
  getBlock(dimensionId: string, location: Vec3): WorldBlock | undefined {
    const block = getLoadedBlock(dimensionId, location);
    if (block === undefined) return undefined;
    return worldBlockOf(block);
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
      const dimension = resolveDimension(dimensionId);
      if (dimension === undefined) return false;
      const target = getLoadedBlock(dimensionId, cell);
      if (target === undefined) return false;
      const original = worldBlockOf(target);
      const waterSource = isWaterSourceBlock(original);
      if (plan.replaceWater === true) {
        if (!waterSource) return false;
      } else if (!target.isAir) {
        return false;
      }

      const aboveCell: Vec3 | undefined =
        plan.above === undefined ? undefined : { x: cell.x, y: cell.y + 1, z: cell.z };
      if (plan.above !== undefined && aboveCell !== undefined) {
        if (plan.above.replaceWater === true || plan.above.above !== undefined) return false;
        const upper = getLoadedBlock(dimensionId, aboveCell);
        if (upper === undefined || !upper.isAir) return false;
      }

      // Resolve every permutation before the first mutation. An unknown block, unknown
      // state or mismatched resolved ID fails without writing anything.
      const basePermutation = resolvePlanPermutation(plan);
      if (basePermutation === undefined) return false;
      const abovePermutation =
        plan.above === undefined ? undefined : resolvePlanPermutation(plan.above);
      if (plan.above !== undefined && abovePermutation === undefined) return false;
      const baseWaterlogged = expectedWaterlogged(plan);
      const aboveWaterlogged =
        plan.above === undefined ? undefined : expectedWaterlogged(plan.above);

      let baseMutated = false;
      let aboveMutated = false;
      const rollback = (): void => {
        if (aboveMutated && aboveCell !== undefined && plan.above !== undefined) {
          try {
            const upper = getLoadedBlock(dimensionId, aboveCell);
            if (upper !== undefined && blockTypeAndStatesMatch(upper, plan.above)) {
              upper.setPermutation(BlockPermutation.resolve("minecraft:air"));
              const afterUpper = getLoadedBlock(dimensionId, aboveCell);
              if (afterUpper === undefined || !afterUpper.isAir) {
                logger.error(`Placer could not remove the upper half of ${plan.typeId} during rollback`);
              }
            } else {
              logger.error(`Placer upper half of ${plan.typeId} changed before rollback; left untouched`);
            }
          } catch (error) {
            logger.error(`Placer upper-half rollback threw for ${plan.typeId}`, error);
          }
        }
        if (baseMutated) {
          const restored = restoreOriginalCell(
            dimension,
            cell,
            original,
            plan.replaceWater === true,
          );
          if (!restored) {
            logger.error(`Placer could not restore the base cell after failed placement of ${plan.typeId} at ${cell.x},${cell.y},${cell.z}`);
          }
        }
      };

      try {
        target.setPermutation(basePermutation);
        baseMutated = true;
        if (baseWaterlogged !== undefined) target.setWaterlogged(baseWaterlogged);
        const afterBase = getLoadedBlock(dimensionId, cell);
        const baseSpec: BlockSpec = {
          typeId: plan.typeId,
          states: plan.states,
          waterlogged: baseWaterlogged,
        };
        if (afterBase === undefined || !blockMatchesSpec(afterBase, baseSpec)) {
          rollback();
          return false;
        }

        if (plan.above !== undefined && aboveCell !== undefined && abovePermutation !== undefined) {
          const upper = getLoadedBlock(dimensionId, aboveCell);
          // Bedrock 26.51 creates the matching upper half for most tall plants.
          // The upper cell was verified empty before the base write.
          if (upper === undefined || (!upper.isAir && !blockMatchesSpec(upper, plan.above))) {
            rollback();
            return false;
          }
          aboveMutated = true;
          if (upper.isAir) upper.setPermutation(abovePermutation);
          if (aboveWaterlogged !== undefined) upper.setWaterlogged(aboveWaterlogged);
          const afterUpper = getLoadedBlock(dimensionId, aboveCell);
          const aboveSpec: BlockSpec = {
            typeId: plan.above.typeId,
            states: plan.above.states,
            waterlogged: aboveWaterlogged,
          };
          if (afterUpper === undefined || !blockMatchesSpec(afterUpper, aboveSpec)) {
            rollback();
            return false;
          }
        }
        return true;
      } catch {
        // A write or verification threw after at least one mutation. Undo our own writes
        // before reporting failure so the controller never keeps an item for a half block.
        rollback();
        return false;
      }
    } catch {
      return false;
    }
  },

  removeBlockIfMatches(
    dimensionId: string,
    cell: Vec3,
    plan: BlockPlan,
    original?: WorldBlock,
  ): boolean {
    try {
      const dimension = resolveDimension(dimensionId);
      if (dimension === undefined) return false;
      const target = getLoadedBlock(dimensionId, cell);
      if (target === undefined) return false;
      const baseMatches = blockMatchesSpec(target, plan);
      const aboveCell: Vec3 | undefined =
        plan.above === undefined ? undefined : { x: cell.x, y: cell.y + 1, z: cell.z };
      let upper: Block | undefined;
      let aboveMatches = true;
      if (plan.above !== undefined && aboveCell !== undefined) {
        if (plan.above.replaceWater === true || plan.above.above !== undefined) return false;
        upper = getLoadedBlock(dimensionId, aboveCell);
        aboveMatches = upper !== undefined && blockMatchesSpec(upper, plan.above);
      }
      if (!baseMatches && !(plan.above !== undefined && aboveMatches)) return false;

      let removedAbove = true;
      if (plan.above !== undefined && aboveMatches && upper !== undefined) {
        upper.setPermutation(BlockPermutation.resolve("minecraft:air"));
        const afterUpper = getLoadedBlock(dimensionId, aboveCell as Vec3);
        removedAbove = afterUpper !== undefined && afterUpper.isAir;
        if (!removedAbove) {
          logger.error(`Placer could not remove upper half of ${plan.typeId} during rollback`);
        }
      }

      let restoredBase = false;
      if (baseMatches) {
        restoredBase = restoreOriginalCell(dimension, cell, original, plan.replaceWater === true);
        if (!restoredBase) {
          logger.error(`Placer could not restore base cell of ${plan.typeId} during rollback`);
        }
      }
      return baseMatches && restoredBase && removedAbove && aboveMatches;
    } catch (error) {
      logger.error(`Placer rollback threw for ${plan.typeId}`, error);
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
let destroyerController: DestroyerController<NativeDestroyerLootPlan> | undefined;

function getController(): PlacerController {
  if (controller === undefined) {
    controller = new PlacerController(gameClock, runtimeWorld, { log: logger });
  }
  return controller;
}

function getDestroyerController(): DestroyerController<NativeDestroyerLootPlan> {
  if (destroyerController === undefined) {
    destroyerController = new DestroyerController(gameClock, destroyerWorld, { log: logger });
  }
  return destroyerController;
}

function isMachineBlockId(typeId: string): boolean {
  return typeId === PLACER_BLOCK_ID || typeId === DESTROYER_BLOCK_ID;
}

function eventFacing(value: string | number | boolean | undefined): string | number | undefined {
  if (typeof value === "string" || typeof value === "number") return value;
  return undefined;
}

const placerComponent: BlockCustomComponent = {
  onTick: (event) => {
    try {
      if (!isMachineBlockId(event.block.typeId)) return;
      hopperTransfers.tick(
        event.dimension.id,
        event.block.location,
        runtimeHopperEnvironment(event.dimension, event.block.typeId),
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
      if (event.player !== undefined) {
        try {
          const yaw = event.player.getRotation().y;
          const horizontal = horizontalFromYaw(yaw);
          const permutation = event.permutationToPlace as unknown as {
            getState(name: string): unknown;
          };
          if (permutation.getState(HORIZONTAL_STATE) !== horizontal) {
            event.permutationToPlace = event.permutationToPlace.withState(
              HORIZONTAL_STATE as never,
              horizontal as never,
            );
          }
        } catch (error) {
          // Horizontal is presentation/context state; facing placement still proceeds.
          logger.warn(`Placer could not set horizontal state: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      logger.error("beforeOnPlayerPlace adapter failed", error);
    }
  },

  onRedstoneUpdate: (event) => {
    try {
      if (
        !isMachineBlockId(event.block.typeId) ||
        normalizeFacing(eventFacing(event.block.permutation.getState(FACING_STATE))) === undefined
      ) {
        return;
      }
      const redstoneEvent = {
        dimensionId: event.dimension.id,
        location: event.block.location,
        previousPowerLevel: event.previousPowerLevel,
        powerLevel: event.powerLevel,
        facing: eventFacing(event.block.permutation.getState(FACING_STATE)),
      };
      if (event.block.typeId === DESTROYER_BLOCK_ID) {
        getDestroyerController().onRedstoneUpdate(redstoneEvent);
      } else {
        getController().onRedstoneUpdate(redstoneEvent);
      }
    } catch (error) {
      logger.error("onRedstoneUpdate adapter failed", error);
    }
  },

  onBreak: (event) => {
    try {
      const change = {
        dimensionId: event.dimension.id,
        location: event.block.location,
      };
      // Only the matching machine can hold a pending attempt here; cancelling
      // both is harmless and keeps the break callback independent of ordering.
      controller?.onBreak(change);
      destroyerController?.onBreak(change);
    } catch (error) {
      logger.error("onBreak adapter failed", error);
    }
  },

  onPlace: (event) => {
    try {
      const change = {
        dimensionId: event.dimension.id,
        location: event.block.location,
      };
      controller?.onPlace(change);
      destroyerController?.onPlace(change);
    } catch (error) {
      logger.error("onPlace adapter failed", error);
    }
  },
};

// Bedrock 26.51 bypasses match_tool for Silk Touch on custom blocks. Keep
// vanilla tool wear and native inventory drops. Only the extra, plain block
// item created by this same break is eligible for removal.
interface SilkBreak {
  readonly tick: number;
  readonly dimensionId: string;
  readonly cell: Vec3;
  readonly blockTypeId: string;
  readonly present: ReadonlySet<string>;
  readonly stored: number;
}
const silkBreaks = new Map<string, SilkBreak>();

function silkBreakKey(dimension: Dimension, cell: Vec3): string {
  return `${dimension.id}|${cell.x},${cell.y},${cell.z}`;
}

function watchSilkBreaks(): void {
  world.beforeEvents.playerBreakBlock.subscribe((event) => {
    const blockTypeId = event.block.typeId;
    if (!isMachineBlockId(blockTypeId)) return;
    try {
      const tool = event.itemStack;
      if (!tool || tool.hasTag("minecraft:is_pickaxe") ||
          !tool.getComponent("minecraft:enchantable")?.hasEnchantment("silk_touch") ||
          event.player?.getGameMode() === GameMode.Creative) return;
      const bin = event.block.getComponent("minecraft:inventory")?.container;
      if (!bin || !bin.isValid || bin.size !== PLACER_INVENTORY_SIZE) return;
      let stored = 0;
      for (let slot = 0; slot < bin.size; slot++) {
        const stack = bin.getItem(slot);
        if (stack?.typeId === blockTypeId) stored += stack.amount;
      }
      const cell = event.block.location;
      const key = silkBreakKey(event.dimension, event.block.location);
      const snapshot: SilkBreak = {
        tick: system.currentTick, dimensionId: event.dimension.id, cell, stored,
        blockTypeId,
        present: new Set(event.dimension.getEntitiesAtBlockLocation(cell).map((entity) => entity.id)),
      };
      silkBreaks.set(key, snapshot);
      // A different component can cancel the break after this callback.
      system.runTimeout(() => {
        if (silkBreaks.get(key) === snapshot) silkBreaks.delete(key);
      }, 2);
    } catch (error) {
      logger.warn(`Placer could not record Silk Touch drop context: ${String(error)}`);
    }
  });

  world.afterEvents.playerBreakBlock.subscribe((event) => {
    const brokenTypeId = event.brokenBlockPermutation.type.id;
    if (!isMachineBlockId(brokenTypeId)) return;
    try {
      const key = silkBreakKey(event.dimension, event.block.location);
      const snapshot = silkBreaks.get(key);
      if (!snapshot) return;
      silkBreaks.delete(key);
      const { x, y, z } = event.block.location;
      const { cell, stored, present, dimensionId, tick } = snapshot;
      if (x !== cell.x || y !== cell.y || z !== cell.z ||
          event.dimension.id !== dimensionId || system.currentTick !== tick ||
          snapshot.blockTypeId !== brokenTypeId) return;
      const plain = new ItemStack(snapshot.blockTypeId);
      let total = 0;
      let extra: Entity | undefined;
      for (const entity of event.dimension.getEntitiesAtBlockLocation(cell)) {
        if (entity.typeId !== "minecraft:item" || present.has(entity.id)) continue;
        const stack = entity.getComponent("minecraft:item")?.itemStack;
        if (stack?.typeId !== snapshot.blockTypeId) continue;
        total += stack.amount;
        if (stack.amount === 1 && stack.isStackableWith(plain)) extra = entity;
      }
      // Fail open in ambiguous cases, including an item already picked up.
      if (total === stored + 1 && extra?.isValid) extra.remove();
    } catch (error) {
      logger.warn(`Placer could not reconcile Silk Touch drops: ${String(error)}`);
    }
  });
}

try {
  system.beforeEvents.startup.subscribe((startup) => {
    startup.blockComponentRegistry.registerCustomComponent(PLACER_COMPONENT_NAME, placerComponent);
    logger.info("custom component registered");
  });
} catch (error) {
  logger.error("Failed to subscribe to startup; the Placer component was not registered", error);
}

registerEnhancedCrafter();
watchSilkBreaks();
