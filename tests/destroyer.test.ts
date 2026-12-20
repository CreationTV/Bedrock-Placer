import assert from "node:assert/strict";
import test from "node:test";

import type { GameClock, PlacerLogger } from "../src/controller.js";
import {
  DESTROYER_BLOCK_ID,
  DESTROYER_COMPONENT_NAME,
  DESTROYER_DELAY_TICKS,
  DESTROYER_INVENTORY_SIZE,
  DestroyerController,
  canPreviewHandLoot,
  canUseToolFor,
  classifyTool,
  decideToolWear,
  isForbiddenTarget,
  miningRequirement,
  pickaxeTier,
  toolEnchantmentLevel,
  type DestroyerBlock,
  type DestroyerBreakResult,
  type DestroyerDurability,
  type DestroyerInventory,
  type DestroyerRedstoneEvent,
  type DestroyerToolStack,
  type DestroyerWorld,
} from "../src/destroyer.js";
import type { Vec3 } from "../src/directions.js";
import { PLACER_COMPONENT_NAME, PLACER_DELAY_TICKS, PLACER_INVENTORY_SIZE } from "../src/registry.js";

function makeBlock(typeId: string, extra: Partial<DestroyerBlock> = {}): DestroyerBlock {
  return {
    typeId,
    isAir: false,
    isLiquid: false,
    tags: [],
    ...extra,
  };
}

function makeDurability(extra: Partial<DestroyerDurability> = {}): DestroyerDurability {
  return {
    damage: 0,
    maxDurability: 100,
    unbreakable: false,
    damageChance: () => 100,
    ...extra,
  };
}

function makeTool(
  typeId: string,
  extra: Partial<DestroyerToolStack> = {},
): DestroyerToolStack {
  return {
    typeId,
    amount: 1,
    tags: [],
    enchantments: [],
    ...extra,
  };
}

test("destroyer constants share the placer component, inventory size and redstone delay", () => {
  assert.equal(DESTROYER_BLOCK_ID, "mineblyat:destroyer");
  assert.equal(DESTROYER_COMPONENT_NAME, PLACER_COMPONENT_NAME);
  assert.equal(DESTROYER_INVENTORY_SIZE, PLACER_INVENTORY_SIZE);
  assert.equal(DESTROYER_INVENTORY_SIZE, 9);
  assert.equal(DESTROYER_DELAY_TICKS, PLACER_DELAY_TICKS);
  assert.equal(DESTROYER_DELAY_TICKS, 4);
});

const PICKAXE_DESTRUCTIBLE = "minecraft:is_pickaxe_item_destructible";
const AXE_DESTRUCTIBLE = "minecraft:is_axe_item_destructible";
const SHOVEL_DESTRUCTIBLE = "minecraft:is_shovel_item_destructible";
const HOE_DESTRUCTIBLE = "minecraft:is_hoe_item_destructible";
const SHEARS_DESTRUCTIBLE = "minecraft:is_shears_item_destructible";
const SWORD_DESTRUCTIBLE = "minecraft:is_sword_item_destructible";
const STONE_TIER_DESTRUCTIBLE = "minecraft:stone_tier_destructible";
const IRON_TIER_DESTRUCTIBLE = "minecraft:iron_tier_destructible";
const DIAMOND_TIER_DESTRUCTIBLE = "minecraft:diamond_tier_destructible";

function pickaxeWithTier(typeId: string, tierTag: string): DestroyerToolStack {
  return makeTool(typeId, { tags: ["minecraft:is_pickaxe", tierTag] });
}

test("tool classification honours namespaced 26.51 family tags, shears and non-tools", () => {
  assert.equal(classifyTool(makeTool("minecraft:diamond_pickaxe")), "pickaxe");
  assert.equal(classifyTool(makeTool("mod:drill", { tags: ["minecraft:is_pickaxe"] })), "pickaxe");
  assert.equal(classifyTool(makeTool("mod:drill", { tags: ["mod:is_pickaxe"] })), undefined);
  assert.equal(classifyTool(makeTool("minecraft:iron_axe")), "axe");
  assert.equal(classifyTool(makeTool("mod:spade", { tags: ["minecraft:is_shovel"] })), "shovel");
  assert.equal(classifyTool(makeTool("mod:cutter", { tags: ["minecraft:is_axe"] })), "axe");
  assert.equal(classifyTool(makeTool("minecraft:netherite_hoe")), "hoe");
  assert.equal(classifyTool(makeTool("mod:tool", { tags: ["minecraft:is_hoe"] })), "hoe");
  assert.equal(classifyTool(makeTool("minecraft:golden_sword")), "sword");
  assert.equal(classifyTool(makeTool("mod:blade", { tags: ["minecraft:is_sword"] })), "sword");
  assert.equal(classifyTool(makeTool("minecraft:shears")), "shears");
  assert.equal(classifyTool(makeTool("minecraft:shears", { tags: ["minecraft:is_pickaxe"] })), "shears");
  assert.equal(classifyTool(makeTool("minecraft:bread")), undefined);
  assert.equal(classifyTool(makeTool("minecraft:trident", { tags: ["minecraft:is_sword"] })), "sword");
});

test("pickaxe tiers come from tool tier tags before item-id fallback", () => {
  assert.equal(pickaxeTier(makeTool("mod:drill", { tags: ["minecraft:wooden_tier"] })), 0);
  assert.equal(pickaxeTier(makeTool("mod:drill", { tags: ["minecraft:golden_tier"] })), 0);
  assert.equal(pickaxeTier(makeTool("mod:drill", { tags: ["minecraft:copper_tier"] })), 1);
  assert.equal(pickaxeTier(makeTool("mod:drill", { tags: ["minecraft:stone_tier"] })), 1);
  assert.equal(pickaxeTier(makeTool("mod:drill", { tags: ["minecraft:iron_tier"] })), 2);
  assert.equal(pickaxeTier(makeTool("mod:drill", { tags: ["minecraft:diamond_tier"] })), 3);
  assert.equal(pickaxeTier(makeTool("mod:drill", { tags: ["minecraft:netherite_tier"] })), 4);
  // Tags win over the item-id fallback when a stack has both.
  assert.equal(pickaxeTier(makeTool("minecraft:diamond_pickaxe", { tags: ["minecraft:wooden_tier"] })), 0);
  // ID fallback remains for tag-less descriptors.
  assert.equal(pickaxeTier(makeTool("minecraft:wooden_pickaxe")), 0);
  assert.equal(pickaxeTier(makeTool("minecraft:golden_pickaxe")), 0);
  assert.equal(pickaxeTier(makeTool("minecraft:stone_pickaxe")), 1);
  assert.equal(pickaxeTier(makeTool("minecraft:copper_pickaxe")), 1);
  assert.equal(pickaxeTier(makeTool("minecraft:iron_pickaxe")), 2);
  assert.equal(pickaxeTier(makeTool("minecraft:diamond_pickaxe")), 3);
  assert.equal(pickaxeTier(makeTool("minecraft:netherite_pickaxe")), 4);
  assert.equal(pickaxeTier(makeTool("mod:custom_pickaxe", { tags: ["minecraft:is_pickaxe"] })), 0);
});

test("enchantment lookup normalises ids and keeps the highest finite whole level", () => {
  const tool = makeTool("minecraft:iron_pickaxe", {
    enchantments: [
      { id: "minecraft:unbreaking", level: 1 },
      { id: "unbreaking", level: 3.9 },
      { id: "minecraft:unbreaking", level: Number.NaN },
      { id: "minecraft:efficiency", level: 5 },
    ],
  });
  assert.equal(toolEnchantmentLevel(tool, "unbreaking"), 3);
  assert.equal(toolEnchantmentLevel(tool, "minecraft:unbreaking"), 3);
  assert.equal(toolEnchantmentLevel(tool, "minecraft:fortune"), 0);
  assert.equal(toolEnchantmentLevel(makeTool("minecraft:iron_pickaxe"), "unbreaking"), 0);
});

test("tool wear is skipped without durability or with unbreakable tools", () => {
  assert.deepEqual(decideToolWear(makeTool("minecraft:stick"), () => 0), { kind: "none" });
  const unbreakable = makeTool("minecraft:diamond_pickaxe", {
    durability: makeDurability({ unbreakable: true }),
  });
  assert.deepEqual(decideToolWear(unbreakable, () => 0), { kind: "none" });
});

test("mending with or without the minecraft namespace prevents wear without calling damageChance or rng", () => {
  for (const id of ["mending", "minecraft:mending"]) {
    let damageChanceCalls = 0;
    let rngCalls = 0;
    const tool = makeTool("minecraft:diamond_pickaxe", {
      durability: makeDurability({
        damage: 0,
        maxDurability: 3,
        damageChance() {
          damageChanceCalls++;
          return 100;
        },
      }),
      enchantments: [{ id, level: 1 }],
    });
    assert.deepEqual(decideToolWear(tool, () => {
      rngCalls++;
      return 0;
    }), { kind: "none" }, id);
    assert.equal(damageChanceCalls, 0, id);
    assert.equal(rngCalls, 0, id);
  }
});

test("mending protects the last durability point and coexists with durability and other enchantments", () => {
  let damageChanceCalls = 0;
  let rngCalls = 0;
  const durability = makeDurability({
    damage: 2,
    maxDurability: 3,
    damageChance() {
      damageChanceCalls++;
      return 100;
    },
  });
  const tool = makeTool("minecraft:diamond_pickaxe", {
    tags: ["minecraft:is_pickaxe", "minecraft:diamond_tier"],
    durability,
    enchantments: [
      { id: "minecraft:unbreaking", level: 3 },
      { id: "minecraft:mending", level: Number.NaN },
      { id: "mending", level: 1 },
      { id: "minecraft:fortune", level: 3 },
      { id: "minecraft:efficiency", level: 5 },
    ],
  });
  for (let use = 0; use < 3; use++) {
    assert.deepEqual(decideToolWear(tool, () => {
      rngCalls++;
      return 0;
    }), { kind: "none" });
  }
  assert.equal(durability.damage, 2);
  assert.equal(damageChanceCalls, 0);
  assert.equal(rngCalls, 0);

  const singleUse = makeTool("minecraft:iron_axe", {
    tags: ["minecraft:is_axe"],
    durability: makeDurability({ damage: 0, maxDurability: 1 }),
    enchantments: [{ id: "mending", level: 1 }],
  });
  assert.deepEqual(decideToolWear(singleUse, () => { throw new Error("mending must not roll rng"); }), { kind: "none" });
});

test("no mending or an invalid mending level still wears and breaks normally", () => {
  const invalidLevels: Array<{ readonly id: string; readonly level: number }> = [
    { id: "minecraft:unbreaking", level: 3 },
    { id: "minecraft:efficiency", level: 5 },
    { id: "mending", level: 0 },
    { id: "minecraft:mending", level: -1 },
    { id: "mending", level: 0.9 },
    { id: "minecraft:mending", level: Number.NaN },
    { id: "mending", level: Number.POSITIVE_INFINITY },
    { id: "minecraft:mending", level: Number.NEGATIVE_INFINITY },
  ];
  for (const { id, level } of invalidLevels) {
    let damageChanceCalls = 0;
    let rngCalls = 0;
    const tool = makeTool("minecraft:iron_pickaxe", {
      durability: makeDurability({
        damage: 0,
        maxDurability: 3,
        damageChance() {
          damageChanceCalls++;
          return 100;
        },
      }),
      enchantments: [{ id, level }],
    });
    assert.deepEqual(decideToolWear(tool, () => {
      rngCalls++;
      return 0;
    }), { kind: "damage", damage: 1 }, `${id} ${level}`);
    assert.equal(damageChanceCalls, 1, `${id} ${level}`);
    assert.equal(rngCalls, 1, `${id} ${level}`);
  }

  const lastPoint = makeTool("minecraft:iron_pickaxe", {
    durability: makeDurability({ damage: 2, maxDurability: 3 }),
    enchantments: [{ id: "unbreaking", level: 3 }],
  });
  assert.deepEqual(decideToolWear(lastPoint, () => 0), { kind: "break" });
});

test("only the selected tool's own mending enchantment suppresses its wear", () => {
  const mendingInAnotherSlot = makeTool("minecraft:diamond_pickaxe", {
    tags: ["minecraft:is_pickaxe", "minecraft:diamond_tier"],
    durability: makeDurability({ damage: 1, maxDurability: 5 }),
    enchantments: [{ id: "minecraft:mending", level: 1 }],
  });
  const selectedWithoutMending = makeTool("minecraft:iron_pickaxe", {
    tags: ["minecraft:is_pickaxe", "minecraft:iron_tier"],
    durability: makeDurability({ damage: 1, maxDurability: 5 }),
    enchantments: [
      { id: "minecraft:unbreaking", level: 2 },
      { id: "minecraft:efficiency", level: 4 },
    ],
  });
  let damageChanceCalls = 0;
  let rngCalls = 0;
  const selectedDurability = makeDurability({
    damage: selectedWithoutMending.durability!.damage,
    maxDurability: selectedWithoutMending.durability!.maxDurability,
    damageChance() {
      damageChanceCalls++;
      return 100;
    },
  });
  const selected = { ...selectedWithoutMending, durability: selectedDurability };
  assert.deepEqual(decideToolWear(selected, () => {
    rngCalls++;
    return 0;
  }), { kind: "damage", damage: 2 });
  assert.equal(damageChanceCalls, 1);
  assert.equal(rngCalls, 1);
  assert.deepEqual(
    decideToolWear(mendingInAnotherSlot, () => { throw new Error("mending in its own slot must prevent rolling"); }),
    { kind: "none" },
  );
});

test("mending does not change tool type or harvest tier requirements", () => {
  const mending = [{ id: "minecraft:mending", level: 1 }];
  const stonePickaxe = makeTool("minecraft:stone_pickaxe", {
    tags: ["minecraft:is_pickaxe", "minecraft:stone_tier"],
    enchantments: mending,
  });
  const axe = makeTool("minecraft:diamond_axe", { tags: ["minecraft:is_axe"], enchantments: mending });
  const diamondOre = makeBlock("minecraft:diamond_ore", {
    tags: [PICKAXE_DESTRUCTIBLE, IRON_TIER_DESTRUCTIBLE],
  });
  const log = makeBlock("minecraft:oak_log", { tags: [AXE_DESTRUCTIBLE] });
  assert.equal(canUseToolFor(stonePickaxe, diamondOre), false);
  assert.equal(canUseToolFor(axe, diamondOre), false);
  assert.equal(canUseToolFor(stonePickaxe, log), false);
  assert.equal(canUseToolFor(axe, log), true);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:iron_pickaxe", "minecraft:iron_tier"), diamondOre), true);
});

test("native damage chance is consumed as a percentage and unbreaking is clamped to 0..3", () => {
  const seen: number[] = [];
  const durability = makeDurability({
    damage: 4,
    maxDurability: 100,
    damageChance(level: number) {
      seen.push(level);
      return 25;
    },
  });
  const tool = makeTool("minecraft:iron_pickaxe", {
    durability,
    enchantments: [{ id: "minecraft:unbreaking", level: 7 }],
  });
  assert.deepEqual(decideToolWear(tool, () => 0.2499), { kind: "damage", damage: 5 });
  assert.deepEqual(decideToolWear(tool, () => 0.25), { kind: "none" });
  assert.deepEqual(decideToolWear(tool, () => 0.9999), { kind: "none" });
  assert.deepEqual(seen, [3, 3, 3]);

  const negative = makeTool("minecraft:iron_pickaxe", {
    durability: makeDurability({ damageChance: (level) => { seen.push(level); return 100; } }),
    enchantments: [{ id: "unbreaking", level: -5 }],
  });
  decideToolWear(negative, () => 0);
  assert.equal(seen.at(-1), 0);
});

test("100 percent chance damages on every roll in [0,1) and breaks exactly at max durability", () => {
  const atZero = makeTool("minecraft:iron_pickaxe", { durability: makeDurability({ damage: 0, maxDurability: 3 }) });
  assert.deepEqual(decideToolWear(atZero, () => 0), { kind: "damage", damage: 1 });
  assert.deepEqual(decideToolWear(atZero, () => 0.999999), { kind: "damage", damage: 1 });
  assert.deepEqual(decideToolWear(atZero, () => 1), { kind: "none" });

  const beforeBreak = makeTool("minecraft:iron_pickaxe", { durability: makeDurability({ damage: 2, maxDurability: 3 }) });
  assert.deepEqual(decideToolWear(beforeBreak, () => 0), { kind: "break" });
  const singleUse = makeTool("minecraft:iron_pickaxe", { durability: makeDurability({ damage: 0, maxDurability: 1 }) });
  assert.deepEqual(decideToolWear(singleUse, () => 0.5), { kind: "break" });
  const alreadyAtMax = makeTool("minecraft:iron_pickaxe", { durability: makeDurability({ damage: 3, maxDurability: 3 }) });
  assert.deepEqual(decideToolWear(alreadyAtMax, () => 0), { kind: "break" });
});

test("zero chance never wears and invalid chance or rng values fail safe", () => {
  const zero = makeTool("minecraft:iron_pickaxe", { durability: makeDurability({ damageChance: () => 0 }) });
  assert.deepEqual(decideToolWear(zero, () => 0), { kind: "none" });

  const throwingChance = makeTool("minecraft:iron_pickaxe", {
    durability: makeDurability({ damageChance: () => { throw new Error("component invalid"); } }),
  });
  assert.deepEqual(decideToolWear(throwingChance, () => 0.999), { kind: "damage", damage: 1 });

  const over = makeTool("minecraft:iron_pickaxe", { durability: makeDurability({ damageChance: () => 250 }) });
  assert.deepEqual(decideToolWear(over, () => 0.999), { kind: "damage", damage: 1 });

  const half = makeTool("minecraft:iron_pickaxe", {
    durability: makeDurability({ damageChance: () => 50 }),
  });
  assert.deepEqual(decideToolWear(half, () => { throw new Error("rng unavailable"); }), { kind: "damage", damage: 1 });
  assert.deepEqual(decideToolWear(half, () => Number.NaN), { kind: "damage", damage: 1 });
  assert.deepEqual(decideToolWear(half, () => 0.5), { kind: "none" });

  const nanChance = makeTool("minecraft:iron_pickaxe", {
    durability: makeDurability({ damageChance: () => Number.NaN }),
  });
  assert.deepEqual(decideToolWear(nanChance, () => 0.1), { kind: "damage", damage: 1 });
});

test("pickaxe destructible and tier tags reject insufficient tools before native loot preview", () => {
  const obsidian = makeBlock("minecraft:obsidian", {
    tags: [PICKAXE_DESTRUCTIBLE, DIAMOND_TIER_DESTRUCTIBLE, IRON_TIER_DESTRUCTIBLE, STONE_TIER_DESTRUCTIBLE],
  });
  assert.equal(miningRequirement(obsidian).pickaxeTier, 3);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:iron_pickaxe", "minecraft:iron_tier"), obsidian), false);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:diamond_pickaxe", "minecraft:diamond_tier"), obsidian), true);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:netherite_pickaxe", "minecraft:netherite_tier"), obsidian), true);
  assert.equal(canUseToolFor(makeTool("minecraft:diamond_axe", { tags: ["minecraft:is_axe"] }), obsidian), false);

  const diamondOre = makeBlock("minecraft:diamond_ore", {
    tags: [PICKAXE_DESTRUCTIBLE, IRON_TIER_DESTRUCTIBLE],
  });
  assert.equal(miningRequirement(diamondOre).pickaxeTier, 2);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:stone_pickaxe", "minecraft:stone_tier"), diamondOre), false);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:copper_pickaxe", "minecraft:copper_tier"), diamondOre), false);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:iron_pickaxe", "minecraft:iron_tier"), diamondOre), true);

  const ironOre = makeBlock("minecraft:iron_ore", {
    tags: [PICKAXE_DESTRUCTIBLE, STONE_TIER_DESTRUCTIBLE],
  });
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:wooden_pickaxe", "minecraft:wooden_tier"), ironOre), false);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:golden_pickaxe", "minecraft:golden_tier"), ironOre), false);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:stone_pickaxe", "minecraft:stone_tier"), ironOre), true);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:copper_pickaxe", "minecraft:copper_tier"), ironOre), true);

  const stone = makeBlock("minecraft:stone", { tags: [PICKAXE_DESTRUCTIBLE] });
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:wooden_pickaxe", "minecraft:wooden_tier"), stone), true);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_sword"), stone), false);

  for (const id of ["minecraft:nether_gold_ore", "minecraft:enchanting_table", "minecraft:redstone_block"]) {
    const target = makeBlock(id, { tags: [PICKAXE_DESTRUCTIBLE] });
    assert.equal(miningRequirement(target).pickaxeTier, 0, id);
    assert.equal(canUseToolFor(pickaxeWithTier("minecraft:wooden_pickaxe", "minecraft:wooden_tier"), target), true, id);
  }
});

test("destructible tags route logs to axes, soil to shovels, hay to hoes only and webs to swords or shears", () => {
  const log = makeBlock("minecraft:oak_log", { tags: [AXE_DESTRUCTIBLE] });
  assert.equal(canUseToolFor(makeTool("minecraft:iron_axe"), log), true);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_pickaxe"), log), false);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), log), false);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_axe"), makeBlock("minecraft:oak_log")), false);

  const grass = makeBlock("minecraft:grass_block", { tags: [SHOVEL_DESTRUCTIBLE] });
  assert.equal(canUseToolFor(makeTool("minecraft:stone_shovel"), grass), true);
  assert.equal(canUseToolFor(makeTool("minecraft:stone_pickaxe"), grass), false);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), grass), false);

  const hay = makeBlock("minecraft:hay_block", { tags: [HOE_DESTRUCTIBLE] });
  assert.equal(miningRequirement(hay).kinds.includes("hoe"), true);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_hoe"), hay), true);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), hay), false);
  assert.equal(canUseToolFor(makeTool("minecraft:diamond_pickaxe"), hay), false);

  const taggedWeb = makeBlock("minecraft:web", { tags: [SWORD_DESTRUCTIBLE, SHEARS_DESTRUCTIBLE] });
  assert.equal(canUseToolFor(makeTool("minecraft:wooden_sword"), taggedWeb), true);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), taggedWeb), true);
  assert.equal(canUseToolFor(makeTool("minecraft:diamond_pickaxe"), taggedWeb), false);
});

test("only small observed-ID exceptions apply when target destructible tags are absent", () => {
  const wool = makeBlock("minecraft:white_wool");
  assert.deepEqual(miningRequirement(wool).kinds, ["shears"]);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), wool), true);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_pickaxe"), wool), false);

  const leaves = makeBlock("minecraft:oak_leaves");
  assert.deepEqual(miningRequirement(leaves).kinds, ["shears", "hoe"]);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_shovel"), leaves), false);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), leaves), true);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_hoe"), leaves), true);

  const bamboo = makeBlock("minecraft:bamboo");
  assert.deepEqual(miningRequirement(bamboo).kinds, ["sword", "axe"]);
  assert.equal(canUseToolFor(makeTool("minecraft:iron_axe"), bamboo), true);
  assert.equal(canUseToolFor(makeTool("minecraft:wooden_sword"), bamboo), true);
  assert.equal(canUseToolFor(makeTool("minecraft:diamond_pickaxe"), bamboo), false);

  const web = makeBlock("minecraft:web");
  assert.deepEqual(miningRequirement(web).kinds, ["sword", "shears"]);
  assert.equal(canUseToolFor(makeTool("minecraft:wooden_sword"), web), true);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), web), true);
  assert.equal(canUseToolFor(makeTool("minecraft:diamond_pickaxe"), web), false);
  assert.equal(canUseToolFor(makeTool("minecraft:wooden_sword"), makeBlock("minecraft:cobweb")), false);

  // Hay and other hoe-only blocks are not guessed by ID. Without their real
  // tag they stay unmined. Leaves also support shears in Bedrock.
  for (const tool of [makeTool("minecraft:iron_hoe"), makeTool("minecraft:shears")]) {
    assert.equal(canUseToolFor(tool, makeBlock("minecraft:hay_block")), false);
  }
  const leafHoeOnly = makeBlock("minecraft:oak_leaves", { tags: [HOE_DESTRUCTIBLE] });
  assert.equal(canUseToolFor(makeTool("minecraft:iron_hoe"), leafHoeOnly), true);
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), leafHoeOnly), true);
});

test("unknown untagged blocks including glass are never assigned an ALL_KINDS fallback", () => {
  const everyTool = [
    pickaxeWithTier("minecraft:netherite_pickaxe", "minecraft:netherite_tier"),
    makeTool("minecraft:netherite_axe", { tags: ["minecraft:is_axe"] }),
    makeTool("minecraft:netherite_shovel", { tags: ["minecraft:is_shovel"] }),
    makeTool("minecraft:netherite_hoe", { tags: ["minecraft:is_hoe"] }),
    makeTool("minecraft:netherite_sword", { tags: ["minecraft:is_sword"] }),
    makeTool("minecraft:shears"),
  ];
  for (const id of ["minecraft:glass", "minecraft:glass_pane", "minecraft:stained_glass", "addon:mystery_plant"]) {
    const target = makeBlock(id);
    const requirement = miningRequirement(target);
    assert.equal(requirement.forbidden, false, id);
    assert.deepEqual(requirement.kinds, [], id);
    assert.equal(isForbiddenTarget(target), false, id);
    for (const tool of everyTool) assert.equal(canUseToolFor(tool, target), false, `${id} ${tool.typeId}`);
  }
  assert.equal(canUseToolFor(makeTool("minecraft:stick"), makeBlock("addon:mystery_plant")), false);

  // Add-on blocks opt in by exposing the same real 26.51 tags.
  const taggedCustom = makeBlock("addon:mystery_plant", { tags: [SHEARS_DESTRUCTIBLE] });
  assert.equal(canUseToolFor(makeTool("minecraft:shears"), taggedCustom), true);
  assert.equal(canUseToolFor(pickaxeWithTier("minecraft:iron_pickaxe", "minecraft:iron_tier"), taggedCustom), false);
});

test("containers, machines, spawners and the add-on's own blocks are not excluded by ID", () => {
  const axe = makeTool("minecraft:netherite_axe", { tags: ["minecraft:is_axe"] });
  const diamondPickaxe = pickaxeWithTier("minecraft:diamond_pickaxe", "minecraft:diamond_tier");
  const chest = makeBlock("minecraft:chest", { tags: [AXE_DESTRUCTIBLE] });
  assert.equal(isForbiddenTarget(chest), false);
  assert.equal(canUseToolFor(axe, chest), true);
  assert.equal(canUseToolFor(diamondPickaxe, chest), false);

  for (const id of [
    "minecraft:trapped_chest", "minecraft:ender_chest", "minecraft:shulker_box", "minecraft:white_shulker_box",
    "minecraft:hopper", "minecraft:furnace", "minecraft:blast_furnace", "minecraft:smoker", "minecraft:dispenser",
    "minecraft:dropper", "minecraft:barrel", "minecraft:brewing_stand", "minecraft:crafter",
    "minecraft:chiseled_bookshelf", "minecraft:decorated_pot", "minecraft:jukebox", "minecraft:lectern",
    "minecraft:campfire", "minecraft:beehive", "minecraft:bee_nest", "minecraft:spawner", "minecraft:trial_spawner",
    "minecraft:vault", "minecraft:suspicious_sand", "minecraft:suspicious_gravel", "minecraft:monster_spawner",
    "minecraft:mob_spawner", "minecraft:placer", "minecraft:destroyer", "mineblyat:placer", "mineblyat:destroyer",
  ]) {
    const target = makeBlock(id, { tags: [PICKAXE_DESTRUCTIBLE] });
    assert.equal(miningRequirement(target).forbidden, false, id);
    assert.equal(isForbiddenTarget(target), false, id);
    assert.equal(canUseToolFor(diamondPickaxe, target), true, id);
    assert.equal(canUseToolFor(makeTool("minecraft:shears"), target), false, id);
  }
  const liveInventory = makeBlock("addon:crate", { tags: [AXE_DESTRUCTIBLE] });
  assert.equal(isForbiddenTarget(liveInventory), false);
  assert.equal(canUseToolFor(axe, liveInventory), true);
  assert.equal(isForbiddenTarget(makeBlock("minecraft:ordinary_block")), false);
});

test("air, liquids and truly unbreakable or technical world blocks stay protected", () => {
  for (const id of [
    "minecraft:air", "minecraft:cave_air", "minecraft:water", "minecraft:flowing_lava",
    "minecraft:bedrock", "minecraft:barrier", "minecraft:light_block_0", "minecraft:light_block_15",
    "minecraft:command_block", "minecraft:repeating_command_block", "minecraft:chain_command_block",
    "minecraft:structure_block", "minecraft:structure_void", "minecraft:jigsaw",
    "minecraft:allow", "minecraft:deny", "minecraft:border_block", "minecraft:invisible_bedrock",
    "minecraft:end_portal_frame", "minecraft:end_portal", "minecraft:end_gateway",
    "minecraft:nether_portal", "minecraft:portal", "minecraft:bubble_column", "minecraft:reinforced_deepslate",
  ]) {
    assert.equal(isForbiddenTarget(makeBlock(id)), true, id);
    assert.equal(miningRequirement(makeBlock(id)).forbidden, true, id);
  }
  assert.equal(isForbiddenTarget(makeBlock("minecraft:stone", { isLiquid: true })), true);
  assert.equal(isForbiddenTarget(makeBlock("minecraft:ordinary_block", { isAir: true })), true);
});

// ---------------------------------------------------------------------------
// Controller tests with a deterministic fake clock and recording world.
// ---------------------------------------------------------------------------

interface ScheduledRun {
  readonly at: number;
  readonly order: number;
  readonly callback: () => void;
}

class FakeClock implements GameClock {
  private now = 0;
  private nextId = 1;
  private nextOrder = 1;
  readonly scheduled = new Map<number, ScheduledRun>();
  readonly cleared: number[] = [];
  clearThrowsFor: number | undefined;
  runThrows = false;

  currentTick(): number {
    return this.now;
  }

  runTimeout(callback: () => void, delayTicks: number): number {
    if (this.runThrows) throw new Error("scheduler unavailable");
    const id = this.nextId++;
    this.scheduled.set(id, { at: this.now + delayTicks, order: this.nextOrder++, callback });
    return id;
  }

  clearRun(runId: number): void {
    this.cleared.push(runId);
    if (this.clearThrowsFor === runId) throw new Error("run already gone");
    this.scheduled.delete(runId);
  }

  advance(ticks: number): void {
    for (let i = 0; i < ticks; i++) {
      this.now++;
      const due = [...this.scheduled.entries()]
        .filter(([, run]) => run.at <= this.now)
        .sort((a, b) => a[1].at - b[1].at || a[1].order - b[1].order);
      for (const [id, run] of due) {
        if (this.scheduled.get(id) !== run) continue;
        this.scheduled.delete(id);
        run.callback();
      }
    }
  }
}

interface Plan {
  readonly slot: number;
  readonly toolTypeId: string;
  readonly targetTypeId: string;
}

interface PreviewCall {
  readonly dimensionId: string;
  readonly blockLocation: Vec3;
  readonly targetLocation: Vec3;
  readonly slot: number;
  readonly toolTypeId: string;
}

class FakeDestroyerWorld implements DestroyerWorld<Plan> {
  readonly blocks = new Map<string, DestroyerBlock>();
  readonly inventories = new Map<string, DestroyerInventory>();
  readonly previews: PreviewCall[] = [];
  readonly executes: Array<{
    readonly dimensionId: string;
    readonly blockLocation: Vec3;
    readonly targetLocation: Vec3;
    readonly slot: number;
    readonly toolTypeId: string;
    readonly plan: Plan;
    readonly rng: () => number;
  }> = [];
  readonly handPreviews: Array<{
    readonly dimensionId: string;
    readonly blockLocation: Vec3;
    readonly targetLocation: Vec3;
  }> = [];
  readonly handExecutes: Array<{
    readonly dimensionId: string;
    readonly blockLocation: Vec3;
    readonly targetLocation: Vec3;
    readonly plan: Plan;
    readonly rng: () => number;
  }> = [];
  previewResults = new Map<number, Plan | undefined>();
  previewThrowsForSlot: number | undefined;
  executeResult: DestroyerBreakResult = { ok: true };
  executeThrows = false;
  // Undefined is a meaningful native result, so track explicitly whether a
  // test overrides the default hand preview with it.
  handPreviewConfigured = false;
  handPreviewResult: Plan | undefined;
  handPreviewThrows = false;
  handExecuteResult: DestroyerBreakResult = { ok: true };
  handExecuteThrows = false;
  blockReadThrowsAt: string | undefined;
  inventoryReadThrows = false;

  key(location: Vec3): string {
    return `${location.x},${location.y},${location.z}`;
  }

  getBlock(dimensionId: string, location: Vec3): DestroyerBlock | undefined {
    const key = `${dimensionId}|${this.key(location)}`;
    if (this.blockReadThrowsAt === key) throw new Error("block read failed");
    return this.blocks.get(key);
  }

  getInventory(dimensionId: string, location: Vec3): DestroyerInventory | undefined {
    if (this.inventoryReadThrows) throw new Error("inventory read failed");
    return this.inventories.get(`${dimensionId}|${this.key(location)}`);
  }

  previewLoot(
    dimensionId: string,
    blockLocation: Vec3,
    targetLocation: Vec3,
    slot: number,
    expectedToolTypeId: string,
  ): Plan | undefined {
    const call: PreviewCall = { dimensionId, blockLocation, targetLocation, slot, toolTypeId: expectedToolTypeId };
    this.previews.push(call);
    if (this.previewThrowsForSlot === slot) throw new Error("loot table unavailable");
    if (this.previewResults.has(slot)) return this.previewResults.get(slot);
    const target = this.blocks.get(`${dimensionId}|${this.key(targetLocation)}`);
    return target === undefined
      ? undefined
      : { slot, toolTypeId: expectedToolTypeId, targetTypeId: target.typeId };
  }

  executeBreak(
    dimensionId: string,
    blockLocation: Vec3,
    targetLocation: Vec3,
    slot: number,
    expectedToolTypeId: string,
    lootPlan: Plan,
    rng: () => number,
  ): DestroyerBreakResult {
    this.executes.push({
      dimensionId, blockLocation, targetLocation, slot, toolTypeId: expectedToolTypeId, plan: lootPlan, rng,
    });
    if (this.executeThrows) throw new Error("commit failed unexpectedly");
    return this.executeResult;
  }

  previewHandLoot(dimensionId: string, blockLocation: Vec3, targetLocation: Vec3): Plan | undefined {
    this.handPreviews.push({ dimensionId, blockLocation, targetLocation });
    if (this.handPreviewThrows) throw new Error("hand loot table unavailable");
    if (this.handPreviewConfigured) return this.handPreviewResult;
    const target = this.blocks.get(`${dimensionId}|${this.key(targetLocation)}`);
    return target === undefined
      ? undefined
      : { slot: -1, toolTypeId: "", targetTypeId: target.typeId };
  }

  executeHandBreak(
    dimensionId: string,
    blockLocation: Vec3,
    targetLocation: Vec3,
    lootPlan: Plan,
    rng: () => number,
  ): DestroyerBreakResult {
    this.handExecutes.push({ dimensionId, blockLocation, targetLocation, plan: lootPlan, rng });
    if (this.handExecuteThrows) throw new Error("hand commit failed unexpectedly");
    return this.handExecuteResult;
  }
}

class RecordingLogger implements PlacerLogger {
  readonly infos: string[] = [];
  readonly warns: string[] = [];
  readonly errors: string[] = [];

  info(message: string): void {
    this.infos.push(message);
  }

  warn(message: string): void {
    this.warns.push(message);
  }

  error(message: string): void {
    this.errors.push(message);
  }
}

const DIM = "minecraft:overworld";
const SOURCE: Vec3 = { x: 10, y: 64, z: 20 };
const TARGET: Vec3 = { x: 10, y: 64, z: 21 };

function slotInventory(tools: ReadonlyArray<DestroyerToolStack | undefined>): DestroyerInventory {
  const slots: Array<DestroyerToolStack | undefined> = [...tools];
  while (slots.length < 9) slots.push(undefined);
  return { size: 9, getTool: (slot: number) => slots[slot] };
}

interface Rig {
  readonly clock: FakeClock;
  readonly world: FakeDestroyerWorld;
  readonly log: RecordingLogger;
  readonly controller: DestroyerController<Plan>;
  readonly rng: () => number;
}

function makeRig(
  tools: ReadonlyArray<DestroyerToolStack | undefined> = [],
  options: {
    facing?: string | number;
    target?: DestroyerBlock;
    delayTicks?: number;
    worldSetup?: (world: FakeDestroyerWorld, clock: FakeClock) => void;
  } = {},
): Rig {
  const clock = new FakeClock();
  const world = new FakeDestroyerWorld();
  const log = new RecordingLogger();
  const rng = (): number => 0.5;
  const sourceKey = `${DIM}|${world.key(SOURCE)}`;
  world.blocks.set(sourceKey, makeBlock(DESTROYER_BLOCK_ID, { facing: options.facing ?? "south" }));
  world.blocks.set(
    `${DIM}|${world.key(TARGET)}`,
    options.target ?? makeBlock("minecraft:stone", { tags: [PICKAXE_DESTRUCTIBLE] }),
  );
  world.inventories.set(sourceKey, slotInventory(tools));
  options.worldSetup?.(world, clock);
  const controller = new DestroyerController(clock, world, { log, rng, delayTicks: options.delayTicks });
  return { clock, world, log, controller, rng };
}

function rise(
  controller: DestroyerController<Plan>,
  extra: Partial<DestroyerRedstoneEvent> = {},
): void {
  controller.onRedstoneUpdate({
    dimensionId: DIM,
    location: SOURCE,
    previousPowerLevel: 0,
    powerLevel: 15,
    facing: "south",
    ...extra,
  });
}

const PICKAXE = makeTool("minecraft:iron_pickaxe", {
  tags: ["minecraft:is_pickaxe", "minecraft:iron_tier"],
  enchantments: [{ id: "minecraft:unbreaking", level: 2 }],
});
const DIAMOND_PICKAXE = makeTool("minecraft:diamond_pickaxe", {
  tags: ["minecraft:is_pickaxe", "minecraft:diamond_tier"],
  enchantments: [{ id: "minecraft:unbreaking", level: 2 }],
});
const AXE = makeTool("minecraft:diamond_axe", { tags: ["minecraft:is_axe"] });

test("controller waits exactly four ticks after a rising edge, then uses the first effective tool", () => {
  const rig = makeRig([
    makeTool("minecraft:stick"),
    makeTool("minecraft:stone_pickaxe"), // too weak for obsidian
    AXE, // wrong family
    DIAMOND_PICKAXE,
    makeTool("minecraft:netherite_pickaxe"), // never reached
  ], { target: makeBlock("minecraft:obsidian", { tags: [PICKAXE_DESTRUCTIBLE, DIAMOND_TIER_DESTRUCTIBLE] }) });

  rise(rig.controller);
  assert.equal(rig.clock.currentTick(), 0);
  assert.equal(rig.clock.scheduled.size, 1);
  assert.equal(rig.controller.pendingCount, 1);
  assert.equal([...rig.clock.scheduled.values()][0]?.at, 4);
  rig.clock.advance(3);
  assert.equal(rig.world.previews.length, 0);
  assert.equal(rig.world.executes.length, 0);
  rig.clock.advance(1);

  assert.equal(rig.controller.pendingCount, 0);
  // Slots 0..2 are rejected by the pure family/tier filter before any native
  // preview is requested; the first previewed slot is therefore slot 3.
  assert.deepEqual(rig.world.previews.map((call) => call.slot), [3]);
  assert.deepEqual(rig.world.previews.map((call) => call.toolTypeId), ["minecraft:diamond_pickaxe"]);
  assert.equal(rig.world.executes.length, 1);
  const executed = rig.world.executes[0];
  assert.equal(executed?.slot, 3);
  assert.equal(executed?.toolTypeId, "minecraft:diamond_pickaxe");
  assert.deepEqual(executed?.targetLocation, TARGET);
  assert.deepEqual(executed?.plan, {
    slot: 3, toolTypeId: "minecraft:diamond_pickaxe", targetTypeId: "minecraft:obsidian",
  });
  assert.equal(executed?.rng, rig.rng);
  assert.deepEqual(rig.log.errors, []);
  assert.deepEqual(rig.log.warns, []);
});

test("controller skips undefined previews, catching preview errors and logging them", () => {
  const rig = makeRig([PICKAXE, DIAMOND_PICKAXE, makeTool("minecraft:netherite_pickaxe")]);
  // Slot 0 returns undefined, slot 1 throws, slot 2 succeeds.
  rig.world.previewResults.set(0, undefined);
  rig.world.previewThrowsForSlot = 1;
  rise(rig.controller);
  rig.clock.advance(4);
  assert.deepEqual(rig.world.previews.map((call) => call.slot), [0, 1, 2]);
  assert.equal(rig.world.executes.length, 1);
  assert.equal(rig.world.executes[0]?.slot, 2);
  assert.equal(rig.log.warns.length, 1);
  assert.match(rig.log.warns[0] ?? "", /loot preview failed for slot 1: loot table unavailable/);
});

test("preview exception in an earlier slot falls through to a later valid tool", () => {
  const rig = makeRig([PICKAXE, makeTool("minecraft:diamond_pickaxe")]);
  rig.world.previewThrowsForSlot = 0;
  rise(rig.controller);
  rig.clock.advance(4);
  assert.deepEqual(rig.world.previews.map((call) => call.slot), [0, 1]);
  assert.equal(rig.world.executes[0]?.slot, 1);
  assert.equal(rig.log.warns.length, 1);
  assert.match(rig.log.warns[0] ?? "", /loot preview failed for slot 0: loot table unavailable/);
  assert.deepEqual(rig.log.errors, []);
});

test("empty, zero-amount, NaN-amount, unreadable and wrong-tool slots are skipped quietly", () => {
  const rig = makeRig([undefined, { ...PICKAXE, amount: 0 }, { ...PICKAXE, amount: Number.NaN }]);
  const originalGetTool = rig.world.inventories.get(`${DIM}|${rig.world.key(SOURCE)}`)!.getTool;
  rig.world.inventories.set(`${DIM}|${rig.world.key(SOURCE)}`, {
    size: 9,
    getTool(slot: number) {
      if (slot === 3) throw new Error("slot read failed");
      if (slot === 4) return makeTool("minecraft:diamond_axe", { tags: ["minecraft:is_axe"] });
      if (slot === 5) return { ...PICKAXE, amount: Number.POSITIVE_INFINITY };
      if (slot === 6) return PICKAXE;
      return originalGetTool(slot);
    },
  });
  rise(rig.controller);
  rig.clock.advance(4);
  // Slot 5 has a finite-but-infinite amount: Number.isFinite(Infinity) is false, so skip it.
  assert.deepEqual(rig.world.previews.map((call) => call.slot), [6]);
  assert.equal(rig.world.executes.length, 1);
  assert.equal(rig.world.executes[0]?.slot, 6);
  assert.equal(rig.log.warns.length, 1);
  assert.match(rig.log.warns[0] ?? "", /could not read tool slot 3: slot read failed/);
  assert.deepEqual(rig.log.errors, []);
});

test("unsuccessful execute stops the attempt and a thrown execute is contained", () => {
  const failed = makeRig([PICKAXE, makeTool("minecraft:diamond_pickaxe")]);
  failed.world.executeResult = { ok: false, reason: "durability write was not confirmed", rolledBack: true };
  rise(failed.controller);
  failed.clock.advance(4);
  assert.deepEqual(failed.world.previews.map((call) => call.slot), [0]);
  assert.equal(failed.world.executes.length, 1);
  assert.equal(failed.log.warns.length, 1);
  assert.match(failed.log.warns[0] ?? "", /durability write was not confirmed/);
  assert.deepEqual(failed.log.errors, []);
  assert.equal(failed.controller.pendingCount, 0);

  const thrown = makeRig([PICKAXE, makeTool("minecraft:diamond_pickaxe")]);
  thrown.world.executeThrows = true;
  rise(thrown.controller);
  thrown.clock.advance(4);
  assert.deepEqual(thrown.world.previews.map((call) => call.slot), [0]);
  assert.equal(thrown.world.executes.length, 1);
  assert.equal(thrown.log.errors.length, 1);
  assert.match(thrown.log.errors[0] ?? "", /Destroyer break transaction threw: commit failed unexpectedly/);
  assert.equal(thrown.controller.pendingCount, 0);
  // A tool transaction was actually attempted, so the hand path must not run.
  assert.equal(failed.world.handPreviews.length, 0);
  assert.equal(failed.world.handExecutes.length, 0);
  assert.equal(thrown.world.handPreviews.length, 0);
  assert.equal(thrown.world.handExecutes.length, 0);
});

test("canPreviewHandLoot leaves the decision to vanilla for normal blocks and keeps protected targets closed", () => {
  for (const typeId of [
    "minecraft:stone", "minecraft:dirt", "minecraft:oak_leaves", "minecraft:glass", "minecraft:ice",
    "minecraft:chest", "minecraft:deepslate", "minecraft:future_plant",
  ]) {
    assert.equal(canPreviewHandLoot(makeBlock(typeId)), true, typeId);
  }
  for (const target of [
    makeBlock("minecraft:bedrock"),
    makeBlock("minecraft:barrier"),
    makeBlock("minecraft:reinforced_deepslate"),
    makeBlock("minecraft:command_block"),
    makeBlock("minecraft:structure_void"),
    makeBlock("minecraft:air", { isAir: true }),
    makeBlock("minecraft:water", { isLiquid: true }),
    makeBlock("mineblyat:placer"),
    makeBlock("mineblyat:destroyer"),
    makeBlock("another_mod:stone"),
  ]) {
    assert.equal(canPreviewHandLoot(target), false, target.typeId);
  }
});

test("empty or unsuitable tool slots fall back to the hand without previewing a tool", () => {
  for (const tools of [
    [],
    [undefined, makeTool("minecraft:stick"), AXE],
  ] as Array<ReadonlyArray<DestroyerToolStack | undefined>>) {
    const rig = makeRig(tools, { target: makeBlock("minecraft:dirt", { tags: [SHOVEL_DESTRUCTIBLE] }) });
    rise(rig.controller);
    rig.clock.advance(4);
    assert.equal(rig.world.previews.length, 0);
    assert.equal(rig.world.executes.length, 0);
    assert.deepEqual(rig.world.handPreviews, [{
      dimensionId: DIM, blockLocation: SOURCE, targetLocation: TARGET,
    }]);
    assert.equal(rig.world.handExecutes.length, 1);
    assert.deepEqual(rig.world.handExecutes[0]?.plan, {
      slot: -1, toolTypeId: "", targetTypeId: "minecraft:dirt",
    });
    assert.deepEqual(rig.world.handExecutes[0]?.targetLocation, TARGET);
    assert.equal(rig.world.handExecutes[0]?.rng, rig.rng);
    assert.deepEqual(rig.log.warns, []);
    assert.deepEqual(rig.log.errors, []);
    assert.equal(rig.controller.pendingCount, 0);
  }
});

test("an undefined tool preview is refused by vanilla but a valid empty-hand plan, including glass, executes", () => {
  const stone = makeRig([PICKAXE], { target: makeBlock("minecraft:stone_button", { tags: [PICKAXE_DESTRUCTIBLE] }) });
  stone.world.previewResults.set(0, undefined);
  stone.world.handPreviewConfigured = true;
  stone.world.handPreviewResult = { slot: -1, toolTypeId: "", targetTypeId: "minecraft:stone_button" };
  rise(stone.controller);
  stone.clock.advance(4);
  assert.deepEqual(stone.world.previews.map((call) => call.slot), [0]);
  assert.equal(stone.world.executes.length, 0);
  assert.equal(stone.world.handPreviews.length, 1);
  assert.equal(stone.world.handExecutes.length, 1);
  assert.deepEqual(stone.log.warns, []);
  assert.deepEqual(stone.log.errors, []);

  const glass = makeRig([], { target: makeBlock("minecraft:glass") });
  rise(glass.controller);
  glass.clock.advance(4);
  assert.equal(glass.world.previews.length, 0);
  assert.equal(glass.world.handPreviews.length, 1);
  assert.equal(glass.world.handExecutes.length, 1);
  assert.deepEqual(glass.world.handExecutes[0]?.plan, {
    slot: -1, toolTypeId: "", targetTypeId: "minecraft:glass",
  });
});

test("an undefined hand preview refuses the harvest silently without falling back to tools", () => {
  const rig = makeRig([PICKAXE]);
  rig.world.previewResults.set(0, undefined);
  rig.world.handPreviewConfigured = true;
  rig.world.handPreviewResult = undefined;
  rise(rig.controller);
  rig.clock.advance(4);
  assert.deepEqual(rig.world.previews.map((call) => call.slot), [0]);
  assert.equal(rig.world.handPreviews.length, 1);
  assert.equal(rig.world.handExecutes.length, 0);
  assert.deepEqual(rig.log.warns, []);
  assert.deepEqual(rig.log.errors, []);
  assert.equal(rig.controller.pendingCount, 0);

  const custom = makeRig([], { target: makeBlock("another_mod:stone") });
  rise(custom.controller);
  custom.clock.advance(4);
  assert.equal(custom.world.previews.length, 0);
  assert.equal(custom.world.handPreviews.length, 0);
  assert.equal(custom.world.handExecutes.length, 0);
});

test("hand preview failures are logged and a failed or thrown hand transaction is contained", () => {
  const previewThrows = makeRig([]);
  previewThrows.world.handPreviewThrows = true;
  rise(previewThrows.controller);
  previewThrows.clock.advance(4);
  assert.equal(previewThrows.world.handPreviews.length, 1);
  assert.equal(previewThrows.world.handExecutes.length, 0);
  assert.equal(previewThrows.log.warns.length, 1);
  assert.match(previewThrows.log.warns[0] ?? "", /Destroyer hand loot preview failed: hand loot table unavailable/);
  assert.deepEqual(previewThrows.log.errors, []);

  const failed = makeRig([]);
  failed.world.handExecuteResult = { ok: false, reason: "spawn was not confirmed", rolledBack: true };
  rise(failed.controller);
  failed.clock.advance(4);
  assert.equal(failed.world.handExecutes.length, 1);
  assert.equal(failed.log.warns.length, 1);
  assert.match(failed.log.warns[0] ?? "", /Destroyer hand break failed: spawn was not confirmed/);
  assert.deepEqual(failed.log.errors, []);

  const partial = makeRig([]);
  partial.world.handExecuteResult = { ok: false, reason: "target remained", rolledBack: false };
  rise(partial.controller);
  partial.clock.advance(4);
  assert.match(partial.log.warns[0] ?? "", /target remained \(rollback incomplete\)/);

  const thrown = makeRig([]);
  thrown.world.handExecuteThrows = true;
  rise(thrown.controller);
  thrown.clock.advance(4);
  assert.equal(thrown.world.handExecutes.length, 1);
  assert.equal(thrown.log.errors.length, 1);
  assert.match(thrown.log.errors[0] ?? "", /Destroyer hand break transaction threw: hand commit failed unexpectedly/);
  assert.deepEqual(thrown.log.warns, []);
  assert.equal(thrown.controller.pendingCount, 0);
});

test("controller invalidates a pending attempt when facing changes or source is replaced", () => {
  const refaced = makeRig([PICKAXE]);
  rise(refaced.controller);
  refaced.clock.advance(2);
  refaced.world.blocks.set(`${DIM}|${refaced.world.key(SOURCE)}`, makeBlock(DESTROYER_BLOCK_ID, { facing: "east" }));
  refaced.clock.advance(2);
  assert.equal(refaced.world.previews.length, 0);
  assert.equal(refaced.controller.pendingCount, 0);

  const replaced = makeRig([PICKAXE]);
  rise(replaced.controller);
  replaced.clock.advance(2);
  replaced.world.blocks.set(`${DIM}|${replaced.world.key(SOURCE)}`, makeBlock("minecraft:stone"));
  replaced.clock.advance(2);
  assert.equal(replaced.world.previews.length, 0);
});

test("controller recognises numeric facing values and targets the matching neighbour", () => {
  const rig = makeRig([PICKAXE], {
    facing: 5,
    worldSetup(world) {
      world.blocks.set(`${DIM}|${world.key(TARGET)}`, makeBlock("minecraft:dirt", { tags: [SHOVEL_DESTRUCTIBLE] }));
      const east = { x: SOURCE.x + 1, y: SOURCE.y, z: SOURCE.z };
      world.blocks.set(`${DIM}|${world.key(east)}`, makeBlock("minecraft:stone", { tags: [PICKAXE_DESTRUCTIBLE] }));
    },
  });
  rise(rig.controller, { facing: 5 });
  rig.clock.advance(4);
  assert.equal(rig.world.executes.length, 1);
  assert.deepEqual(rig.world.executes[0]?.targetLocation, { x: 11, y: 64, z: 20 });
  assert.deepEqual(rig.world.previews[0]?.blockLocation, SOURCE);
});

test("controller ignores non-rising edges and deduplicates a still-pending attempt", () => {
  const rig = makeRig([PICKAXE]);
  rise(rig.controller, { powerLevel: 0 });
  rise(rig.controller, { previousPowerLevel: 1, powerLevel: 15 });
  rise(rig.controller, { previousPowerLevel: 15, powerLevel: 15 });
  rise(rig.controller, { previousPowerLevel: -1, powerLevel: 0 });
  assert.equal(rig.controller.pendingCount, 0);
  assert.equal(rig.clock.scheduled.size, 0);

  rise(rig.controller);
  rise(rig.controller);
  rise(rig.controller, { powerLevel: 7, previousPowerLevel: 0 });
  assert.equal(rig.controller.pendingCount, 1);
  assert.equal(rig.clock.scheduled.size, 1);
  rig.clock.advance(4);
  assert.equal(rig.world.executes.length, 1);
});

test("controller ignores invalid facing without scheduling", () => {
  const rig = makeRig([PICKAXE], { facing: "sideways" });
  rise(rig.controller, { facing: "sideways" });
  rise(rig.controller, { facing: undefined });
  rise(rig.controller, { facing: true });
  rise(rig.controller, { facing: 99 });
  assert.equal(rig.controller.pendingCount, 0);
  assert.equal(rig.clock.scheduled.size, 0);
  rig.world.blocks.set(`${DIM}|${rig.world.key(SOURCE)}`, makeBlock(DESTROYER_BLOCK_ID, { facing: 0 }));
  rig.world.blocks.set(`${DIM}|10,63,20`, makeBlock("minecraft:stone", { tags: [PICKAXE_DESTRUCTIBLE] }));
  rise(rig.controller, { facing: 0 });
  rig.clock.advance(4);
  assert.equal(rig.world.executes.length, 1);
  assert.deepEqual(rig.world.executes[0]?.targetLocation, { x: 10, y: 63, z: 20 });
});

test("each fresh rising edge can fire again, including rapid pulse trains", () => {
  const rig = makeRig([{ ...PICKAXE, amount: 16 }]);
  for (let cycle = 0; cycle < 10; cycle++) {
    rise(rig.controller);
    rig.clock.advance(3);
    rise(rig.controller, { powerLevel: 0 }); // OFF is ignored
    rig.clock.advance(1);
  }
  assert.equal(rig.world.executes.length, 10);
  assert.equal(rig.controller.pendingCount, 0);
  assert.equal(rig.clock.scheduled.size, 0);
});

test("controller uses a custom delay and clears late duplicate scheduling when the attempt is cancelled synchronously", () => {
  const rig = makeRig([PICKAXE], { delayTicks: 1 });
  let again = true;
  const originalRun = rig.clock.runTimeout.bind(rig.clock);
  rig.clock.runTimeout = (callback: () => void, delayTicks: number): number => {
    const id = originalRun(callback, delayTicks);
    if (again) {
      again = false;
      // Re-entrant callback path: the first pending is cancelled while runTimeout
      // is still returning; the returned id must be cleared immediately.
      rig.controller.onBreak({ dimensionId: DIM, location: SOURCE });
    }
    return id;
  };
  rise(rig.controller);
  assert.equal(rig.controller.pendingCount, 0);
  assert.equal(rig.clock.scheduled.size, 0);
  assert.equal(rig.clock.cleared.length, 1);
});

test("break and place cancel only the matching dimension and location", () => {
  const rig = makeRig([PICKAXE]);
  rise(rig.controller);
  rig.clock.advance(2);
  rig.controller.onBreak({ dimensionId: DIM, location: { x: 11, y: 64, z: 20 } });
  rig.controller.onPlace({ dimensionId: "minecraft:nether", location: SOURCE });
  rig.controller.onPlace({ dimensionId: DIM, location: { x: 10, y: 65, z: 20 } });
  assert.equal(rig.controller.pendingCount, 1);
  rig.controller.onBreak({ dimensionId: DIM, location: SOURCE });
  assert.equal(rig.controller.pendingCount, 0);
  assert.equal(rig.clock.scheduled.size, 0);
  rig.clock.advance(10);
  assert.equal(rig.world.previews.length, 0);
});

test("the same coordinates in different dimensions are independent", () => {
  const rig = makeRig([PICKAXE]);
  const sourceKey = `${DIM}|${rig.world.key(SOURCE)}`;
  const netherKey = `minecraft:nether|${rig.world.key(SOURCE)}`;
  rig.world.blocks.set(netherKey, makeBlock(DESTROYER_BLOCK_ID, { facing: "south" }));
  rig.world.blocks.set(`minecraft:nether|${rig.world.key(TARGET)}`, makeBlock("minecraft:stone", { tags: [PICKAXE_DESTRUCTIBLE] }));
  rig.world.inventories.set(netherKey, rig.world.inventories.get(sourceKey)!);
  rise(rig.controller);
  rise(rig.controller, { dimensionId: "minecraft:nether" });
  assert.equal(rig.controller.pendingCount, 2);
  rig.controller.onBreak({ dimensionId: DIM, location: SOURCE });
  assert.equal(rig.controller.pendingCount, 1);
  rig.clock.advance(4);
  assert.equal(rig.world.executes.length, 1);
  assert.equal(rig.world.executes[0]?.dimensionId, "minecraft:nether");
});

test("controller refuses missing, air, liquid and unbreakable targets before reading tools", () => {
  for (const target of [
    undefined,
    makeBlock("minecraft:air", { isAir: true }),
    makeBlock("minecraft:bedrock"),
    makeBlock("minecraft:barrier"),
    makeBlock("minecraft:reinforced_deepslate"),
    makeBlock("minecraft:water", { isLiquid: true }),
  ]) {
    const rig = makeRig([PICKAXE], { target: target ?? makeBlock("minecraft:stone", { tags: [PICKAXE_DESTRUCTIBLE] }) });
    if (target === undefined) rig.world.blocks.delete(`${DIM}|${rig.world.key(TARGET)}`);
    rise(rig.controller);
    rig.clock.advance(4);
    assert.equal(rig.world.previews.length, 0, target?.typeId ?? "missing");
    assert.equal(rig.world.executes.length, 0);
    assert.equal(rig.log.warns.length, 0);
    assert.equal(rig.log.errors.length, 0);
  }
});

test("controller previews a tagged live container when the inventory provides a matching tool", () => {
  const chest = makeBlock("minecraft:chest", { tags: [AXE_DESTRUCTIBLE] });
  const rig = makeRig([AXE], { target: chest });
  rise(rig.controller);
  rig.clock.advance(4);
  assert.deepEqual(rig.world.previews.map((call) => call.slot), [0]);
  assert.equal(rig.world.previews[0]?.toolTypeId, "minecraft:diamond_axe");
  assert.equal(rig.world.executes.length, 1);
});

test("controller requires a valid nine-slot inventory and catches failed world reads", () => {
  for (const inventory of [
    undefined,
    { size: 8, getTool: () => undefined },
    { size: 10, getTool: () => undefined },
    { size: 0, getTool: () => undefined },
  ] as Array<DestroyerInventory | undefined>) {
    const rig = makeRig([PICKAXE]);
    const key = `${DIM}|${rig.world.key(SOURCE)}`;
    if (inventory === undefined) rig.world.inventories.delete(key);
    else rig.world.inventories.set(key, inventory);
    rise(rig.controller);
    rig.clock.advance(4);
    assert.equal(rig.world.previews.length, 0);
  }

  const inventoryThrows = makeRig([PICKAXE]);
  inventoryThrows.world.inventoryReadThrows = true;
  rise(inventoryThrows.controller);
  inventoryThrows.clock.advance(4);
  assert.equal(inventoryThrows.world.previews.length, 0);
  assert.equal(inventoryThrows.log.errors.length, 1);
  assert.match(inventoryThrows.log.errors[0] ?? "", /Destroyer attempt threw: inventory read failed/);

  const targetThrows = makeRig([PICKAXE]);
  targetThrows.world.blockReadThrowsAt = `${DIM}|${targetThrows.world.key(TARGET)}`;
  rise(targetThrows.controller);
  targetThrows.clock.advance(4);
  assert.equal(targetThrows.log.errors.length, 1);
  assert.match(targetThrows.log.errors[0] ?? "", /Destroyer could not read its target block: block read failed/);

  const sourceThrows = makeRig([PICKAXE]);
  sourceThrows.world.blockReadThrowsAt = `${DIM}|${sourceThrows.world.key(SOURCE)}`;
  rise(sourceThrows.controller);
  sourceThrows.clock.advance(4);
  assert.equal(sourceThrows.world.previews.length, 0);
  assert.equal(sourceThrows.log.errors.length, 1);
  assert.match(sourceThrows.log.errors[0] ?? "", /Destroyer could not read its source block: block read failed/);
});

test("scheduler failures do not leave a stuck pending attempt, and clearRun failures are logged", () => {
  const failed = makeRig([PICKAXE]);
  failed.clock.runThrows = true;
  rise(failed.controller);
  assert.equal(failed.controller.pendingCount, 0);
  assert.equal(failed.log.errors.length, 1);
  assert.match(failed.log.errors[0] ?? "", /Destroyer could not schedule an attempt: scheduler unavailable/);

  const clearFails = makeRig([PICKAXE]);
  rise(clearFails.controller);
  const runId = [...clearFails.clock.scheduled.keys()][0]!;
  clearFails.clock.clearThrowsFor = runId;
  clearFails.controller.onBreak({ dimensionId: DIM, location: SOURCE });
  assert.equal(clearFails.controller.pendingCount, 0);
  assert.equal(clearFails.log.warns.length, 1);
  assert.match(clearFails.log.warns[0] ?? "", /Destroyer could not clear a scheduled run: run already gone/);
  clearFails.clock.advance(4);
  assert.equal(clearFails.world.previews.length, 0);
});

test("shutdown clears pending runs and the controller ignores later events", () => {
  const rig = makeRig([PICKAXE]);
  rise(rig.controller);
  assert.equal(rig.clock.scheduled.size, 1);
  rig.controller.shutdown();
  assert.equal(rig.clock.scheduled.size, 0);
  assert.equal(rig.controller.pendingCount, 0);
  assert.equal(rig.clock.cleared.length, 1);
  rise(rig.controller);
  rig.controller.onBreak({ dimensionId: DIM, location: SOURCE });
  rig.clock.advance(10);
  assert.equal(rig.clock.scheduled.size, 0);
  assert.equal(rig.world.previews.length, 0);
});
