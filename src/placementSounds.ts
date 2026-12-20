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

/**
 * Vanilla block breaking sounds used by the Destroyer.
 *
 * Generated from the client metadata shipped with the game, not from audio files.
 * Blocks: BDS 1.26.51.1 vanilla and chemistry resource packs' blocks.json.
 * Events and pitch/volume: Mojang/bedrock-samples v1.26.50.4 sounds.json
 * block_sounds.<group>.events.break and sound_definitions.json.
 * A group's own pitch/volume are defaults for fields its event omits; they are not multipliers.
 * Missing groups inherit through `base`; decorated pots use their `break_pot` event.
 * Only sound event identifiers and parameters are referenced. Audio comes from the client.
 */
type BreakingVoice = readonly [event: string, low: number, high: number, volume: number];
const breakingVoices = new Map<string, BreakingVoice>();
const breakingFallbackVoice: BreakingVoice = ["dig.stone", 0.8, 1, 1];

function registerBreakingSound(voice: BreakingVoice, ids: string): void {
  for (const id of ids.trim().split(/\s+/)) breakingVoices.set("minecraft:" + id, voice);
}

registerBreakingSound(["block.bamboo_sapling.break", 0.8, 1, 1], "bamboo_sapling cherry_sapling");
registerBreakingSound(["block.bamboo.break", 0.8, 1, 1], "bamboo");
registerBreakingSound(["block.cactus_flower.break", 0.8, 0.8, 1], "cactus_flower");
registerBreakingSound(["block.cinnabar.break", 0.8, 0.8, 1], `
  chiseled_cinnabar cinnabar cinnabar_brick_double_slab cinnabar_brick_slab cinnabar_brick_stairs
  cinnabar_brick_wall cinnabar_bricks cinnabar_double_slab cinnabar_slab cinnabar_stairs cinnabar_wall
  polished_cinnabar polished_cinnabar_double_slab polished_cinnabar_slab polished_cinnabar_stairs
  polished_cinnabar_wall
`);
registerBreakingSound(["block.copper_golem_statue.break", 1, 1, 1], `
  copper_golem_statue exposed_copper_golem_statue oxidized_copper_golem_statue
  waxed_copper_golem_statue waxed_exposed_copper_golem_statue waxed_oxidized_copper_golem_statue
  waxed_weathered_copper_golem_statue weathered_copper_golem_statue
`);
registerBreakingSound(["block.creaking_heart.break", 0.8, 0.8, 0.5], "creaking_heart");
registerBreakingSound(["block.dried_ghast.break", 0.96, 0.96, 0.8], "dried_ghast");
registerBreakingSound(["block.itemframe.break", 0.8, 1, 1], "frame glow_frame");
registerBreakingSound(["block.lantern.break", 0.8, 1, 1], `
  copper_lantern exposed_copper_lantern lantern oxidized_copper_lantern soul_lantern
  waxed_copper_lantern waxed_exposed_copper_lantern waxed_oxidized_copper_lantern
  waxed_weathered_copper_lantern weathered_copper_lantern
`);
registerBreakingSound(["block.leaf_litter.break", 0.8, 0.8, 1], "leaf_litter");
registerBreakingSound(["block.mangrove_roots.break", 0.8, 1, 0.4], "mangrove_roots");
registerBreakingSound(["block.mob_spawner.break", 0.8, 0.8, 1], "mob_spawner");
registerBreakingSound(["block.mud_bricks.break", 0.8, 1, 0.5], `
  mud_brick_double_slab mud_brick_slab mud_brick_stairs mud_brick_wall mud_bricks
`);
registerBreakingSound(["block.mud.break", 0.8, 1, 0.4], "mud");
registerBreakingSound(["block.muddy_mangrove_roots.break", 0.8, 1, 0.4], "muddy_mangrove_roots");
registerBreakingSound(["block.packed_mud.break", 0.8, 1, 0.4], "packed_mud");
registerBreakingSound(["block.poplar_leaves.break", 1.2, 1.2, 0.8], `
  orange_poplar_leaves red_poplar_leaves yellow_poplar_leaves
`);
registerBreakingSound(["block.potent_sulfur.break", 0.8, 0.8, 1], "potent_sulfur");
registerBreakingSound(["block.red_shrub.break", 1.2, 1.2, 0.8], "red_shrub");
registerBreakingSound(["block.resin_brick.break", 0.8, 0.8, 1], `
  chiseled_resin_bricks resin_brick_double_slab resin_brick_slab resin_brick_stairs resin_brick_wall
  resin_bricks
`);
registerBreakingSound(["block.resin.break", 0.8, 0.8, 1], "resin_block resin_clump");
registerBreakingSound(["block.scaffolding.break", 0.8, 1, 1], "scaffolding");
registerBreakingSound(["block.shelf_mushroom.break", 1.2, 1.2, 0.8], "shelf_mushroom");
registerBreakingSound(["block.shelf.break", 1, 1, 1], `
  acacia_shelf bamboo_shelf birch_shelf cherry_shelf crimson_shelf dark_oak_shelf jungle_shelf
  mangrove_shelf oak_shelf pale_oak_shelf poplar_shelf spruce_shelf warped_shelf
`);
registerBreakingSound(["block.straw_bed.break", 1.2, 1.2, 0.8], "straw_bed");
registerBreakingSound(["block.sulfur_spike.break", 0.8, 0.8, 1], "sulfur_spike");
registerBreakingSound(["block.sulfur.break", 0.8, 0.8, 1], `
  chiseled_sulfur polished_sulfur polished_sulfur_double_slab polished_sulfur_slab
  polished_sulfur_stairs polished_sulfur_wall sulfur sulfur_brick_double_slab sulfur_brick_slab
  sulfur_brick_stairs sulfur_brick_wall sulfur_bricks sulfur_double_slab sulfur_slab sulfur_stairs
  sulfur_wall
`);
registerBreakingSound(["block.sweet_berry_bush.break", 0.8, 1, 1], "firefly_bush sweet_berry_bush");
registerBreakingSound(["block.weeping_vines.break", 0.8, 1, 1], "twisting_vines weeping_vines");
registerBreakingSound(["break.amethyst_block", 0.8, 0.8, 1], "amethyst_block budding_amethyst");
registerBreakingSound(["break.amethyst_cluster", 1, 1, 1], "amethyst_cluster");
registerBreakingSound(["break.azalea", 0.8, 1, 1], "azalea flowering_azalea");
registerBreakingSound(["break.bamboo_wood", 0.8, 1, 1], `
  bamboo_block bamboo_button bamboo_door bamboo_double_slab bamboo_fence bamboo_fence_gate
  bamboo_mosaic bamboo_mosaic_double_slab bamboo_mosaic_slab bamboo_mosaic_stairs bamboo_planks
  bamboo_pressure_plate bamboo_slab bamboo_stairs bamboo_standing_sign bamboo_trapdoor bamboo_wall_sign
  stripped_bamboo_block
`);
registerBreakingSound(["break.bamboo_wood_hanging_sign", 0.8, 1, 1], "bamboo_hanging_sign");
registerBreakingSound(["break.big_dripleaf", 0.8, 1, 1], "big_dripleaf small_dripleaf_block");
registerBreakingSound(["break.calcite", 1, 1, 1], "calcite");
registerBreakingSound(["break.cherry_leaves", 1, 1, 1], "cherry_leaves");
registerBreakingSound(["break.cherry_wood", 0.8, 1, 1], `
  cherry_button cherry_door cherry_double_slab cherry_fence cherry_fence_gate cherry_log cherry_planks
  cherry_pressure_plate cherry_slab cherry_stairs cherry_standing_sign cherry_trapdoor cherry_wall_sign
  cherry_wood stripped_cherry_log stripped_cherry_wood
`);
registerBreakingSound(["break.cherry_wood_hanging_sign", 0.8, 1, 1], "cherry_hanging_sign");
registerBreakingSound(["break.chiseled_bookshelf", 1, 1, 1], "chiseled_bookshelf");
registerBreakingSound(["break.copper_bulb", 0.8, 0.8, 1], `
  copper_bulb exposed_copper_bulb oxidized_copper_bulb waxed_copper_bulb waxed_exposed_copper_bulb
  waxed_oxidized_copper_bulb waxed_weathered_copper_bulb weathered_copper_bulb
`);
registerBreakingSound(["break.copper_grate", 0.8, 0.8, 1], `
  copper_grate exposed_copper_grate oxidized_copper_grate waxed_copper_grate waxed_exposed_copper_grate
  waxed_oxidized_copper_grate waxed_weathered_copper_grate weathered_copper_grate
`);
registerBreakingSound(["break.decorated_pot", 1, 1, 1], "decorated_pot");
registerBreakingSound(["break.dripstone_block", 1, 1, 1], "dripstone_block");
registerBreakingSound(["break.frog_spawn", 1.2, 1.2, 0.1], "frog_spawn");
registerBreakingSound(["break.froglight", 1, 1, 1], "ochre_froglight pearlescent_froglight verdant_froglight");
registerBreakingSound(["break.hanging_roots", 0.8, 1, 1], "dirt_with_roots hanging_roots");
registerBreakingSound(["break.hanging_sign", 0.8, 1, 1], `
  acacia_hanging_sign birch_hanging_sign dark_oak_hanging_sign jungle_hanging_sign
  mangrove_hanging_sign oak_hanging_sign pale_oak_hanging_sign poplar_hanging_sign spruce_hanging_sign
`);
registerBreakingSound(["break.heavy_core", 0.8, 0.8, 1], "heavy_core");
registerBreakingSound(["break.iron", 0.8, 0.8, 1], `
  heavy_weighted_pressure_plate iron_bars iron_block iron_door iron_trapdoor
`);
registerBreakingSound(["break.large_amethyst_bud", 1, 1, 1], "large_amethyst_bud");
registerBreakingSound(["break.medium_amethyst_bud", 1, 1, 1], "medium_amethyst_bud");
registerBreakingSound(["break.nether_wood", 0.8, 1, 1], `
  crimson_button crimson_door crimson_double_slab crimson_fence crimson_fence_gate crimson_planks
  crimson_pressure_plate crimson_slab crimson_stairs crimson_standing_sign crimson_trapdoor
  crimson_wall_sign warped_button warped_door warped_double_slab warped_fence warped_fence_gate
  warped_planks warped_pressure_plate warped_slab warped_stairs warped_standing_sign warped_trapdoor
  warped_wall_sign
`);
registerBreakingSound(["break.nether_wood_hanging_sign", 0.8, 1, 1], "crimson_hanging_sign warped_hanging_sign");
registerBreakingSound(["break.pink_petals", 1, 1, 1], "pink_petals wildflowers");
registerBreakingSound(["break.pointed_dripstone", 1, 1, 1], "pointed_dripstone");
registerBreakingSound(["break.sculk", 0.8, 1, 1], "sculk");
registerBreakingSound(["break.sculk_catalyst", 0.8, 1, 1], "sculk_catalyst");
registerBreakingSound(["break.sculk_sensor", 0.8, 1, 1], "calibrated_sculk_sensor sculk_sensor");
registerBreakingSound(["break.sculk_shrieker", 0.8, 1, 1], "sculk_shrieker");
registerBreakingSound(["break.sculk_vein", 0.8, 1, 1], "sculk_vein");
registerBreakingSound(["break.small_amethyst_bud", 1, 1, 1], "small_amethyst_bud");
registerBreakingSound(["break.sponge", 0.8, 0.8, 1], "sponge");
registerBreakingSound(["break.spore_blossom", 0.8, 1, 1], "spore_blossom");
registerBreakingSound(["break.suspicious_gravel", 0.8, 1, 1], "suspicious_gravel");
registerBreakingSound(["break.suspicious_sand", 0.8, 1, 1], "suspicious_sand");
registerBreakingSound(["break.tuff", 0.96, 0.96, 1], `
  polished_tuff polished_tuff_double_slab polished_tuff_slab polished_tuff_stairs polished_tuff_wall
`);
registerBreakingSound(["break.web", 1, 1, 1], "web");
registerBreakingSound(["break.wet_sponge", 0.8, 0.8, 1], "wet_sponge");
registerBreakingSound(["dig.ancient_debris", 0.8, 1, 1], "ancient_debris");
registerBreakingSound(["dig.azalea_leaves", 0.8, 1, 1], "azalea_leaves azalea_leaves_flowered");
registerBreakingSound(["dig.basalt", 0.8, 1, 1], "basalt polished_basalt smooth_basalt");
registerBreakingSound(["dig.bone_block", 0.8, 1, 1], "bone_block");
registerBreakingSound(["dig.candle", 1, 1, 1], `
  black_candle blue_candle brown_candle candle cyan_candle gray_candle green_candle light_blue_candle
  light_gray_candle lime_candle magenta_candle orange_candle pink_candle purple_candle red_candle
  white_candle yellow_candle
`);
registerBreakingSound(["dig.cave_vines", 0.8, 1, 1], `
  cave_vines cave_vines_body_with_berries cave_vines_head_with_berries
`);
registerBreakingSound(["dig.chain", 0.8, 1, 1], `
  copper_chain exposed_copper_chain iron_chain oxidized_copper_chain waxed_copper_chain
  waxed_exposed_copper_chain waxed_oxidized_copper_chain waxed_weathered_copper_chain
  weathered_copper_chain
`);
registerBreakingSound(["dig.cloth", 0.8, 1, 1], `
  black_candle_cake black_carpet black_wool black_wool_double_slab black_wool_slab black_wool_stairs
  blue_candle_cake blue_carpet blue_wool blue_wool_double_slab blue_wool_slab blue_wool_stairs
  brown_candle_cake brown_carpet brown_wool brown_wool_double_slab brown_wool_slab brown_wool_stairs
  cactus cake candle_cake cyan_candle_cake cyan_carpet cyan_wool cyan_wool_double_slab cyan_wool_slab
  cyan_wool_stairs gray_candle_cake gray_carpet gray_wool gray_wool_double_slab gray_wool_slab
  gray_wool_stairs green_candle_cake green_carpet green_wool green_wool_double_slab green_wool_slab
  green_wool_stairs light_blue_candle_cake light_blue_carpet light_blue_wool
  light_blue_wool_double_slab light_blue_wool_slab light_blue_wool_stairs light_gray_candle_cake
  light_gray_carpet light_gray_wool light_gray_wool_double_slab light_gray_wool_slab
  light_gray_wool_stairs lime_candle_cake lime_carpet lime_wool lime_wool_double_slab lime_wool_slab
  lime_wool_stairs magenta_candle_cake magenta_carpet magenta_wool magenta_wool_double_slab
  magenta_wool_slab magenta_wool_stairs orange_candle_cake orange_carpet orange_wool
  orange_wool_double_slab orange_wool_slab orange_wool_stairs pink_candle_cake pink_carpet pink_wool
  pink_wool_double_slab pink_wool_slab pink_wool_stairs purple_candle_cake purple_carpet purple_wool
  purple_wool_double_slab purple_wool_slab purple_wool_stairs red_candle_cake red_carpet red_wool
  red_wool_double_slab red_wool_slab red_wool_stairs white_candle_cake white_carpet white_wool
  white_wool_double_slab white_wool_slab white_wool_stairs yellow_candle_cake yellow_carpet yellow_wool
  yellow_wool_double_slab yellow_wool_slab yellow_wool_stairs
`);
registerBreakingSound(["dig.copper", 0.8, 1, 1], `
  chiseled_copper copper_bars copper_block copper_chest copper_door copper_trapdoor cut_copper
  cut_copper_slab cut_copper_stairs double_cut_copper_slab exposed_chiseled_copper exposed_copper
  exposed_copper_bars exposed_copper_chest exposed_copper_door exposed_copper_trapdoor
  exposed_cut_copper exposed_cut_copper_slab exposed_cut_copper_stairs exposed_double_cut_copper_slab
  exposed_lightning_rod lightning_rod oxidized_chiseled_copper oxidized_copper oxidized_copper_bars
  oxidized_copper_chest oxidized_copper_door oxidized_copper_trapdoor oxidized_cut_copper
  oxidized_cut_copper_slab oxidized_cut_copper_stairs oxidized_double_cut_copper_slab
  oxidized_lightning_rod waxed_chiseled_copper waxed_copper waxed_copper_bars waxed_copper_chest
  waxed_copper_door waxed_copper_trapdoor waxed_cut_copper waxed_cut_copper_slab
  waxed_cut_copper_stairs waxed_double_cut_copper_slab waxed_exposed_chiseled_copper
  waxed_exposed_copper waxed_exposed_copper_bars waxed_exposed_copper_chest waxed_exposed_copper_door
  waxed_exposed_copper_trapdoor waxed_exposed_cut_copper waxed_exposed_cut_copper_slab
  waxed_exposed_cut_copper_stairs waxed_exposed_double_cut_copper_slab waxed_exposed_lightning_rod
  waxed_lightning_rod waxed_oxidized_chiseled_copper waxed_oxidized_copper waxed_oxidized_copper_bars
  waxed_oxidized_copper_chest waxed_oxidized_copper_door waxed_oxidized_copper_trapdoor
  waxed_oxidized_cut_copper waxed_oxidized_cut_copper_slab waxed_oxidized_cut_copper_stairs
  waxed_oxidized_double_cut_copper_slab waxed_oxidized_lightning_rod waxed_weathered_chiseled_copper
  waxed_weathered_copper waxed_weathered_copper_bars waxed_weathered_copper_chest
  waxed_weathered_copper_door waxed_weathered_copper_trapdoor waxed_weathered_cut_copper
  waxed_weathered_cut_copper_slab waxed_weathered_cut_copper_stairs
  waxed_weathered_double_cut_copper_slab waxed_weathered_lightning_rod weathered_chiseled_copper
  weathered_copper weathered_copper_bars weathered_copper_chest weathered_copper_door
  weathered_copper_trapdoor weathered_cut_copper weathered_cut_copper_slab weathered_cut_copper_stairs
  weathered_double_cut_copper_slab weathered_lightning_rod
`);
registerBreakingSound(["dig.coral", 0.8, 1, 1], "honeycomb_block");
registerBreakingSound(["dig.deepslate", 0.8, 1, 1], `
  cobbled_deepslate cobbled_deepslate_double_slab cobbled_deepslate_slab cobbled_deepslate_stairs
  cobbled_deepslate_wall deepslate deepslate_coal_ore deepslate_copper_ore deepslate_diamond_ore
  deepslate_emerald_ore deepslate_gold_ore deepslate_iron_ore deepslate_lapis_ore
  deepslate_redstone_ore infested_deepslate lit_deepslate_redstone_ore polished_deepslate
  polished_deepslate_double_slab polished_deepslate_slab polished_deepslate_stairs
  polished_deepslate_wall reinforced_deepslate
`);
registerBreakingSound(["dig.deepslate_bricks", 0.8, 1, 1], `
  chiseled_deepslate cracked_deepslate_bricks cracked_deepslate_tiles deepslate_brick_double_slab
  deepslate_brick_slab deepslate_brick_stairs deepslate_brick_wall deepslate_bricks
  deepslate_tile_double_slab deepslate_tile_slab deepslate_tile_stairs deepslate_tile_wall
  deepslate_tiles
`);
registerBreakingSound(["dig.fungus", 0.8, 1, 1], "crimson_fungus warped_fungus");
registerBreakingSound(["dig.grass", 0.8, 1, 0.7], `
  acacia_leaves acacia_sapling allium azure_bluet birch_leaves birch_sapling blue_orchid brown_mushroom
  bush carrots closed_eyeblossom cornflower dandelion dark_oak_leaves dark_oak_sapling deadbush
  dried_kelp_block fern glow_lichen golden_dandelion grass_block grass_path hay_block jungle_leaves
  jungle_sapling kelp large_fern lilac lily_of_the_valley mangrove_leaves mangrove_propagule mycelium
  oak_leaves oak_sapling open_eyeblossom orange_tulip oxeye_daisy pale_oak_leaves pale_oak_sapling
  peony pink_tulip pitcher_crop pitcher_plant poplar_sapling poppy potatoes red_mushroom red_tulip
  reeds rose_bush seagrass short_dry_grass short_grass spruce_leaves spruce_sapling sunflower
  tall_dry_grass tall_grass target tnt torchflower torchflower_crop underwater_tnt waterlily wheat
  white_tulip wither_rose
`);
registerBreakingSound(["dig.gravel", 0.8, 1, 1], "clay coarse_dirt dirt farmland gravel podzol");
registerBreakingSound(["dig.honey_block", 0.8, 1, 1], "honey_block");
registerBreakingSound(["dig.moss", 1, 1, 0.93], "moss_block pale_hanging_moss pale_moss_block");
registerBreakingSound(["dig.moss", 1.1, 1.1, 0.93], "moss_carpet pale_moss_carpet");
registerBreakingSound(["dig.nether_brick", 0.8, 1, 1], `
  chiseled_nether_bricks cracked_nether_bricks nether_brick nether_brick_fence nether_brick_slab
  nether_brick_stairs nether_brick_wall red_nether_brick red_nether_brick_slab red_nether_brick_stairs
  red_nether_brick_wall
`);
registerBreakingSound(["dig.nether_gold_ore", 0.8, 1, 1], "nether_gold_ore quartz_ore");
registerBreakingSound(["dig.nether_sprouts", 1.1, 1.2, 1], "nether_sprouts");
registerBreakingSound(["dig.nether_wart", 0.8, 1, 1], "nether_wart nether_wart_block warped_wart_block");
registerBreakingSound(["dig.netherite", 0.8, 1, 1], "netherite_block");
registerBreakingSound(["dig.netherrack", 0.8, 1, 1], "netherrack");
registerBreakingSound(["dig.nylium", 0.8, 1, 1], "crimson_nylium warped_nylium");
registerBreakingSound(["dig.powder_snow", 0.8, 1, 1], "powder_snow");
registerBreakingSound(["dig.roots", 0.8, 1, 1], "crimson_roots warped_roots");
registerBreakingSound(["dig.sand", 0.8, 1, 1], `
  black_concrete_powder blue_concrete_powder brown_concrete_powder cyan_concrete_powder
  gray_concrete_powder green_concrete_powder light_blue_concrete_powder light_gray_concrete_powder
  lime_concrete_powder magenta_concrete_powder orange_concrete_powder pink_concrete_powder
  purple_concrete_powder red_concrete_powder red_sand sand white_concrete_powder yellow_concrete_powder
`);
registerBreakingSound(["dig.shroomlight", 0.8, 1, 1], "shroomlight");
registerBreakingSound(["dig.snow", 0.8, 1, 1], "snow snow_layer");
registerBreakingSound(["dig.soul_sand", 0.8, 1, 1], "soul_sand");
registerBreakingSound(["dig.soul_soil", 0.8, 1, 1], "soul_soil");
registerBreakingSound(["dig.stem", 0.8, 1, 1], `
  crimson_hyphae crimson_stem stripped_crimson_hyphae stripped_crimson_stem stripped_warped_hyphae
  stripped_warped_stem warped_hyphae warped_stem
`);
registerBreakingSound(["dig.stone", 0.8, 1, 1], `
  allow andesite andesite_double_slab andesite_slab andesite_stairs andesite_wall anvil barrier bedrock
  bee_nest beehive black_concrete black_concrete_double_slab black_concrete_slab black_concrete_stairs
  black_glazed_terracotta black_shulker_box black_terracotta blackstone blackstone_double_slab
  blackstone_slab blackstone_stairs blackstone_wall blast_furnace blue_concrete
  blue_concrete_double_slab blue_concrete_slab blue_concrete_stairs blue_glazed_terracotta
  blue_shulker_box blue_terracotta border_block brain_coral brain_coral_block brain_coral_fan
  brain_coral_wall_fan brewing_stand brick_block brick_double_slab brick_slab brick_stairs brick_wall
  brown_concrete brown_concrete_double_slab brown_concrete_slab brown_concrete_stairs
  brown_glazed_terracotta brown_shulker_box brown_terracotta bubble_column bubble_coral
  bubble_coral_block bubble_coral_fan bubble_coral_wall_fan camera cauldron chemical_heat chipped_anvil
  chiseled_polished_blackstone chiseled_quartz_block chiseled_red_sandstone chiseled_sandstone
  chiseled_stone_bricks chorus_flower chorus_plant coal_block coal_ore cobblestone
  cobblestone_double_slab cobblestone_slab cobblestone_wall compound_creator conduit copper_ore
  cracked_polished_blackstone_bricks cracked_stone_bricks crafter creeper_head crying_obsidian
  cut_red_sandstone cut_red_sandstone_double_slab cut_red_sandstone_slab cut_sandstone
  cut_sandstone_double_slab cut_sandstone_slab cyan_concrete cyan_concrete_double_slab
  cyan_concrete_slab cyan_concrete_stairs cyan_glazed_terracotta cyan_shulker_box cyan_terracotta
  damaged_anvil dark_prismarine dark_prismarine_double_slab dark_prismarine_slab dark_prismarine_stairs
  dead_brain_coral dead_brain_coral_block dead_brain_coral_fan dead_brain_coral_wall_fan
  dead_bubble_coral dead_bubble_coral_block dead_bubble_coral_fan dead_bubble_coral_wall_fan
  dead_fire_coral dead_fire_coral_block dead_fire_coral_fan dead_fire_coral_wall_fan dead_horn_coral
  dead_horn_coral_block dead_horn_coral_fan dead_horn_coral_wall_fan dead_tube_coral
  dead_tube_coral_block dead_tube_coral_fan dead_tube_coral_wall_fan deny diamond_ore diorite
  diorite_double_slab diorite_slab diorite_stairs diorite_wall dispenser dragon_egg dragon_head dropper
  element_0 element_1 element_10 element_100 element_101 element_102 element_103 element_104
  element_105 element_106 element_107 element_108 element_109 element_11 element_110 element_111
  element_112 element_113 element_114 element_115 element_116 element_117 element_118 element_12
  element_13 element_14 element_15 element_16 element_17 element_18 element_19 element_2 element_20
  element_21 element_22 element_23 element_24 element_25 element_26 element_27 element_28 element_29
  element_3 element_30 element_31 element_32 element_33 element_34 element_35 element_36 element_37
  element_38 element_39 element_4 element_40 element_41 element_42 element_43 element_44 element_45
  element_46 element_47 element_48 element_49 element_5 element_50 element_51 element_52 element_53
  element_54 element_55 element_56 element_57 element_58 element_59 element_6 element_60 element_61
  element_62 element_63 element_64 element_65 element_66 element_67 element_68 element_69 element_7
  element_70 element_71 element_72 element_73 element_74 element_75 element_76 element_77 element_78
  element_79 element_8 element_80 element_81 element_82 element_83 element_84 element_85 element_86
  element_87 element_88 element_89 element_9 element_90 element_91 element_92 element_93 element_94
  element_95 element_96 element_97 element_98 element_99 element_constructor emerald_ore
  enchanting_table end_brick_stairs end_bricks end_portal end_stone end_stone_brick_double_slab
  end_stone_brick_slab end_stone_brick_wall ender_chest fire_coral fire_coral_block fire_coral_fan
  fire_coral_wall_fan flower_pot furnace gilded_blackstone gold_ore granite granite_double_slab
  granite_slab granite_stairs granite_wall gray_concrete gray_concrete_double_slab gray_concrete_slab
  gray_concrete_stairs gray_glazed_terracotta gray_shulker_box gray_terracotta green_concrete
  green_concrete_double_slab green_concrete_slab green_concrete_stairs green_glazed_terracotta
  green_shulker_box green_terracotta grindstone hardened_clay horn_coral horn_coral_block
  horn_coral_fan horn_coral_wall_fan infested_chiseled_stone_bricks infested_cobblestone
  infested_cracked_stone_bricks infested_mossy_stone_bricks infested_stone infested_stone_bricks
  iron_ore jigsaw lab_table lapis_block lapis_ore light_block_0 light_block_1 light_block_10
  light_block_11 light_block_12 light_block_13 light_block_14 light_block_15 light_block_2
  light_block_3 light_block_4 light_block_5 light_block_6 light_block_7 light_block_8 light_block_9
  light_blue_concrete light_blue_concrete_double_slab light_blue_concrete_slab
  light_blue_concrete_stairs light_blue_glazed_terracotta light_blue_shulker_box light_blue_terracotta
  light_gray_concrete light_gray_concrete_double_slab light_gray_concrete_slab
  light_gray_concrete_stairs light_gray_shulker_box light_gray_terracotta lime_concrete
  lime_concrete_double_slab lime_concrete_slab lime_concrete_stairs lime_glazed_terracotta
  lime_shulker_box lime_terracotta lit_blast_furnace lit_furnace lit_redstone_ore lit_smoker lodestone
  magenta_concrete magenta_concrete_double_slab magenta_concrete_slab magenta_concrete_stairs
  magenta_glazed_terracotta magenta_shulker_box magenta_terracotta magma material_reducer
  mossy_cobblestone mossy_cobblestone_double_slab mossy_cobblestone_slab mossy_cobblestone_stairs
  mossy_cobblestone_wall mossy_stone_brick_double_slab mossy_stone_brick_slab mossy_stone_brick_stairs
  mossy_stone_brick_wall mossy_stone_bricks nether_brick_double_slab normal_stone_double_slab
  normal_stone_slab normal_stone_stairs obsidian orange_concrete orange_concrete_double_slab
  orange_concrete_slab orange_concrete_stairs orange_glazed_terracotta orange_shulker_box
  orange_terracotta petrified_oak_double_slab petrified_oak_slab piglin_head pink_concrete
  pink_concrete_double_slab pink_concrete_slab pink_concrete_stairs pink_glazed_terracotta
  pink_shulker_box pink_terracotta piston piston_arm_collision player_head polished_andesite
  polished_andesite_double_slab polished_andesite_slab polished_andesite_stairs polished_blackstone
  polished_blackstone_brick_double_slab polished_blackstone_brick_slab polished_blackstone_brick_stairs
  polished_blackstone_brick_wall polished_blackstone_bricks polished_blackstone_button
  polished_blackstone_double_slab polished_blackstone_pressure_plate polished_blackstone_slab
  polished_blackstone_stairs polished_blackstone_wall polished_diorite polished_diorite_double_slab
  polished_diorite_slab polished_diorite_stairs polished_granite polished_granite_double_slab
  polished_granite_slab polished_granite_stairs prismarine prismarine_brick_double_slab
  prismarine_brick_slab prismarine_bricks prismarine_bricks_stairs prismarine_double_slab
  prismarine_slab prismarine_stairs prismarine_wall purple_concrete purple_concrete_double_slab
  purple_concrete_slab purple_concrete_stairs purple_glazed_terracotta purple_shulker_box
  purple_terracotta purpur_block purpur_double_slab purpur_pillar purpur_slab purpur_stairs
  quartz_block quartz_bricks quartz_double_slab quartz_pillar quartz_slab quartz_stairs
  raw_copper_block raw_gold_block raw_iron_block red_concrete red_concrete_double_slab
  red_concrete_slab red_concrete_stairs red_glazed_terracotta red_nether_brick_double_slab
  red_sandstone red_sandstone_double_slab red_sandstone_slab red_sandstone_stairs red_sandstone_wall
  red_shulker_box red_terracotta redstone_block redstone_ore redstone_wire sandstone
  sandstone_double_slab sandstone_slab sandstone_stairs sandstone_wall silver_glazed_terracotta
  skeleton_skull smoker smooth_quartz smooth_quartz_double_slab smooth_quartz_slab smooth_quartz_stairs
  smooth_red_sandstone smooth_red_sandstone_double_slab smooth_red_sandstone_slab
  smooth_red_sandstone_stairs smooth_sandstone smooth_sandstone_double_slab smooth_sandstone_slab
  smooth_sandstone_stairs smooth_stone smooth_stone_double_slab smooth_stone_slab soul_fire
  sticky_piston sticky_piston_arm_collision stone stone_brick_double_slab stone_brick_slab
  stone_brick_stairs stone_brick_wall stone_bricks stone_button stone_pressure_plate stone_stairs
  stonecutter_block structure_block structure_void trip_wire tripwire_hook tube_coral tube_coral_block
  tube_coral_fan tube_coral_wall_fan undyed_shulker_box white_concrete white_concrete_double_slab
  white_concrete_slab white_concrete_stairs white_glazed_terracotta white_shulker_box white_terracotta
  wither_skeleton_skull yellow_concrete yellow_concrete_double_slab yellow_concrete_slab
  yellow_concrete_stairs yellow_glazed_terracotta yellow_shulker_box yellow_terracotta zombie_head
`);
registerBreakingSound(["dig.stone", 1.1, 1.2, 1], `
  activator_rail bell chain_command_block command_block detector_rail diamond_block emerald_block
  gold_block golden_rail hopper light_weighted_pressure_plate observer rail repeating_command_block
  respawn_anchor sniffer_egg
`);
registerBreakingSound(["dig.vines", 0.8, 1, 1], "vine");
registerBreakingSound(["dig.wood", 0.8, 1, 1], `
  acacia_button acacia_door acacia_double_slab acacia_fence acacia_fence_gate acacia_log acacia_planks
  acacia_pressure_plate acacia_slab acacia_stairs acacia_standing_sign acacia_trapdoor acacia_wall_sign
  acacia_wood barrel bed beetroot birch_button birch_door birch_double_slab birch_fence
  birch_fence_gate birch_log birch_planks birch_pressure_plate birch_slab birch_stairs
  birch_standing_sign birch_trapdoor birch_wall_sign birch_wood bookshelf brown_mushroom_block campfire
  cartography_table carved_pumpkin chest cocoa colored_torch_blue colored_torch_green
  colored_torch_purple colored_torch_red composter copper_torch crafting_table dark_oak_button
  dark_oak_door dark_oak_double_slab dark_oak_fence dark_oak_fence_gate dark_oak_log dark_oak_planks
  dark_oak_pressure_plate dark_oak_slab dark_oak_stairs dark_oak_trapdoor dark_oak_wood
  darkoak_standing_sign darkoak_wall_sign daylight_detector daylight_detector_inverted end_rod
  fence_gate fire fletching_table jukebox jungle_button jungle_door jungle_double_slab jungle_fence
  jungle_fence_gate jungle_log jungle_planks jungle_pressure_plate jungle_slab jungle_stairs
  jungle_standing_sign jungle_trapdoor jungle_wall_sign jungle_wood ladder lectern lever lit_pumpkin
  loom mangrove_button mangrove_door mangrove_double_slab mangrove_fence mangrove_fence_gate
  mangrove_log mangrove_planks mangrove_pressure_plate mangrove_slab mangrove_stairs
  mangrove_standing_sign mangrove_trapdoor mangrove_wall_sign mangrove_wood melon_block melon_stem
  mushroom_stem noteblock oak_double_slab oak_fence oak_log oak_planks oak_slab oak_stairs oak_wood
  pale_oak_button pale_oak_door pale_oak_double_slab pale_oak_fence pale_oak_fence_gate pale_oak_log
  pale_oak_planks pale_oak_pressure_plate pale_oak_slab pale_oak_stairs pale_oak_standing_sign
  pale_oak_trapdoor pale_oak_wall_sign pale_oak_wood poplar_button poplar_door poplar_double_slab
  poplar_fence poplar_fence_gate poplar_log poplar_planks poplar_pressure_plate poplar_slab
  poplar_stairs poplar_standing_sign poplar_trapdoor poplar_wall_sign poplar_wood powered_comparator
  powered_repeater pumpkin pumpkin_stem red_mushroom_block redstone_torch smithing_table soul_campfire
  soul_torch spruce_button spruce_door spruce_double_slab spruce_fence spruce_fence_gate spruce_log
  spruce_planks spruce_pressure_plate spruce_slab spruce_stairs spruce_standing_sign spruce_trapdoor
  spruce_wall_sign spruce_wood standing_banner standing_sign stripped_acacia_log stripped_acacia_wood
  stripped_birch_log stripped_birch_wood stripped_dark_oak_log stripped_dark_oak_wood
  stripped_jungle_log stripped_jungle_wood stripped_mangrove_log stripped_mangrove_wood
  stripped_oak_log stripped_oak_wood stripped_pale_oak_log stripped_pale_oak_wood stripped_poplar_log
  stripped_poplar_wood stripped_spruce_log stripped_spruce_wood torch trapdoor trapped_chest
  underwater_torch unlit_redstone_torch unpowered_comparator unpowered_repeater wall_banner wall_sign
  wooden_button wooden_door wooden_pressure_plate
`);
registerBreakingSound(["mob.slime.big", 0.8, 1, 1], "sea_pickle slime");
registerBreakingSound(["place.tuff", 0.8, 0.8, 1], `
  chiseled_tuff tuff tuff_double_slab tuff_slab tuff_stairs tuff_wall
`);
registerBreakingSound(["place.tuff_bricks", 0.8, 0.8, 1], `
  chiseled_tuff_bricks tuff_brick_double_slab tuff_brick_slab tuff_brick_stairs tuff_brick_wall
  tuff_bricks
`);
registerBreakingSound(["random.glass", 0.8, 1, 1], `
  beacon black_stained_glass black_stained_glass_pane blue_ice blue_stained_glass
  blue_stained_glass_pane brown_stained_glass brown_stained_glass_pane cyan_stained_glass
  cyan_stained_glass_pane end_portal_frame frosted_ice glass glass_pane glowstone gray_stained_glass
  gray_stained_glass_pane green_stained_glass green_stained_glass_pane hard_black_stained_glass
  hard_black_stained_glass_pane hard_blue_stained_glass hard_blue_stained_glass_pane
  hard_brown_stained_glass hard_brown_stained_glass_pane hard_cyan_stained_glass
  hard_cyan_stained_glass_pane hard_glass hard_glass_pane hard_gray_stained_glass
  hard_gray_stained_glass_pane hard_green_stained_glass hard_green_stained_glass_pane
  hard_light_blue_stained_glass hard_light_blue_stained_glass_pane hard_light_gray_stained_glass
  hard_light_gray_stained_glass_pane hard_lime_stained_glass hard_lime_stained_glass_pane
  hard_magenta_stained_glass hard_magenta_stained_glass_pane hard_orange_stained_glass
  hard_orange_stained_glass_pane hard_pink_stained_glass hard_pink_stained_glass_pane
  hard_purple_stained_glass hard_purple_stained_glass_pane hard_red_stained_glass
  hard_red_stained_glass_pane hard_white_stained_glass hard_white_stained_glass_pane
  hard_yellow_stained_glass hard_yellow_stained_glass_pane ice light_blue_stained_glass
  light_blue_stained_glass_pane light_gray_stained_glass light_gray_stained_glass_pane
  lime_stained_glass lime_stained_glass_pane lit_redstone_lamp magenta_stained_glass
  magenta_stained_glass_pane orange_stained_glass orange_stained_glass_pane packed_ice
  pink_stained_glass pink_stained_glass_pane portal purple_stained_glass purple_stained_glass_pane
  red_stained_glass red_stained_glass_pane redstone_lamp sea_lantern tinted_glass white_stained_glass
  white_stained_glass_pane yellow_stained_glass yellow_stained_glass_pane
`);
// Turtle eggs use a dedicated level sound instead of the empty generic break event.
registerBreakingSound(["block.turtle_egg.break", 0.9, 0.9, 0.85], "turtle_egg");
registerBreakingSound(["trial_spawner.break", 0.8, 0.8, 1], "trial_spawner");
registerBreakingSound(["vault.break", 0.8, 0.8, 1], "vault");

/** Pick the block's own breaking event and sample its pitch interval. */
export function breakingSoundFor(typeId: string, random = Math.random) {
  if (/^minecraft:(?:(?:cave_|void_)?air|(?:flowing_)?(?:water|lava))$/.test(typeId)) return undefined;
  const voice = breakingVoices.get(typeId) ?? breakingFallbackVoice;
  const [event, low, high, volume] = voice;
  if (low === high) return { event, volume, pitch: low };
  const roll = Math.max(0, Math.min(1, random()));
  return { event, volume, pitch: low + (high - low) * roll };
}
