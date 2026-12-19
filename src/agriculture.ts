/**
 * Environment-dependent placement rules for saplings, crops, flowers, fungi and aquatic plants.
 * Bedrock item IDs are mapped explicitly (for example sugar_cane -> reeds and wheat_seeds -> wheat).
 */

import type { Facing } from "./directions.js";
import type { BlockPlan, BlockSample, PlacementContext } from "./registry.js";

/** Item ID -> block ID placed by that item. Kept exported for support lists and sound checks. */
export const PLANT_BLOCKS: Readonly<Record<string, string>> = Object.freeze({
  // Saplings and azaleas
  "minecraft:oak_sapling": "minecraft:oak_sapling",
  "minecraft:spruce_sapling": "minecraft:spruce_sapling",
  "minecraft:birch_sapling": "minecraft:birch_sapling",
  "minecraft:jungle_sapling": "minecraft:jungle_sapling",
  "minecraft:acacia_sapling": "minecraft:acacia_sapling",
  "minecraft:dark_oak_sapling": "minecraft:dark_oak_sapling",
  "minecraft:cherry_sapling": "minecraft:cherry_sapling",
  "minecraft:poplar_sapling": "minecraft:poplar_sapling",
  "minecraft:pale_oak_sapling": "minecraft:pale_oak_sapling",
  "minecraft:mangrove_propagule": "minecraft:mangrove_propagule",
  "minecraft:azalea": "minecraft:azalea",
  "minecraft:flowering_azalea": "minecraft:flowering_azalea",

  // Cane, bamboo and cactus
  "minecraft:sugar_cane": "minecraft:reeds",
  "minecraft:bamboo": "minecraft:bamboo_sapling",
  "minecraft:cactus": "minecraft:cactus",

  // Crops and nether wart
  "minecraft:wheat_seeds": "minecraft:wheat",
  "minecraft:carrot": "minecraft:carrots",
  "minecraft:potato": "minecraft:potatoes",
  "minecraft:beetroot_seeds": "minecraft:beetroot",
  "minecraft:pumpkin_seeds": "minecraft:pumpkin_stem",
  "minecraft:melon_seeds": "minecraft:melon_stem",
  "minecraft:nether_wart": "minecraft:nether_wart",
  "minecraft:cocoa_beans": "minecraft:cocoa",

  // Mushrooms and nether fungi
  "minecraft:red_mushroom": "minecraft:red_mushroom",
  "minecraft:brown_mushroom": "minecraft:brown_mushroom",
  "minecraft:crimson_fungus": "minecraft:crimson_fungus",
  "minecraft:warped_fungus": "minecraft:warped_fungus",

  "minecraft:golden_dandelion": "minecraft:golden_dandelion",
  "minecraft:open_eyeblossom": "minecraft:open_eyeblossom",
  "minecraft:closed_eyeblossom": "minecraft:closed_eyeblossom",
  "minecraft:firefly_bush": "minecraft:firefly_bush",
  "minecraft:bush": "minecraft:bush",
  "minecraft:red_shrub": "minecraft:red_shrub",
  "minecraft:short_dry_grass": "minecraft:short_dry_grass",
  "minecraft:tall_dry_grass": "minecraft:tall_dry_grass",
  "minecraft:spore_blossom": "minecraft:spore_blossom",
  "minecraft:chorus_flower": "minecraft:chorus_flower",
  "minecraft:cactus_flower": "minecraft:cactus_flower",
  "minecraft:pink_petals": "minecraft:pink_petals",
  "minecraft:wildflowers": "minecraft:wildflowers",
  "minecraft:torchflower_seeds": "minecraft:torchflower_crop",
  "minecraft:pitcher_pod": "minecraft:pitcher_crop",

  // Single-block flowers
  "minecraft:dandelion": "minecraft:dandelion",
  "minecraft:poppy": "minecraft:poppy",
  "minecraft:blue_orchid": "minecraft:blue_orchid",
  "minecraft:allium": "minecraft:allium",
  "minecraft:azure_bluet": "minecraft:azure_bluet",
  "minecraft:red_tulip": "minecraft:red_tulip",
  "minecraft:orange_tulip": "minecraft:orange_tulip",
  "minecraft:white_tulip": "minecraft:white_tulip",
  "minecraft:pink_tulip": "minecraft:pink_tulip",
  "minecraft:oxeye_daisy": "minecraft:oxeye_daisy",
  "minecraft:cornflower": "minecraft:cornflower",
  "minecraft:lily_of_the_valley": "minecraft:lily_of_the_valley",
  "minecraft:wither_rose": "minecraft:wither_rose",
  "minecraft:torchflower": "minecraft:torchflower",

  // Two-block flowers
  "minecraft:sunflower": "minecraft:sunflower",
  "minecraft:lilac": "minecraft:lilac",
  "minecraft:rose_bush": "minecraft:rose_bush",
  "minecraft:peony": "minecraft:peony",
  "minecraft:pitcher_plant": "minecraft:pitcher_plant",

  // Ferns, grass and dead bush
  "minecraft:fern": "minecraft:fern",
  "minecraft:large_fern": "minecraft:large_fern",
  "minecraft:short_grass": "minecraft:short_grass",
  "minecraft:tall_grass": "minecraft:tall_grass",
  "minecraft:deadbush": "minecraft:deadbush",

  // Berry bushes and cave vines
  "minecraft:sweet_berries": "minecraft:sweet_berry_bush",
  "minecraft:glow_berries": "minecraft:cave_vines",

  // Aquatic plants
  "minecraft:kelp": "minecraft:kelp",
  "minecraft:seagrass": "minecraft:seagrass",
  "minecraft:sea_pickle": "minecraft:sea_pickle",
  "minecraft:waterlily": "minecraft:waterlily",
});

export const PLANT_IDS: readonly string[] = Object.freeze(Object.keys(PLANT_BLOCKS));

const AGRI_AIR_IDS: ReadonlySet<string> = new Set([
  "minecraft:air",
  "minecraft:cave_air",
  "minecraft:void_air",
]);

const AGRI_DYE_COLORS: readonly string[] = [
  "white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
  "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black",
];

const AGRI_TERRACOTTA_IDS: ReadonlySet<string> = new Set([
  "minecraft:hardened_clay",
  ...AGRI_DYE_COLORS.map((color) => `minecraft:${color}_terracotta`),
]);

const AGRI_SOIL_IDS: ReadonlySet<string> = new Set([
  "minecraft:dirt",
  "minecraft:grass_block",
  "minecraft:coarse_dirt",
  "minecraft:dirt_with_roots",
  "minecraft:podzol",
  "minecraft:mycelium",
  "minecraft:moss_block",
  "minecraft:pale_moss_block",
  "minecraft:mud",
  "minecraft:muddy_mangrove_roots",
]);

const AGRI_SAND_IDS: ReadonlySet<string> = new Set([
  "minecraft:sand",
  "minecraft:red_sand",
  "minecraft:suspicious_sand",
]);

const AGRI_SOLID_GROUND_IDS = new Set<string>([
  ...AGRI_SOIL_IDS,
  ...AGRI_SAND_IDS,
  ...AGRI_TERRACOTTA_IDS,
  "minecraft:farmland",
  "minecraft:gravel",
  "minecraft:clay",
  "mineblyat:placer",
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
  "minecraft:brick_block",
  "minecraft:mud_bricks",
  "minecraft:packed_mud",
  "minecraft:sandstone",
  "minecraft:red_sandstone",
  "minecraft:smooth_sandstone",
  "minecraft:cut_sandstone",
  "minecraft:chiseled_sandstone",
  "minecraft:deepslate",
  "minecraft:cobbled_deepslate",
  "minecraft:polished_deepslate",
  "minecraft:deepslate_bricks",
  "minecraft:cracked_deepslate_bricks",
  "minecraft:deepslate_tiles",
  "minecraft:cracked_deepslate_tiles",
  "minecraft:chiseled_deepslate",
  "minecraft:tuff",
  "minecraft:polished_tuff",
  "minecraft:tuff_bricks",
  "minecraft:chiseled_tuff",
  "minecraft:calcite",
  "minecraft:dripstone_block",
  "minecraft:basalt",
  "minecraft:smooth_basalt",
  "minecraft:polished_basalt",
  "minecraft:blackstone",
  "minecraft:polished_blackstone",
  "minecraft:polished_blackstone_bricks",
  "minecraft:netherrack",
  "minecraft:soul_sand",
  "minecraft:soul_soil",
  "minecraft:crimson_nylium",
  "minecraft:warped_nylium",
  "minecraft:end_stone",
  "minecraft:end_bricks",
  "minecraft:purpur_block",
  "minecraft:obsidian",
  "minecraft:crying_obsidian",
  "minecraft:magma",
  "minecraft:prismarine",
  "minecraft:prismarine_bricks",
  "minecraft:dark_prismarine",
  "minecraft:sea_lantern",
  "minecraft:quartz_block",
  "minecraft:smooth_quartz",
  "minecraft:quartz_bricks",
  "minecraft:bamboo_block",
  "minecraft:stripped_bamboo_block",
  "minecraft:coal_block",
  "minecraft:iron_block",
  "minecraft:gold_block",
  "minecraft:diamond_block",
  "minecraft:emerald_block",
  "minecraft:copper_block",
  "minecraft:lapis_block",
  "minecraft:redstone_block",
  "minecraft:netherite_block",
]);

const AGRI_WOOD_TYPES: readonly string[] = [
  "oak", "spruce", "birch", "jungle", "acacia", "dark_oak",
  "mangrove", "cherry", "pale_oak", "poplar", "bamboo",
];

for (const AGRI_WOOD of AGRI_WOOD_TYPES) {
  AGRI_SOLID_GROUND_IDS.add(`minecraft:${AGRI_WOOD}_planks`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:${AGRI_WOOD}_log`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:${AGRI_WOOD}_wood`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:stripped_${AGRI_WOOD}_log`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:stripped_${AGRI_WOOD}_wood`);
}

for (const AGRI_STEM of ["crimson", "warped"]) {
  AGRI_SOLID_GROUND_IDS.add(`minecraft:${AGRI_STEM}_planks`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:${AGRI_STEM}_stem`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:stripped_${AGRI_STEM}_stem`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:${AGRI_STEM}_hyphae`);
  AGRI_SOLID_GROUND_IDS.add(`minecraft:stripped_${AGRI_STEM}_hyphae`);
}

const AGRI_AQUATIC_FLOOR_IDS: ReadonlySet<string> = AGRI_SOLID_GROUND_IDS;
const AGRI_BERRY_GROUND_IDS: ReadonlySet<string> = new Set([...AGRI_SOIL_IDS, "minecraft:farmland"]);
const AGRI_SUGAR_GROUND_IDS: ReadonlySet<string> = new Set([...AGRI_SOIL_IDS, ...AGRI_SAND_IDS]);
const AGRI_BAMBOO_GROUND_IDS: ReadonlySet<string> = new Set([
  ...AGRI_SOIL_IDS,
  ...AGRI_SAND_IDS,
  "minecraft:gravel",
]);
const AGRI_MANGROVE_GROUND_IDS: ReadonlySet<string> = new Set([
  ...AGRI_SOIL_IDS,
  ...AGRI_SAND_IDS,
  "minecraft:clay",
]);
const AGRI_CRIMSON_GROUND_IDS: ReadonlySet<string> = new Set([
  ...AGRI_SOIL_IDS,
  "minecraft:farmland",
  "minecraft:soul_sand",
  "minecraft:soul_soil",
  "minecraft:crimson_nylium",
]);
const AGRI_WARPED_GROUND_IDS: ReadonlySet<string> = new Set([
  ...AGRI_SOIL_IDS,
  "minecraft:farmland",
  "minecraft:soul_sand",
  "minecraft:soul_soil",
  "minecraft:warped_nylium",
]);
const AGRI_DEADBUSH_GROUND_IDS: ReadonlySet<string> = new Set([
  ...AGRI_SOIL_IDS,
  ...AGRI_SAND_IDS,
  ...AGRI_TERRACOTTA_IDS,
]);
const AGRI_FARMLAND_ONLY_IDS: ReadonlySet<string> = new Set(["minecraft:farmland"]);
const AGRI_SOUL_SAND_ONLY_IDS: ReadonlySet<string> = new Set(["minecraft:soul_sand"]);

const AGRI_SAPLING_ITEMS: ReadonlySet<string> = new Set([
  "minecraft:oak_sapling",
  "minecraft:spruce_sapling",
  "minecraft:birch_sapling",
  "minecraft:jungle_sapling",
  "minecraft:acacia_sapling",
  "minecraft:dark_oak_sapling",
  "minecraft:cherry_sapling",
  "minecraft:poplar_sapling",
  "minecraft:pale_oak_sapling",
]);

const AGRI_AZALEA_ITEMS: ReadonlySet<string> = new Set([
  "minecraft:azalea",
  "minecraft:flowering_azalea",
]);

const AGRI_SMALL_FLOWER_ITEMS: ReadonlySet<string> = new Set([
  "minecraft:golden_dandelion",
  "minecraft:open_eyeblossom",
  "minecraft:closed_eyeblossom",
  "minecraft:firefly_bush",
  "minecraft:bush",
  "minecraft:red_shrub",
  "minecraft:dandelion",
  "minecraft:poppy",
  "minecraft:blue_orchid",
  "minecraft:allium",
  "minecraft:azure_bluet",
  "minecraft:red_tulip",
  "minecraft:orange_tulip",
  "minecraft:white_tulip",
  "minecraft:pink_tulip",
  "minecraft:oxeye_daisy",
  "minecraft:cornflower",
  "minecraft:lily_of_the_valley",
  "minecraft:wither_rose",
  "minecraft:torchflower",
]);

const AGRI_TALL_PLANT_ITEMS: ReadonlySet<string> = new Set([
  "minecraft:sunflower",
  "minecraft:lilac",
  "minecraft:rose_bush",
  "minecraft:peony",
  "minecraft:pitcher_plant",
  "minecraft:tall_grass",
  "minecraft:large_fern",
]);

const AGRI_SINGLE_GRASS_ITEMS: ReadonlySet<string> = new Set([
  "minecraft:fern",
  "minecraft:short_grass",
]);

const AGRI_CROP_ITEMS: ReadonlySet<string> = new Set([
  "minecraft:torchflower_seeds",
  "minecraft:pitcher_pod",
  "minecraft:wheat_seeds",
  "minecraft:carrot",
  "minecraft:potato",
  "minecraft:beetroot_seeds",
  "minecraft:pumpkin_seeds",
  "minecraft:melon_seeds",
]);

const AGRI_MUSHROOM_ITEMS: ReadonlySet<string> = new Set([
  "minecraft:red_mushroom",
  "minecraft:brown_mushroom",
]);

const AGRI_JUNGLE_LOG_IDS: ReadonlySet<string> = new Set([
  "minecraft:jungle_log",
  "minecraft:jungle_wood",
  "minecraft:stripped_jungle_log",
  "minecraft:stripped_jungle_wood",
]);

const AGRI_CACTUS_CLEAR_IDS = new Set<string>([
  ...AGRI_AIR_IDS,
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:soul_fire",
]);

for (const AGRI_PLANT_BLOCK of Object.values(PLANT_BLOCKS)) {
  if (AGRI_PLANT_BLOCK !== "minecraft:cactus") {
    AGRI_CACTUS_CLEAR_IDS.add(AGRI_PLANT_BLOCK);
  }
}

interface AgriCocoaSide {
  readonly dx: number;
  readonly dz: number;
  readonly direction: number;
}

/**
 * Bedrock cocoa direction values: 0=south, 1=west, 2=north, 3=east.
 * Each entry names the horizontal offset of the supporting jungle log from the pod.
 */
const AGRI_COCOA_SIDES: readonly AgriCocoaSide[] = Object.freeze([
  Object.freeze({ dx: 0, dz: -1, direction: 0 }),
  Object.freeze({ dx: 1, dz: 0, direction: 1 }),
  Object.freeze({ dx: 0, dz: 1, direction: 2 }),
  Object.freeze({ dx: -1, dz: 0, direction: 3 }),
]);

const AGRI_FACING_DELTAS: Readonly<Record<Facing, { readonly dx: number; readonly dz: number }>> = {
  down: { dx: 0, dz: 0 },
  up: { dx: 0, dz: 0 },
  north: { dx: 0, dz: -1 },
  south: { dx: 0, dz: 1 },
  west: { dx: -1, dz: 0 },
  east: { dx: 1, dz: 0 },
};

function agriCocoaOrder(facing: Facing): readonly AgriCocoaSide[] {
  const delta = AGRI_FACING_DELTAS[facing];
  if (delta.dx === 0 && delta.dz === 0) return AGRI_COCOA_SIDES;
  const behindX = -delta.dx;
  const behindZ = -delta.dz;
  const forward = AGRI_COCOA_SIDES.filter(
    (side) => !(side.dx === behindX && side.dz === behindZ),
  );
  const forwardSide = forward.find((side) => side.dx === delta.dx && side.dz === delta.dz);
  return forwardSide === undefined
    ? Object.freeze(forward)
    : Object.freeze([forwardSide, ...forward.filter((side) => side !== forwardSide)]);
}

const AGRI_COCOA_ORDERS: Readonly<Record<Facing, readonly AgriCocoaSide[]>> = Object.freeze({
  down: AGRI_COCOA_SIDES,
  up: AGRI_COCOA_SIDES,
  north: agriCocoaOrder("north"),
  south: agriCocoaOrder("south"),
  west: agriCocoaOrder("west"),
  east: agriCocoaOrder("east"),
});

function agriIsAir(sample: BlockSample | undefined): boolean {
  return sample !== undefined && AGRI_AIR_IDS.has(sample.typeId);
}

function agriIsWaterTarget(sample: BlockSample | undefined): boolean {
  return (
    sample !== undefined &&
    (sample.typeId === "minecraft:water" || sample.typeId === "minecraft:flowing_water")
  );
}

function agriIsWaterOrIce(sample: BlockSample | undefined): boolean {
  return (
    sample !== undefined &&
    (agriIsWaterTarget(sample) ||
      sample.typeId === "minecraft:frosted_ice" ||
      sample.typeId === "minecraft:ice")
  );
}

function agriConduitWater(sample: BlockSample | undefined): boolean {
  return (
    sample !== undefined &&
    (agriIsWaterTarget(sample) || sample.waterlogged === true || sample.typeId === "minecraft:frosted_ice")
  );
}

function agriSupportIn(
  context: PlacementContext,
  dx: number,
  dz: number,
  ids: ReadonlySet<string>,
  dy = -1,
): boolean {
  const sample = context.at(dx, dy, dz);
  return sample !== undefined && ids.has(sample.typeId);
}

function agriPlan(typeId: string, states?: BlockPlan["states"]): BlockPlan {
  return states === undefined ? { typeId } : { typeId, states };
}

function agriTallPlantPlan(typeId: string): BlockPlan {
  return {
    typeId,
    states: { upper_block_bit: false },
    above: {
      typeId,
      states: { upper_block_bit: true },
    },
  };
}

function agriWaterPlantPlan(
  typeId: string,
  states?: BlockPlan["states"],
): BlockPlan {
  return {
    ...agriPlan(typeId, states),
    replaceWater: true,
    waterlogged: true,
  };
}

export function plantPlan(
  itemId: string,
  facing: Facing,
  context?: PlacementContext,
): BlockPlan | undefined {
  if (!Object.prototype.hasOwnProperty.call(PLANT_BLOCKS, itemId)) return undefined;
  const typeId = PLANT_BLOCKS[itemId];
  if (typeId === undefined || context === undefined) return undefined;

  // Ordinary saplings
  if (AGRI_SAPLING_ITEMS.has(itemId)) {
    if (!agriSupportIn(context, 0, 0, AGRI_SOIL_IDS)) return undefined;
    return agriPlan(typeId, { age_bit: false });
  }

  // Azaleas are planted like saplings but have no age_bit state.
  if (AGRI_AZALEA_ITEMS.has(itemId)) {
    if (!agriSupportIn(context, 0, 0, AGRI_SOIL_IDS)) return undefined;
    return agriPlan(typeId);
  }

  // Mangrove propagule: mud/sand/clay/dirt; also suitable for underwater planting.
  if (itemId === "minecraft:mangrove_propagule") {
    if (!agriSupportIn(context, 0, 0, AGRI_MANGROVE_GROUND_IDS)) return undefined;
    const target = context.at(0, 0, 0);
    if (target !== undefined && !agriIsAir(target) && !agriIsWaterTarget(target)) return undefined;
    const states = { hanging: false, propagule_stage: 0 };
    if (agriIsWaterTarget(target)) {
      return {
        typeId,
        states,
        replaceWater: true,
        waterlogged: true,
      };
    }
    return agriPlan(typeId, states);
  }

  // Sugar cane places the Bedrock reeds block.
  if (itemId === "minecraft:sugar_cane") {
    if (context.at(0, -1, 0)?.typeId === "minecraft:reeds") return agriPlan(typeId, { age: 0 });
    if (!agriSupportIn(context, 0, 0, AGRI_SUGAR_GROUND_IDS)) return undefined;
    for (const side of AGRI_COCOA_SIDES) {
      if (agriConduitWater(context.at(side.dx, -1, side.dz))) {
        return agriPlan(typeId, { age: 0 });
      }
    }
    return undefined;
  }

  if (itemId === "minecraft:bamboo") {
    if (!agriSupportIn(context, 0, 0, AGRI_BAMBOO_GROUND_IDS)) return undefined;
    return agriPlan(typeId, {
      age_bit: false,
    });
  }

  if (itemId === "minecraft:cactus") {
    if (!agriSupportIn(context, 0, 0, AGRI_SAND_IDS) && context.at(0, -1, 0)?.typeId !== "minecraft:cactus") return undefined;
    for (const side of AGRI_COCOA_SIDES) {
      const neighbor = context.at(side.dx, 0, side.dz);
      if (neighbor === undefined || !AGRI_CACTUS_CLEAR_IDS.has(neighbor.typeId)) {
        return undefined;
      }
    }
    return agriPlan(typeId, { age: 0 });
  }

  // Crops and stems require farmland.
  if (AGRI_CROP_ITEMS.has(itemId)) {
    if (!agriSupportIn(context, 0, 0, AGRI_FARMLAND_ONLY_IDS)) return undefined;
    return agriPlan(typeId, { growth: 0 });
  }

  if (itemId === "minecraft:nether_wart") {
    if (!agriSupportIn(context, 0, 0, AGRI_SOUL_SAND_ONLY_IDS)) return undefined;
    return agriPlan(typeId, { age: 0 });
  }

  if (itemId === "minecraft:cocoa_beans") {
    for (const side of AGRI_COCOA_ORDERS[facing]) {
      const support = context.at(side.dx, 0, side.dz);
      if (support !== undefined && AGRI_JUNGLE_LOG_IDS.has(support.typeId)) {
        return agriPlan(typeId, { age: 0, direction: side.direction });
      }
    }
    return undefined;
  }

  // Small mushrooms need a solid floor and total light level at most 12.
  if (AGRI_MUSHROOM_ITEMS.has(itemId)) {
    if (!agriSupportIn(context, 0, 0, AGRI_SOLID_GROUND_IDS)) return undefined;
    const target = context.at(0, 0, 0);
    if (target === undefined) return undefined;
    const base = context.at(0, -1, 0)?.typeId;
    if (base === "minecraft:mycelium" || base === "minecraft:podzol" ||
        base === "minecraft:crimson_nylium" || base === "minecraft:warped_nylium") return agriPlan(typeId);
    const light = target.light;
    if (light === undefined || !Number.isFinite(light) || light < 0 || light > 12) return undefined;
    return agriPlan(typeId);
  }

  if (itemId === "minecraft:crimson_fungus") {
    if (!agriSupportIn(context, 0, 0, AGRI_CRIMSON_GROUND_IDS)) return undefined;
    return agriPlan(typeId);
  }

  if (itemId === "minecraft:warped_fungus") {
    if (!agriSupportIn(context, 0, 0, AGRI_WARPED_GROUND_IDS)) return undefined;
    return agriPlan(typeId);
  }

  // Flowers with specific attachment, substrate or horizontal orientation.
  if (itemId === "minecraft:spore_blossom") {
    return agriSupportIn(context, 0, 0, AGRI_SOLID_GROUND_IDS, 1) ? agriPlan(typeId) : undefined;
  }
  if (itemId === "minecraft:chorus_flower") {
    const floor = context.at(0, -1, 0)?.typeId;
    return floor === "minecraft:end_stone" || floor === "minecraft:chorus_plant" ? agriPlan(typeId) : undefined;
  }
  if (itemId === "minecraft:cactus_flower") {
    const floor = context.at(0, -1, 0)?.typeId;
    return floor === "minecraft:cactus" || agriSupportIn(context, 0, 0, AGRI_SOLID_GROUND_IDS)
      ? agriPlan(typeId) : undefined;
  }
  if (itemId === "minecraft:short_dry_grass" || itemId === "minecraft:tall_dry_grass") {
    return agriSupportIn(context, 0, 0, AGRI_DEADBUSH_GROUND_IDS) ? agriPlan(typeId) : undefined;
  }
  if (itemId === "minecraft:pink_petals" || itemId === "minecraft:wildflowers") {
    const direction = facing === "up" || facing === "down" ? context.horizontal : facing;
    return agriSupportIn(context, 0, 0, AGRI_SOIL_IDS)
      ? agriPlan(typeId, { "minecraft:cardinal_direction": direction, growth: 0 })
      : undefined;
  }

  // Single-block flowers and short plants.
  if (AGRI_SMALL_FLOWER_ITEMS.has(itemId) || AGRI_SINGLE_GRASS_ITEMS.has(itemId)) {
    if (!agriSupportIn(context, 0, 0, AGRI_SOIL_IDS)) return undefined;
    return agriPlan(typeId);
  }

  if (itemId === "minecraft:deadbush") {
    if (!agriSupportIn(context, 0, 0, AGRI_DEADBUSH_GROUND_IDS)) return undefined;
    return agriPlan(typeId);
  }

  // Two-block plants need soil below and a loaded air cell above for the upper half.
  if (AGRI_TALL_PLANT_ITEMS.has(itemId)) {
    if (!agriSupportIn(context, 0, 0, AGRI_SOIL_IDS)) return undefined;
    if (!agriIsAir(context.at(0, 1, 0))) return undefined;
    return agriTallPlantPlan(typeId);
  }

  if (itemId === "minecraft:sweet_berries") {
    if (!agriSupportIn(context, 0, 0, AGRI_BERRY_GROUND_IDS)) return undefined;
    return agriPlan(typeId, { growth: 0 });
  }

  // Glow berries hang from a full ceiling block.
  if (itemId === "minecraft:glow_berries") {
    if (!agriSupportIn(context, 0, 0, AGRI_SOLID_GROUND_IDS, 1)) return undefined;
    // The engine initializes a random growth age as the vine attaches.
    return agriPlan(typeId);
  }

  // Aquatic plants replace the water cell and stay waterlogged.
  if (
    itemId === "minecraft:kelp" ||
    itemId === "minecraft:seagrass" ||
    itemId === "minecraft:sea_pickle"
  ) {
    const target = context.at(0, 0, 0);
    if (!agriIsWaterTarget(target)) return undefined;
    if (!agriSupportIn(context, 0, 0, AGRI_AQUATIC_FLOOR_IDS)) return undefined;
    if (itemId === "minecraft:kelp") {
      return agriWaterPlantPlan(typeId, { kelp_age: 0 });
    }
    if (itemId === "minecraft:seagrass") {
      return agriWaterPlantPlan(typeId, { sea_grass_type: "default" });
    }
    return agriWaterPlantPlan(typeId, { cluster_count: 0, dead_bit: false });
  }

  if (itemId === "minecraft:waterlily") {
    const target = context.at(0, 0, 0);
    const below = context.at(0, -1, 0);
    if (target === undefined || below === undefined) return undefined;
    if (!agriIsAir(target)) return undefined;
    if (!agriIsWaterOrIce(below) || (below.states?.liquid_depth ?? 0) !== 0) return undefined;
    return agriPlan(typeId);
  }

  return undefined;
}
