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

registerPlacementSound(["block.mud_bricks.place", 0.6, 0.8, 0.3], "mud_bricks");
registerPlacementSound(["block.packed_mud.place", 0.8, 1, 0.25], "packed_mud");
registerPlacementSound(["block.resin_brick.place", 0.8, 0.8, 1], "resin_bricks");
registerPlacementSound(["place.amethyst_block", 0.8, 0.8, 1], "amethyst_block");
registerPlacementSound(["place.ancient_debris", 0.8, 1, 1], "ancient_debris");
registerPlacementSound(["place.bamboo_wood", 0.8, 0.8, 1], `
  bamboo_block bamboo_planks stripped_bamboo_block
`);
registerPlacementSound(["place.basalt", 0.8, 1, 1], "basalt polished_basalt smooth_basalt");
registerPlacementSound(["place.bone_block", 0.8, 1, 1], "bone_block");
registerPlacementSound(["place.calcite", 1, 1, 1], "calcite");
registerPlacementSound(["place.cherry_wood", 0.8, 0.8, 1], `
  cherry_log cherry_planks cherry_wood stripped_cherry_log stripped_cherry_wood
`);
registerPlacementSound(["place.cloth", 0.8, 1, 1], `
  black_wool blue_wool brown_wool cyan_wool gray_wool green_wool light_blue_wool
  light_gray_wool lime_wool magenta_wool orange_wool pink_wool purple_wool red_wool white_wool
  yellow_wool
`);
registerPlacementSound(["place.copper", 0.8, 1, 1], `
  copper_block cut_copper exposed_copper exposed_cut_copper oxidized_copper
  oxidized_cut_copper weathered_copper weathered_cut_copper
`);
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
registerPlacementSound(["place.grass", 0.8, 1, 0.8], "grass_block hay_block mycelium");
registerPlacementSound(["place.gravel", 0.8, 1, 1], "clay coarse_dirt dirt gravel podzol");
registerPlacementSound(["place.iron", 0.8, 0.8, 1], "iron_block");
registerPlacementSound(["place.moss", 1, 1, 0.93], "moss_block pale_moss_block");
registerPlacementSound(["place.nether_brick", 0.8, 1, 1], `
  chiseled_nether_bricks cracked_nether_bricks nether_brick red_nether_brick
`);
registerPlacementSound(["place.nether_gold_ore", 0.8, 1, 1], "nether_gold_ore quartz_ore");
registerPlacementSound(["place.nether_wood", 0.8, 0.8, 1], "crimson_planks warped_planks");
registerPlacementSound(["place.netherite", 0.8, 1, 1], "netherite_block");
registerPlacementSound(["place.netherrack", 0.8, 1, 1], "netherrack");
registerPlacementSound(["place.sand", 0.8, 1, 1], `
  black_concrete_powder blue_concrete_powder brown_concrete_powder cyan_concrete_powder
  gray_concrete_powder green_concrete_powder light_blue_concrete_powder
  light_gray_concrete_powder lime_concrete_powder magenta_concrete_powder
  orange_concrete_powder pink_concrete_powder purple_concrete_powder red_concrete_powder
  red_sand sand white_concrete_powder yellow_concrete_powder
`);
registerPlacementSound(["place.shroomlight", 0.8, 1, 1], "shroomlight");
registerPlacementSound(["place.stem", 0.8, 1, 1], `
  crimson_hyphae crimson_stem stripped_crimson_hyphae stripped_crimson_stem
  stripped_warped_hyphae stripped_warped_stem warped_hyphae warped_stem
`);
registerPlacementSound(["place.stone", 0.8, 1, 1], `
  andesite black_concrete black_stained_glass black_terracotta blackstone blue_concrete
  blue_ice blue_stained_glass blue_terracotta brick_block brown_concrete brown_stained_glass
  brown_terracotta chiseled_polished_blackstone chiseled_quartz_block chiseled_red_sandstone
  chiseled_sandstone chiseled_stone_bricks coal_block coal_ore cobblestone copper_ore
  cracked_polished_blackstone_bricks cracked_stone_bricks crying_obsidian cut_red_sandstone
  cut_sandstone cyan_concrete cyan_stained_glass cyan_terracotta dark_prismarine diamond_ore
  diorite emerald_ore end_bricks end_stone gilded_blackstone glass glowstone gold_ore granite
  gray_concrete gray_stained_glass gray_terracotta green_concrete green_stained_glass
  green_terracotta hardened_clay iron_ore lapis_block lapis_ore light_blue_concrete
  light_blue_stained_glass light_blue_terracotta light_gray_concrete light_gray_stained_glass
  light_gray_terracotta lime_concrete lime_stained_glass lime_terracotta magenta_concrete
  magenta_stained_glass magenta_terracotta mossy_cobblestone mossy_stone_bricks obsidian
  orange_concrete orange_stained_glass orange_terracotta packed_ice pink_concrete
  pink_stained_glass pink_terracotta polished_andesite polished_blackstone
  polished_blackstone_bricks polished_diorite polished_granite prismarine prismarine_bricks
  purple_concrete purple_stained_glass purple_terracotta purpur_block purpur_pillar
  quartz_block quartz_bricks quartz_pillar raw_copper_block raw_gold_block raw_iron_block
  red_concrete red_sandstone red_stained_glass red_terracotta redstone_block redstone_ore
  sandstone sea_lantern smooth_quartz smooth_red_sandstone smooth_sandstone smooth_stone stone
  stone_bricks tinted_glass white_concrete white_stained_glass white_terracotta
  yellow_concrete yellow_stained_glass yellow_terracotta
`);
registerPlacementSound(["place.stone", 1.2, 1.25, 1], "diamond_block emerald_block gold_block");
registerPlacementSound(["place.tuff", 0.8, 0.8, 1], "chiseled_tuff tuff");
registerPlacementSound(["place.tuff", 0.96, 0.96, 1], "polished_tuff");
registerPlacementSound(["place.tuff_bricks", 0.8, 0.8, 1], "chiseled_tuff_bricks tuff_bricks");
registerPlacementSound(["place.wood", 0.8, 0.8, 1], `
  acacia_log acacia_planks acacia_wood birch_log birch_planks birch_wood bookshelf
  dark_oak_log dark_oak_planks dark_oak_wood jungle_log jungle_planks jungle_wood mangrove_log
  mangrove_planks mangrove_wood melon_block oak_log oak_planks oak_wood pale_oak_log
  pale_oak_planks pale_oak_wood spruce_log spruce_planks spruce_wood stripped_acacia_log
  stripped_acacia_wood stripped_birch_log stripped_birch_wood stripped_dark_oak_log
  stripped_dark_oak_wood stripped_jungle_log stripped_jungle_wood stripped_mangrove_log
  stripped_mangrove_wood stripped_oak_log stripped_oak_wood stripped_pale_oak_log
  stripped_pale_oak_wood stripped_spruce_log stripped_spruce_wood
`);

/** Choose the same pitch interval as the block's placement event. */
export function placementSoundFor(typeId: string, random = Math.random) {
  const voice = placementVoices.get(typeId);
  if (!voice) return undefined;
  const [event, low, high, volume] = voice;
  return { event, volume, pitch: low === high ? low : low + (high - low) * random() };
}
