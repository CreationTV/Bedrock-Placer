import { blockInFront, normalizeFacing, type Facing, type Vec3 } from "./directions.js";
import {
  PLACER_COMPONENT_NAME,
  PLACER_DELAY_TICKS,
  PLACER_INVENTORY_SIZE,
} from "./registry.js";
import {
  RedstoneController, describeError,
  type ControllerOptions, type GameClock, type RedstoneUpdate,
} from "./controller.js";

/**
 * The Destroyer is the second block in the same add-on as the Placer. Both
 * native blocks use the same custom component name and nine-slot container.
 */
export const DESTROYER_BLOCK_ID = "mineblyat:destroyer";
export const DESTROYER_COMPONENT_NAME = PLACER_COMPONENT_NAME;
export const DESTROYER_INVENTORY_SIZE = PLACER_INVENTORY_SIZE;
export const DESTROYER_DELAY_TICKS = PLACER_DELAY_TICKS;

export type DestroyerToolKind =
  | "pickaxe"
  | "axe"
  | "shovel"
  | "hoe"
  | "sword"
  | "shears";

export interface DestroyerEnchantment {
  readonly id: string;
  readonly level: number;
}

export interface DestroyerDurability {
  readonly damage: number;
  readonly maxDurability: number;
  readonly unbreakable: boolean;
  /** Native getDamageChance result, expressed as a percentage (0..100). */
  damageChance(unbreakingLevel: number): number;
}

/** Immutable summary of one live container slot, read fresh for every attempt. */
export interface DestroyerToolStack {
  readonly typeId: string;
  readonly amount: number;
  readonly tags: readonly string[];
  readonly enchantments: readonly DestroyerEnchantment[];
  readonly durability?: DestroyerDurability;
}

export interface DestroyerInventory {
  readonly size: number;
  getTool(slot: number): DestroyerToolStack | undefined;
}

export interface DestroyerBlock {
  readonly typeId: string;
  readonly isAir: boolean;
  readonly isLiquid: boolean;
  readonly tags: readonly string[];
  /** Only meaningful for the Destroyer source block; used to invalidate turns. */
  readonly facing?: string | number;
}

export interface DestroyerBreakResult {
  readonly ok: boolean;
  readonly rolledBack?: boolean;
  readonly reason?: string;
}

/**
 * Native operations are isolated behind this boundary. `previewLoot` is
 * side-effect free; `executeBreak` receives the exact preview object selected by
 * the controller and owns the atomic block/loot/tool commit and rollback.
 */
export interface DestroyerWorld<TLoot> {
  getBlock(dimensionId: string, location: Vec3): DestroyerBlock | undefined;
  getInventory(dimensionId: string, location: Vec3): DestroyerInventory | undefined;
  previewLoot(
    dimensionId: string,
    blockLocation: Vec3,
    targetLocation: Vec3,
    slot: number,
    expectedToolTypeId: string,
  ): TLoot | undefined;
  /** Vanilla loot preview with an empty hand; [] is a valid harvest, undefined is not. */
  previewHandLoot(
    dimensionId: string,
    blockLocation: Vec3,
    targetLocation: Vec3,
  ): TLoot | undefined;
  executeBreak(
    dimensionId: string,
    blockLocation: Vec3,
    targetLocation: Vec3,
    slot: number,
    expectedToolTypeId: string,
    lootPlan: TLoot,
    rng: () => number,
  ): DestroyerBreakResult;
  executeHandBreak(
    dimensionId: string,
    blockLocation: Vec3,
    targetLocation: Vec3,
    lootPlan: TLoot,
    rng: () => number,
  ): DestroyerBreakResult;
}

function bareId(typeId: string): string {
  const colon = typeId.indexOf(":");
  return (colon >= 0 ? typeId.slice(colon + 1) : typeId).toLowerCase();
}

function hasExactTag(tags: readonly string[], wanted: string): boolean {
  return tags.includes(wanted);
}

const TOOL_KIND_TAGS: readonly (readonly [DestroyerToolKind, string])[] = [
  ["pickaxe", "minecraft:is_pickaxe"],
  ["axe", "minecraft:is_axe"],
  ["shovel", "minecraft:is_shovel"],
  ["hoe", "minecraft:is_hoe"],
  ["sword", "minecraft:is_sword"],
];

/** Return the effective tool family, or undefined for non-tools. */
export function classifyTool(tool: Pick<DestroyerToolStack, "typeId" | "tags">): DestroyerToolKind | undefined {
  const id = bareId(tool.typeId);
  const tags = tool.tags;
  // Vanilla shears are identified by their item ID; their usefulness is
  // determined by the target's destructible tags, not by a tool-family tag.
  if (id === "shears" || hasExactTag(tags, "minecraft:is_shears")) return "shears";
  // 26.51 exposes namespaced tool-family tags on live stacks. Keep the item-ID
  // suffix fallback only for stacks whose tags were unavailable to a test or
  // compatibility shim.
  for (const [kind, tag] of TOOL_KIND_TAGS) {
    if (hasExactTag(tags, tag)) return kind;
  }
  if (id.endsWith("_pickaxe") || id === "pickaxe") return "pickaxe";
  if (id.endsWith("_axe") || id === "axe") return "axe";
  if (id.endsWith("_shovel") || id === "shovel") return "shovel";
  if (id.endsWith("_hoe") || id === "hoe") return "hoe";
  if (id === "sword" || id.endsWith("_sword")) return "sword";
  return undefined;
}

const TOOL_TIER_TAGS: readonly (readonly [string, number])[] = [
  ["minecraft:netherite_tier", 4],
  ["minecraft:diamond_tier", 3],
  ["minecraft:iron_tier", 2],
  ["minecraft:stone_tier", 1],
  ["minecraft:copper_tier", 1],
  ["minecraft:golden_tier", 0],
  ["minecraft:wooden_tier", 0],
];

/**
 * Read harvest level from the tool's 26.51 tier tags first (wood/gold 0,
 * stone/copper 1, iron 2, diamond 3, netherite 4). Item-ID prefixes are only
 * a fallback for tag-less tool descriptors.
 */
export function pickaxeTier(tool: Pick<DestroyerToolStack, "typeId" | "tags">): number {
  let taggedTier: number | undefined;
  for (const [tag, tier] of TOOL_TIER_TAGS) {
    if (!hasExactTag(tool.tags, tag)) continue;
    taggedTier = Math.max(taggedTier ?? 0, tier);
  }
  if (taggedTier !== undefined) return taggedTier;
  const id = bareId(tool.typeId);
  if (id.startsWith("netherite_")) return 4;
  if (id.startsWith("diamond_")) return 3;
  if (id.startsWith("iron_")) return 2;
  if (id.startsWith("stone_") || id.startsWith("copper_")) return 1;
  if (id.startsWith("golden_") || id.startsWith("wooden_") || id.startsWith("wood_")) return 0;
  return 0;
}

/** Normalise enchantment ids and return the effective level (0 when absent). */
export function toolEnchantmentLevel(
  tool: Pick<DestroyerToolStack, "enchantments">,
  enchantmentId: string,
): number {
  const wanted = bareId(enchantmentId);
  let level = 0;
  for (const enchantment of tool.enchantments) {
    if (bareId(enchantment.id) === wanted && Number.isFinite(enchantment.level)) {
      level = Math.max(level, Math.trunc(enchantment.level));
    }
  }
  return level;
}

export type ToolWearOutcome =
  | { readonly kind: "none" }
  | { readonly kind: "damage"; readonly damage: number }
  | { readonly kind: "break" };

/**
 * Roll exactly one successful-use wear event. Unbreaking is consulted through
 * the native durability component (0..3 are clamped by the runtime contract).
 * Mending on the selected tool prevents wear entirely without rolling or
 * touching experience; tool eligibility is decided separately.
 */
export function decideToolWear(tool: DestroyerToolStack, rng: () => number): ToolWearOutcome {
  if (toolEnchantmentLevel(tool, "mending") > 0) return { kind: "none" };
  const durability = tool.durability;
  if (durability === undefined || durability.unbreakable) return { kind: "none" };
  const unbreaking = Math.max(0, Math.min(3, toolEnchantmentLevel(tool, "unbreaking")));
  let chance: number;
  try {
    // ItemDurabilityComponent.getDamageChance returns a percentage, not a
    // 0..1 fraction (for example 100 for an unenchanted tool).
    chance = durability.damageChance(unbreaking) / 100;
  } catch {
    chance = 1;
  }
  if (!Number.isFinite(chance)) chance = 1;
  chance = Math.max(0, Math.min(1, chance));
  let roll: number;
  try {
    roll = rng();
  } catch {
    roll = 0;
  }
  if (!Number.isFinite(roll)) roll = 0;
  if (roll >= chance) return { kind: "none" };
  const next = durability.damage + 1;
  if (!Number.isFinite(next) || next >= durability.maxDurability) return { kind: "break" };
  return { kind: "damage", damage: next };
}

const FORBIDDEN_IDS = new Set<string>([
  "air", "cave_air", "void_air", "water", "flowing_water", "lava", "flowing_lava",
  "bedrock", "barrier", "light_block",
  "command_block", "repeating_command_block", "chain_command_block", "structure_block",
  "structure_void", "jigsaw", "allow", "deny", "border_block", "invisible_bedrock",
  "moving_block", "client_request_placeholder_block", "end_portal", "end_gateway",
  "end_portal_frame", "nether_portal", "portal", "bubble_column", "reinforced_deepslate",
]);

function isForbiddenId(id: string): boolean {
  if (FORBIDDEN_IDS.has(id)) return true;
  if (/^light_block_\d+$/.test(id)) return true;
  return false;
}

const SHEARS_ONLY: readonly DestroyerToolKind[] = ["shears"];
const SWORD_OR_SHEARS: readonly DestroyerToolKind[] = ["sword", "shears"];
const SWORD_OR_AXE: readonly DestroyerToolKind[] = ["sword", "axe"];
const SHEARS_OR_HOE: readonly DestroyerToolKind[] = ["shears", "hoe"];

const TARGET_KIND_TAGS: readonly (readonly [DestroyerToolKind, string])[] = [
  ["pickaxe", "minecraft:is_pickaxe_item_destructible"],
  ["axe", "minecraft:is_axe_item_destructible"],
  ["shovel", "minecraft:is_shovel_item_destructible"],
  ["hoe", "minecraft:is_hoe_item_destructible"],
  ["sword", "minecraft:is_sword_item_destructible"],
  ["shears", "minecraft:is_shears_item_destructible"],
];

const TARGET_TIER_TAGS: readonly (readonly [string, number])[] = [
  ["minecraft:diamond_tier_destructible", 3],
  ["minecraft:iron_tier_destructible", 2],
  ["minecraft:stone_tier_destructible", 1],
];

export interface MiningRequirement {
  readonly forbidden: boolean;
  readonly kinds: readonly DestroyerToolKind[];
  readonly pickaxeTier: number;
  readonly reason?: string;
}

/**
 * Only the 26.51 block tags decide normal tool applicability and pickaxe tier.
 * A handful of reliable ID exceptions cover the tags absent from some vanilla
 * descriptors; everything else is conservatively not mineable.
 */
export function miningRequirement(target: DestroyerBlock): MiningRequirement {
  if (target.isAir || target.isLiquid) {
    return { forbidden: true, kinds: [], pickaxeTier: 0, reason: "air_or_liquid" };
  }
  const id = bareId(target.typeId);
  if (isForbiddenId(id)) {
    return { forbidden: true, kinds: [], pickaxeTier: 0, reason: "unbreakable" };
  }

  const kinds: DestroyerToolKind[] = [];
  for (const [kind, tag] of TARGET_KIND_TAGS) {
    if (hasExactTag(target.tags, tag)) kinds.push(kind);
  }
  if (kinds.includes("pickaxe")) {
    let pickaxeTier = 0;
    for (const [tag, tier] of TARGET_TIER_TAGS) {
      if (hasExactTag(target.tags, tag)) pickaxeTier = Math.max(pickaxeTier, tier);
    }
    return { forbidden: false, kinds, pickaxeTier };
  }
  // Vanilla leaves and bamboo have only the hoe and axe tags respectively,
  // even though shears harvest leaves and a sword cuts bamboo instantly.
  if (target.typeId.startsWith("minecraft:")) {
    if (hasExactTag(target.tags, "minecraft:leaves") || id.endsWith("_leaves") ||
        id === "leaves" || id === "leaves2") {
      return { forbidden: false, kinds: SHEARS_OR_HOE, pickaxeTier: 0 };
    }
    if (id === "bamboo") return { forbidden: false, kinds: SWORD_OR_AXE, pickaxeTier: 0 };
  }
  if (kinds.length || !target.typeId.startsWith("minecraft:")) {
    return { forbidden: false, kinds, pickaxeTier: 0 };
  }
  if (id === "wool" || id.endsWith("_wool")) {
    return { forbidden: false, kinds: SHEARS_ONLY, pickaxeTier: 0 };
  }
  if (id === "web") {
    return { forbidden: false, kinds: SWORD_OR_SHEARS, pickaxeTier: 0 };
  }
  return { forbidden: false, kinds: [], pickaxeTier: 0 };
}

export function canUseToolFor(
  tool: Pick<DestroyerToolStack, "typeId" | "tags">,
  target: DestroyerBlock,
): boolean {
  return matchesMiningRequirement(tool, miningRequirement(target));
}

function matchesMiningRequirement(
  tool: Pick<DestroyerToolStack, "typeId" | "tags">,
  requirement: MiningRequirement,
): boolean {
  if (requirement.forbidden) return false;
  const kind = classifyTool(tool);
  if (kind === undefined || !requirement.kinds.includes(kind)) return false;
  if (kind === "pickaxe" && pickaxeTier(tool) < requirement.pickaxeTier) return false;
  return true;
}

/** Target safety is rechecked by the native transaction before any mutation. */
export function isForbiddenTarget(target: DestroyerBlock): boolean {
  return miningRequirement(target).forbidden;
}

/**
 * Whether vanilla's own empty-hand loot check may decide this target. Vanilla
 * returns undefined for blocks that need a tool, [] for a valid harvest with no
 * drops (leaves, glass), and ItemStacks for normal drops. Other namespaces and
 * the existing protected IDs stay untouched.
 */
export function canPreviewHandLoot(target: DestroyerBlock): boolean {
  return target.typeId.startsWith("minecraft:") && !miningRequirement(target).forbidden;
}

export type DestroyerRedstoneEvent = RedstoneUpdate;

export class DestroyerController<TLoot> extends RedstoneController {
  constructor(clock: GameClock, private readonly world: DestroyerWorld<TLoot>, options: ControllerOptions = {}) {
    super(clock, "Destroyer", options);
  }

  protected override onPulse(dimensionId: string, location: Vec3, facing: Facing): void {
    let block: DestroyerBlock | undefined;
    try {
      block = this.world.getBlock(dimensionId, location);
    } catch (error) {
      this.log.error(`Destroyer could not read its source block: ${describeError(error)}`, error);
      return;
    }
    if (block === undefined || block.typeId !== DESTROYER_BLOCK_ID) return;
    if (normalizeFacing(block.facing) !== facing) return;
    try {
      this.attempt(dimensionId, location, facing);
    } catch (error) {
      this.log.error(`Destroyer attempt threw: ${describeError(error)}`, error);
    }
  }

  private attempt(dimensionId: string, location: Vec3, facing: Facing): boolean {
    const inventory = this.world.getInventory(dimensionId, location);
    if (inventory === undefined || inventory.size !== DESTROYER_INVENTORY_SIZE) return false;
    const targetLocation = blockInFront(location, facing);
    let target: DestroyerBlock | undefined;
    try {
      target = this.world.getBlock(dimensionId, targetLocation);
    } catch (error) {
      this.log.error(`Destroyer could not read its target block: ${describeError(error)}`, error);
      return false;
    }
    if (target === undefined || target.isAir) return false;
    const requirement = miningRequirement(target);
    if (requirement.forbidden) return false;

    for (let slot = 0; slot < DESTROYER_INVENTORY_SIZE; slot++) {
      let tool: DestroyerToolStack | undefined;
      try {
        tool = inventory.getTool(slot);
      } catch (error) {
        this.log.warn(`Destroyer could not read tool slot ${slot}: ${describeError(error)}`);
        continue;
      }
      if (tool === undefined || !Number.isFinite(tool.amount) || tool.amount < 1) continue;
      if (!matchesMiningRequirement(tool, requirement)) continue;

      let lootPlan: TLoot | undefined;
      try {
        lootPlan = this.world.previewLoot(dimensionId, location, targetLocation, slot, tool.typeId);
      } catch (error) {
        this.log.warn(`Destroyer loot preview failed for slot ${slot}: ${describeError(error)}`);
        continue;
      }
      if (lootPlan === undefined) continue;

      let outcome: DestroyerBreakResult;
      try {
        outcome = this.world.executeBreak(
          dimensionId, location, targetLocation, slot, tool.typeId, lootPlan, this.rng,
        );
      } catch (error) {
        this.log.error(`Destroyer break transaction threw: ${describeError(error)}`, error);
        return false;
      }
      if (!outcome.ok) {
        this.log.warn(
          `Destroyer break failed: ${outcome.reason ?? "unknown"}` +
          (outcome.rolledBack === false ? " (rollback incomplete)" : ""),
        );
        return false;
      }
      return true;
    }

    if (!canPreviewHandLoot(target)) return false;
    let handPlan: TLoot | undefined;
    try {
      handPlan = this.world.previewHandLoot(dimensionId, location, targetLocation);
    } catch (error) {
      this.log.warn(`Destroyer hand loot preview failed: ${describeError(error)}`);
      return false;
    }
    if (handPlan === undefined) return false;

    let handOutcome: DestroyerBreakResult;
    try {
      handOutcome = this.world.executeHandBreak(dimensionId, location, targetLocation, handPlan, this.rng);
    } catch (error) {
      this.log.error(`Destroyer hand break transaction threw: ${describeError(error)}`, error);
      return false;
    }
    if (!handOutcome.ok) {
      this.log.warn(
        `Destroyer hand break failed: ${handOutcome.reason ?? "unknown"}` +
        (handOutcome.rolledBack === false ? " (rollback incomplete)" : ""),
      );
      return false;
    }
    return true;
  }
}
