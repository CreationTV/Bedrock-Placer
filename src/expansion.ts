import { pillarAxisForFacing, type Facing } from "./directions.js";
import type { BlockPlan, PlacementContext } from "./registry.js";

type ExpansionHorizontal = "north" | "south" | "west" | "east";

const EXPANSION_BATCH_ONE_BASE_IDS = [
  "minecraft:slime",
  "minecraft:honey_block",
  "minecraft:honeycomb_block",
  "minecraft:snow",
  "minecraft:ice",
  "minecraft:magma",
  "minecraft:soul_sand",
  "minecraft:soul_soil",
  "minecraft:mud",
  "minecraft:dirt_with_roots",
  "minecraft:crimson_nylium",
  "minecraft:warped_nylium",
  "minecraft:nether_wart_block",
  "minecraft:warped_wart_block",
  "minecraft:dried_kelp_block",
  "minecraft:resin_block",
  "minecraft:chiseled_resin_bricks",
  "minecraft:bamboo_mosaic",
  "minecraft:poplar_planks",
  "minecraft:poplar_log",
  "minecraft:poplar_wood",
  "minecraft:stripped_poplar_log",
  "minecraft:stripped_poplar_wood",
  "minecraft:crafting_table",
  "minecraft:cartography_table",
  "minecraft:smithing_table",
  "minecraft:fletching_table",
  "minecraft:sculk",
  "minecraft:sulfur",
  "minecraft:polished_sulfur",
  "minecraft:sulfur_bricks",
  "minecraft:chiseled_sulfur",
  "minecraft:cinnabar",
  "minecraft:polished_cinnabar",
  "minecraft:cinnabar_bricks",
  "minecraft:chiseled_cinnabar",
] as const;

const EXPANSION_WAXED_COPPER_IDS = [
  "minecraft:waxed_copper",
  "minecraft:waxed_exposed_copper",
  "minecraft:waxed_weathered_copper",
  "minecraft:waxed_oxidized_copper",
  "minecraft:waxed_cut_copper",
  "minecraft:waxed_exposed_cut_copper",
  "minecraft:waxed_weathered_cut_copper",
  "minecraft:waxed_oxidized_cut_copper",
] as const;

const EXPANSION_CHISELED_COPPER_IDS = [
  "minecraft:chiseled_copper",
  "minecraft:exposed_chiseled_copper",
  "minecraft:weathered_chiseled_copper",
  "minecraft:oxidized_chiseled_copper",
  "minecraft:waxed_chiseled_copper",
  "minecraft:waxed_exposed_chiseled_copper",
  "minecraft:waxed_weathered_chiseled_copper",
  "minecraft:waxed_oxidized_chiseled_copper",
] as const;

const EXPANSION_POPLAR_PILLAR_IDS = [
  "minecraft:poplar_log",
  "minecraft:poplar_wood",
  "minecraft:stripped_poplar_log",
  "minecraft:stripped_poplar_wood",
] as const;

const EXPANSION_COPPER_VARIANTS = [
  "copper",
  "exposed_copper",
  "weathered_copper",
  "oxidized_copper",
  "waxed_copper",
  "waxed_exposed_copper",
  "waxed_weathered_copper",
  "waxed_oxidized_copper",
] as const;

const EXPANSION_COPPER_CHEST_IDS = EXPANSION_COPPER_VARIANTS.map(
  (variant) => `minecraft:${variant}_chest`,
);
const EXPANSION_COPPER_BULB_IDS = EXPANSION_COPPER_VARIANTS.map(
  (variant) => `minecraft:${variant}_bulb`,
);
const EXPANSION_COPPER_GRATE_IDS = EXPANSION_COPPER_VARIANTS.map(
  (variant) => `minecraft:${variant}_grate`,
);

const EXPANSION_GLAZED_COLORS = [
  "white",
  "orange",
  "magenta",
  "light_blue",
  "yellow",
  "lime",
  "pink",
  "gray",
  "silver",
  "cyan",
  "purple",
  "blue",
  "brown",
  "green",
  "red",
  "black",
] as const;
const EXPANSION_GLAZED_TERRACOTTA_IDS = EXPANSION_GLAZED_COLORS.map(
  (color) => `minecraft:${color}_glazed_terracotta`,
);

const EXPANSION_PUMPKIN_IDS = [
  "minecraft:pumpkin",
  "minecraft:carved_pumpkin",
  "minecraft:lit_pumpkin",
] as const;

const EXPANSION_PISTON_IDS = [
  "minecraft:piston",
  "minecraft:sticky_piston",
] as const;

const EXPANSION_STANDARD_SIX_WAY_IDS = [
  "minecraft:dispenser",
  "minecraft:dropper",
  "minecraft:barrel",
] as const;

const EXPANSION_FURNACE_IDS = [
  "minecraft:furnace",
  "minecraft:blast_furnace",
  "minecraft:smoker",
] as const;

const EXPANSION_CHEST_IDS = [
  "minecraft:chest",
  "minecraft:trapped_chest",
  ...EXPANSION_COPPER_CHEST_IDS,
  "minecraft:ender_chest",
] as const;

const EXPANSION_ANVIL_IDS = [
  "minecraft:anvil",
  "minecraft:chipped_anvil",
  "minecraft:damaged_anvil",
] as const;

const EXPANSION_LEAVES_IDS = [
  "minecraft:oak_leaves",
  "minecraft:spruce_leaves",
  "minecraft:birch_leaves",
  "minecraft:jungle_leaves",
  "minecraft:acacia_leaves",
  "minecraft:dark_oak_leaves",
  "minecraft:mangrove_leaves",
  "minecraft:cherry_leaves",
  "minecraft:pale_oak_leaves",
  "minecraft:azalea_leaves",
  "minecraft:azalea_leaves_flowered",
  "minecraft:orange_poplar_leaves",
  "minecraft:red_poplar_leaves",
  "minecraft:yellow_poplar_leaves",
] as const;

const EXPANSION_SPONGE_IDS = [
  "minecraft:sponge",
  "minecraft:wet_sponge",
] as const;

const EXPANSION_MUSHROOM_IDS = [
  "minecraft:brown_mushroom_block",
  "minecraft:red_mushroom_block",
  "minecraft:mushroom_stem",
] as const;

const EXPANSION_STATELESS_DEFAULT_IDS = [
  ...EXPANSION_BATCH_ONE_BASE_IDS.filter(
    (id) => !(EXPANSION_POPLAR_PILLAR_IDS as readonly string[]).includes(id),
  ),
  ...EXPANSION_WAXED_COPPER_IDS,
  ...EXPANSION_CHISELED_COPPER_IDS,
  "minecraft:redstone_lamp",
  ...EXPANSION_COPPER_BULB_IDS,
  "minecraft:target",
  "minecraft:noteblock",
  "minecraft:lodestone",
  "minecraft:respawn_anchor",
  ...EXPANSION_SPONGE_IDS,
  ...EXPANSION_MUSHROOM_IDS,
  ...EXPANSION_COPPER_GRATE_IDS,
];

const EXPANSION_CARDINAL_IDS = [
  ...EXPANSION_PUMPKIN_IDS,
  ...EXPANSION_FURNACE_IDS,
  ...EXPANSION_CHEST_IDS,
  ...EXPANSION_ANVIL_IDS,
] as const;

export const EXPANSION_IDS: readonly string[] = Object.freeze([
  ...EXPANSION_BATCH_ONE_BASE_IDS,
  ...EXPANSION_WAXED_COPPER_IDS,
  ...EXPANSION_CHISELED_COPPER_IDS,
  ...EXPANSION_PUMPKIN_IDS,
  ...EXPANSION_GLAZED_TERRACOTTA_IDS,
  ...EXPANSION_PISTON_IDS,
  "minecraft:observer",
  ...EXPANSION_STANDARD_SIX_WAY_IDS,
  "mineblyat:placer",
  ...EXPANSION_FURNACE_IDS,
  ...EXPANSION_CHEST_IDS,
  "minecraft:hopper",
  ...EXPANSION_ANVIL_IDS,
  "minecraft:redstone_lamp",
  ...EXPANSION_COPPER_BULB_IDS,
  "minecraft:target",
  "minecraft:noteblock",
  "minecraft:lodestone",
  "minecraft:respawn_anchor",
  ...EXPANSION_LEAVES_IDS,
  ...EXPANSION_SPONGE_IDS,
  ...EXPANSION_MUSHROOM_IDS,
  ...EXPANSION_COPPER_GRATE_IDS,
]);

const EXPANSION_ID_SET: ReadonlySet<string> = new Set(EXPANSION_IDS);
const EXPANSION_PILLAR_ID_SET: ReadonlySet<string> = new Set(EXPANSION_POPLAR_PILLAR_IDS);
const EXPANSION_GLAZED_ID_SET: ReadonlySet<string> = new Set(EXPANSION_GLAZED_TERRACOTTA_IDS);
const EXPANSION_STANDARD_SIX_WAY_ID_SET: ReadonlySet<string> = new Set(EXPANSION_STANDARD_SIX_WAY_IDS);
const EXPANSION_CARDINAL_ID_SET: ReadonlySet<string> = new Set(EXPANSION_CARDINAL_IDS);
const EXPANSION_LEAVES_ID_SET: ReadonlySet<string> = new Set(EXPANSION_LEAVES_IDS);

// Bedrock's ordinary facing_direction encoding (used by dispensers, droppers,
// barrels, hoppers' horizontal values and glazed terracotta).
const EXPANSION_FACING_DIRECTION_NUMBERS: Readonly<Record<Facing, number>> = Object.freeze({
  down: 0,
  up: 1,
  north: 2,
  south: 3,
  west: 4,
  east: 5,
});

// Bedrock piston heads extend opposite the standard horizontal facing encoding.
const EXPANSION_PISTON_FACING_NUMBERS: Readonly<Record<Facing, number>> = Object.freeze({
  down: 0,
  up: 1,
  south: 2,
  north: 3,
  east: 4,
  west: 5,
});

// A hopper can only point down or sideways; placing one upward still targets
// the block below, while horizontal values keep the ordinary encoding.
const EXPANSION_HOPPER_FACING_NUMBERS: Readonly<Record<Facing, number>> = Object.freeze({
  down: 0,
  up: 0,
  north: 2,
  south: 3,
  west: 4,
  east: 5,
});

function expansionIsHorizontal(facing: Facing | undefined): facing is ExpansionHorizontal {
  return facing === "north" || facing === "south" || facing === "west" || facing === "east";
}

function expansionHorizontalDirection(
  facing: Facing,
  context?: PlacementContext,
): ExpansionHorizontal {
  if (expansionIsHorizontal(facing)) return facing;
  const supplied = context?.horizontal;
  return expansionIsHorizontal(supplied) ? supplied : "north";
}

export function expansionPlan(
  itemId: string,
  facing: Facing,
  context?: PlacementContext,
): BlockPlan | undefined {
  if (!EXPANSION_ID_SET.has(itemId)) return undefined;

  if (EXPANSION_PILLAR_ID_SET.has(itemId)) {
    return { typeId: itemId, states: { pillar_axis: pillarAxisForFacing(facing) } };
  }

  if (EXPANSION_LEAVES_ID_SET.has(itemId)) {
    return { typeId: itemId, states: { persistent_bit: true } };
  }

  if (EXPANSION_GLAZED_ID_SET.has(itemId)) {
    const horizontal = expansionHorizontalDirection(facing, context);
    return {
      typeId: itemId,
      states: { facing_direction: EXPANSION_FACING_DIRECTION_NUMBERS[horizontal] },
    };
  }

  if (itemId === "minecraft:piston" || itemId === "minecraft:sticky_piston") {
    return {
      typeId: itemId,
      states: { facing_direction: EXPANSION_PISTON_FACING_NUMBERS[facing] },
    };
  }

  if (itemId === "minecraft:observer") {
    return { typeId: itemId, states: { "minecraft:facing_direction": facing } };
  }

  if (EXPANSION_STANDARD_SIX_WAY_ID_SET.has(itemId)) {
    return {
      typeId: itemId,
      states: { facing_direction: EXPANSION_FACING_DIRECTION_NUMBERS[facing] },
    };
  }

  if (itemId === "minecraft:hopper") {
    return { typeId: itemId, states: { facing_direction: EXPANSION_HOPPER_FACING_NUMBERS[facing] } };
  }

  if (itemId === "mineblyat:placer") {
    return {
      typeId: itemId,
      states: {
        "minecraft:facing_direction": facing,
        "mineblyat:horizontal": expansionHorizontalDirection(facing, context),
      },
    };
  }

  if (EXPANSION_CARDINAL_ID_SET.has(itemId)) {
    return {
      typeId: itemId,
      states: { "minecraft:cardinal_direction": expansionHorizontalDirection(facing, context) },
    };
  }

  return { typeId: itemId };
}
