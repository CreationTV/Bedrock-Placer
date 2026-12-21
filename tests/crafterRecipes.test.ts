import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import {
  CRAFTING_RECIPES,
  getCraftingRecipe,
  getCraftingTagMembers,
  type CraftingGridCell,
  type CraftingIngredient,
  type CraftingRecipe,
  type CraftingShapedRecipe,
} from "../src/crafting/index.js";
import {
  CRAFTER_ID_ONLY_OFFICIAL_RECIPE_COUNT,
  CRAFTER_ID_ONLY_RECIPE_COUNT,
  crafterRecipeBook,
  matchCrafterRecipe,
} from "../src/crafterRecipes.js";

const officialRecipes: readonly CraftingRecipe[] = CRAFTING_RECIPES;

function emptyGrid(): (string | undefined)[] {
  return new Array<string | undefined>(9).fill(undefined);
}

function representative(ingredient: CraftingIngredient): CraftingGridCell {
  if ("item" in ingredient) {
    return ingredient.data === undefined
      ? ingredient.item
      : { item: ingredient.item, data: ingredient.data };
  }
  if ("tag" in ingredient) {
    const members = getCraftingTagMembers(ingredient.tag);
    assert.ok(members !== undefined && members.length > 0, `empty tag ${ingredient.tag}`);
    const first = members[0];
    assert.ok(first !== undefined);
    return first;
  }
  const first = ingredient.anyOf[0];
  assert.ok(first !== undefined);
  return first;
}

function gridFromShaped(
  recipe: CraftingShapedRecipe,
  originRow = 0,
  originCol = 0,
  mirror = false,
): (string | undefined)[] {
  const grid = emptyGrid();
  for (let row = 0; row < recipe.height; row += 1) {
    for (let col = 0; col < recipe.width; col += 1) {
      const sourceCol = mirror ? recipe.width - 1 - col : col;
      const ingredient = recipe.pattern[row * recipe.width + sourceCol];
      if (ingredient === null || ingredient === undefined) continue;
      const cell = representative(ingredient);
      grid[(originRow + row) * 3 + originCol + col] =
        typeof cell === "string" ? cell : cell?.item;
    }
  }
  return grid;
}

function requireShaped(id: string): CraftingShapedRecipe {
  const recipe = getCraftingRecipe(id);
  assert.ok(recipe, `missing recipe ${id}`);
  assert.equal(recipe.kind, "shaped");
  return recipe as CraftingShapedRecipe;
}

test("crafter adapter exposes only ID-only-safe recipes", () => {
  assert.equal(CRAFTER_ID_ONLY_OFFICIAL_RECIPE_COUNT, 1244);
  assert.equal(CRAFTER_ID_ONLY_RECIPE_COUNT, 1247);
  assert.equal(crafterRecipeBook.length, 1247);
  assert.equal(Object.isFrozen(crafterRecipeBook), true);

  const dataBearing = officialRecipes.filter(
    (recipe) => recipe.result.data !== undefined,
  );
  assert.equal(dataBearing.length, 37);
  const excludedIds = new Set(dataBearing.map((recipe) => recipe.id));
  for (const entry of crafterRecipeBook) {
    assert.equal(excludedIds.has(entry.id), false, `${entry.id} must not be in the ID-only book`);
    assert.ok(entry.ingredients.length > 0, `${entry.id} has no display ingredients`);
    assert.ok(entry.ingredients.every((ingredient) => ingredient.length > 0));
    assert.ok(entry.result.id.length > 0);
    assert.ok(Number.isInteger(entry.result.count) && entry.result.count >= 1);
    assert.equal(Object.hasOwn(entry.result, "data"), false, `${entry.id} carries result data`);
    assert.equal(Object.isFrozen(entry), true);
    assert.equal(Object.isFrozen(entry.ingredients), true);
    assert.equal(Object.isFrozen(entry.result), true);
  }
  assert.ok(crafterRecipeBook.some((entry) => entry.id === "minecraft:bamboo_raft"));
  assert.ok(crafterRecipeBook.some((entry) => entry.id === "minecraft:straw_bed"));
});

test("variant-bearing banner, suspicious stew and map recipes never match by ID alone", () => {
  assert.equal(matchCrafterRecipe(gridFromShaped(requireShaped("minecraft:black_banner"))), undefined);
  assert.equal(matchCrafterRecipe(gridFromShaped(requireShaped("minecraft:white_banner"))), undefined);
  assert.equal(matchCrafterRecipe(gridFromShaped(requireShaped("minecraft:map"))), undefined);
  assert.equal(matchCrafterRecipe(gridFromShaped(requireShaped("minecraft:locator_map"))), undefined);

  const mushrooms = getCraftingTagMembers("minecraft:mushrooms_for_stew");
  assert.ok(mushrooms !== undefined && mushrooms.length >= 2);
  const stew = emptyGrid();
  stew[0] = "minecraft:allium";
  stew[2] = "minecraft:bowl";
  stew[6] = mushrooms[0];
  stew[8] = mushrooms[1];
  assert.equal(matchCrafterRecipe(stew), undefined);

  const paper = new Array<string | undefined>(9).fill("minecraft:paper");
  assert.equal(matchCrafterRecipe(paper), undefined);
  assert.equal(
    matchCrafterRecipe(["minecraft:compass", "minecraft:empty_map"]),
    undefined,
  );
  assert.equal(
    matchCrafterRecipe(["minecraft:paper"]),
    undefined,
  );

  // Ordinary flattened item IDs remain usable without any aux data.
  const raft = matchCrafterRecipe(gridFromShaped(requireShaped("minecraft:bamboo_raft")));
  assert.equal(raft?.id, "minecraft:bamboo_raft");
  assert.equal(raft?.count, 1);
  assert.deepEqual(raft?.remainders, new Array(9).fill(undefined));
});

test("ID-only matching still uses vanilla item tags", () => {
  const torch = emptyGrid();
  torch[4] = "minecraft:coal";
  torch[7] = "minecraft:stick";
  const fromCoal = matchCrafterRecipe(torch);
  assert.equal(fromCoal?.id, "minecraft:torch");
  assert.equal(fromCoal?.count, 4);
  assert.equal("recipeId" in (fromCoal ?? {}), false);
  assert.deepEqual(Object.keys(fromCoal ?? {}).sort(), ["count", "id", "remainders"]);
  assert.equal(fromCoal?.remainders.length, 9);

  const fromCharcoal = [...torch];
  fromCharcoal[4] = "minecraft:charcoal";
  assert.equal(matchCrafterRecipe(fromCharcoal)?.id, "minecraft:torch");

  const bookTorch = crafterRecipeBook.find((entry) => entry.id === "minecraft:torch");
  assert.ok(bookTorch);
  assert.deepEqual(bookTorch.ingredients, ["#minecraft:coals", "minecraft:stick"]);
  assert.deepEqual(bookTorch.result, { id: "minecraft:torch", count: 4 });
});

test("adapter maps output ID, count and slot remainders for the crafter core", () => {
  const fireGrid = emptyGrid();
  fireGrid[0] = "minecraft:gunpowder";
  fireGrid[3] = "minecraft:blaze_powder";
  fireGrid[8] = "minecraft:coal";
  const fire = matchCrafterRecipe(fireGrid);
  assert.ok(fire);
  // The underlying recipe ID is FireCharge_coal_sulphur_recipeId; the core
  // needs the produced item ID instead.
  assert.equal(fire.id, "minecraft:fire_charge");
  assert.equal(fire.count, 3);
  assert.equal(fire.remainders.length, 9);

  const cakeRecipe = requireShaped("minecraft:cake");
  const cakeGrid = gridFromShaped(cakeRecipe);
  const cake = matchCrafterRecipe(cakeGrid);
  assert.equal(cake?.id, "minecraft:cake");
  assert.equal(cake?.count, 1);
  assert.equal(cake?.remainders.filter((id) => id === "minecraft:bucket").length, 3);
  for (let index = 0; index < 9; index += 1) {
    assert.equal(
      cake?.remainders[index],
      cakeGrid[index] === "minecraft:milk_bucket" ? "minecraft:bucket" : undefined,
      `slot ${index}`,
    );
  }
  const cakeEntry = crafterRecipeBook.find((entry) => entry.id === "minecraft:cake");
  assert.ok(cakeEntry);
  assert.ok(cakeEntry.ingredients.filter((item) => item === "minecraft:milk_bucket").length === 3);
});

interface PackShapedRecipe {
  readonly "minecraft:recipe_shaped": {
    readonly description: { readonly identifier: string };
    readonly tags: readonly string[];
    readonly pattern: readonly string[];
    readonly key: Readonly<Record<string, { readonly item: string; readonly data?: number }>>;
    readonly result: { readonly item: string; readonly count: number };
  };
}

test("three add-on machine recipes match their checked-in pack JSON files", () => {
  const files: readonly (readonly [string, string])[] = [
    ["placer.json", "mineblyat:placer"],
    ["destroyer.json", "mineblyat:destroyer"],
    ["enhanced_crafter.json", "mineblyat:enhanced_crafter"],
  ];
  for (const [file, expectedId] of files) {
    const path = join(process.cwd(), "packs", "Placer_BP", "recipes", file);
    const parsed = JSON.parse(readFileSync(path, "utf8")) as PackShapedRecipe;
    const recipe = parsed["minecraft:recipe_shaped"];
    assert.equal(recipe.description.identifier, expectedId, `${file} identifier`);
    assert.deepEqual([...recipe.tags], ["crafting_table"], `${file} station tag`);
    assert.equal(recipe.pattern.length, 3, `${file} height`);
    assert.ok(recipe.pattern.every((row) => row.length === 3), `${file} width`);
    assert.equal(recipe.result.item, expectedId, `${file} output item`);
    assert.equal(recipe.result.count, 1, `${file} output count`);

    const grid = emptyGrid();
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const symbol = recipe.pattern[row]?.[col];
        assert.ok(symbol !== undefined, `${file} missing pattern symbol at ${row},${col}`);
        const ingredient = recipe.key[symbol];
        assert.ok(ingredient, `${file} missing key ${symbol}`);
        assert.equal(ingredient.data, undefined, `${file} must be ID-only`);
        grid[row * 3 + col] = ingredient.item;
      }
    }
    const direct = matchCrafterRecipe(grid);
    assert.ok(direct, `${file} did not match`);
    assert.deepEqual(direct, {
      id: expectedId,
      count: 1,
      remainders: new Array(9).fill(undefined),
    });

    const mirrored = emptyGrid();
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const symbol = recipe.pattern[row]?.[2 - col];
        assert.ok(symbol !== undefined);
        const ingredient = recipe.key[symbol];
        assert.ok(ingredient);
        mirrored[row * 3 + col] = ingredient.item;
      }
    }
    assert.deepEqual(matchCrafterRecipe(mirrored), direct, `${file} mirrored`);

    const entry = crafterRecipeBook.find((item) => item.id === expectedId);
    assert.ok(entry, `${file} missing from recipe book`);
    assert.deepEqual(entry.result, { id: expectedId, count: 1 });
    assert.equal(entry.ingredients.length, 9);
  }
});

test("adapter rejects malformed grid input and never mutates the caller's grid", () => {
  const validInput: (string | undefined)[] = [
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:redstone",
    "minecraft:quartz",
    "minecraft:redstone",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
  ];
  const before = [...validInput];
  assert.equal(matchCrafterRecipe(validInput)?.id, "mineblyat:placer");
  assert.deepEqual(validInput, before);

  const invalid: unknown[] = [
    undefined,
    null,
    "minecraft:oak_planks",
    {},
    [],
    new Array(8).fill(undefined),
    new Array(10).fill(undefined),
    new Array(9).fill(undefined),
  ];
  for (const badCell of [
    null,
    1,
    "",
    [],
    {},
    { item: "minecraft:oak_planks" },
    { item: "minecraft:copper_ingot", data: 0 },
    { item: "minecraft:copper_ingot", data: -1 },
  ]) {
    const grid = emptyGrid() as unknown[];
    grid[4] = badCell;
    invalid.push(grid);
  }
  for (const grid of invalid) {
    assert.equal(
      matchCrafterRecipe(grid as readonly (string | undefined)[]),
      undefined,
      JSON.stringify(grid),
    );
  }
  assert.equal(matchCrafterRecipe(emptyGrid()), undefined);
});
