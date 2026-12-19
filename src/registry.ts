/** Item ID whitelist. Only the agriculture planner translates items to crops. */
import type { Facing } from "./directions.js";
import { pillarAxisForFacing } from "./directions.js";
import { PLANT_IDS, plantPlan } from "./agriculture.js";
import { EXPANSION_IDS, expansionPlan } from "./expansion.js";

export type { Facing } from "./directions.js";

export const PLACER_BLOCK_ID = "mineblyat:placer";
export const PLACER_ITEM_ID = "mineblyat:placer";
export const PLACER_INVENTORY_SIZE = 9;
export const PLACER_DELAY_TICKS = 4;
export const PLACER_COMPONENT_NAME = "mineblyat:placer_logic";

export type BlockKind = "cube" | "pillar" | "gravity" | "expansion" | "plant";

export type BlockStateValue = string | number | boolean;

export type Horizontal = "north" | "east" | "south" | "west";

/** Immutable snapshot of a block cell used by environment-dependent placement plans. */
export interface BlockSample {
  readonly typeId: string;
  readonly states?: Readonly<Record<string, BlockStateValue>>;
  readonly waterlogged?: boolean;
  readonly light?: number;
  readonly sky?: number;
}

/**
 * Read-only environment passed to the expansion and agriculture planners.
 * Coordinates are relative to the placement target (the block directly in front of the
 * placer), with +x east, +y up and +z south. `undefined` means the cell could not be read.
 */
export interface PlacementContext {
  readonly facing: Facing;
  readonly horizontal: Horizontal;
  at(dx: number, dy: number, dz: number): BlockSample | undefined;
}

export interface BlockDefinition {
  readonly typeId: string;
  readonly kind: BlockKind;
}

export interface BlockPlan {
  readonly typeId: string;
  readonly states?: Readonly<Record<string, BlockStateValue>>;
  /** Request that the placed block is waterlogged (applied with the runtime API). */
  readonly waterlogged?: boolean;
  /** Allow replacing a source water cell; never permits lava, flowing water or other blocks. */
  readonly replaceWater?: boolean;
  /** Optional second block placed directly above the target (double-height plants). */
  readonly above?: BlockPlan;
}

export type BlockRegistry = Readonly<Record<string, BlockDefinition>>;

export const DYE_COLORS = [
  "white",
  "orange",
  "magenta",
  "light_blue",
  "yellow",
  "lime",
  "pink",
  "gray",
  "light_gray",
  "cyan",
  "purple",
  "blue",
  "brown",
  "green",
  "red",
  "black",
] as const;

export const WOOD_TYPES = [
  "oak",
  "spruce",
  "birch",
  "jungle",
  "acacia",
  "dark_oak",
  "mangrove",
  "cherry",
  "pale_oak",
  "crimson",
  "warped",
  "bamboo",
] as const;

/** Full-cube, non-pillar plain blocks accepted by the feeder. */
export const CUBE_BASE_IDS = [
  // Soils, moss and other full-cube natural ground (all state-free in 1.26.50).
  "minecraft:dirt",
  "minecraft:grass_block",
  "minecraft:coarse_dirt",
  "minecraft:podzol",
  "minecraft:mycelium",
  "minecraft:moss_block",
  "minecraft:pale_moss_block",
  // Stone family
  "minecraft:stone",
  "minecraft:granite",
  "minecraft:polished_granite",
  "minecraft:diorite",
  "minecraft:polished_diorite",
  "minecraft:andesite",
  "minecraft:polished_andesite",
  "minecraft:cobblestone",
  "minecraft:mossy_cobblestone",
  "minecraft:stone_bricks",
  "minecraft:mossy_stone_bricks",
  "minecraft:cracked_stone_bricks",
  "minecraft:chiseled_stone_bricks",
  "minecraft:smooth_stone",
  "minecraft:cobbled_deepslate",
  "minecraft:polished_deepslate",
  "minecraft:deepslate_bricks",
  "minecraft:cracked_deepslate_bricks",
  "minecraft:deepslate_tiles",
  "minecraft:cracked_deepslate_tiles",
  "minecraft:chiseled_deepslate",
  "minecraft:calcite",
  "minecraft:tuff",
  "minecraft:polished_tuff",
  "minecraft:tuff_bricks",
  "minecraft:chiseled_tuff",
  "minecraft:chiseled_tuff_bricks",
  "minecraft:dripstone_block",
  "minecraft:obsidian",
  "minecraft:crying_obsidian",
  // Sandstone family
  "minecraft:sandstone",
  "minecraft:chiseled_sandstone",
  "minecraft:cut_sandstone",
  "minecraft:smooth_sandstone",
  "minecraft:red_sandstone",
  "minecraft:chiseled_red_sandstone",
  "minecraft:cut_red_sandstone",
  "minecraft:smooth_red_sandstone",
  // Bricks and clay
  "minecraft:brick_block",
  "minecraft:mud_bricks",
  "minecraft:packed_mud",
  "minecraft:clay",
  "minecraft:hardened_clay",
  // Nether / End
  "minecraft:netherrack",
  "minecraft:nether_brick",
  "minecraft:red_nether_brick",
  "minecraft:cracked_nether_bricks",
  "minecraft:chiseled_nether_bricks",
  "minecraft:quartz_bricks",
  "minecraft:end_stone",
  "minecraft:end_bricks",
  "minecraft:blackstone",
  "minecraft:polished_blackstone",
  "minecraft:polished_blackstone_bricks",
  "minecraft:cracked_polished_blackstone_bricks",
  "minecraft:chiseled_polished_blackstone",
  "minecraft:gilded_blackstone",
  "minecraft:smooth_basalt",
  // Prismarine and ocean
  "minecraft:prismarine",
  "minecraft:prismarine_bricks",
  "minecraft:dark_prismarine",
  "minecraft:sea_lantern",
  "minecraft:resin_bricks",
  // Glass
  "minecraft:glass",
  "minecraft:tinted_glass",
  // Non-melting ice only (plain ice melts and would turn into water).
  "minecraft:packed_ice",
  "minecraft:blue_ice",
  // Mineral and metal blocks
  "minecraft:coal_block",
  "minecraft:iron_block",
  "minecraft:gold_block",
  "minecraft:diamond_block",
  "minecraft:emerald_block",
  "minecraft:lapis_block",
  "minecraft:redstone_block",
  "minecraft:netherite_block",
  "minecraft:copper_block",
  "minecraft:exposed_copper",
  "minecraft:weathered_copper",
  "minecraft:oxidized_copper",
  "minecraft:cut_copper",
  "minecraft:exposed_cut_copper",
  "minecraft:weathered_cut_copper",
  "minecraft:oxidized_cut_copper",
  "minecraft:raw_iron_block",
  "minecraft:raw_gold_block",
  "minecraft:raw_copper_block",
  "minecraft:amethyst_block",
  // Illumination
  "minecraft:glowstone",
  "minecraft:shroomlight",
  // Audited state-free full cubes: ores, bookshelves and melons.
  "minecraft:coal_ore",
  "minecraft:iron_ore",
  "minecraft:copper_ore",
  "minecraft:gold_ore",
  "minecraft:redstone_ore",
  "minecraft:lapis_ore",
  "minecraft:diamond_ore",
  "minecraft:emerald_ore",
  "minecraft:deepslate_coal_ore",
  "minecraft:deepslate_iron_ore",
  "minecraft:deepslate_copper_ore",
  "minecraft:deepslate_gold_ore",
  "minecraft:deepslate_redstone_ore",
  "minecraft:deepslate_lapis_ore",
  "minecraft:deepslate_diamond_ore",
  "minecraft:deepslate_emerald_ore",
  "minecraft:nether_gold_ore",
  // In Bedrock 1.26.50 the quartz-ore block key is quartz_ore, not nether_quartz_ore.
  "minecraft:quartz_ore",
  "minecraft:ancient_debris",
  "minecraft:bookshelf",
  "minecraft:melon_block",
] as const;

/** Logs, stems, hyphae and other full-cube pillars which need pillar_axis to follow facing. */
export const PILLAR_IDS = [
  "minecraft:oak_log",
  "minecraft:spruce_log",
  "minecraft:birch_log",
  "minecraft:jungle_log",
  "minecraft:acacia_log",
  "minecraft:dark_oak_log",
  "minecraft:mangrove_log",
  "minecraft:cherry_log",
  "minecraft:pale_oak_log",
  "minecraft:stripped_oak_log",
  "minecraft:stripped_spruce_log",
  "minecraft:stripped_birch_log",
  "minecraft:stripped_jungle_log",
  "minecraft:stripped_acacia_log",
  "minecraft:stripped_dark_oak_log",
  "minecraft:stripped_mangrove_log",
  "minecraft:stripped_cherry_log",
  "minecraft:stripped_pale_oak_log",
  "minecraft:oak_wood",
  "minecraft:spruce_wood",
  "minecraft:birch_wood",
  "minecraft:jungle_wood",
  "minecraft:acacia_wood",
  "minecraft:dark_oak_wood",
  "minecraft:mangrove_wood",
  "minecraft:cherry_wood",
  "minecraft:pale_oak_wood",
  "minecraft:stripped_oak_wood",
  "minecraft:stripped_spruce_wood",
  "minecraft:stripped_birch_wood",
  "minecraft:stripped_jungle_wood",
  "minecraft:stripped_acacia_wood",
  "minecraft:stripped_dark_oak_wood",
  "minecraft:stripped_mangrove_wood",
  "minecraft:stripped_cherry_wood",
  "minecraft:stripped_pale_oak_wood",
  "minecraft:crimson_stem",
  "minecraft:warped_stem",
  "minecraft:stripped_crimson_stem",
  "minecraft:stripped_warped_stem",
  "minecraft:crimson_hyphae",
  "minecraft:warped_hyphae",
  "minecraft:stripped_crimson_hyphae",
  "minecraft:stripped_warped_hyphae",
  "minecraft:bamboo_block",
  "minecraft:stripped_bamboo_block",
  "minecraft:basalt",
  "minecraft:polished_basalt",
  "minecraft:quartz_pillar",
  "minecraft:purpur_pillar",
  "minecraft:bone_block",
  // These are full cubes visually, but vanilla gives them a pillar_axis state.
  "minecraft:deepslate",
  "minecraft:quartz_block",
  "minecraft:chiseled_quartz_block",
  "minecraft:smooth_quartz",
  "minecraft:purpur_block",
  "minecraft:ochre_froglight",
  "minecraft:verdant_froglight",
  "minecraft:pearlescent_froglight",
  // Hay bales expose pillar_axis (and a default-false deprecated flag) in 1.26.50.
  "minecraft:hay_block",
] as const;

/** Full blocks with gravity; placement itself is still an ordinary setPermutation. */
export const GRAVITY_IDS = [
  "minecraft:sand",
  "minecraft:red_sand",
  "minecraft:gravel",
  ...DYE_COLORS.map((color) => `minecraft:${color}_concrete_powder`),
] as const;

export const PLAIN_WOOL_IDS = DYE_COLORS.map((color) => `minecraft:${color}_wool`);
export const STAINED_GLASS_IDS = DYE_COLORS.map((color) => `minecraft:${color}_stained_glass`);
export const CONCRETE_IDS = DYE_COLORS.map((color) => `minecraft:${color}_concrete`);
export const TERRACOTTA_IDS = DYE_COLORS.map((color) => `minecraft:${color}_terracotta`);
export const PLANKS_IDS = WOOD_TYPES.map((wood) => `minecraft:${wood}_planks`);


function buildRegistry(): BlockRegistry {
  const out: Record<string, BlockDefinition> = {};
  const add = (typeId: string, kind: BlockKind): void => {
    if (out[typeId] !== undefined) {
      throw new Error(`Duplicate block registry entry: ${typeId}`);
    }
    out[typeId] = Object.freeze({ typeId, kind });
  };
  for (const id of CUBE_BASE_IDS) add(id, "cube");
  for (const id of [...PLAIN_WOOL_IDS, ...STAINED_GLASS_IDS, ...CONCRETE_IDS, ...TERRACOTTA_IDS, ...PLANKS_IDS]) {
    add(id, "cube");
  }
  for (const id of PILLAR_IDS) add(id, "pillar");
  for (const id of GRAVITY_IDS) add(id, "gravity");
  for (const id of EXPANSION_IDS) add(id, "expansion");
  for (const id of PLANT_IDS) add(id, "plant");
  return Object.freeze(out);
}

export const BLOCK_REGISTRY: BlockRegistry = buildRegistry();

export function isSupportedBlockType(typeId: string): boolean {
  return Object.prototype.hasOwnProperty.call(BLOCK_REGISTRY, typeId);
}

export function getBlockDefinition(typeId: string): BlockDefinition | undefined {
  return isSupportedBlockType(typeId) ? BLOCK_REGISTRY[typeId] : undefined;
}

/**
 * Produces the block state plan for a whitelisted item.
 * Pillars get pillar_axis from the placer's facing; cubes and gravity blocks omit states
 * so the game's own default permutation is used.
 */
export function makePlacementPlan(
  typeId: string,
  facing: Facing,
  context?: PlacementContext,
): BlockPlan | undefined {
  const definition = getBlockDefinition(typeId);
  if (definition === undefined) return undefined;
  if (definition.kind === "pillar") {
    return { typeId, states: { pillar_axis: pillarAxisForFacing(facing) } };
  }
  if (definition.kind === "expansion") {
    return expansionPlan(typeId, facing, context);
  }
  if (definition.kind === "plant") {
    return plantPlan(typeId, facing, context);
  }
  return { typeId };
}
