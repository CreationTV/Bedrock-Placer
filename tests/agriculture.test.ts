import assert from "node:assert/strict";
import test from "node:test";
import { MinecraftBlockTypes, MinecraftItemTypes } from "@minecraft/vanilla-data";
import { PLANT_BLOCKS, PLANT_IDS, plantPlan } from "../src/agriculture.js";

interface TestSample {
  readonly typeId: string;
  readonly states?: Readonly<Record<string, string | number | boolean>>;
  readonly waterlogged?: boolean;
  readonly light?: number;
  readonly sky?: number;
}

type TestContext = {
  readonly facing: "down" | "up" | "north" | "south" | "west" | "east";
  readonly horizontal: "north" | "south" | "west" | "east";
  at(dx: number, dy: number, dz: number): TestSample | undefined;
};

function context(
  cells: Record<string, TestSample>,
  facing: "down" | "up" | "north" | "south" | "west" | "east" = "north",
): TestContext {
  return {
    facing,
    horizontal: facing === "down" || facing === "up" ? "north" : facing,
    at(dx, dy, dz) {
      return cells[`${dx},${dy},${dz}`];
    },
  };
}

function plan(
  item: string,
  cells: Record<string, TestSample>,
  facing: "down" | "up" | "north" | "south" | "west" | "east" = "north",
) {
  return plantPlan(`minecraft:${item}`, facing, context(cells, facing));
}

const AIR: TestSample = { typeId: "minecraft:air" };
const WATER: TestSample = { typeId: "minecraft:water" };
const GRASS: TestSample = { typeId: "minecraft:grass_block" };
const DIRT: TestSample = { typeId: "minecraft:dirt" };
const SAND: TestSample = { typeId: "minecraft:sand" };
const STONE: TestSample = { typeId: "minecraft:stone" };
const FARMLAND: TestSample = { typeId: "minecraft:farmland" };

test("plant tables expose 72 unique Bedrock item IDs and valid block mappings", () => {
  assert.equal(PLANT_IDS.length, 72);
  assert.equal(new Set(PLANT_IDS).size, 72);
  const itemIds = new Set<string>(Object.values(MinecraftItemTypes));
  const blockIds = new Set<string>(Object.values(MinecraftBlockTypes));
  assert.deepEqual([...PLANT_IDS].sort(), Object.keys(PLANT_BLOCKS).sort());
  for (const itemId of PLANT_IDS) {
    assert.ok(itemIds.has(itemId), `unknown item ${itemId}`);
    const blockId = PLANT_BLOCKS[itemId];
    assert.ok(blockId, `missing mapping ${itemId}`);
    assert.ok(blockIds.has(blockId), `unknown block ${blockId}`);
  }
  assert.equal(PLANT_BLOCKS["minecraft:sugar_cane"], "minecraft:reeds");
  assert.equal(PLANT_BLOCKS["minecraft:waterlily"], "minecraft:waterlily");
  assert.equal(PLANT_BLOCKS["minecraft:lily_pad"], undefined);
  assert.equal(PLANT_BLOCKS["minecraft:cocoa_beans"], "minecraft:cocoa");
  assert.equal(PLANT_BLOCKS["minecraft:carrot"], "minecraft:carrots");
  assert.equal(PLANT_BLOCKS["minecraft:potato"], "minecraft:potatoes");
  assert.equal(PLANT_BLOCKS["minecraft:deadbush"], "minecraft:deadbush");
  assert.equal(PLANT_BLOCKS["minecraft:glow_berries"], "minecraft:cave_vines");
});

test("saplings require soil and write age_bit; azaleas are state-free; mangrove supports sand and water", () => {
  const saplings = [
    "oak_sapling", "spruce_sapling", "birch_sapling", "jungle_sapling",
    "acacia_sapling", "dark_oak_sapling", "cherry_sapling", "poplar_sapling",
    "pale_oak_sapling",
  ];
  for (const sapling of saplings) {
    assert.deepEqual(plan(sapling, { "0,-1,0": GRASS }), {
      typeId: `minecraft:${sapling}`,
      states: { age_bit: false },
    });
    assert.equal(plan(sapling, { "0,-1,0": STONE }), undefined);
    assert.equal(plan(sapling, {}), undefined);
  }
  assert.deepEqual(plan("azalea", { "0,-1,0": DIRT }), { typeId: "minecraft:azalea" });
  assert.deepEqual(plan("flowering_azalea", { "0,-1,0": GRASS }), {
    typeId: "minecraft:flowering_azalea",
  });
  assert.deepEqual(plan("mangrove_propagule", { "0,-1,0": SAND }), {
    typeId: "minecraft:mangrove_propagule",
    states: { hanging: false, propagule_stage: 0 },
  });
  assert.deepEqual(
    plan("mangrove_propagule", { "0,-1,0": { typeId: "minecraft:mud" }, "0,0,0": WATER }),
    {
      typeId: "minecraft:mangrove_propagule",
      states: { hanging: false, propagule_stage: 0 },
      replaceWater: true,
      waterlogged: true,
    },
  );
  assert.equal(plan("mangrove_propagule", { "0,-1,0": STONE }), undefined);
});

test("crops require farmland, nether wart requires soul sand, and stems map correctly", () => {
  const crops: Record<string, string> = {
    wheat_seeds: "wheat",
    carrot: "carrots",
    potato: "potatoes",
    beetroot_seeds: "beetroot",
    pumpkin_seeds: "pumpkin_stem",
    melon_seeds: "melon_stem",
  };
  for (const [item, block] of Object.entries(crops)) {
    assert.deepEqual(plan(item, { "0,-1,0": FARMLAND }), {
      typeId: `minecraft:${block}`,
      states: { growth: 0 },
    });
    assert.equal(plan(item, { "0,-1,0": DIRT }), undefined);
    assert.equal(plan(item, {}), undefined);
  }
  assert.deepEqual(
    plan("nether_wart", { "0,-1,0": { typeId: "minecraft:soul_sand" } }),
    { typeId: "minecraft:nether_wart", states: { age: 0 } },
  );
  assert.equal(plan("nether_wart", { "0,-1,0": { typeId: "minecraft:soul_soil" } }), undefined);
});

test("cocoa requires a horizontal jungle log and maps facing to Bedrock direction", () => {
  assert.deepEqual(
    plan("cocoa_beans", { "0,0,-1": { typeId: "minecraft:jungle_log" } }, "north"),
    { typeId: "minecraft:cocoa", states: { age: 0, direction: 0 } },
  );
  assert.deepEqual(
    plan("cocoa_beans", { "1,0,0": { typeId: "minecraft:jungle_wood" } }, "north"),
    { typeId: "minecraft:cocoa", states: { age: 0, direction: 1 } },
  );
  assert.deepEqual(
    plan("cocoa_beans", { "0,0,1": { typeId: "minecraft:stripped_jungle_log" } }, "up"),
    { typeId: "minecraft:cocoa", states: { age: 0, direction: 2 } },
  );
  assert.deepEqual(
    plan("cocoa_beans", { "-1,0,0": { typeId: "minecraft:stripped_jungle_wood" } }, "north"),
    { typeId: "minecraft:cocoa", states: { age: 0, direction: 3 } },
  );
  // Facing north means the placer occupies the south (+Z) side, so a log there is impossible.
  assert.equal(
    plan("cocoa_beans", { "0,0,1": { typeId: "minecraft:jungle_log" } }, "north"),
    undefined,
  );
  // With a vertical facing the placer is not on any horizontal side.
  assert.deepEqual(
    plan("cocoa_beans", { "0,0,1": { typeId: "minecraft:jungle_log" } }, "down"),
    { typeId: "minecraft:cocoa", states: { age: 0, direction: 2 } },
  );
  assert.equal(plan("cocoa_beans", { "1,0,0": { typeId: "minecraft:oak_log" } }), undefined);
});

test("sugar cane, bamboo and cactus check their base and local neighborhood", () => {
  assert.deepEqual(
    plan("sugar_cane", { "0,-1,0": SAND, "1,-1,0": WATER }),
    { typeId: "minecraft:reeds", states: { age: 0 } },
  );
  assert.deepEqual(
    plan("sugar_cane", { "0,-1,0": GRASS, "0,-1,1": WATER }),
    { typeId: "minecraft:reeds", states: { age: 0 } },
  );
  assert.equal(plan("sugar_cane", { "0,-1,0": SAND, "1,0,0": AIR }), undefined);
  assert.equal(plan("sugar_cane", { "0,-1,0": SAND, "1,1,0": WATER }), undefined);
  assert.equal(plan("sugar_cane", { "0,-1,0": STONE, "1,-1,0": WATER }), undefined);

  assert.deepEqual(plan("bamboo", { "0,-1,0": SAND }), {
    typeId: "minecraft:bamboo_sapling",
    states: {
      age_bit: false,
    },
  });
  assert.deepEqual(plan("bamboo", { "0,-1,0": GRASS }), {
    typeId: "minecraft:bamboo_sapling",
    states: {
      age_bit: false,
    },
  });
  assert.equal(plan("bamboo", { "0,-1,0": STONE }), undefined);

  const cactusCells = {
    "0,-1,0": SAND,
    "1,0,0": AIR,
    "-1,0,0": AIR,
    "0,0,1": AIR,
    "0,0,-1": AIR,
  };
  assert.deepEqual(plan("cactus", cactusCells), {
    typeId: "minecraft:cactus",
    states: { age: 0 },
  });
  assert.equal(plan("cactus", { ...cactusCells, "1,0,0": STONE }), undefined);
  assert.deepEqual(plan("cactus", { ...cactusCells, "1,0,0": { typeId: "minecraft:water" } }), {
    typeId: "minecraft:cactus",
    states: { age: 0 },
  });
  const missingNeighbor = { ...cactusCells };
  delete (missingNeighbor as Partial<typeof cactusCells>)["1,0,0"];
  assert.equal(plan("cactus", missingNeighbor), undefined);
  assert.equal(plan("cactus", { ...cactusCells, "0,-1,0": DIRT }), undefined);
});

test("mushrooms require low light and solid ground; nether fungi use their own nylium", () => {
  const darkAir: TestSample = { typeId: "minecraft:air", light: 12 };
  const brightAir: TestSample = { typeId: "minecraft:air", light: 13 };
  for (const mushroom of ["red_mushroom", "brown_mushroom"]) {
    assert.deepEqual(plan(mushroom, { "0,-1,0": STONE, "0,0,0": darkAir }), {
      typeId: `minecraft:${mushroom}`,
    });
    assert.equal(plan(mushroom, { "0,-1,0": STONE, "0,0,0": brightAir }), undefined);
    assert.equal(plan(mushroom, { "0,-1,0": STONE, "0,0,0": AIR }), undefined);
    assert.equal(plan(mushroom, { "0,-1,0": AIR, "0,0,0": darkAir }), undefined);
  }
  for (const fungus of ["crimson_fungus", "warped_fungus"]) {
    const nylium = fungus === "crimson_fungus" ? "crimson_nylium" : "warped_nylium";
    const wrongNylium = fungus === "crimson_fungus" ? "warped_nylium" : "crimson_nylium";
    assert.deepEqual(plan(fungus, { "0,-1,0": { typeId: `minecraft:${nylium}` } }), {
      typeId: `minecraft:${fungus}`,
    });
    assert.deepEqual(plan(fungus, { "0,-1,0": { typeId: "minecraft:dirt" } }), {
      typeId: `minecraft:${fungus}`,
    });
    assert.equal(plan(fungus, { "0,-1,0": { typeId: `minecraft:${wrongNylium}` } }), undefined);
    assert.equal(plan(fungus, { "0,-1,0": STONE }), undefined);
  }
});

test("flowers, grass and dead bush validate soil; two-block plants set both halves", () => {
  const smallFlowers = [
    "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet",
    "red_tulip", "orange_tulip", "white_tulip", "pink_tulip",
    "oxeye_daisy", "cornflower", "lily_of_the_valley", "torchflower",
  ];
  for (const flower of smallFlowers) {
    assert.deepEqual(plan(flower, { "0,-1,0": GRASS }), { typeId: `minecraft:${flower}` });
    assert.equal(plan(flower, { "0,-1,0": STONE }), undefined);
  }
  for (const short of ["fern", "short_grass"]) {
    assert.deepEqual(plan(short, { "0,-1,0": DIRT }), { typeId: `minecraft:${short}` });
    assert.equal(plan(short, { "0,-1,0": SAND }), undefined);
  }
  assert.deepEqual(plan("deadbush", { "0,-1,0": SAND }), { typeId: "minecraft:deadbush" });
  assert.deepEqual(plan("deadbush", { "0,-1,0": { typeId: "minecraft:orange_terracotta" } }), {
    typeId: "minecraft:deadbush",
  });
  assert.equal(plan("deadbush", { "0,-1,0": STONE }), undefined);

  const tallPlants = ["sunflower", "lilac", "rose_bush", "peony", "pitcher_plant", "tall_grass", "large_fern"];
  for (const tall of tallPlants) {
    const long = `minecraft:${tall}`;
    assert.deepEqual(plan(tall, { "0,-1,0": GRASS, "0,1,0": AIR }), {
      typeId: long,
      states: { upper_block_bit: false },
      above: { typeId: long, states: { upper_block_bit: true } },
    });
    assert.equal(plan(tall, { "0,-1,0": GRASS, "0,1,0": STONE }), undefined);
    assert.equal(plan(tall, { "0,-1,0": GRASS }), undefined);
    assert.equal(plan(tall, { "0,-1,0": STONE, "0,1,0": AIR }), undefined);
  }
});

test("sweet berries use soil and glow berries require a ceiling support", () => {
  assert.deepEqual(plan("sweet_berries", { "0,-1,0": GRASS }), {
    typeId: "minecraft:sweet_berry_bush",
    states: { growth: 0 },
  });
  assert.equal(plan("sweet_berries", { "0,-1,0": STONE }), undefined);
  assert.deepEqual(plan("glow_berries", { "0,1,0": STONE }), {
    typeId: "minecraft:cave_vines",
  });
  assert.equal(plan("glow_berries", { "0,1,0": AIR }), undefined);
  assert.equal(plan("glow_berries", {}), undefined);
});

test("aquatic plants replace water with waterlogged plans and require floors", () => {
  assert.deepEqual(
    plan("kelp", { "0,0,0": WATER, "0,-1,0": SAND }),
    {
      typeId: "minecraft:kelp",
      states: { kelp_age: 0 },
      replaceWater: true,
      waterlogged: true,
    },
  );
  assert.deepEqual(
    plan("seagrass", { "0,0,0": WATER, "0,-1,0": { typeId: "minecraft:gravel" } }),
    {
      typeId: "minecraft:seagrass",
      states: { sea_grass_type: "default" },
      replaceWater: true,
      waterlogged: true,
    },
  );
  assert.deepEqual(
    plan("sea_pickle", { "0,0,0": WATER, "0,-1,0": STONE }),
    {
      typeId: "minecraft:sea_pickle",
      states: { cluster_count: 0, dead_bit: false },
      replaceWater: true,
      waterlogged: true,
    },
  );
  assert.equal(plan("kelp", { "0,0,0": AIR, "0,-1,0": SAND }), undefined);
  assert.equal(plan("seagrass", { "0,0,0": WATER, "0,-1,0": WATER }), undefined);
  assert.equal(plan("sea_pickle", { "0,0,0": WATER }), undefined);

  assert.deepEqual(plan("waterlily", { "0,0,0": AIR, "0,-1,0": WATER }), {
    typeId: "minecraft:waterlily",
  });
  assert.equal(plan("waterlily", { "0,0,0": WATER, "0,-1,0": WATER }), undefined);
  assert.equal(plan("waterlily", { "0,0,0": AIR, "0,-1,0": AIR }), undefined);
  assert.equal(plan("waterlily", {}), undefined);
});

test("unknown items, prototype keys and missing contexts are rejected", () => {
  assert.equal(plantPlan("minecraft:apple", "north", context({ "0,-1,0": GRASS })), undefined);
  assert.equal(plantPlan("toString", "north", context({ "0,-1,0": GRASS })), undefined);
  assert.equal(plantPlan("minecraft:oak_sapling", "north"), undefined);
});

test("flower seeds, desert plants, and ceiling flowers use distinct supports", () => {
  for (const [seed, crop] of [["torchflower_seeds", "torchflower_crop"], ["pitcher_pod", "pitcher_crop"]] as const) {
    assert.equal(plan(seed, { "0,-1,0": FARMLAND })?.typeId, "minecraft:" + crop);
    assert.equal(plan(seed, { "0,-1,0": SAND }), undefined);
  }
  assert.equal(plan("spore_blossom", { "0,1,0": STONE })?.typeId, "minecraft:spore_blossom");
  assert.equal(plan("spore_blossom", { "0,-1,0": STONE }), undefined);
  assert.equal(plan("chorus_flower", { "0,-1,0": STONE }), undefined);
  assert.equal(plan("short_dry_grass", { "0,-1,0": SAND })?.typeId, "minecraft:short_dry_grass");
  assert.equal(plan("waterlily", { "0,0,0": AIR, "0,-1,0": { ...WATER, states: { liquid_depth: 3 } } }), undefined);
  assert.equal(plan("sugar_cane", { "0,-1,0": DIRT, "1,0,0": WATER }), undefined);
});
