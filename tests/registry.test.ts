import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";

import { MinecraftBlockTypes, MinecraftItemTypes } from "@minecraft/vanilla-data";

import { PLANT_BLOCKS, PLANT_IDS } from "../src/agriculture.js";
import { EXPANSION_IDS } from "../src/expansion.js";
import { FACINGS } from "../src/directions.js";
import {
  BLOCK_REGISTRY,
  CONCRETE_IDS,
  CUBE_BASE_IDS,
  DYE_COLORS,
  GRAVITY_IDS,
  PILLAR_IDS,
  PLAIN_WOOL_IDS,
  PLANKS_IDS,
  PLACER_BLOCK_ID,
  PLACER_DELAY_TICKS,
  PLACER_ITEM_ID,
  PLACER_INVENTORY_SIZE,
  STAINED_GLASS_IDS,
  TERRACOTTA_IDS,
  getBlockDefinition,
  isSupportedBlockType,
  makePlacementPlan,
  type BlockKind,
} from "../src/registry.js";

const require = createRequire(import.meta.url);
// The package exports only its built entry point, so resolve that file and
// walk up from lib/ to the package root instead of importing package.json.
const vanillaRoot = dirname(dirname(require.resolve("@minecraft/vanilla-data")));
const blockDts = readFileSync(join(vanillaRoot, "lib", "mojang-block.d.ts"), "utf8");

const stateMapStart = blockDts.indexOf("export type BlockStateMapping = {");
assert.notEqual(stateMapStart, -1, "BlockStateMapping should exist in @minecraft/vanilla-data");
const stateMapEnd = blockDts.indexOf("\n};", stateMapStart);
assert.notEqual(stateMapEnd, -1);
const stateMapText = blockDts.slice(stateMapStart, stateMapEnd);
const blockStates = new Map<string, string>();
for (const line of stateMapText.split(/\r?\n/)) {
  const hit = /^\s*'([^']+)':\s*(\w+States);\s*$/.exec(line);
  if (hit !== null) blockStates.set(hit[1], hit[2]);
}

const aliases = new Map<string, string>();
for (const hit of blockDts.matchAll(/^export type (\w+States) = Pick<BlockStateSuperset, ([^;]+)>;$/gm)) {
  aliases.set(hit[1], hit[2]);
}

function vanillaStateNames(typeId: string): readonly string[] {
  const aliasName = blockStates.get(typeId);
  if (aliasName === undefined) return [];
  const fields = aliases.get(aliasName);
  if (fields === undefined) throw new Error(`No expanded state alias for ${typeId} (${aliasName})`);
  return [...fields.matchAll(/'([^']+)'/g)].map((hit) => hit[1]);
}

const vanillaIds = new Set<string>(Object.values(MinecraftBlockTypes));

test("add-on identifiers and timing constants are stable", () => {
  assert.equal(PLACER_BLOCK_ID, "mineblyat:placer");
  assert.equal(PLACER_ITEM_ID, "mineblyat:placer");
  assert.equal(PLACER_INVENTORY_SIZE, 9);
  assert.equal(PLACER_DELAY_TICKS, 4);
});

test("the built-in vanilla data is the expected 1.26.50 snapshot", () => {
  const pkg = JSON.parse(
    readFileSync(join(vanillaRoot, "package.json"), "utf8"),
  ) as { name?: string; version?: string };
  assert.equal(pkg.name, "@minecraft/vanilla-data");
  assert.equal(pkg.version, "1.26.50");
  assert.equal(vanillaIds.has("minecraft:stone"), true);
  assert.equal(vanillaIds.has(MinecraftBlockTypes.Deepslate), true);
});

const originalIds = [
  ...CUBE_BASE_IDS,
  ...PLAIN_WOOL_IDS,
  ...STAINED_GLASS_IDS,
  ...CONCRETE_IDS,
  ...TERRACOTTA_IDS,
  ...PLANKS_IDS,
  ...PILLAR_IDS,
  ...GRAVITY_IDS,
];

test("the exact 272 IDs shipped in 1.1.0 keep their original registry kinds", () => {
  assert.equal(originalIds.length, 272);
  assert.equal(new Set(originalIds).size, 272);
  // SHA-256 of the sorted v1.1.0 SUPPORTED_BLOCKS.txt lines joined with LF.
  const digest = createHash("sha256").update([...originalIds].sort().join("\n")).digest("hex");
  assert.equal(digest, "a6c4320646192f277e636f890c194bdba719761063b12b418861fcbd23def62b");
  const pillars = new Set<string>(PILLAR_IDS);
  const gravity = new Set<string>(GRAVITY_IDS);
  for (const typeId of originalIds) {
    const kind = pillars.has(typeId) ? "pillar" : gravity.has(typeId) ? "gravity" : "cube";
    assert.deepEqual(getBlockDefinition(typeId), { typeId, kind }, typeId);
  }
});

test("every supported input occurs once in the registry and the published list", () => {
  assert.equal(EXPANSION_IDS.length, 136);
  assert.equal(PLANT_IDS.length, 72);
  const declared = [...originalIds, ...EXPANSION_IDS, ...PLANT_IDS];
  const ids = Object.keys(BLOCK_REGISTRY);
  assert.equal(new Set(declared).size, declared.length);
  assert.deepEqual(new Set(ids), new Set(declared));
  const published = readFileSync(join(process.cwd(), "SUPPORTED_BLOCKS.txt"), "utf8").trim().split(/\r?\n/);
  assert.deepEqual(published, [...ids].sort(), "published input list must match the registry");
});

test("registry kind totals match the audited catalogue", () => {
  const totals: Record<BlockKind, number> = { cube: 0, pillar: 0, gravity: 0, expansion: 0, plant: 0 };
  for (const definition of Object.values(BLOCK_REGISTRY)) totals[definition.kind]++;
  assert.deepEqual(totals, { cube: 193, pillar: 60, gravity: 19, expansion: 136, plant: PLANT_IDS.length });
  assert.equal(DYE_COLORS.length, 16);
  assert.equal(PLAIN_WOOL_IDS.length, 16);
  assert.equal(STAINED_GLASS_IDS.length, 16);
  assert.equal(CONCRETE_IDS.length, 16);
  assert.equal(TERRACOTTA_IDS.length, 16);
  assert.equal(GRAVITY_IDS.length, 19);
});

test("the registry and every definition are frozen against accidental mutation", () => {
  assert.equal(Object.isFrozen(BLOCK_REGISTRY), true);
  for (const definition of Object.values(BLOCK_REGISTRY)) {
    assert.equal(Object.isFrozen(definition), true);
    assert.throws(() => {
      (definition as { typeId: string }).typeId = "minecraft:air";
    }, TypeError);
  }
  assert.throws(() => {
    (BLOCK_REGISTRY as unknown as Record<string, unknown>)["minecraft:stone"] = {
      typeId: "minecraft:stone",
      kind: "cube",
    };
  }, TypeError);
});

test("every input and resulting block exists in the pinned vanilla data or is the placer itself", () => {
  const items = new Set<string>(Object.values(MinecraftItemTypes));
  assert.deepEqual(new Set(Object.keys(PLANT_BLOCKS)), new Set(PLANT_IDS));
  assert.equal(getBlockDefinition(PLACER_ITEM_ID)?.kind, "expansion");
  for (const [id, definition] of Object.entries(BLOCK_REGISTRY)) {
    assert.equal(definition.typeId, id);
    if (id === PLACER_ITEM_ID) continue;
    assert.ok(items.has(id), `${id} is not an item`);
    const blockId = definition.kind === "plant" ? PLANT_BLOCKS[id] : id;
    assert.ok(vanillaIds.has(blockId), `${id} resolves to unknown block ${blockId}`);
  }
});

test("the registry dispatches every expanded item to the placement planner for all six faces", () => {
  for (const item of EXPANSION_IDS) {
    assert.equal(getBlockDefinition(item)?.kind, "expansion", item);
    for (const facing of FACINGS) {
      const plan = makePlacementPlan(item, facing);
      assert.equal(plan?.typeId, item, `${item} ${facing}`);
      if (vanillaStateNames(item).includes("pillar_axis")) {
        assert.equal(plan?.states?.pillar_axis, axisFor(facing), `${item} ${facing}`);
      }
    }
  }
  const context = { facing: "up", horizontal: "west", at: () => undefined } as const;
  assert.equal(makePlacementPlan("minecraft:hopper", "up", context)?.states?.facing_direction, 0);
  assert.equal(makePlacementPlan("minecraft:chest", "up", context)?.states?.["minecraft:cardinal_direction"], "west");
  assert.equal(makePlacementPlan(PLACER_ITEM_ID, "up", context)?.states?.["mineblyat:horizontal"], "west");
});

test("plant inputs require a real planting context and map to the block, not the seed", () => {
  for (const item of PLANT_IDS) {
    assert.equal(getBlockDefinition(item)?.kind, "plant", item);
    assert.equal(makePlacementPlan(item, "north"), undefined, item);
  }
  const farmland = {
    facing: "east",
    horizontal: "east",
    at: (_x: number, y: number, _z: number) => ({
      typeId: y === -1 ? "minecraft:farmland" : "minecraft:air", light: 15, sky: 15,
    }),
  } as const;
  for (const [item, block] of Object.entries({
    wheat_seeds: "wheat", beetroot_seeds: "beetroot", carrot: "carrots",
    potato: "potatoes", pumpkin_seeds: "pumpkin_stem", melon_seeds: "melon_stem",
  })) {
    const plan = makePlacementPlan(`minecraft:${item}`, "east", farmland);
    assert.equal(plan?.typeId, `minecraft:${block}`, item);
    assert.equal(plan?.states?.growth, 0, item);
  }
});

test("registry kind agrees with the actual pillar_axis state of all original IDs", () => {
  const mismatches: string[] = [];
  for (const typeId of originalIds) {
    const definition = BLOCK_REGISTRY[typeId];
    const states = vanillaStateNames(typeId);
    const hasPillarAxis = states.includes("pillar_axis");
    if (definition.kind === "pillar") {
      if (!hasPillarAxis) mismatches.push(`${typeId}: pillar without pillar_axis (${states.join(",")})`);
    } else if (hasPillarAxis) {
      mismatches.push(`${typeId}: ${definition.kind} must be pillar because it has pillar_axis`);
    } else if (states.length !== 0) {
      mismatches.push(`${typeId}: ${definition.kind} unexpectedly has states (${states.join(",")})`);
    }
  }
  assert.deepEqual(mismatches, []);
});

test("the eight pillar-state full cubes corrected during the audit stay in the pillar group", () => {
  const corrected = [
    "minecraft:deepslate",
    "minecraft:quartz_block",
    "minecraft:chiseled_quartz_block",
    "minecraft:smooth_quartz",
    "minecraft:purpur_block",
    "minecraft:ochre_froglight",
    "minecraft:verdant_froglight",
    "minecraft:pearlescent_froglight",
  ];
  for (const typeId of corrected) {
    assert.equal(vanillaStateNames(typeId).includes("pillar_axis"), true, `${typeId} should require pillar_axis`);
    assert.equal(CUBE_BASE_IDS.includes(typeId as never), false);
    assert.equal(PILLAR_IDS.includes(typeId as never), true);
    assert.equal(getBlockDefinition(typeId)?.kind, "pillar");
    for (const facing of FACINGS) {
      const plan = makePlacementPlan(typeId, facing);
      assert.deepEqual(plan, { typeId, states: { pillar_axis: axisFor(facing) } });
    }
  }
});

test("audited soils, ores, bookshelves, melons, and hay bales are available", () => {
  const addedCubes = [
    "minecraft:dirt",
    "minecraft:grass_block",
    "minecraft:coarse_dirt",
    "minecraft:podzol",
    "minecraft:mycelium",
    "minecraft:moss_block",
    "minecraft:pale_moss_block",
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
    "minecraft:quartz_ore",
    "minecraft:ancient_debris",
    "minecraft:bookshelf",
    "minecraft:melon_block",
  ];
  for (const typeId of addedCubes) {
    assert.equal(getBlockDefinition(typeId)?.kind, "cube", typeId);
    assert.equal(vanillaStateNames(typeId).length, 0, typeId);
    assert.deepEqual(makePlacementPlan(typeId, "east"), { typeId });
  }
  assert.equal(getBlockDefinition("minecraft:hay_block")?.kind, "pillar");
  assert.deepEqual(vanillaStateNames("minecraft:hay_block"), ["deprecated", "pillar_axis"]);
  for (const facing of FACINGS) {
    assert.deepEqual(makePlacementPlan("minecraft:hay_block", facing), {
      typeId: "minecraft:hay_block",
      states: { pillar_axis: axisFor(facing) },
    });
  }
  assert.equal(isSupportedBlockType("minecraft:nether_quartz_ore"), false);
});

function axisFor(facing: (typeof FACINGS)[number]): "x" | "y" | "z" {
  if (facing === "east" || facing === "west") return "x";
  if (facing === "up" || facing === "down") return "y";
  return "z";
}

test("all cube definitions produce state-free plans for all six directions", () => {
  for (const typeId of Object.keys(BLOCK_REGISTRY)) {
    if (BLOCK_REGISTRY[typeId].kind !== "cube") continue;
    for (const facing of FACINGS) {
      const plan = makePlacementPlan(typeId, facing);
      assert.deepEqual(plan, { typeId });
      assert.equal(Object.prototype.hasOwnProperty.call(plan, "states"), false);
    }
  }
});

test("all pillar definitions set pillar_axis from the placer facing", () => {
  for (const typeId of PILLAR_IDS) {
    assert.equal(getBlockDefinition(typeId)?.kind, "pillar");
    for (const facing of FACINGS) {
      assert.deepEqual(makePlacementPlan(typeId, facing), {
        typeId,
        states: { pillar_axis: axisFor(facing) },
      });
    }
  }
});

test("representative cubes, coloured families, and wood planks are whitelisted", () => {
  const cubes = [
    "minecraft:stone",
    "minecraft:oak_planks",
    "minecraft:glass",
    "minecraft:white_concrete",
    "minecraft:blue_wool",
    "minecraft:red_terracotta",
    "minecraft:lime_stained_glass",
    "minecraft:polished_andesite",
    "minecraft:brick_block",
    "minecraft:iron_block",
    "minecraft:packed_ice",
  ];
  for (const typeId of cubes) {
    assert.equal(getBlockDefinition(typeId)?.kind, "cube", typeId);
    assert.equal(makePlacementPlan(typeId, "north")?.states, undefined, typeId);
  }
  for (const id of [
    ...PLAIN_WOOL_IDS,
    ...STAINED_GLASS_IDS,
    ...CONCRETE_IDS,
    ...TERRACOTTA_IDS,
    ...PLANKS_IDS,
  ]) {
    assert.equal(getBlockDefinition(id)?.kind, "cube", id);
  }
});

test("every gravity block is whitelisted with no explicit states", () => {
  const expected = new Set<string>([
    "minecraft:sand",
    "minecraft:red_sand",
    "minecraft:gravel",
    ...DYE_COLORS.map((color) => `minecraft:${color}_concrete_powder`),
  ]);
  assert.deepEqual(new Set(GRAVITY_IDS), expected);
  for (const typeId of expected) {
    assert.equal(getBlockDefinition(typeId)?.kind, "gravity", typeId);
    assert.deepEqual(makePlacementPlan(typeId, "up"), { typeId });
    assert.equal(makePlacementPlan(typeId, "up")?.states, undefined);
  }
});

test("unsupported blocks, raw crop outputs and arbitrary add-ons remain excluded", () => {
  const excluded = [
    "other:placer",
    "minecraft:wheat",
    "minecraft:beetroot",
    "minecraft:reeds",
    "minecraft:cocoa",
    "minecraft:sweet_berry_bush",
    "minecraft:air",
    "minecraft:cave_air",
    "minecraft:water",
    "minecraft:flowing_water",
    "minecraft:lava",
    "minecraft:flowing_lava",
    "minecraft:frosted_ice",
    "minecraft:farmland",
    "minecraft:enchanting_table",
    "minecraft:spawner",
    "minecraft:brewing_stand",
    "minecraft:beacon",
    "minecraft:shulker_box",
    "minecraft:tnt",
    "minecraft:bedrock",
    "minecraft:barrier",
    "minecraft:command_block",
    "minecraft:repeating_command_block",
    "minecraft:chain_command_block",
    "minecraft:structure_block",
    "minecraft:jigsaw",
    "minecraft:reinforced_deepslate",
    "minecraft:moving_piston",
    "minecraft:oak_stairs",
    "minecraft:oak_slab",
    "minecraft:oak_fence",
    "minecraft:oak_door",
    "minecraft:oak_sign",
    "minecraft:torch",
    "minecraft:redstone_wire",
    "minecraft:flower_pot",
    "minecraft:glass_pane",
    "minecraft:white_carpet",
    "minecraft:white_candle",
    "minecraft:amethyst_cluster",
    "minecraft:conduit",
  ];
  for (const typeId of excluded) {
    assert.equal(isSupportedBlockType(typeId), false, typeId);
    assert.equal(getBlockDefinition(typeId), undefined, typeId);
    assert.equal(makePlacementPlan(typeId, "north"), undefined, typeId);
  }
});

test("registry lookups ignore inherited properties and other non-entries", () => {
  for (const key of ["__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty", ""]) {
    assert.equal(isSupportedBlockType(key), false, key);
    assert.equal(getBlockDefinition(key), undefined, key);
    assert.equal(makePlacementPlan(key, "north"), undefined, key);
  }
});

test("makePlacementPlan always returns a fresh plan object", () => {
  const first = makePlacementPlan("minecraft:oak_log", "east");
  const second = makePlacementPlan("minecraft:oak_log", "east");
  assert.ok(first !== undefined && second !== undefined);
  assert.notEqual(first, second);
  assert.notEqual(first.states, second.states);
  const a = makePlacementPlan("minecraft:stone", "north");
  const b = makePlacementPlan("minecraft:stone", "north");
  assert.ok(a !== undefined && b !== undefined);
  assert.notEqual(a, b);
});
