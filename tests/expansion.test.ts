import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";

import { MinecraftBlockTypes } from "@minecraft/vanilla-data";

import { FACINGS, type Facing } from "../src/directions.js";
import type { PlacementContext } from "../src/registry.js";
import { EXPANSION_IDS, expansionPlan } from "../src/expansion.js";

const require = createRequire(import.meta.url);
const vanillaRoot = dirname(dirname(require.resolve("@minecraft/vanilla-data")));
const blockDts = readFileSync(join(vanillaRoot, "lib", "mojang-block.d.ts"), "utf8");
const vanillaIds = new Set<string>(Object.values(MinecraftBlockTypes));

const stateMapStart = blockDts.indexOf("export type BlockStateMapping = {");
assert.notEqual(stateMapStart, -1);
const stateMapEnd = blockDts.indexOf("\n};", stateMapStart);
assert.notEqual(stateMapEnd, -1);
const blockStates = new Map<string, string>();
for (const line of blockDts.slice(stateMapStart, stateMapEnd).split(/\r?\n/)) {
  const hit = /^\s*'([^']+)':\s*(\w+States);\s*$/.exec(line);
  const typeId = hit?.[1];
  const aliasName = hit?.[2];
  if (typeId !== undefined && aliasName !== undefined) blockStates.set(typeId, aliasName);
}
const aliases = new Map<string, string>();
for (const hit of blockDts.matchAll(/^export type (\w+States) = Pick<BlockStateSuperset, ([^;]+)>;$/gm)) {
  const aliasName = hit[1];
  const fields = hit[2];
  if (aliasName !== undefined && fields !== undefined) aliases.set(aliasName, fields);
}
function vanillaStateNames(typeId: string): readonly string[] {
  const alias = aliases.get(blockStates.get(typeId) ?? "");
  return alias === undefined
    ? []
    : [...alias.matchAll(/'([^']+)'/g)].map((hit) => hit[1] ?? "");
}

const firstBatchBase = [
  "slime",
  "honey_block",
  "honeycomb_block",
  "snow",
  "ice",
  "magma",
  "soul_sand",
  "soul_soil",
  "mud",
  "dirt_with_roots",
  "crimson_nylium",
  "warped_nylium",
  "nether_wart_block",
  "warped_wart_block",
  "dried_kelp_block",
  "resin_block",
  "chiseled_resin_bricks",
  "bamboo_mosaic",
  "poplar_planks",
  "poplar_log",
  "poplar_wood",
  "stripped_poplar_log",
  "stripped_poplar_wood",
  "crafting_table",
  "cartography_table",
  "smithing_table",
  "fletching_table",
  "sculk",
  "sulfur",
  "polished_sulfur",
  "sulfur_bricks",
  "chiseled_sulfur",
  "cinnabar",
  "polished_cinnabar",
  "cinnabar_bricks",
  "chiseled_cinnabar",
].map((name) => `minecraft:${name}`);
const waxedCopperIds = [
  "waxed_copper",
  "waxed_exposed_copper",
  "waxed_weathered_copper",
  "waxed_oxidized_copper",
  "waxed_cut_copper",
  "waxed_exposed_cut_copper",
  "waxed_weathered_cut_copper",
  "waxed_oxidized_cut_copper",
].map((name) => `minecraft:${name}`);
const chiseledCopperIds = [
  "chiseled_copper",
  "exposed_chiseled_copper",
  "weathered_chiseled_copper",
  "oxidized_chiseled_copper",
  "waxed_chiseled_copper",
  "waxed_exposed_chiseled_copper",
  "waxed_weathered_chiseled_copper",
  "waxed_oxidized_chiseled_copper",
].map((name) => `minecraft:${name}`);
const poplarPillarIds = [
  "minecraft:poplar_log",
  "minecraft:poplar_wood",
  "minecraft:stripped_poplar_log",
  "minecraft:stripped_poplar_wood",
];
const glazedColors = [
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
];
const glazedIds = glazedColors.map((color) => `minecraft:${color}_glazed_terracotta`);
const copperVariants = [
  "copper",
  "exposed_copper",
  "weathered_copper",
  "oxidized_copper",
  "waxed_copper",
  "waxed_exposed_copper",
  "waxed_weathered_copper",
  "waxed_oxidized_copper",
];
const copperChestIds = copperVariants.map((variant) => `minecraft:${variant}_chest`);
const copperBulbIds = copperVariants.map((variant) => `minecraft:${variant}_bulb`);
const copperGrateIds = copperVariants.map((variant) => `minecraft:${variant}_grate`);
const pumpkinIds = ["minecraft:pumpkin", "minecraft:carved_pumpkin", "minecraft:lit_pumpkin"];
const furnaceIds = ["minecraft:furnace", "minecraft:blast_furnace", "minecraft:smoker"];
const chestIds = ["minecraft:chest", "minecraft:trapped_chest", ...copperChestIds, "minecraft:ender_chest"];
const anvilIds = ["minecraft:anvil", "minecraft:chipped_anvil", "minecraft:damaged_anvil"];
const leafIds = [
  "oak_leaves",
  "spruce_leaves",
  "birch_leaves",
  "jungle_leaves",
  "acacia_leaves",
  "dark_oak_leaves",
  "mangrove_leaves",
  "cherry_leaves",
  "pale_oak_leaves",
  "azalea_leaves",
  "azalea_leaves_flowered",
  "orange_poplar_leaves",
  "red_poplar_leaves",
  "yellow_poplar_leaves",
].map((name) => `minecraft:${name}`);
const standardSixWayIds = ["minecraft:dispenser", "minecraft:dropper", "minecraft:barrel"];
const mushroomIds = [
  "minecraft:brown_mushroom_block",
  "minecraft:red_mushroom_block",
  "minecraft:mushroom_stem",
];
const statelessSecondBatchIds = [
  "minecraft:redstone_lamp",
  ...copperBulbIds,
  "minecraft:target",
  "minecraft:noteblock",
  "minecraft:lodestone",
  "minecraft:respawn_anchor",
  "minecraft:sponge",
  "minecraft:wet_sponge",
  ...mushroomIds,
  ...copperGrateIds,
];
const defaultIds = [
  ...firstBatchBase.filter((id) => !poplarPillarIds.includes(id)),
  ...waxedCopperIds,
  ...chiseledCopperIds,
  ...statelessSecondBatchIds,
];
const cardinalIds = [...pumpkinIds, ...furnaceIds, ...chestIds, ...anvilIds];

const standardFacingNumbers: Record<Facing, number> = {
  down: 0,
  up: 1,
  north: 2,
  south: 3,
  west: 4,
  east: 5,
};
const pistonFacingNumbers: Record<Facing, number> = {
  down: 0,
  up: 1,
  north: 3,
  south: 2,
  west: 5,
  east: 4,
};
const hopperFacingNumbers: Record<Facing, number> = {
  down: 0,
  up: 0,
  north: 2,
  south: 3,
  west: 4,
  east: 5,
};

function contextWithHorizontal(horizontal: Facing): PlacementContext {
  // Deliberately feeds non-horizontal strings too, to exercise the serializer's fallback.
  return {
    facing: "up",
    horizontal: horizontal as PlacementContext["horizontal"],
    at: () => undefined,
  };
}

test("expansion catalogue has exactly the 136 unique audited IDs", () => {
  assert.equal(EXPANSION_IDS.length, 136);
  assert.equal(new Set(EXPANSION_IDS).size, 136);
  assert.equal(new Set([...firstBatchBase, ...waxedCopperIds, ...chiseledCopperIds]).size, 52);
  assert.equal(new Set(defaultIds).size, defaultIds.length);
  assert.equal(glazedIds.length, 16);
  assert.equal(glazedIds.includes("minecraft:silver_glazed_terracotta"), true);
  assert.equal((EXPANSION_IDS as readonly string[]).includes("minecraft:light_gray_glazed_terracotta"), false);
  assert.deepEqual(
    new Set(EXPANSION_IDS),
    new Set([
      ...firstBatchBase,
      ...waxedCopperIds,
      ...chiseledCopperIds,
      ...glazedIds,
      ...pumpkinIds,
      "minecraft:piston",
      "minecraft:sticky_piston",
      "minecraft:observer",
      ...standardSixWayIds,
      "mineblyat:placer",
      ...furnaceIds,
      ...chestIds,
      "minecraft:hopper",
      ...anvilIds,
      ...statelessSecondBatchIds,
      ...leafIds,
    ]),
  );
  assert.equal(new Set([...cardinalIds, ...leafIds]).size, cardinalIds.length + leafIds.length);
});

test("every vanilla expansion ID exists in the bundled 1.26.50 snapshot", () => {
  const missing = EXPANSION_IDS.filter((id) => id !== "mineblyat:placer" && !vanillaIds.has(id));
  assert.deepEqual(missing, []);
});

test("plans never assign states outside local vanilla block definitions", () => {
  const invalid: string[] = [];
  for (const typeId of EXPANSION_IDS) {
    if (typeId === "mineblyat:placer") continue;
    const allowed = new Set(vanillaStateNames(typeId));
    for (const facing of FACINGS) {
      const plan = expansionPlan(typeId, facing, contextWithHorizontal("west"));
      assert.notEqual(plan, undefined, `${typeId} should be plannable`);
      assert.equal(plan?.typeId, typeId);
      for (const state of Object.keys(plan?.states ?? {})) {
        if (!allowed.has(state)) invalid.push(`${typeId} during ${facing}: ${state}`);
      }
    }
  }
  assert.deepEqual(invalid, []);
});

test("first-batch default blocks and copper variants leave non-persistent states alone", () => {
  for (const typeId of defaultIds) {
    for (const facing of FACINGS) {
      for (const context of [undefined, contextWithHorizontal("west")]) {
        const plan = expansionPlan(typeId, facing, context);
        assert.deepEqual(plan, { typeId });
      }
    }
  }
});

test("poplar logs, woods and stripped variants follow the facing pillar axis", () => {
  const expectedAxis = (facing: Facing): string => {
    if (facing === "east" || facing === "west") return "x";
    if (facing === "north" || facing === "south") return "z";
    return "y";
  };
  for (const typeId of poplarPillarIds) {
    for (const facing of FACINGS) {
      assert.deepEqual(expansionPlan(typeId, facing), {
        typeId,
        states: { pillar_axis: expectedAxis(facing) },
      });
    }
  }
});

test("pistons use the requested reversed horizontal facing encoding", () => {
  for (const typeId of ["minecraft:piston", "minecraft:sticky_piston"]) {
    for (const facing of FACINGS) {
      assert.deepEqual(expansionPlan(typeId, facing), {
        typeId,
        states: { facing_direction: pistonFacingNumbers[facing] },
      });
    }
  }
});

test("dispenser, dropper and barrel inherit six-way facing", () => {
  for (const typeId of standardSixWayIds) {
    for (const facing of FACINGS) {
      assert.deepEqual(expansionPlan(typeId, facing), {
        typeId,
        states: { facing_direction: standardFacingNumbers[facing] },
      });
    }
  }
});

test("observer faces the placer outlet and leaves powered_bit dynamic", () => {
  for (const facing of FACINGS) {
    assert.deepEqual(expansionPlan("minecraft:observer", facing), {
      typeId: "minecraft:observer",
      states: { "minecraft:facing_direction": facing },
    });
  }
});

test("hoppers point down from both vertical facings and keep horizontal facings", () => {
  for (const facing of FACINGS) {
    assert.deepEqual(expansionPlan("minecraft:hopper", facing), {
      typeId: "minecraft:hopper",
      states: { facing_direction: hopperFacingNumbers[facing] },
    });
  }
  assert.equal(expansionPlan("minecraft:hopper", "up")?.states?.facing_direction, 0);
  assert.equal(expansionPlan("minecraft:hopper", "down")?.states?.facing_direction, 0);
});

test("horizontal machines use horizontal facing and fall back to context or north", () => {
  for (const typeId of cardinalIds) {
    for (const facing of ["north", "south", "west", "east"] as const) {
      assert.deepEqual(expansionPlan(typeId, facing, contextWithHorizontal("west")), {
        typeId,
        states: { "minecraft:cardinal_direction": facing },
      });
    }
    for (const facing of ["down", "up"] as const) {
      assert.deepEqual(expansionPlan(typeId, facing), {
        typeId,
        states: { "minecraft:cardinal_direction": "north" },
      });
      assert.deepEqual(expansionPlan(typeId, facing, contextWithHorizontal("east")), {
        typeId,
        states: { "minecraft:cardinal_direction": "east" },
      });
      assert.deepEqual(expansionPlan(typeId, facing, contextWithHorizontal("up")), {
        typeId,
        states: { "minecraft:cardinal_direction": "north" },
      });
    }
  }
});

test("glazed terracotta uses horizontal numeric facing and the same fallback", () => {
  for (const typeId of glazedIds) {
    for (const facing of ["north", "south", "west", "east"] as const) {
      assert.deepEqual(expansionPlan(typeId, facing, contextWithHorizontal("south")), {
        typeId,
        states: { facing_direction: standardFacingNumbers[facing] },
      });
    }
    assert.deepEqual(expansionPlan(typeId, "down"), {
      typeId,
      states: { facing_direction: 2 },
    });
    assert.deepEqual(expansionPlan(typeId, "up", contextWithHorizontal("west")), {
      typeId,
      states: { facing_direction: 4 },
    });
    assert.deepEqual(expansionPlan(typeId, "up", contextWithHorizontal("up")), {
      typeId,
      states: { facing_direction: 2 },
    });
  }
});

test("placer keeps six-way facing plus a sanitized horizontal state", () => {
  assert.deepEqual(expansionPlan("mineblyat:placer", "east"), {
    typeId: "mineblyat:placer",
    states: { "minecraft:facing_direction": "east", "mineblyat:horizontal": "east" },
  });
  assert.deepEqual(expansionPlan("mineblyat:placer", "down"), {
    typeId: "mineblyat:placer",
    states: { "minecraft:facing_direction": "down", "mineblyat:horizontal": "north" },
  });
  assert.deepEqual(expansionPlan("mineblyat:placer", "up", contextWithHorizontal("south")), {
    typeId: "mineblyat:placer",
    states: { "minecraft:facing_direction": "up", "mineblyat:horizontal": "south" },
  });
  assert.deepEqual(expansionPlan("mineblyat:placer", "down", contextWithHorizontal("up")), {
    typeId: "mineblyat:placer",
    states: { "minecraft:facing_direction": "down", "mineblyat:horizontal": "north" },
  });
  assert.deepEqual(expansionPlan("mineblyat:placer", "west", contextWithHorizontal("up")), {
    typeId: "mineblyat:placer",
    states: { "minecraft:facing_direction": "west", "mineblyat:horizontal": "west" },
  });
});

test("all 14 leaf types persist without forcing the dynamic update_bit", () => {
  for (const typeId of leafIds) {
    for (const facing of FACINGS) {
      assert.deepEqual(expansionPlan(typeId, facing, contextWithHorizontal("east")), {
        typeId,
        states: { persistent_bit: true },
      });
    }
  }
});

test("non-expansion and malformed identifiers return undefined", () => {
  for (const itemId of [
    "minecraft:stone",
    "minecraft:air",
    "stone",
    "slime",
    "minecraft:SLIME",
    "minecraft:placer",
    "minecraft:oak_log",
    "",
  ]) {
    assert.equal(expansionPlan(itemId, "north"), undefined);
  }
});
