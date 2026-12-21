import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const RECIPES_DIR = join(process.cwd(), "packs", "Placer_BP", "recipes");
const RECIPE_PATH = join(RECIPES_DIR, "placer.json");
const DESTROYER_RECIPE_PATH = join(RECIPES_DIR, "destroyer.json");
const ENHANCED_CRAFTER_RECIPE_PATH = join(RECIPES_DIR, "enhanced_crafter.json");
const RECIPE_ID = "mineblyat:placer";

interface ShapedRecipe {
  description: { identifier: string };
  tags: string[];
  pattern: string[];
  key: Record<string, { item: string }>;
  unlock: { item: string }[];
  result: { item: string; count: number };
}

function readRecipeDocument(): Record<string, unknown> {
  return JSON.parse(readFileSync(RECIPE_PATH, "utf8")) as Record<string, unknown>;
}

test("placer shaped recipe has the exact CCC/RQR/CCC slots, one placer output and matching unlocks", () => {
  const document = readRecipeDocument();
  assert.deepEqual(Object.keys(document).sort(), ["format_version", "minecraft:recipe_shaped"]);
  const recipe = document["minecraft:recipe_shaped"] as ShapedRecipe;
  assert.deepEqual(Object.keys(recipe).sort(), ["description", "key", "pattern", "result", "tags", "unlock"]);
  assert.equal(recipe.description.identifier, RECIPE_ID);
  assert.deepEqual(recipe.tags, ["crafting_table"]);
  assert.deepEqual(recipe.pattern, ["CCC", "RQR", "CCC"]);
  assert.deepEqual(recipe.key, {
    C: { item: "minecraft:copper_ingot" },
    R: { item: "minecraft:redstone" },
    Q: { item: "minecraft:quartz" },
  });
  const expectedSlots = [
    ["minecraft:copper_ingot", "minecraft:copper_ingot", "minecraft:copper_ingot"],
    ["minecraft:redstone", "minecraft:quartz", "minecraft:redstone"],
    ["minecraft:copper_ingot", "minecraft:copper_ingot", "minecraft:copper_ingot"],
  ];
  assert.equal(recipe.pattern.length, 3);
  for (let row = 0; row < 3; row += 1) {
    assert.equal(recipe.pattern[row]?.length, 3, `row ${row + 1} must have three slots`);
    for (let column = 0; column < 3; column += 1) {
      const symbol = recipe.pattern[row]?.[column] ?? "";
      assert.equal(
        (recipe.key as Record<string, { item: string }>)[symbol]?.item,
        expectedSlots[row]?.[column],
        `ingredient at row ${row + 1}, column ${column + 1}`,
      );
    }
  }
  assert.deepEqual(recipe.result, { item: RECIPE_ID, count: 1 });
  assert.deepEqual(recipe.unlock, [
    { item: "minecraft:copper_ingot" },
    { item: "minecraft:redstone" },
    { item: "minecraft:quartz" },
  ]);
});

test("legacy dispenser-centered placer recipe is absent from the recipe pack", () => {
  assert.deepEqual(readdirSync(RECIPES_DIR).sort(), ["destroyer.json", "enhanced_crafter.json", "placer.json"]);
  const raw = readFileSync(RECIPE_PATH, "utf8");
  assert.ok(!raw.includes("RDR"), "legacy RDR pattern must not exist");
  assert.ok(!raw.toLowerCase().includes("dispenser"), "legacy dispenser ingredient or unlock must not exist");
  const recipe = readRecipeDocument()["minecraft:recipe_shaped"] as ShapedRecipe;
  assert.equal(Object.hasOwn(recipe.key, "D"), false, "legacy D key must not exist");
  assert.equal(Object.hasOwn(recipe.key, "Q"), true, "quartz key Q must exist");
  assert.ok(recipe.unlock.every((entry) => entry.item !== "minecraft:dispenser"));
});

test("destroyer shaped recipe has the exact CCC/RPR/CCC slots, one destroyer output and matching unlocks", () => {
  const document = JSON.parse(readFileSync(DESTROYER_RECIPE_PATH, "utf8")) as Record<string, unknown>;
  assert.deepEqual(Object.keys(document).sort(), ["format_version", "minecraft:recipe_shaped"]);
  const recipe = document["minecraft:recipe_shaped"] as ShapedRecipe;
  assert.equal(recipe.description.identifier, "mineblyat:destroyer");
  assert.deepEqual(recipe.tags, ["crafting_table"]);
  assert.deepEqual(recipe.pattern, ["CCC", "RPR", "CCC"]);
  assert.deepEqual(recipe.key, {
    C: { item: "minecraft:copper_ingot" },
    R: { item: "minecraft:redstone" },
    P: { item: "minecraft:iron_pickaxe" },
  });
  assert.deepEqual(recipe.result, { item: "mineblyat:destroyer", count: 1 });
  assert.deepEqual(recipe.unlock, [
    { item: "minecraft:copper_ingot" },
    { item: "minecraft:redstone" },
    { item: "minecraft:iron_pickaxe" },
  ]);
});

test("enhanced crafter shaped recipe has the exact CCC/CTC/RDR slots, one output and matching unlocks", () => {
  const document = JSON.parse(readFileSync(ENHANCED_CRAFTER_RECIPE_PATH, "utf8")) as Record<string, unknown>;
  assert.deepEqual(Object.keys(document).sort(), ["format_version", "minecraft:recipe_shaped"]);
  assert.equal(document.format_version, "1.20.10");
  const recipe = document["minecraft:recipe_shaped"] as ShapedRecipe;
  assert.deepEqual(Object.keys(recipe).sort(), ["description", "key", "pattern", "result", "tags", "unlock"]);
  assert.equal(recipe.description.identifier, "mineblyat:enhanced_crafter");
  assert.deepEqual(recipe.tags, ["crafting_table"]);
  assert.deepEqual(recipe.pattern, ["CCC", "CTC", "RDR"]);
  assert.deepEqual(recipe.key, {
    C: { item: "minecraft:copper_ingot" },
    T: { item: "minecraft:crafting_table" },
    R: { item: "minecraft:redstone" },
    D: { item: "minecraft:dropper" },
  });
  assert.deepEqual(recipe.result, { item: "mineblyat:enhanced_crafter", count: 1 });
  assert.deepEqual(recipe.unlock, [
    { item: "minecraft:copper_ingot" },
    { item: "minecraft:crafting_table" },
    { item: "minecraft:redstone" },
    { item: "minecraft:dropper" },
  ]);
});
