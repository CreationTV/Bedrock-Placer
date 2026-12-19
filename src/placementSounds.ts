/**
 * BDS 1.26.51.1 vanilla resource pack block sound groups.
 * Events & parameter ranges: Mojang/bedrock-samples v1.26.50.4,
 * resource_pack/sounds.json, block_sounds.<group>.events.place.
 * Grass and seaLantern use legacy keys. Brick uses the stone default.
 * Terracotta inherits stone. Glass also plays place.stone on placement.
 * Only sound event names are referenced. Audio comes from the client.
 */
type PlacementVoice = readonly [event: string, low: number, high: number, volume: number];
const placementVoices = new Map<string, PlacementVoice>();

function registerPlacementSound(voice: PlacementVoice, ids: string): void {
  for (const id of ids.trim().split(/\s+/)) placementVoices.set("minecraft:" + id, voice);
}

registerPlacementSound(["block.bamboo_sapling.place", 0.8, 1, 1], "bamboo_sapling cherry_sapling");
registerPlacementSound(["block.cactus_flower.place", 0.8, 0.8, 1], "cactus_flower");
registerPlacementSound(["block.cinnabar.place", 0.8, 0.8, 1], `
  chiseled_cinnabar cinnabar cinnabar_bricks polished_cinnabar
`);
registerPlacementSound(["block.mud.place", 0.8, 1, 0.25], "mud");
registerPlacementSound(["block.mud_bricks.place", 0.6, 0.8, 0.3], "mud_bricks");
registerPlacementSound(["block.packed_mud.place", 0.8, 1, 0.25], "packed_mud");
registerPlacementSound(["block.poplar_leaves.place", 0.8, 0.8, 1], `
  orange_poplar_leaves red_poplar_leaves yellow_poplar_leaves
`);
registerPlacementSound(["block.red_shrub.place", 0.8, 0.8, 1], "red_shrub");
registerPlacementSound(["block.resin.place", 0.8, 0.8, 1], "resin_block");
registerPlacementSound(["block.resin_brick.place", 0.8, 0.8, 1], "chiseled_resin_bricks resin_bricks");
registerPlacementSound(["block.sulfur.place", 0.8, 0.8, 1], `
  chiseled_sulfur polished_sulfur sulfur sulfur_bricks
`);
registerPlacementSound(["block.sweet_berry_bush.place", 0.8, 1, 1], "firefly_bush sweet_berry_bush");
registerPlacementSound(["place.amethyst_block", 0.8, 0.8, 1], "amethyst_block");
registerPlacementSound(["place.ancient_debris", 0.8, 1, 1], "ancient_debris");
registerPlacementSound(["place.azalea", 0.8, 1, 1], "azalea flowering_azalea");
registerPlacementSound(["place.azalea_leaves", 0.8, 1, 1], "azalea_leaves azalea_leaves_flowered");
registerPlacementSound(["place.bamboo_wood", 0.8, 0.8, 1], `
  bamboo_block bamboo_mosaic bamboo_planks stripped_bamboo_block
`);
registerPlacementSound(["place.basalt", 0.8, 1, 1], "basalt polished_basalt smooth_basalt");
registerPlacementSound(["place.bone_block", 0.8, 1, 1], "bone_block");
registerPlacementSound(["place.calcite", 1, 1, 1], "calcite");
registerPlacementSound(["place.cave_vines", 0.8, 1, 1], "cave_vines");
registerPlacementSound(["place.cherry_leaves", 1, 1, 1], "cherry_leaves");
registerPlacementSound(["place.cherry_wood", 0.8, 0.8, 1], `
  cherry_log cherry_planks cherry_wood stripped_cherry_log stripped_cherry_wood
`);
registerPlacementSound(["place.cloth", 0.8, 1, 1], `
  black_wool blue_wool brown_wool cactus cyan_wool gray_wool green_wool light_blue_wool
  light_gray_wool lime_wool magenta_wool orange_wool pink_wool purple_wool red_wool white_wool
  yellow_wool
`);
registerPlacementSound(["place.copper", 0.8, 1, 1], `
  chiseled_copper copper_block copper_chest cut_copper exposed_chiseled_copper exposed_copper
  exposed_copper_chest exposed_cut_copper oxidized_chiseled_copper oxidized_copper
  oxidized_copper_chest oxidized_cut_copper waxed_chiseled_copper waxed_copper
  waxed_copper_chest waxed_cut_copper waxed_exposed_chiseled_copper waxed_exposed_copper
  waxed_exposed_copper_chest waxed_exposed_cut_copper waxed_oxidized_chiseled_copper
  waxed_oxidized_copper waxed_oxidized_copper_chest waxed_oxidized_cut_copper
  waxed_weathered_chiseled_copper waxed_weathered_copper waxed_weathered_copper_chest
  waxed_weathered_cut_copper weathered_chiseled_copper weathered_copper weathered_copper_chest
  weathered_cut_copper
`);
registerPlacementSound(["place.copper_bulb", 0.8, 0.8, 1], `
  copper_bulb exposed_copper_bulb oxidized_copper_bulb waxed_copper_bulb
  waxed_exposed_copper_bulb waxed_oxidized_copper_bulb waxed_weathered_copper_bulb
  weathered_copper_bulb
`);
registerPlacementSound(["place.copper_grate", 0.8, 0.8, 1], `
  copper_grate exposed_copper_grate oxidized_copper_grate waxed_copper_grate
  waxed_exposed_copper_grate waxed_oxidized_copper_grate waxed_weathered_copper_grate
  weathered_copper_grate
`);
registerPlacementSound(["place.coral", 0.8, 1, 1], "honeycomb_block");
registerPlacementSound(["place.deepslate", 0.8, 1, 1], `
  cobbled_deepslate deepslate deepslate_coal_ore deepslate_copper_ore deepslate_diamond_ore
  deepslate_emerald_ore deepslate_gold_ore deepslate_iron_ore deepslate_lapis_ore
  deepslate_redstone_ore polished_deepslate
`);
registerPlacementSound(["place.deepslate_bricks", 0.8, 1, 1], `
  chiseled_deepslate cracked_deepslate_bricks cracked_deepslate_tiles deepslate_bricks
  deepslate_tiles
`);
registerPlacementSound(["place.dripstone_block", 1, 1, 1], "dripstone_block");
registerPlacementSound(["place.froglight", 1, 1, 1], `
  ochre_froglight pearlescent_froglight verdant_froglight
`);
registerPlacementSound(["place.fungus", 0.8, 1, 1], "crimson_fungus warped_fungus");
registerPlacementSound(["place.grass", 0.8, 1, 0.8], `
  acacia_leaves acacia_sapling allium azure_bluet birch_leaves birch_sapling blue_orchid
  brown_mushroom bush carrots closed_eyeblossom cornflower dandelion dark_oak_leaves
  dark_oak_sapling deadbush dried_kelp_block fern golden_dandelion grass_block hay_block
  jungle_leaves jungle_sapling kelp large_fern lilac lily_of_the_valley mangrove_leaves
  mangrove_propagule mycelium oak_leaves oak_sapling open_eyeblossom orange_tulip oxeye_daisy
  pale_oak_leaves pale_oak_sapling peony pink_tulip pitcher_crop pitcher_plant poplar_sapling
  poppy potatoes red_mushroom red_tulip reeds rose_bush seagrass short_dry_grass short_grass
  spruce_leaves spruce_sapling sunflower tall_dry_grass tall_grass target torchflower
  torchflower_crop waterlily wheat white_tulip wither_rose
`);
registerPlacementSound(["place.gravel", 0.8, 1, 1], "clay coarse_dirt dirt gravel podzol");
registerPlacementSound(["place.hanging_roots", 0.8, 1, 1], "dirt_with_roots");
registerPlacementSound(["place.honey_block", 0.8, 1, 1], "honey_block");
registerPlacementSound(["place.iron", 0.8, 0.8, 1], "iron_block");
registerPlacementSound(["place.lodestone", 0.8, 1, 1], "lodestone");
registerPlacementSound(["place.moss", 1, 1, 0.93], "moss_block pale_moss_block");
registerPlacementSound(["place.nether_brick", 0.8, 1, 1], `
  chiseled_nether_bricks cracked_nether_bricks nether_brick red_nether_brick
`);
registerPlacementSound(["place.nether_gold_ore", 0.8, 1, 1], "nether_gold_ore quartz_ore");
registerPlacementSound(["place.nether_wart", 0.8, 1, 0.7], `
  nether_wart nether_wart_block warped_wart_block
`);
registerPlacementSound(["place.nether_wood", 0.8, 0.8, 1], "crimson_planks warped_planks");
registerPlacementSound(["place.netherite", 0.8, 1, 1], "netherite_block");
registerPlacementSound(["place.netherrack", 0.8, 1, 1], "netherrack");
registerPlacementSound(["place.nylium", 0.8, 0.8, 1], "crimson_nylium warped_nylium");
registerPlacementSound(["place.pink_petals", 1, 1, 1], "pink_petals wildflowers");
registerPlacementSound(["place.sand", 0.8, 1, 1], `
  black_concrete_powder blue_concrete_powder brown_concrete_powder cyan_concrete_powder
  gray_concrete_powder green_concrete_powder light_blue_concrete_powder
  light_gray_concrete_powder lime_concrete_powder magenta_concrete_powder
  orange_concrete_powder pink_concrete_powder purple_concrete_powder red_concrete_powder
  red_sand sand white_concrete_powder yellow_concrete_powder
`);
registerPlacementSound(["place.sculk", 0.8, 1, 1], "sculk");
registerPlacementSound(["place.shroomlight", 0.8, 1, 1], "shroomlight");
registerPlacementSound(["place.slime.big", 0.8, 1, 1], "sea_pickle slime");
registerPlacementSound(["place.snow", 0.8, 1, 1], "snow");
registerPlacementSound(["place.soul_sand", 0.8, 1, 1], "soul_sand");
registerPlacementSound(["place.soul_soil", 0.8, 1, 1], "soul_soil");
registerPlacementSound(["place.sponge", 0.8, 0.8, 1], "sponge");
registerPlacementSound(["place.spore_blossom", 0.8, 1, 1], "spore_blossom");
registerPlacementSound(["place.stem", 0.8, 1, 1], `
  crimson_hyphae crimson_stem stripped_crimson_hyphae stripped_crimson_stem
  stripped_warped_hyphae stripped_warped_stem warped_hyphae warped_stem
`);
registerPlacementSound(["place.stone", 0.8, 1, 1], `
  andesite black_concrete black_glazed_terracotta black_stained_glass black_terracotta
  blackstone blast_furnace blue_concrete blue_glazed_terracotta blue_ice blue_stained_glass
  blue_terracotta brick_block brown_concrete brown_glazed_terracotta brown_stained_glass
  brown_terracotta chiseled_polished_blackstone chiseled_quartz_block chiseled_red_sandstone
  chiseled_sandstone chiseled_stone_bricks chorus_flower coal_block coal_ore cobblestone
  copper_ore cracked_polished_blackstone_bricks cracked_stone_bricks crying_obsidian
  cut_red_sandstone cut_sandstone cyan_concrete cyan_glazed_terracotta cyan_stained_glass
  cyan_terracotta dark_prismarine diamond_ore diorite dispenser dropper emerald_ore end_bricks
  end_stone ender_chest furnace gilded_blackstone glass glowstone gold_ore granite
  gray_concrete gray_glazed_terracotta gray_stained_glass gray_terracotta green_concrete
  green_glazed_terracotta green_stained_glass green_terracotta hardened_clay ice iron_ore
  lapis_block lapis_ore light_blue_concrete light_blue_glazed_terracotta
  light_blue_stained_glass light_blue_terracotta light_gray_concrete light_gray_stained_glass
  light_gray_terracotta lime_concrete lime_glazed_terracotta lime_stained_glass
  lime_terracotta magenta_concrete magenta_glazed_terracotta magenta_stained_glass
  magenta_terracotta magma mossy_cobblestone mossy_stone_bricks obsidian orange_concrete
  orange_glazed_terracotta orange_stained_glass orange_terracotta packed_ice pink_concrete
  pink_glazed_terracotta pink_stained_glass pink_terracotta piston polished_andesite
  polished_blackstone polished_blackstone_bricks polished_diorite polished_granite prismarine
  prismarine_bricks purple_concrete purple_glazed_terracotta purple_stained_glass
  purple_terracotta purpur_block purpur_pillar quartz_block quartz_bricks quartz_pillar
  raw_copper_block raw_gold_block raw_iron_block red_concrete red_glazed_terracotta
  red_sandstone red_stained_glass red_terracotta redstone_block redstone_lamp redstone_ore
  sandstone sea_lantern silver_glazed_terracotta smoker smooth_quartz smooth_red_sandstone
  smooth_sandstone smooth_stone sticky_piston stone stone_bricks tinted_glass white_concrete
  white_glazed_terracotta white_stained_glass white_terracotta yellow_concrete
  yellow_glazed_terracotta yellow_stained_glass yellow_terracotta
`);
registerPlacementSound(["place.stone", 1.2, 1.25, 1], `
  diamond_block emerald_block gold_block hopper observer respawn_anchor
`);
registerPlacementSound(["place.tuff", 0.8, 0.8, 1], "chiseled_tuff tuff");
registerPlacementSound(["place.tuff", 0.96, 0.96, 1], "polished_tuff");
registerPlacementSound(["place.tuff_bricks", 0.8, 0.8, 1], "chiseled_tuff_bricks tuff_bricks");
registerPlacementSound(["place.wet_sponge", 0.8, 0.8, 1], "wet_sponge");
registerPlacementSound(["place.wood", 0.8, 0.8, 1], `
  acacia_log acacia_planks acacia_wood barrel beetroot birch_log birch_planks birch_wood
  bookshelf brown_mushroom_block cartography_table carved_pumpkin chest cocoa crafting_table
  dark_oak_log dark_oak_planks dark_oak_wood fletching_table jungle_log jungle_planks
  jungle_wood lit_pumpkin mangrove_log mangrove_planks mangrove_wood melon_block melon_stem
  mushroom_stem noteblock oak_log oak_planks oak_wood pale_oak_log pale_oak_planks
  pale_oak_wood poplar_log poplar_planks poplar_wood pumpkin pumpkin_stem red_mushroom_block
  smithing_table spruce_log spruce_planks spruce_wood stripped_acacia_log stripped_acacia_wood
  stripped_birch_log stripped_birch_wood stripped_dark_oak_log stripped_dark_oak_wood
  stripped_jungle_log stripped_jungle_wood stripped_mangrove_log stripped_mangrove_wood
  stripped_oak_log stripped_oak_wood stripped_pale_oak_log stripped_pale_oak_wood
  stripped_poplar_log stripped_poplar_wood stripped_spruce_log stripped_spruce_wood
  trapped_chest
`);
registerPlacementSound(["random.anvil_land", 0.8, 1, 0.5], "anvil chipped_anvil damaged_anvil");

/** Choose the same pitch interval as the block's placement event. */
export function placementSoundFor(typeId: string, random = Math.random) {
  const voice = placementVoices.get(typeId === "mineblyat:placer" ? "minecraft:stone" : typeId);
  if (!voice) return undefined;
  const [event, low, high, volume] = voice;
  return { event, volume, pitch: low === high ? low : low + (high - low) * random() };
}
