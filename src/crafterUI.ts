/**
 * Player-facing menu for the Enhanced Crafter.
 *
 * This module is deliberately limited to presentation and user intent. It
 * never moves, creates, clones or edits an ItemStack. Every action is sent to
 * the synchronous engine callback, and the complete snapshot is read again
 * before the next form is shown.
 *
 * The menu uses only the stable ActionFormData API from @minecraft/server-ui
 * 2.2.0. Optional presentation chrome lives in our own resource-pack file
 * ui/mfb_crafter_ui.json and is keyed strictly by this form's own titles
 * ("Enhanced Crafter" home). Other ActionForms, ModalForms, addon screens and
 * vanilla menus keep their original layout. All icons and panels in
 * textures/ui/mfb_crafter_* and crafter_* are original artwork for this addon.
 * A small, verified allowlist of vanilla item/block texture paths is referenced
 * for real item previews (never copied into the pack); unknown items fall back
 * to this addon's own generic icons.
 * Without that resource pack the same form degrades to a readable vertical
 * button list with the same actions.
 *
 * Proprietary code for More Functional block 1.4.0; commercial use is prohibited.
 */

import type { ItemStack, Player } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

export interface CrafterView {
  locked: boolean;
  grid: (ItemStack | undefined)[];
  templates: (ItemStack | undefined)[];
  disabled: boolean[];
  result?: ItemStack;
  inventory: (ItemStack | undefined)[];
}

export type CrafterAction =
  | { kind: "lock" | "unlock" }
  | { kind: "toggle" | "take"; slot: number }
  | { kind: "put"; slot: number; source: number; all: boolean };

const TITLE = "增强型合成器";
const TITLE_LOCKED = `${TITLE} · 已锁定`;
const TITLE_UNLOCKED = `${TITLE} · 未锁定`;
const SLOT_COUNT = 9;
const INVENTORY_CAPACITY = 36;
const MAX_NAME_CHARS = 24;
const MAX_NOTICE_CHARS = 160;
// Home layout is a fixed data channel so the optional JSON UI can read the
// same live snapshot as the vanilla button list: 0 lock/unlock, 1..9 cells,
// 10 inventory button, 11 result preview, 12 inventory summary, 13 close.
const HOME_BUTTON_COUNT = 14;
const HOME_CLOSE_INDEX = 13;
const HOME_RESULT_INDEX = 11;
const HOME_INVENTORY_SUMMARY_INDEX = 12;
const CHANNEL_NOTICE_CHARS = 24;
const GRID_LABEL_CHARS = 9;
const INVENTORY_SUMMARY_CHARS = 46;
const ICON_PREFIX = "textures/ui/";
const ICON_LOCK = `${ICON_PREFIX}crafter_lock`;
const ICON_UNLOCK = `${ICON_PREFIX}crafter_unlock`;
const ICON_EMPTY = `${ICON_PREFIX}crafter_slot_empty`;
const ICON_FILLED = `${ICON_PREFIX}crafter_slot_filled`;
const ICON_DISABLED = `${ICON_PREFIX}crafter_slot_disabled`;
const ICON_INVENTORY = `${ICON_PREFIX}crafter_inventory`;
const ICON_CLOSE = `${ICON_PREFIX}crafter_close`;
const ICON_TAKE = `${ICON_PREFIX}crafter_take`;
const ICON_PUT_ONE = `${ICON_PREFIX}crafter_put_one`;
const ICON_PUT_STACK = `${ICON_PREFIX}crafter_put_stack`;

interface Notice {
  kind: "success" | "error" | "info";
  text: string;
}

type Page =
  | { kind: "home" }
  | { kind: "slot"; slot: number }
  | { kind: "source"; slot: number; all: boolean }
  | { kind: "inventory" };

interface SafeView {
  locked: boolean;
  grid: (ItemStack | undefined)[];
  templates: (ItemStack | undefined)[];
  disabled: boolean[];
  result?: ItemStack;
  inventory: (ItemStack | undefined)[];
}

interface BuiltForm {
  form: ActionFormData;
  handlers: Array<() => void>;
  closeIndex?: number;
}

interface SourceEntry {
  index: number;
  stack: ItemStack;
}

const activeSessions = new WeakMap<object, symbol>();

function clip(value: string, maxChars: number): string {
  const chars = Array.from(value);
  if (chars.length <= maxChars) return value;
  return chars.slice(0, Math.max(1, maxChars - 1)).join("") + "…";
}

function isStack(stack: ItemStack | undefined | null): stack is ItemStack {
  return stack !== undefined && stack !== null && typeof stack === "object";
}

function atSlot<T>(items: readonly (T | undefined)[], index: number): T | undefined {
  if (!Number.isInteger(index) || index < 0 || index >= items.length) return undefined;
  return items[index];
}

function stackTypeId(stack: ItemStack): string {
  return typeof stack.typeId === "string" ? stack.typeId : "";
}

function stackAmount(stack: ItemStack): number {
  const raw = Number(stack.amount);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.trunc(raw);
}

const ITEM_NAMES: Readonly<Record<string, string>> = {
  acacia_button: "金合欢按钮",
  acacia_planks: "金合欢木板",
  amethyst_block: "紫水晶块",
  amethyst_shard: "紫水晶碎片",
  ancient_debris: "远古残骸",
  andesite: "安山岩",
  anvil: "铁砧",
  apple: "苹果",
  armor_stand: "盔甲架",
  arrow: "箭",
  baked_potato: "烤马铃薯",
  bamboo: "竹子",
  bamboo_block: "竹块",
  bamboo_mosaic: "竹马赛克",
  bamboo_planks: "竹木板",
  banner_pattern: "旗帜图案",
  barrel: "木桶",
  beacon: "信标",
  beef: "生牛肉",
  beetroot: "甜菜根",
  beetroot_seeds: "甜菜种子",
  beetroot_soup: "甜菜汤",
  bell: "钟",
  birch_planks: "白桦木板",
  blackstone: "黑石",
  blaze_powder: "烈焰粉",
  blaze_rod: "烈焰棒",
  blast_furnace: "高炉",
  boat: "船",
  bone: "骨头",
  bone_block: "骨块",
  bone_meal: "骨粉",
  book: "书",
  bookshelf: "书架",
  bow: "弓",
  bowl: "木碗",
  bread: "面包",
  brewing_stand: "酿造台",
  brick: "红砖",
  bricks: "砖块",
  brush: "刷子",
  bucket: "桶",
  budding_amethyst: "紫水晶母岩",
  cake: "蛋糕",
  calcite: "方解石",
  campfire: "营火",
  candle: "蜡烛",
  carrot: "胡萝卜",
  carrot_on_a_stick: "胡萝卜钓竿",
  cauldron: "炼药锅",
  chain: "锁链",
  charcoal: "木炭",
  cherry_planks: "樱花木板",
  chest: "箱子",
  chest_boat: "运输船",
  chest_minecart: "运输矿车",
  chicken: "生鸡肉",
  chiseled_bookshelf: "雕纹书架",
  chiseled_deepslate: "雕纹深板岩",
  chiseled_nether_bricks: "雕纹下界砖块",
  chiseled_quartz_block: "雕纹石英块",
  chiseled_red_sandstone: "雕纹红砂岩",
  chiseled_sandstone: "雕纹砂岩",
  chiseled_stone_bricks: "雕纹石砖",
  chorus_fruit: "紫颂果",
  clay: "黏土块",
  clay_ball: "黏土球",
  clock: "时钟",
  coal: "煤炭",
  coal_block: "煤炭块",
  coarse_dirt: "砂土",
  cobbled_deepslate: "深板岩圆石",
  cobblestone: "圆石",
  cobblestone_slab: "圆石台阶",
  cobblestone_stairs: "圆石楼梯",
  cobblestone_wall: "圆石墙",
  cocoa_beans: "可可豆",
  cod: "生鳕鱼",
  comparator: "红石比较器",
  compass: "指南针",
  composter: "堆肥桶",
  conduit: "潮涌核心",
  cooked_beef: "牛排",
  cooked_chicken: "熟鸡肉",
  cooked_cod: "熟鳕鱼",
  cooked_mutton: "熟羊肉",
  cooked_porkchop: "熟猪排",
  cooked_rabbit: "熟兔肉",
  cooked_salmon: "熟鲑鱼",
  cookie: "曲奇",
  copper_block: "铜块",
  copper_ingot: "铜锭",
  copper_ore: "铜矿石",
  coral_block: "珊瑚块",
  crafting_table: "工作台",
  crimson_planks: "绯红木板",
  crimson_fungus: "绯红菌",
  crimson_nylium: "绯红菌岩",
  crimson_roots: "绯红菌索",
  crying_obsidian: "哭泣的黑曜石",
  crossbow: "弩",
  cut_copper: "切制铜块",
  daylight_detector: "阳光探测器",
  dead_bush: "枯萎的灌木",
  decorated_pot: "饰纹陶罐",
  deepslate: "深板岩",
  deepslate_bricks: "深板岩砖",
  deepslate_coal_ore: "深层煤矿石",
  deepslate_copper_ore: "深层铜矿石",
  deepslate_diamond_ore: "深层钻石矿石",
  deepslate_emerald_ore: "深层绿宝石矿石",
  deepslate_gold_ore: "深层金矿石",
  deepslate_iron_ore: "深层铁矿石",
  deepslate_lapis_ore: "深层青金石矿石",
  deepslate_redstone_ore: "深层红石矿石",
  deepslate_tiles: "深板岩瓦",
  diamond: "钻石",
  diamond_axe: "钻石斧",
  diamond_block: "钻石块",
  diamond_boots: "钻石靴子",
  diamond_chestplate: "钻石胸甲",
  diamond_helmet: "钻石头盔",
  diamond_hoe: "钻石锄",
  diamond_horse_armor: "钻石马铠",
  diamond_leggings: "钻石护腿",
  diamond_pickaxe: "钻石镐",
  diamond_shovel: "钻石锹",
  diamond_sword: "钻石剑",
  diorite: "闪长岩",
  dirt: "泥土",
  dispenser: "发射器",
  dragon_breath: "龙息",
  dragon_egg: "龙蛋",
  dried_kelp: "干海带",
  dried_kelp_block: "干海带块",
  dripstone_block: "滴水石块",
  dropper: "投掷器",
  dye: "染料",
  echo_shard: "回响碎片",
  egg: "鸡蛋",
  elytra: "鞘翅",
  emerald: "绿宝石",
  emerald_block: "绿宝石块",
  emerald_ore: "绿宝石矿石",
  enchanted_book: "附魔书",
  enchanted_golden_apple: "附魔金苹果",
  enchanting_table: "附魔台",
  end_crystal: "末地水晶",
  end_rod: "末地烛",
  end_stone: "末地石",
  end_stone_bricks: "末地石砖",
  ender_chest: "末影箱",
  ender_eye: "末影之眼",
  ender_pearl: "末影珍珠",
  eye_armor_trim_smithing_template: "盔甲纹饰锻造模板",
  feather: "羽毛",
  fermented_spider_eye: "发酵蛛眼",
  fern: "蕨",
  fire_charge: "火焰弹",
  firework_rocket: "烟花火箭",
  firework_star: "烟花之星",
  fishing_rod: "钓鱼竿",
  flint: "燧石",
  flint_and_steel: "打火石",
  flowering_azalea: "盛开的杜鹃花丛",
  furnace: "熔炉",
  furnace_minecart: "动力矿车",
  ghast_tear: "恶魂之泪",
  gilded_blackstone: "镶金黑石",
  glass: "玻璃",
  glass_bottle: "玻璃瓶",
  glass_pane: "玻璃板",
  glistering_melon_slice: "闪烁的西瓜片",
  glow_berries: "发光浆果",
  glow_ink_sac: "发光墨囊",
  glow_item_frame: "荧光物品展示框",
  glow_lichen: "发光地衣",
  glowstone: "荧石",
  glowstone_dust: "荧石粉",
  gold_block: "金块",
  gold_ingot: "金锭",
  gold_nugget: "金粒",
  gold_ore: "金矿石",
  golden_apple: "金苹果",
  golden_axe: "金斧",
  golden_boots: "金靴子",
  golden_carrot: "金胡萝卜",
  golden_chestplate: "金胸甲",
  golden_helmet: "金头盔",
  golden_hoe: "金锄",
  golden_horse_armor: "金马铠",
  golden_leggings: "金护腿",
  golden_pickaxe: "金镐",
  golden_shovel: "金锹",
  golden_sword: "金剑",
  granite: "花岗岩",
  grass_block: "草方块",
  gravel: "沙砾",
  grindstone: "砂轮",
  gunpowder: "火药",
  hanging_roots: "垂根",
  hay_block: "干草块",
  heart_of_the_sea: "海洋之心",
  heavy_core: "沉重核心",
  hopper: "漏斗",
  hopper_minecart: "漏斗矿车",
  honey_block: "蜂蜜块",
  honey_bottle: "蜂蜜瓶",
  honeycomb: "蜜脾",
  honeycomb_block: "蜜脾块",
  ice: "冰",
  iron_axe: "铁斧",
  iron_bars: "铁栏杆",
  iron_block: "铁块",
  iron_boots: "铁靴子",
  iron_chestplate: "铁胸甲",
  iron_door: "铁门",
  iron_helmet: "铁头盔",
  iron_hoe: "铁锄",
  iron_horse_armor: "铁马铠",
  iron_ingot: "铁锭",
  iron_leggings: "铁护腿",
  iron_nugget: "铁粒",
  iron_ore: "铁矿石",
  iron_pickaxe: "铁镐",
  iron_shovel: "铁锹",
  iron_sword: "铁剑",
  item_frame: "物品展示框",
  jack_o_lantern: "南瓜灯",
  jukebox: "唱片机",
  kelp: "海带",
  lantern: "灯笼",
  lapis_block: "青金石块",
  lapis_lazuli: "青金石",
  lapis_ore: "青金石矿石",
  ladder: "梯子",
  lava_bucket: "熔岩桶",
  lead: "拴绳",
  leather: "皮革",
  leather_boots: "皮革靴子",
  leather_helmet: "皮革帽子",
  leather_horse_armor: "皮革马铠",
  leather_pants: "皮革裤子",
  leather_tunic: "皮革外套",
  lectern: "讲台",
  lever: "拉杆",
  lightning_rod: "避雷针",
  lily_pad: "睡莲",
  lime_dye: "黄绿色染料",
  lime_stained_glass: "黄绿色染色玻璃",
  lodestone: "磁石",
  loom: "织布机",
  magma_cream: "岩浆膏",
  mangrove_planks: "红树木板",
  map: "空地图",
  mace: "重锤",
  melon: "西瓜",
  melon_seeds: "西瓜种子",
  melon_slice: "西瓜片",
  milk_bucket: "奶桶",
  minecart: "矿车",
  moss_block: "苔藓块",
  moss_carpet: "覆地苔藓",
  mossy_cobblestone: "苔石",
  mud: "泥巴",
  mud_bricks: "泥砖",
  mushroom_stew: "蘑菇煲",
  mutton: "生羊肉",
  nautilus_shell: "鹦鹉螺壳",
  nether_brick: "下界砖",
  nether_bricks: "下界砖块",
  nether_gold_ore: "下界金矿石",
  nether_quartz_ore: "下界石英矿石",
  nether_star: "下界之星",
  nether_wart: "下界疣",
  nether_wart_block: "下界疣块",
  netherite_axe: "下界合金斧",
  netherite_block: "下界合金块",
  netherite_boots: "下界合金靴子",
  netherite_chestplate: "下界合金胸甲",
  netherite_helmet: "下界合金头盔",
  netherite_hoe: "下界合金锄",
  netherite_ingot: "下界合金锭",
  netherite_leggings: "下界合金护腿",
  netherite_pickaxe: "下界合金镐",
  netherite_scrap: "下界合金碎片",
  netherite_shovel: "下界合金锹",
  netherite_sword: "下界合金剑",
  note_block: "音符盒",
  oak_button: "橡木按钮",
  oak_fence: "橡木栅栏",
  oak_fence_gate: "橡木栅栏门",
  oak_log: "橡木原木",
  oak_planks: "橡木木板",
  oak_sapling: "橡树树苗",
  oak_sign: "橡木告示牌",
  oak_slab: "橡木台阶",
  oak_stairs: "橡木楼梯",
  oak_trapdoor: "橡木活板门",
  oak_wood: "橡木",
  observer: "侦测器",
  obsidian: "黑曜石",
  ochre_froglight: "赭黄蛙明灯",
  orange_dye: "橙色染料",
  packed_ice: "浮冰",
  packed_mud: "泥坯",
  painting: "画",
  paper: "纸",
  phantom_membrane: "幻翼膜",
  piston: "活塞",
  planks: "木板",
  player_head: "玩家头颅",
  poisonous_potato: "毒马铃薯",
  polished_andesite: "磨制安山岩",
  polished_blackstone: "磨制黑石",
  polished_deepslate: "磨制深板岩",
  polished_diorite: "磨制闪长岩",
  polished_granite: "磨制花岗岩",
  popped_chorus_fruit: "爆裂紫颂果",
  porkchop: "生猪排",
  potato: "马铃薯",
  powder_snow_bucket: "细雪桶",
  powered_rail: "动力铁轨",
  prismarine: "海晶石",
  prismarine_bricks: "海晶石砖",
  prismarine_crystals: "海晶砂粒",
  prismarine_shard: "海晶碎片",
  pufferfish: "河豚",
  pumpkin: "南瓜",
  pumpkin_pie: "南瓜派",
  pumpkin_seeds: "南瓜种子",
  purpur_block: "紫珀块",
  purpur_pillar: "紫珀柱",
  quartz: "下界石英",
  quartz_block: "石英块",
  quartz_bricks: "石英砖",
  rabbit: "生兔肉",
  rabbit_foot: "兔子脚",
  rabbit_hide: "兔子皮",
  rabbit_stew: "兔肉煲",
  rail: "铁轨",
  raw_copper_block: "粗铜块",
  raw_copper: "粗铜",
  raw_gold_block: "粗金块",
  raw_gold: "粗金",
  raw_iron_block: "粗铁块",
  raw_iron: "粗铁",
  recovery_compass: "追溯指针",
  red_nether_bricks: "红色下界砖块",
  red_sand: "红沙",
  red_sandstone: "红砂岩",
  redstone: "红石粉",
  redstone_block: "红石块",
  redstone_lamp: "红石灯",
  redstone_ore: "红石矿石",
  redstone_torch: "红石火把",
  reinforced_deepslate: "强化深板岩",
  repeater: "红石中继器",
  resin_block: "树脂块",
  resin_brick: "树脂砖",
  resin_bricks: "树脂砖块",
  resin_clump: "树脂团",
  respawn_anchor: "重生锚",
  rooted_dirt: "缠根泥土",
  rotten_flesh: "腐肉",
  saddle: "鞍",
  salmon: "生鲑鱼",
  sand: "沙子",
  sandstone: "砂岩",
  scaffolding: "脚手架",
  sculk: "幽匿块",
  sculk_catalyst: "幽匿催发体",
  sculk_sensor: "幽匿感测体",
  sculk_shrieker: "幽匿尖啸体",
  sculk_vein: "幽匿脉络",
  sea_lantern: "海晶灯",
  sea_pickle: "海泡菜",
  seagrass: "海草",
  shears: "剪刀",
  shield: "盾牌",
  shroomlight: "菌光体",
  short_grass: "矮草",
  shulker_shell: "潜影壳",
  sign: "告示牌",
  slime_ball: "黏液球",
  slime_block: "黏液块",
  small_dripleaf: "小型垂滴叶",
  smithing_table: "锻造台",
  smithing_template: "锻造模板",
  smoker: "烟熏炉",
  smooth_basalt: "平滑玄武岩",
  smooth_quartz: "平滑石英块",
  smooth_sandstone: "平滑砂岩",
  smooth_stone: "平滑石头",
  snow: "雪",
  snow_block: "雪块",
  snowball: "雪球",
  soul_campfire: "灵魂营火",
  soul_lantern: "灵魂灯笼",
  soul_sand: "灵魂沙",
  soul_soil: "灵魂土",
  soul_torch: "灵魂火把",
  spider_eye: "蜘蛛眼",
  sponge: "海绵",
  spyglass: "望远镜",
  stick: "木棍",
  sticky_piston: "黏性活塞",
  stone: "石头",
  stone_axe: "石斧",
  stone_bricks: "石砖",
  stone_button: "石头按钮",
  stone_hoe: "石锄",
  stone_pickaxe: "石镐",
  stone_shovel: "石锹",
  stone_slab: "石头台阶",
  stone_stairs: "石头楼梯",
  stone_sword: "石剑",
  stonecutter: "切石机",
  string: "线",
  stripped_bamboo_block: "去皮竹块",
  stripped_oak_log: "去皮橡木原木",
  stripped_oak_wood: "去皮橡木",
  sugar: "糖",
  sugar_cane: "甘蔗",
  suspicious_gravel: "可疑的沙砾",
  suspicious_sand: "可疑的沙子",
  suspicious_stew: "迷之炖菜",
  sweet_berries: "甜浆果",
  tall_grass: "高草丛",
  target: "标靶",
  terracotta: "陶瓦",
  tnt: "TNT",
  tnt_minecart: "TNT矿车",
  tinted_glass: "遮光玻璃",
  torch: "火把",
  torchflower: "火把花",
  totem_of_undying: "不死图腾",
  trapped_chest: "陷阱箱",
  trident: "三叉戟",
  tripwire_hook: "绊线钩",
  tropical_fish: "热带鱼",
  twisting_vines: "缠怨藤",
  turtle_egg: "海龟蛋",
  turtle_scute: "海龟壳",
  verdant_froglight: "翠绿蛙明灯",
  warped_fungus: "诡异菌",
  warped_nylium: "诡异菌岩",
  warped_planks: "诡异木板",
  warped_roots: "诡异菌索",
  water_bucket: "水桶",
  weeping_vines: "垂泪藤",
  wheat: "小麦",
  wheat_seeds: "小麦种子",
  wind_charge: "风弹",
  wither_skeleton_skull: "凋灵骷髅头颅",
  wood: "木头",
  wooden_axe: "木斧",
  wooden_hoe: "木锄",
  wooden_pickaxe: "木镐",
  wooden_shovel: "木锹",
  wooden_sword: "木剑",
  writable_book: "书与笔",
  written_book: "成书",
  yellow_dye: "黄色染料",
};

const CUSTOM_ITEM_NAMES: Readonly<Record<string, string>> = {
  "mineblyat:placer": "放置器",
  "mineblyat:destroyer": "破坏器",
  "mineblyat:enhanced_crafter": "增强型合成器",
};

// Paths below were checked against the official 26.51 item_texture.json and
// terrain_texture.json key lists. Anything not listed here deliberately keeps
// the addon's own generic icon instead of guessing a vanilla texture name.
const VERIFIED_ITEM_ICONS: Readonly<Record<string, string>> = {
  copper_ingot: "textures/items/copper_ingot",
  raw_copper: "textures/items/raw_copper",
  raw_iron: "textures/items/raw_iron",
  raw_gold: "textures/items/raw_gold",
  iron_ingot: "textures/items/iron_ingot",
  gold_ingot: "textures/items/gold_ingot",
  netherite_ingot: "textures/items/netherite_ingot",
  copper_nugget: "textures/items/copper_nugget",
  iron_nugget: "textures/items/iron_nugget",
  gold_nugget: "textures/items/gold_nugget",
  netherite_scrap: "textures/items/netherite_scrap",
  redstone: "textures/items/redstone_dust",
  glowstone_dust: "textures/items/glowstone_dust",
  diamond: "textures/items/diamond",
  emerald: "textures/items/emerald",
  quartz: "textures/items/quartz",
  coal: "textures/items/coal",
  charcoal: "textures/items/charcoal",
  clay_ball: "textures/items/clay_ball",
  slime_ball: "textures/items/slimeball",
  blaze_rod: "textures/items/blaze_rod",
  blaze_powder: "textures/items/blaze_powder",
  gunpowder: "textures/items/gunpowder",
  feather: "textures/items/feather",
  leather: "textures/items/leather",
  string: "textures/items/string",
  paper: "textures/items/paper",
  book: "textures/items/book_normal",
  enchanted_book: "textures/items/book_enchanted",
  writable_book: "textures/items/book_writable",
  brick: "textures/items/brick",
  netherbrick: "textures/items/netherbrick",
  arrow: "textures/items/arrow",
  shears: "textures/items/shears",
  flint_and_steel: "textures/items/flint_and_steel",
  ender_pearl: "textures/items/ender_pearl",
  ender_eye: "textures/items/ender_eye",
  apple: "textures/items/apple",
  golden_apple: "textures/items/apple_golden",
  bread: "textures/items/bread",
  cookie: "textures/items/cookie",
  cooked_beef: "textures/items/beef_cooked",
  cooked_chicken: "textures/items/chicken_cooked",
  cooked_mutton: "textures/items/mutton_cooked",
  cooked_salmon: "textures/items/fish_salmon_cooked",
  sweet_berries: "textures/items/sweet_berries",
  sugar: "textures/items/sugar",
  wheat: "textures/items/wheat",
  potato: "textures/items/potato",
  baked_potato: "textures/items/potato_baked",
  carrot: "textures/items/carrot",
  beetroot: "textures/items/beetroot",
  kelp: "textures/items/kelp",
  dried_kelp: "textures/items/dried_kelp",
  bone: "textures/items/bone",
  cake: "textures/items/cake",
  pumpkin_pie: "textures/items/pumpkin_pie",
  spider_eye: "textures/items/spider_eye",
  magma_cream: "textures/items/magma_cream",
  rabbit_foot: "textures/items/rabbit_foot",
  phantom_membrane: "textures/items/phantom_membrane",
  ghast_tear: "textures/items/ghast_tear",
  nether_star: "textures/items/nether_star",
  shulker_shell: "textures/items/shulker_shell",
  echo_shard: "textures/items/echo_shard",
  amethyst_shard: "textures/items/amethyst_shard",
  armadillo_scute: "textures/items/armadillo_scute",
  breeze_rod: "textures/items/breeze_rod",
  mace: "textures/items/mace",
  honey_bottle: "textures/items/honey_bottle",
  honeycomb: "textures/items/honeycomb",
  egg: "textures/items/egg",
  snowball: "textures/items/snowball",
  name_tag: "textures/items/name_tag",
  lead: "textures/items/lead",
  saddle: "textures/items/saddle",
  trident: "textures/items/trident",
  fishing_rod: "textures/items/fishing_rod_uncast",
  lever: "textures/items/lever",
  hopper: "textures/items/hopper",
  chain: "textures/items/chain",
  campfire: "textures/items/campfire",
  soul_campfire: "textures/items/soul_campfire",
  crafting_table: "textures/blocks/crafting_table_front",
  furnace: "textures/blocks/furnace_front_off",
  blast_furnace: "textures/blocks/blast_furnace_front_off",
  smoker: "textures/blocks/smoker_front_off",
  dispenser: "textures/blocks/dispenser_front_horizontal",
  dropper: "textures/blocks/dropper_front_horizontal",
  observer: "textures/blocks/observer_front",
  piston: "textures/blocks/piston_side",
  sticky_piston: "textures/blocks/piston_top_sticky",
  barrel: "textures/blocks/barrel_side",
  chest: "textures/blocks/chest_front",
  brewing_stand: "textures/blocks/brewing_stand",
  bookshelf: "textures/blocks/bookshelf",
  beacon: "textures/blocks/beacon",
  redstone_torch: "textures/blocks/redstone_torch_on",
  torch: "textures/blocks/torch_on",
  stone: "textures/blocks/stone",
  granite: "textures/blocks/stone_granite",
  diorite: "textures/blocks/stone_diorite",
  andesite: "textures/blocks/stone_andesite",
  deepslate: "textures/blocks/deepslate/deepslate",
  cobbled_deepslate: "textures/blocks/deepslate/cobbled_deepslate",
  tuff: "textures/blocks/tuff",
  calcite: "textures/blocks/calcite",
  dripstone_block: "textures/blocks/dripstone_block",
  cobblestone: "textures/blocks/cobblestone",
  oak_planks: "textures/blocks/planks_oak",
  spruce_planks: "textures/blocks/planks_spruce",
  birch_planks: "textures/blocks/planks_birch",
  jungle_planks: "textures/blocks/planks_jungle",
  acacia_planks: "textures/blocks/planks_acacia",
  dark_oak_planks: "textures/blocks/planks_big_oak",
  mangrove_planks: "textures/blocks/mangrove_planks",
  cherry_planks: "textures/blocks/cherry_planks",
  bamboo_planks: "textures/blocks/bamboo_planks",
  pale_oak_planks: "textures/blocks/pale_oak_planks",
  sand: "textures/blocks/sand",
  gravel: "textures/blocks/gravel",
  dirt: "textures/blocks/dirt",
  farmland: "textures/blocks/farmland_wet",
  clay: "textures/blocks/clay",
  bricks: "textures/blocks/brick",
  nether_bricks: "textures/blocks/nether_brick",
  stone_bricks: "textures/blocks/stonebrick",
  glass: "textures/blocks/glass",
  glowstone: "textures/blocks/glowstone",
  ice: "textures/blocks/ice",
  tnt: "textures/blocks/tnt_side",
  iron_block: "textures/blocks/iron_block",
  gold_block: "textures/blocks/gold_block",
  diamond_block: "textures/blocks/diamond_block",
  emerald_block: "textures/blocks/emerald_block",
  lapis_block: "textures/blocks/lapis_block",
  copper_block: "textures/blocks/copper_block",
  netherite_block: "textures/blocks/netherite_block",
  raw_copper_block: "textures/blocks/raw_copper_block",
  raw_iron_block: "textures/blocks/raw_iron_block",
  raw_gold_block: "textures/blocks/raw_gold_block",
  redstone_block: "textures/blocks/redstone_block",
  coal_block: "textures/blocks/coal_block",
  iron_ore: "textures/blocks/iron_ore",
  coal_ore: "textures/blocks/coal_ore",
  diamond_ore: "textures/blocks/diamond_ore",
  gold_ore: "textures/blocks/gold_ore",
  emerald_ore: "textures/blocks/emerald_ore",
  copper_ore: "textures/blocks/copper_ore",
  lapis_ore: "textures/blocks/lapis_ore",
  deepslate_iron_ore: "textures/blocks/deepslate/deepslate_iron_ore",
  deepslate_coal_ore: "textures/blocks/deepslate/deepslate_coal_ore",
  deepslate_diamond_ore: "textures/blocks/deepslate/deepslate_diamond_ore",
  deepslate_gold_ore: "textures/blocks/deepslate/deepslate_gold_ore",
  deepslate_emerald_ore: "textures/blocks/deepslate/deepslate_emerald_ore",
  deepslate_copper_ore: "textures/blocks/deepslate/deepslate_copper_ore",
  deepslate_lapis_ore: "textures/blocks/deepslate/deepslate_lapis_ore",
  deepslate_redstone_ore: "textures/blocks/deepslate/deepslate_redstone_ore",
  copper_pickaxe: "textures/items/copper_pickaxe",
  wooden_pickaxe: "textures/items/wood_pickaxe",
  stone_pickaxe: "textures/items/stone_pickaxe",
  iron_pickaxe: "textures/items/iron_pickaxe",
  golden_pickaxe: "textures/items/gold_pickaxe",
  diamond_pickaxe: "textures/items/diamond_pickaxe",
  netherite_pickaxe: "textures/items/netherite_pickaxe",
  copper_axe: "textures/items/copper_axe",
  wooden_axe: "textures/items/wood_axe",
  stone_axe: "textures/items/stone_axe",
  iron_axe: "textures/items/iron_axe",
  golden_axe: "textures/items/gold_axe",
  diamond_axe: "textures/items/diamond_axe",
  netherite_axe: "textures/items/netherite_axe",
  copper_shovel: "textures/items/copper_shovel",
  wooden_shovel: "textures/items/wood_shovel",
  stone_shovel: "textures/items/stone_shovel",
  iron_shovel: "textures/items/iron_shovel",
  golden_shovel: "textures/items/gold_shovel",
  diamond_shovel: "textures/items/diamond_shovel",
  netherite_shovel: "textures/items/netherite_shovel",
  copper_hoe: "textures/items/copper_hoe",
  wooden_hoe: "textures/items/wood_hoe",
  stone_hoe: "textures/items/stone_hoe",
  iron_hoe: "textures/items/iron_hoe",
  golden_hoe: "textures/items/gold_hoe",
  diamond_hoe: "textures/items/diamond_hoe",
  netherite_hoe: "textures/items/netherite_hoe",
  wooden_sword: "textures/items/wood_sword",
  stone_sword: "textures/items/stone_sword",
  iron_sword: "textures/items/iron_sword",
  golden_sword: "textures/items/gold_sword",
  diamond_sword: "textures/items/diamond_sword",
  netherite_sword: "textures/items/netherite_sword",
  copper_sword: "textures/items/copper_sword",
};

const VERIFIED_CUSTOM_ICONS: Readonly<Record<string, string>> = {
  "mineblyat:placer": "textures/items/placer_icon",
  "mineblyat:destroyer": "textures/items/destroyer_icon",
  "mineblyat:enhanced_crafter": "textures/items/enhanced_crafter_icon",
};

const COLOR_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ["light_blue", "淡蓝色"],
  ["light_gray", "淡灰色"],
  ["magenta", "品红色"],
  ["orange", "橙色"],
  ["yellow", "黄色"],
  ["purple", "紫色"],
  ["brown", "棕色"],
  ["green", "绿色"],
  ["white", "白色"],
  ["black", "黑色"],
  ["cyan", "青色"],
  ["gray", "灰色"],
  ["blue", "蓝色"],
  ["lime", "黄绿色"],
  ["pink", "粉红色"],
  ["red", "红色"],
];

const COLOR_SUFFIXES: Readonly<Record<string, string>> = {
  wool: "羊毛",
  carpet: "地毯",
  stained_glass: "染色玻璃",
  stained_glass_pane: "染色玻璃板",
  concrete: "混凝土",
  concrete_powder: "混凝土粉末",
  terracotta: "陶瓦",
  glazed_terracotta: "带釉陶瓦",
  shulker_box: "潜影盒",
  bed: "床",
  banner: "旗帜",
  candle: "蜡烛",
  dye: "染料",
};

const WOOD_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ["mangrove", "红树木"],
  ["dark_oak", "深色橡木"],
  ["crimson", "绯红木"],
  ["warped", "诡异木"],
  ["cherry", "樱花木"],
  ["spruce", "云杉木"],
  ["bamboo", "竹"],
  ["acacia", "金合欢木"],
  ["birch", "白桦木"],
  ["jungle", "丛林木"],
  ["oak", "橡木"],
  ["pale_oak", "苍白橡木"],
];

const WOOD_SUFFIXES: Readonly<Record<string, string>> = {
  planks: "木板",
  log: "原木",
  wood: "木头",
  stairs: "楼梯",
  slab: "台阶",
  fence: "栅栏",
  fence_gate: "栅栏门",
  door: "门",
  trapdoor: "活板门",
  sign: "告示牌",
  hanging_sign: "悬挂式告示牌",
  pressure_plate: "压力板",
  button: "按钮",
  boat: "船",
  chest_boat: "运输船",
  sapling: "树苗",
  leaves: "树叶",
};

const TOOL_MATERIALS: Readonly<Record<string, string>> = {
  wooden: "木",
  stone: "石",
  copper: "铜",
  iron: "铁",
  golden: "金",
  diamond: "钻石",
  netherite: "下界合金",
};

const TOOL_KINDS: Readonly<Record<string, string>> = {
  pickaxe: "镐",
  axe: "斧",
  shovel: "锹",
  hoe: "锄",
  sword: "剑",
  spear: "矛",
  helmet: "头盔",
  chestplate: "胸甲",
  leggings: "护腿",
  boots: "靴子",
  horse_armor: "马铠",
};

function compositeItemName(path: string): string | undefined {
  for (const [prefix, color] of COLOR_PREFIXES) {
    if (!path.startsWith(prefix + "_")) continue;
    const suffix = COLOR_SUFFIXES[path.slice(prefix.length + 1)];
    if (suffix !== undefined) return color + suffix;
  }

  let woodPath = path;
  let stripped = false;
  if (woodPath.startsWith("stripped_")) {
    stripped = true;
    woodPath = woodPath.slice("stripped_".length);
  }
  for (const [prefix, wood] of WOOD_PREFIXES) {
    if (!woodPath.startsWith(prefix + "_")) continue;
    const suffix = WOOD_SUFFIXES[woodPath.slice(prefix.length + 1)];
    if (suffix !== undefined) {
      // Bedrock drops the 木 of 云杉木/白桦木/… in stripped log names
      // (去皮云杉原木), while 橡木/深色橡木/苍白橡木 keep it as 橡木原木.
      let base = wood;
      if (
        stripped &&
        suffix === "原木" &&
        base.endsWith("木") &&
        !base.endsWith("橡木")
      ) {
        base = base.slice(0, -1);
      }
      return (stripped ? "去皮" : "") + base + suffix;
    }
  }

  for (const [material, materialName] of Object.entries(TOOL_MATERIALS)) {
    if (!path.startsWith(material + "_")) continue;
    const kind = TOOL_KINDS[path.slice(material.length + 1)];
    if (kind !== undefined) return materialName + kind;
  }
  return undefined;
}

function itemName(typeId: string): string {
  const raw = typeId.trim();
  if (raw.length === 0) return "未知物品";
  const custom = CUSTOM_ITEM_NAMES[raw];
  if (custom !== undefined) return custom;
  if (raw.startsWith("minecraft:")) {
    const path = raw.slice("minecraft:".length);
    const direct = ITEM_NAMES[path];
    if (direct !== undefined && direct.length > 0) return direct;
    const composite = compositeItemName(path);
    if (composite !== undefined) return composite;
    return path.length > 0 ? path.replace(/_/g, " ") : "未知物品";
  }
  return raw.replace(/_/g, " ");
}

function stackName(stack: ItemStack): string {
  const tag = typeof stack.nameTag === "string" ? stack.nameTag.trim() : "";
  return tag.length > 0 ? tag : itemName(stackTypeId(stack));
}

function verifiedIcon(typeId: string): string | undefined {
  const raw = typeId.trim();
  const custom = VERIFIED_CUSTOM_ICONS[raw];
  if (custom !== undefined) return custom;
  if (!raw.startsWith("minecraft:")) return undefined;
  return VERIFIED_ITEM_ICONS[raw.slice("minecraft:".length)];
}

function stackButtonIcon(stack: ItemStack): string {
  return verifiedIcon(stackTypeId(stack)) ?? ICON_FILLED;
}

function stackText(stack: ItemStack, maxNameChars: number = MAX_NAME_CHARS): string {
  return `${clip(stackName(stack), maxNameChars)} ×${stackAmount(stack)}`;
}

function templateText(stack: ItemStack): string {
  if (stackAmount(stack) > 1) return stackText(stack);
  return clip(stackName(stack), MAX_NAME_CHARS);
}

function sameDisplayedItem(template: ItemStack, stock: ItemStack): boolean {
  return stackTypeId(template) === stackTypeId(stock) && stackName(template) === stackName(stock);
}

function slotStatusLine(view: SafeView, slot: number): string {
  const template = atSlot(view.templates, slot);
  const stock = atSlot(view.grid, slot);
  const disabled = Boolean(atSlot(view.disabled, slot));
  const number = slot + 1;
  if (!isStack(template)) {
    if (isStack(stock)) {
      return `[${number}] 无模板｜库存 ${stackText(stock)}${disabled ? "｜已停用" : ""}`;
    }
    return `[${number}] 空位｜${disabled ? "已停用" : "已启用"}`;
  }
  let stockLabel = "0";
  if (isStack(stock)) {
    stockLabel = sameDisplayedItem(template, stock) ? String(stackAmount(stock)) : stackText(stock);
  }
  return `[${number}] ${templateText(template)}｜库存 ${stockLabel}${disabled ? "｜已停用" : ""}`;
}

function shortSlotText(view: SafeView, slot: number): string {
  const template = atSlot(view.templates, slot);
  const stock = atSlot(view.grid, slot);
  const disabled = Boolean(atSlot(view.disabled, slot));
  const shown = isStack(template) ? template : isStack(stock) ? stock : undefined;
  if (!isStack(shown)) return clip(disabled ? "空位·停" : "空位", GRID_LABEL_CHARS);
  const amount = isStack(stock) ? stackAmount(stock) : 0;
  const suffix = `×${amount}${disabled ? "停" : ""}`;
  const name = stackName(shown).replace(/\s+/g, " ").trim() || "物品";
  const budget = Math.max(2, GRID_LABEL_CHARS - Array.from(suffix).length);
  return clip(name, budget) + suffix;
}

function slotIcon(view: SafeView, slot: number): string {
  if (Boolean(atSlot(view.disabled, slot))) return ICON_DISABLED;
  const template = atSlot(view.templates, slot);
  const stock = atSlot(view.grid, slot);
  const shown = isStack(template) ? template : isStack(stock) ? stock : undefined;
  if (isStack(shown)) return stackButtonIcon(shown);
  return ICON_EMPTY;
}

function inventoryStats(view: SafeView): { used: number; total: number } {
  let used = 0;
  let total = 0;
  for (let index = 0; index < INVENTORY_CAPACITY; index += 1) {
    const stack = atSlot(view.inventory, index);
    if (!isStack(stack)) continue;
    used += 1;
    total += stackAmount(stack);
  }
  return { used, total };
}

/**
 * One-line inventory digest for the custom home footer. The inventory page
 * still lists every one of the 36 real slots in full.
 */
function inventorySummary(view: SafeView): string {
  const stats = inventoryStats(view);
  if (stats.total === 0) return "背包：空（0/36 格）";
  const head = `背包 ${stats.used}/36格：`;
  const partsBudget = INVENTORY_SUMMARY_CHARS - Array.from(head).length - 1;
  const parts: string[] = [];
  let usedChars = 0;
  let omitted = false;
  for (let index = 0; index < INVENTORY_CAPACITY; index += 1) {
    const stack = atSlot(view.inventory, index);
    if (!isStack(stack)) continue;
    const part = `${clip(stackName(stack), 8)}×${stackAmount(stack)}`;
    const extra = Array.from(part).length + (parts.length > 0 ? 1 : 0);
    if (usedChars + extra > partsBudget) {
      omitted = true;
      break;
    }
    parts.push(part);
    usedChars += extra;
  }
  const body = parts.length > 0 ? parts.join("、") : `${stats.total} 件物品`;
  return `${head}${body}${omitted ? "…" : ""}`;
}

function channelNoticeText(notice: Notice | undefined, actionLabel: string): string {
  if (notice === undefined) return clip(actionLabel, CHANNEL_NOTICE_CHARS);
  const prefix =
    notice.kind === "error" ? "未完成：" : notice.kind === "info" ? "提示：" : "已完成：";
  return `${prefix}${clip(notice.text, CHANNEL_NOTICE_CHARS)}`;
}

function inventoryPositionLabel(index: number): string {
  if (index >= 0 && index < 9) return `快捷栏 ${index + 1}`;
  if (index >= 9 && index < INVENTORY_CAPACITY) return `背包 ${index - 8}`;
  return `背包槽 ${index + 1}`;
}

function collectSources(view: SafeView): SourceEntry[] {
  const sources: SourceEntry[] = [];
  for (let index = 0; index < INVENTORY_CAPACITY; index += 1) {
    const stack = atSlot(view.inventory, index);
    if (isStack(stack)) sources.push({ index, stack });
  }
  return sources;
}

function noticeLines(notice: Notice | undefined): string[] {
  if (notice === undefined) return [];
  const prefix =
    notice.kind === "error" ? "【操作未完成】" : notice.kind === "info" ? "【提示】" : "【已完成】";
  return [`${prefix}${notice.text}`, ""];
}

function normalizeView(view: CrafterView): SafeView {
  return {
    locked: Boolean(view.locked),
    grid: Array.isArray(view.grid) ? view.grid : [],
    templates: Array.isArray(view.templates) ? view.templates : [],
    disabled: Array.isArray(view.disabled) ? view.disabled : [],
    result: view.result,
    inventory: Array.isArray(view.inventory) ? view.inventory : [],
  };
}

async function presentForm(
  form: ActionFormData,
  player: Player,
): Promise<{ readonly selection?: number; readonly canceled: boolean } | undefined> {
  try {
    return await form.show(player);
  } catch {
    return undefined;
  }
}

async function runSession(
  player: Player,
  read: () => CrafterView | undefined,
  act: (action: CrafterAction) => string | undefined,
): Promise<void> {
  let page: Page = { kind: "home" };
  let notice: Notice | undefined;
  // Handlers update these variables from closures; read through a function so
  // control-flow narrowing does not freeze the first page kind.
  const currentPage = (): Page => page;

  const performAction = (action: CrafterAction, successText: string): boolean => {
    let failure: string | undefined;
    try {
      failure = act(action);
    } catch {
      notice = { kind: "error", text: "操作失败，请重试。" };
      return false;
    }
    if (failure !== undefined) {
      const trimmed = typeof failure === "string" ? failure.trim() : "";
      notice = {
        kind: "error",
        text: clip(trimmed.length > 0 ? trimmed : "操作未完成，请重试。", MAX_NOTICE_CHARS),
      };
      return false;
    }
    notice = { kind: "success", text: successText };
    return true;
  };

  const addButton = (
    built: BuiltForm,
    text: string,
    iconPath: string | undefined,
    handler: () => void,
  ): void => {
    if (iconPath === undefined) built.form.button(text);
    else built.form.button(text, iconPath);
    built.handlers.push(handler);
  };

  const addClose = (built: BuiltForm): void => {
    addButton(built, "关闭", ICON_CLOSE, () => undefined);
    built.closeIndex = built.handlers.length - 1;
  };

  const buildUnavailable = (): BuiltForm => {
    const form = new ActionFormData()
      .title(TITLE)
      .body("无法读取增强型合成器的状态。\n\n请点“重试”；若仍然失败，请关闭界面后靠近合成器再次右键。")
      .button("重试")
      .button("关闭");
    return { form, handlers: [] };
  };

  const buildHome = (view: SafeView): BuiltForm => {
    const lines: string[] = [];
    lines.push(...noticeLines(notice));
    lines.push(view.locked ? "状态：已锁定（仅可查看与解锁）" : "状态：未锁定（可放取物品并编辑空格）");
    lines.push("");
    lines.push("配方格（模板｜库存）");
    for (let slot = 0; slot < SLOT_COUNT; slot += 1) lines.push(slotStatusLine(view, slot));
    lines.push("");
    lines.push(`合成结果：${isStack(view.result) ? stackText(view.result) : "暂无合成结果"}`);
    const stats = inventoryStats(view);
    lines.push(`背包：已用 ${stats.used}/${INVENTORY_CAPACITY} 格，共 ${stats.total} 件物品`);

    const form = new ActionFormData().title(view.locked ? TITLE_LOCKED : TITLE_UNLOCKED).body(lines.join("\n"));
    const built: BuiltForm = { form, handlers: [] };
    const actionLabel = view.locked ? "解锁并编辑" : "锁定配方";
    if (view.locked) {
      addButton(built, channelNoticeText(notice, actionLabel), ICON_UNLOCK, () => {
        performAction({ kind: "unlock" }, "已解锁配方，现在可以放取物品并编辑空格。");
        page = { kind: "home" };
      });
    } else {
      addButton(built, channelNoticeText(notice, actionLabel), ICON_LOCK, () => {
        performAction({ kind: "lock" }, "已锁定配方，现在仅可查看与解锁。");
        page = { kind: "home" };
      });
    }

    for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
      addButton(built, shortSlotText(view, slot), slotIcon(view, slot), () => {
        if (view.locked) {
          // Locked rows stay in the form as live display/data channels only.
          // Tapping one never reaches the engine and never edits the grid.
          notice = {
            kind: "info",
            text: `配方已锁定：第${slot + 1}格仅展示，解锁后才能编辑。`,
          };
          page = { kind: "home" };
          return;
        }
        page = { kind: "slot", slot };
        notice = undefined;
      });
    }
    addButton(built, "背包一览", ICON_INVENTORY, () => {
      page = { kind: "inventory" };
      notice = undefined;
    });
    // Read-only data channels 11 and 12. In the custom resource-pack layout
    // they are rendered as the result preview and the bag digest; in the
    // vanilla fallback they are ordinary explanatory rows.
    const resultLabel = `合成结果：${isStack(view.result) ? stackText(view.result, 10) : "暂无结果"}`;
    addButton(built, resultLabel, isStack(view.result) ? stackButtonIcon(view.result) : undefined, () => {
      notice = { kind: "info", text: "合成结果仅作预览，不会直接放入背包。" };
      page = { kind: "home" };
    });
    addButton(built, inventorySummary(view), undefined, () => {
      page = { kind: "inventory" };
      notice = undefined;
    });
    addClose(built);
    if (built.handlers.length !== HOME_BUTTON_COUNT || built.closeIndex !== HOME_CLOSE_INDEX) {
      // Keeps the fixed data-channel contract honest if this function is
      // edited later; the custom JSON UI reads indices 0..12 and its close
      // button sends index 13.
      throw new Error("Enhanced Crafter home channel count changed");
    }
    return built;
  };

  const buildSlot = (view: SafeView, slot: number): BuiltForm => {
    const template = atSlot(view.templates, slot);
    const stock = atSlot(view.grid, slot);
    const disabled = Boolean(atSlot(view.disabled, slot));
    const hasTemplate = isStack(template);
    const hasStock = isStack(stock);
    const isEmpty = !hasTemplate && !hasStock;
    const sources = collectSources(view);

    const lines: string[] = [];
    lines.push(...noticeLines(notice));
    lines.push(`第 ${slot + 1} 格（第${Math.floor(slot / 3) + 1}行，第${(slot % 3) + 1}列）`);
    lines.push(`模板：${hasTemplate ? templateText(template) : "未设置"}`);
    lines.push(`库存：${hasStock ? stackText(stock) : "0"}`);
    if (hasTemplate) {
      lines.push(`状态：${disabled ? "已停用" : "已启用"}`);
    } else if (hasStock) {
      lines.push(`状态：空格有库存${disabled ? "（已停用）" : "（已启用）"}`);
    } else {
      lines.push(`状态：${disabled ? "已停用（不参与自动合成）" : "已启用"}`);
    }
    lines.push("");
    lines.push(sources.length > 0 ? "可从背包选择物品放入这一格。" : "背包里没有可放入的物品。");

    const form = new ActionFormData().title(`${TITLE} · 第${slot + 1}格`).body(lines.join("\n"));
    const built: BuiltForm = { form, handlers: [] };

    if (hasStock) {
      const taken = stackText(stock);
      addButton(built, `取回整格：${taken}`, ICON_TAKE, () => {
        performAction({ kind: "take", slot }, `已取回整格：${taken}。`);
        page = { kind: "slot", slot };
      });
    }

    if (isEmpty) {
      addButton(built, disabled ? "启用此空格" : "停用此空格", disabled ? ICON_FILLED : ICON_DISABLED, () => {
        const successText = disabled ? `已启用第${slot + 1}格。` : `已停用第${slot + 1}格。`;
        performAction({ kind: "toggle", slot }, successText);
        page = { kind: "slot", slot };
      });
    }

    if (sources.length > 0) {
      addButton(built, "放入 1 个物品…", ICON_PUT_ONE, () => {
        page = { kind: "source", slot, all: false };
        notice = undefined;
      });
      addButton(built, "放入整叠物品…", ICON_PUT_STACK, () => {
        page = { kind: "source", slot, all: true };
        notice = undefined;
      });
    }

    addButton(built, "返回合成器总览", undefined, () => {
      page = { kind: "home" };
      notice = undefined;
    });
    addClose(built);
    return built;
  };

  const buildSource = (view: SafeView, slot: number, all: boolean): BuiltForm => {
    const template = atSlot(view.templates, slot);
    const stock = atSlot(view.grid, slot);
    const sources = collectSources(view);

    const lines: string[] = [];
    lines.push(...noticeLines(notice));
    lines.push(`放入目标：第 ${slot + 1} 格（第${Math.floor(slot / 3) + 1}行，第${(slot % 3) + 1}列）`);
    lines.push(`放入方式：${all ? "整叠" : "1 个"}`);
    lines.push(`当前模板：${isStack(template) ? templateText(template) : "未设置"}`);
    lines.push(`当前库存：${isStack(stock) ? stackText(stock) : "0"}`);
    lines.push("");
    lines.push(sources.length > 0 ? "请选择一件来源物品：" : "背包里没有可放入的物品。");

    const form = new ActionFormData().title(`${TITLE} · 选择放入物品`).body(lines.join("\n"));
    const built: BuiltForm = { form, handlers: [] };

    for (const source of sources) {
      const { index, stack } = source;
      const button = `${inventoryPositionLabel(index)}｜${stackText(stack, 18)}`;
      addButton(built, button, stackButtonIcon(stack), () => {
        const name = clip(stackName(stack), MAX_NAME_CHARS);
        const successText = all
          ? `已把整叠放入第${slot + 1}格：${stackText(stack)}。`
          : `已放入 1 个${name}。`;
        if (performAction({ kind: "put", slot, source: index, all }, successText)) {
          page = { kind: "slot", slot };
        }
      });
    }

    addButton(built, "返回第" + (slot + 1) + "格", undefined, () => {
      page = { kind: "slot", slot };
      notice = undefined;
    });
    addClose(built);
    return built;
  };

  const buildInventory = (view: SafeView): BuiltForm => {
    const lines: string[] = [];
    lines.push(...noticeLines(notice));
    lines.push("玩家背包（只读）");
    for (let index = 0; index < INVENTORY_CAPACITY; index += 1) {
      const stack = atSlot(view.inventory, index);
      lines.push(`${inventoryPositionLabel(index)}｜${isStack(stack) ? stackText(stack, 20) : "空"}`);
    }
    const form = new ActionFormData().title(`${TITLE} · 背包一览`).body(lines.join("\n"));
    const built: BuiltForm = { form, handlers: [] };
    addButton(built, "返回合成器总览", undefined, () => {
      page = { kind: "home" };
      notice = undefined;
    });
    addClose(built);
    return built;
  };

  for (;;) {
    let rawView: CrafterView | undefined;
    try {
      rawView = read();
    } catch {
      rawView = undefined;
    }

    if (rawView === undefined || rawView === null) {
      const unavailable = buildUnavailable();
      const response = await presentForm(unavailable.form, player);
      if (response === undefined || response.canceled || response.selection === undefined) return;
      if (response.selection === 0) {
        page = { kind: "home" };
        notice = undefined;
        continue;
      }
      return;
    }

    const view = normalizeView(rawView);
    const shownPage = currentPage();
    let built: BuiltForm;
    if (view.locked) {
      // Locking keeps read-only browsing of the inventory digest/list, but
      // closes slot/source editing pages and returns to the home overview.
      built = shownPage.kind === "inventory" ? buildInventory(view) : buildHome(view);
    } else if (
      shownPage.kind === "slot" &&
      Number.isInteger(shownPage.slot) &&
      shownPage.slot >= 0 &&
      shownPage.slot < SLOT_COUNT
    ) {
      built = buildSlot(view, shownPage.slot);
    } else if (
      shownPage.kind === "source" &&
      Number.isInteger(shownPage.slot) &&
      shownPage.slot >= 0 &&
      shownPage.slot < SLOT_COUNT
    ) {
      built = buildSource(view, shownPage.slot, shownPage.all);
    } else if (shownPage.kind === "inventory") {
      built = buildInventory(view);
    } else {
      built = buildHome(view);
    }

    const response = await presentForm(built.form, player);
    if (response === undefined || response.canceled || response.selection === undefined) return;
    if (built.closeIndex !== undefined && response.selection === built.closeIndex) return;
    if (response.selection < 0 || response.selection >= built.handlers.length) return;
    built.handlers[response.selection]?.();
  }
}

/**
 * Show the Enhanced Crafter menu for one player.
 *
 * A session is started at most once per player object until its form closes.
 * The returned promise is intentionally not exposed; UI failures are contained
 * so a closed or interrupted form cannot crash the behavior pack tick loop.
 */
export function showCrafterUI(
  player: Player,
  read: () => CrafterView | undefined,
  act: (action: CrafterAction) => string | undefined,
): void {
  if (player === null || (typeof player !== "object" && typeof player !== "function")) return;
  if (activeSessions.has(player)) return;
  const token = Symbol("enhanced-crafter-ui");
  activeSessions.set(player, token);
  void runSession(player, read, act)
    .catch(() => undefined)
    .finally(() => {
      if (activeSessions.get(player) === token) activeSessions.delete(player);
    });
}
