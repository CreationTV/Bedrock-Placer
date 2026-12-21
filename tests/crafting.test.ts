import assert from "node:assert/strict";
import test from "node:test";

import {
  CRAFTING_RECIPES,
  CRAFTING_RECIPE_COUNT,
  CRAFTING_SHAPED_COUNT,
  CRAFTING_SHAPELESS_COUNT,
  CRAFTING_TAG_COUNT,
  CRAFTING_TAGS,
  CRAFTING_UNIQUE_RECIPE_ID_COUNT,
  craftingIndex,
  createCraftingIndex,
  getCraftingRecipe,
  getCraftingRecipesById,
  getCraftingRecipesByOutput,
  getCraftingTagMembers,
  matchAllCraftingRecipes,
  matchCraftingRecipe,
  type CraftingGridCell,
  type CraftingGridItem,
  type CraftingIngredient,
  type CraftingRecipe,
  type CraftingShapedRecipe,
  type CraftingShapelessRecipe,
} from "../src/crafting/index.js";

// The generated table keeps literal result types; view it through the public
// interface when inspecting optional aux fields.
const officialRecipes: readonly CraftingRecipe[] = CRAFTING_RECIPES;

function requireRecipe(
  id: string,
  kind?: "shaped" | "shapeless",
): CraftingRecipe {
  const recipe = getCraftingRecipe(id);
  assert.ok(recipe, `missing recipe ${id}`);
  if (kind !== undefined) assert.equal(recipe.kind, kind, `unexpected kind for ${id}`);
  return recipe;
}

function requireShaped(id: string): CraftingShapedRecipe {
  const recipe = requireRecipe(id, "shaped");
  return recipe as CraftingShapedRecipe;
}

function requireShapeless(id: string): CraftingShapelessRecipe {
  const recipe = requireRecipe(id, "shapeless");
  return recipe as CraftingShapelessRecipe;
}

function representative(ingredient: CraftingIngredient): string | CraftingGridItem {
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

function emptyGrid(): CraftingGridCell[] {
  return new Array<CraftingGridCell>(9).fill(undefined);
}

function recipeOrder(a: CraftingRecipe, b: CraftingRecipe): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.kind !== b.kind) return a.kind === "shaped" ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function gridFromShaped(
  recipe: CraftingShapedRecipe,
  originRow = 0,
  originCol = 0,
  mirror = false,
): CraftingGridCell[] {
  assert.ok(originRow + recipe.height <= 3);
  assert.ok(originCol + recipe.width <= 3);
  const grid = emptyGrid();
  for (let row = 0; row < recipe.height; row += 1) {
    for (let col = 0; col < recipe.width; col += 1) {
      const sourceCol = mirror ? recipe.width - 1 - col : col;
      const ingredient = recipe.pattern[row * recipe.width + sourceCol];
      if (ingredient === null || ingredient === undefined) continue;
      grid[(originRow + row) * 3 + originCol + col] = representative(ingredient);
    }
  }
  return grid;
}

function gridFromShapeless(
  recipe: CraftingShapelessRecipe,
  reverse = false,
): CraftingGridCell[] {
  const cells = recipe.ingredients.map(representative);
  if (reverse) cells.reverse();
  assert.ok(cells.length <= 9);
  const positions = [8, 6, 4, 2, 0, 7, 5, 3, 1];
  const grid = emptyGrid();
  for (let index = 0; index < cells.length; index += 1) {
    const position = positions[index];
    assert.ok(position !== undefined);
    grid[position] = cells[index];
  }
  return grid;
}

test("snapshot preserves all 1,281 records, counts, priorities and duplicate IDs", () => {
  assert.equal(CRAFTING_RECIPE_COUNT, 1281);
  assert.equal(CRAFTING_SHAPED_COUNT, 1049);
  assert.equal(CRAFTING_SHAPELESS_COUNT, 232);
  assert.equal(CRAFTING_UNIQUE_RECIPE_ID_COUNT, 1276);
  assert.equal(CRAFTING_TAG_COUNT, 11);
  assert.equal(CRAFTING_RECIPES.length, 1281);
  const indexedRecipes = craftingIndex.recipes;
  assert.equal(Object.isFrozen(indexedRecipes), true);
  // The generated table is grouped by identifier, while the index deliberately
  // sorts a separate array by priority, kind and identifier.
  assert.notEqual(CRAFTING_RECIPES, indexedRecipes);
  assert.equal(indexedRecipes.length, officialRecipes.length);
  for (const recipe of officialRecipes) {
    assert.ok(indexedRecipes.includes(recipe), `index dropped ${recipe.id}`);
  }
  let previous: CraftingRecipe | undefined;
  for (const recipe of indexedRecipes) {
    if (previous !== undefined) {
      assert.ok(
        recipeOrder(previous, recipe) <= 0,
        `out-of-order recipes: ${previous.id} before ${recipe.id}`,
      );
    }
    previous = recipe;
  }

  const idCounts = new Map<string, number>();
  for (const recipe of officialRecipes) {
    assert.match(recipe.id, /^minecraft:/);
    assert.ok(Number.isFinite(recipe.priority));
    assert.ok(Number.isInteger(recipe.result.count) && recipe.result.count >= 1);
    assert.match(recipe.result.id, /^minecraft:/);
    if (recipe.result.data !== undefined) {
      assert.ok(Number.isInteger(recipe.result.data) && recipe.result.data >= 0);
    }
    idCounts.set(recipe.id, (idCounts.get(recipe.id) ?? 0) + 1);
    if (recipe.kind === "shaped") {
      assert.ok(recipe.width >= 1 && recipe.width <= 3);
      assert.ok(recipe.height >= 1 && recipe.height <= 3);
      assert.equal(recipe.pattern.length, recipe.width * recipe.height);
      for (const ingredient of recipe.pattern) {
        if (ingredient !== null) assert.ok("item" in ingredient || "tag" in ingredient || "anyOf" in ingredient);
      }
    } else {
      assert.ok(recipe.ingredients.length >= 1 && recipe.ingredients.length <= 9);
      for (const ingredient of recipe.ingredients) {
        assert.ok("item" in ingredient || "tag" in ingredient || "anyOf" in ingredient);
      }
    }
  }
  assert.equal(idCounts.size, 1276);
  assert.deepEqual(
    [...idCounts].filter(([, count]) => count > 1).map(([id]) => id).sort(),
    [
      "minecraft:FireCharge_coal_sulphur_recipeId",
      "minecraft:light_gray__carpet_from_white",
      "minecraft:lime__carpet_from_white",
      "minecraft:pillar_quartz_block",
      "minecraft:white_candle_from_bonemeal",
    ],
  );
});

test("all eleven crafting tags have complete, unique, sorted vanilla members", () => {
  assert.deepEqual(Object.keys(CRAFTING_TAGS).sort(), [
    "minecraft:coals",
    "minecraft:egg",
    "minecraft:logs",
    "minecraft:metal_nuggets",
    "minecraft:mushrooms_for_stew",
    "minecraft:planks",
    "minecraft:soul_fire_base_blocks",
    "minecraft:stone_crafting_materials",
    "minecraft:stone_tool_materials",
    "minecraft:wooden_slabs",
    "minecraft:wool",
  ]);
  const expectedSizes: Record<string, number> = {
    "minecraft:coals": 2,
    "minecraft:egg": 3,
    "minecraft:logs": 48,
    "minecraft:metal_nuggets": 3,
    "minecraft:mushrooms_for_stew": 3,
    "minecraft:planks": 13,
    "minecraft:soul_fire_base_blocks": 2,
    "minecraft:stone_crafting_materials": 3,
    "minecraft:stone_tool_materials": 3,
    "minecraft:wooden_slabs": 13,
    "minecraft:wool": 16,
  };
  for (const [tag, size] of Object.entries(expectedSizes)) {
    const members = getCraftingTagMembers(tag);
    assert.ok(members !== undefined);
    assert.equal(members.length, size, tag);
    assert.deepEqual([...members].sort(), [...members], `${tag} is sorted`);
    assert.equal(new Set(members).size, members.length, `${tag} has unique members`);
    for (const member of members) assert.match(member, /^minecraft:/);
  }
  assert.deepEqual([...requireMembers("minecraft:coals")], [
    "minecraft:charcoal",
    "minecraft:coal",
  ]);
  assert.deepEqual([...requireMembers("minecraft:egg")], [
    "minecraft:blue_egg",
    "minecraft:brown_egg",
    "minecraft:egg",
  ]);
  assert.deepEqual([...requireMembers("minecraft:stone_crafting_materials")], [
    "minecraft:blackstone",
    "minecraft:cobbled_deepslate",
    "minecraft:cobblestone",
  ]);
  assert.ok(requireMembers("minecraft:logs").includes("minecraft:cherry_log"));
  assert.ok(requireMembers("minecraft:logs").includes("minecraft:pale_oak_log"));
  assert.equal(getCraftingTagMembers("minecraft:not_a_tag"), undefined);
});

function requireMembers(tag: string): readonly string[] {
  const members = getCraftingTagMembers(tag);
  assert.ok(members !== undefined);
  return members;
}

test("shaped matching is anchored, trims short rows, keeps explicit holes and mirrors horizontally", () => {
  const torch = emptyGrid();
  torch[4] = "minecraft:coal";
  torch[7] = "minecraft:stick";
  const coalTorch = matchCraftingRecipe(torch);
  assert.ok(coalTorch);
  assert.equal(coalTorch.recipeId, "minecraft:torch");
  assert.equal(coalTorch.id, "minecraft:torch");
  assert.equal(coalTorch.count, 4);

  const torchFromCharcoal = [...torch];
  torchFromCharcoal[4] = "minecraft:charcoal";
  assert.equal(matchCraftingRecipe(torchFromCharcoal)?.id, "minecraft:torch");

  // Raw pattern ["#", "##", "###"] extends short rows to width 3.
  const stairs = emptyGrid();
  for (const index of [0, 3, 4, 6, 7, 8]) stairs[index] = "minecraft:oak_planks";
  const stairsResult = matchCraftingRecipe(stairs);
  assert.equal(stairsResult?.recipeId, "minecraft:oak_stairs");
  assert.equal(stairsResult?.id, "minecraft:oak_stairs");
  assert.equal(stairsResult?.count, 4);

  const chest = emptyGrid();
  for (const index of [0, 1, 2, 3, 5, 6, 7, 8]) chest[index] = "minecraft:oak_planks";
  const chestResult = matchCraftingRecipe(chest);
  assert.ok(chestResult);
  assert.equal(chestResult.recipeId, "minecraft:Chest_recipeId");
  assert.equal(chestResult.id, "minecraft:chest");
  assert.equal(chestResult.count, 1);

  const fullBlock = [...chest];
  fullBlock[4] = "minecraft:oak_planks";
  assert.notEqual(matchCraftingRecipe(fullBlock)?.id, "minecraft:chest");

  const hoe = requireShaped("minecraft:wooden_hoe");
  const direct = matchCraftingRecipe(gridFromShaped(hoe, 0, 0, false));
  assert.equal(direct?.recipeId, "minecraft:wooden_hoe");
  assert.equal(direct?.id, "minecraft:wooden_hoe");
  // Same pattern mirrored and moved into columns 2-3 of the crafting grid.
  const mirroredShifted = matchCraftingRecipe(gridFromShaped(hoe, 0, 1, true));
  assert.equal(mirroredShifted?.recipeId, "minecraft:wooden_hoe");
  assert.equal(mirroredShifted?.id, "minecraft:wooden_hoe");
});

test("shapeless counts expand into distinct slots and ignore slot order", () => {
  const beetrootSoup = requireShapeless("minecraft:beetroot_soup");
  assert.equal(beetrootSoup.ingredients.length, 7);
  const soupGrid = gridFromShapeless(beetrootSoup, true);
  const soup = matchCraftingRecipe(soupGrid);
  assert.equal(soup?.recipeId, "minecraft:beetroot_soup");
  assert.equal(soup?.id, "minecraft:beetroot_soup");
  assert.equal(soup?.count, 1);
  const shortSoup = [...soupGrid];
  const beetrootIndex = shortSoup.findIndex((cell) => cell === "minecraft:beetroot");
  assert.ok(beetrootIndex >= 0);
  shortSoup[beetrootIndex] = undefined;
  shortSoup[8] = "minecraft:stick";
  assert.notEqual(matchCraftingRecipe(shortSoup)?.id, "minecraft:beetroot_soup");

  const netherite = requireShapeless("minecraft:netherite_ingot");
  assert.equal(netherite.ingredients.length, 8);
  assert.equal(
    netherite.ingredients.filter((i) => "item" in i && i.item === "minecraft:netherite_scrap").length,
    4,
  );
  const netheriteResult = matchCraftingRecipe(gridFromShapeless(netherite, true));
  assert.equal(netheriteResult?.recipeId, "minecraft:netherite_ingot");
  assert.equal(netheriteResult?.id, "minecraft:netherite_ingot");
  assert.equal(netheriteResult?.count, 1);
});

test("priority, shaped-over-shapeless and identifier tie-breaks follow Bedrock order", () => {
  const single: CraftingIngredient = { item: "minecraft:iron_ingot" };
  const shaped = (id: string, priority: number, output: string): CraftingShapedRecipe => ({
    id,
    kind: "shaped",
    priority,
    width: 1,
    height: 1,
    pattern: [single],
    result: { id: output, count: 1 },
  });
  const shapeless = (
    id: string,
    priority: number,
    output: string,
  ): CraftingShapelessRecipe => ({
    id,
    kind: "shapeless",
    priority,
    ingredients: [single],
    result: { id: output, count: 1 },
  });
  const cell = emptyGrid();
  cell[4] = "minecraft:iron_ingot";
  const tied = createCraftingIndex([
    shapeless("minecraft:a_shapeless", 0, "minecraft:out_shapeless"),
    shaped("minecraft:z_shaped", 0, "minecraft:out_z"),
    shaped("minecraft:a_shaped", 0, "minecraft:out_lex"),
  ]);
  assert.deepEqual(
    tied.matchAll(cell).map((result) => result.recipeId),
    ["minecraft:a_shaped", "minecraft:z_shaped", "minecraft:a_shapeless"],
  );
  assert.equal(tied.match(cell)?.recipeId, "minecraft:a_shaped");
  assert.equal(tied.match(cell)?.id, "minecraft:out_lex");

  const withPriority = createCraftingIndex([
    shaped("minecraft:a_low", 0, "minecraft:out_low"),
    shapeless("minecraft:z_high", -1, "minecraft:out_high"),
    shaped("minecraft:m_medium", 2, "minecraft:out_medium"),
  ]);
  assert.deepEqual(
    withPriority.matchAll(cell).map((result) => result.recipeId),
    ["minecraft:z_high", "minecraft:a_low", "minecraft:m_medium"],
  );
  assert.equal(withPriority.match(cell)?.id, "minecraft:out_high");
});

test("real conflicting recipes return the lower numeric priority first", () => {
  const fireRecipes = getCraftingRecipesById("minecraft:FireCharge_coal_sulphur_recipeId");
  assert.equal(fireRecipes.length, 2);
  assert.deepEqual(fireRecipes.map((recipe) => recipe.priority), [-1, 0]);
  assert.ok(
    fireRecipes[0]?.kind === "shapeless" &&
      fireRecipes[0].ingredients.some((i) => "tag" in i && i.tag === "minecraft:coals"),
  );
  const coalFireGrid = emptyGrid();
  coalFireGrid[0] = "minecraft:gunpowder";
  coalFireGrid[4] = "minecraft:blaze_powder";
  coalFireGrid[8] = "minecraft:coal";
  const fire = matchCraftingRecipe(coalFireGrid);
  assert.equal(fire?.recipeId, "minecraft:FireCharge_coal_sulphur_recipeId");
  assert.equal(fire?.id, "minecraft:fire_charge");
  assert.equal(fire?.count, 3);
  const allCoalFire = matchAllCraftingRecipes(coalFireGrid);
  assert.equal(allCoalFire.length, 2);
  assert.deepEqual(
    allCoalFire.map((result) => result.recipeId),
    [
      "minecraft:FireCharge_coal_sulphur_recipeId",
      "minecraft:FireCharge_coal_sulphur_recipeId",
    ],
  );
  assert.deepEqual(allCoalFire[0], fire);

  // Charcoal satisfies the coals tag at priority -1 and also the separate
  // explicit-charcoal recipe at priority 0. The tagged recipe must still win.
  const charcoalFireGrid = [...coalFireGrid];
  charcoalFireGrid[8] = "minecraft:charcoal";
  const charcoalFire = matchAllCraftingRecipes(charcoalFireGrid);
  assert.equal(charcoalFire.length, 2);
  assert.deepEqual(
    charcoalFire.map((result) => result.recipeId),
    [
      "minecraft:FireCharge_coal_sulphur_recipeId",
      "minecraft:FireCharge_blaze_powder_coal_sulphur_recipeId",
    ],
  );
  assert.equal(charcoalFire[0]?.id, "minecraft:fire_charge");
  assert.deepEqual(matchCraftingRecipe(charcoalFireGrid), charcoalFire[0]);

  const furnaceGrid = gridFromShaped(requireShaped("minecraft:furnace_from_blackstone"));
  const allFurnaceMatches = matchAllCraftingRecipes(furnaceGrid);
  assert.ok(allFurnaceMatches.length >= 2);
  assert.equal(allFurnaceMatches[0]?.recipeId, "minecraft:furnace");
  assert.ok(allFurnaceMatches.some((result) => result.recipeId === "minecraft:furnace_from_blackstone"));
  assert.ok(
    (getCraftingRecipe("minecraft:furnace")?.priority ?? 0) <
      (getCraftingRecipe("minecraft:furnace_from_blackstone")?.priority ?? 0),
  );
});

test("container outputs keep remainders aligned to the consumed input slots", () => {
  assert.deepEqual(
    officialRecipes.filter((recipe) => recipe.remainders !== undefined)
      .map((recipe) => recipe.id)
      .sort(),
    ["minecraft:cake", "minecraft:honey_block", "minecraft:honey_bottle_to_sugar"],
  );
  const cakeRecipe = requireShaped("minecraft:cake");
  assert.deepEqual(cakeRecipe.remainders, { "minecraft:milk_bucket": "minecraft:bucket" });
  const cakeGrid = gridFromShaped(cakeRecipe);
  const cake = matchCraftingRecipe(cakeGrid);
  assert.equal(cake?.recipeId, "minecraft:cake");
  assert.equal(cake?.id, "minecraft:cake");
  assert.equal(cake?.count, 1);
  assert.equal(cake?.remainders.length, 9);
  for (let index = 0; index < 9; index += 1) {
    const cell = cakeGrid[index];
    const item = typeof cell === "object" && cell !== null ? cell.item : cell;
    assert.equal(
      cake?.remainders[index],
      item === "minecraft:milk_bucket" ? "minecraft:bucket" : undefined,
      `slot ${index}`,
    );
  }
  assert.equal(cake?.remainders.filter((item) => item === "minecraft:bucket").length, 3);

  const brokenCake = [...cakeGrid];
  brokenCake[0] = "minecraft:water_bucket";
  assert.notEqual(matchCraftingRecipe(brokenCake)?.id, "minecraft:cake");

  const honeyRecipe = requireShaped("minecraft:honey_block");
  assert.deepEqual(honeyRecipe.remainders, { "minecraft:honey_bottle": "minecraft:glass_bottle" });
  // The 2x2 pattern is anchored in another corner to exercise placement offsets.
  const honeyGrid = gridFromShaped(honeyRecipe, 1, 1);
  const honey = matchCraftingRecipe(honeyGrid);
  assert.equal(honey?.id, "minecraft:honey_block");
  assert.equal(honey?.remainders.filter((item) => item === "minecraft:glass_bottle").length, 4);
  for (const index of [4, 5, 7, 8]) assert.equal(honey?.remainders[index], "minecraft:glass_bottle");

  const sugarRecipe = requireShaped("minecraft:honey_bottle_to_sugar");
  const sugarGrid = gridFromShaped(sugarRecipe, 2, 0);
  assert.equal(sugarGrid[6], "minecraft:honey_bottle");
  const sugar = matchCraftingRecipe(sugarGrid);
  assert.equal(sugar?.id, "minecraft:sugar");
  assert.equal(sugar?.count, 3);
  assert.equal(sugar?.remainders[6], "minecraft:glass_bottle");
  assert.equal(sugar?.remainders.filter((item) => item !== undefined).length, 1);
});

test("semantic data variants on banners and suspicious stew are retained", () => {
  const withData = officialRecipes.filter((recipe) => recipe.result.data !== undefined);
  assert.equal(withData.length, 37);
  const counts = new Map<string, number>();
  for (const recipe of withData) counts.set(recipe.result.id, (counts.get(recipe.result.id) ?? 0) + 1);
  assert.deepEqual(Object.fromEntries(counts), {
    "minecraft:suspicious_stew": 17,
    "minecraft:banner": 16,
    "minecraft:empty_map": 4,
  });

  const blackBanner = matchCraftingRecipe(gridFromShaped(requireShaped("minecraft:black_banner")));
  assert.equal(blackBanner?.id, "minecraft:banner");
  assert.equal(blackBanner?.data, 0);
  assert.equal(Object.hasOwn(blackBanner ?? {}, "data"), true);
  const redBanner = matchCraftingRecipe(gridFromShaped(requireShaped("minecraft:red_banner")));
  assert.equal(redBanner?.id, "minecraft:banner");
  assert.equal(redBanner?.data, 1);
  const whiteBanner = matchCraftingRecipe(gridFromShaped(requireShaped("minecraft:white_banner")));
  assert.equal(whiteBanner?.id, "minecraft:banner");
  assert.equal(whiteBanner?.data, 15);
  assert.equal(getCraftingRecipesByOutput("minecraft:banner").length, 16);
  assert.deepEqual(
    getCraftingRecipesByOutput("minecraft:banner", 0).map((recipe) => recipe.id),
    ["minecraft:black_banner"],
  );

  const mushrooms = requireMembers("minecraft:mushrooms_for_stew");
  assert.ok(mushrooms.length >= 2);
  const stewGrid = emptyGrid();
  stewGrid[0] = "minecraft:allium";
  stewGrid[2] = "minecraft:bowl";
  stewGrid[6] = mushrooms[0] ?? undefined;
  stewGrid[8] = mushrooms[1] ?? undefined;
  const stew = matchCraftingRecipe(stewGrid);
  assert.equal(stew?.recipeId, "minecraft:suspicious_stew_from_allium");
  assert.equal(stew?.id, "minecraft:suspicious_stew");
  assert.equal(stew?.data, 7);
  assert.equal(stew?.count, 1);

  const poppyGrid = [...stewGrid];
  poppyGrid[0] = "minecraft:poppy";
  const poppy = matchCraftingRecipe(poppyGrid);
  assert.equal(poppy?.recipeId, "minecraft:suspicious_stew_from_poppy");
  assert.equal(poppy?.data, 0);
  assert.equal(Object.hasOwn(poppy ?? {}, "data"), true);
  assert.equal(getCraftingRecipesByOutput("minecraft:suspicious_stew").length, 17);
  assert.equal(getCraftingRecipesByOutput("minecraft:suspicious_stew", 2).length, 4);

  // Aux data is dropped for block-state leftovers and flattened-only metadata.
  for (const id of ["minecraft:dispenser", "minecraft:dropper", "minecraft:sticky_piston", "minecraft:piston"]) {
    const recipe = requireRecipe(id);
    assert.equal(Object.hasOwn(recipe.result, "data"), false, id);
  }
  const raft = requireShaped("minecraft:bamboo_raft");
  for (const ingredient of raft.pattern) {
    if (ingredient !== null) {
      assert.deepEqual(ingredient, { item: "minecraft:bamboo_planks" });
    }
  }
  assert.equal(matchCraftingRecipe(gridFromShaped(raft))?.id, "minecraft:bamboo_raft");
});

test("empty map aux data constrains inputs and is carried on the winning result", () => {
  const plainMapGrid: CraftingGridCell[] = new Array<CraftingGridCell>(9).fill("minecraft:paper");
  const plainMap = matchCraftingRecipe(plainMapGrid);
  assert.equal(plainMap?.recipeId, "minecraft:map");
  assert.equal(plainMap?.id, "minecraft:empty_map");
  assert.equal(plainMap?.data, 0);

  const locatorGrid = gridFromShaped(requireShaped("minecraft:locator_map"));
  const locator = matchCraftingRecipe(locatorGrid);
  assert.equal(locator?.recipeId, "minecraft:locator_map");
  assert.equal(locator?.id, "minecraft:empty_map");
  assert.equal(locator?.data, 2);

  const basicGrid = emptyGrid();
  basicGrid[0] = "minecraft:compass";
  basicGrid[8] = { item: "minecraft:empty_map", data: 1 };
  const basic = matchCraftingRecipe(basicGrid);
  assert.equal(basic?.recipeId, "minecraft:basic_map_to_enhanced");
  assert.equal(basic?.id, "minecraft:empty_map");
  assert.equal(basic?.data, 2);

  const enhancedGrid = emptyGrid();
  enhancedGrid[0] = { item: "minecraft:empty_map", data: 0 };
  enhancedGrid[8] = "minecraft:compass";
  const enhanced = matchCraftingRecipe(enhancedGrid);
  assert.equal(enhanced?.recipeId, "minecraft:empty_map_to_enhanced");
  assert.equal(enhanced?.id, "minecraft:empty_map");
  assert.equal(enhanced?.data, 2);

  // Data-bearing ingredients require an explicit data value in the grid.
  const bareMapGrid = emptyGrid();
  bareMapGrid[0] = "minecraft:empty_map";
  bareMapGrid[8] = "minecraft:compass";
  assert.equal(matchCraftingRecipe(bareMapGrid), undefined);
  const wrongMapDataGrid = [...enhancedGrid];
  wrongMapDataGrid[0] = { item: "minecraft:empty_map", data: 9 };
  assert.equal(matchCraftingRecipe(wrongMapDataGrid), undefined);
  // Input objects are not mutated by matching.
  const input = { item: "minecraft:empty_map", data: 0 };
  const cells = emptyGrid();
  cells[0] = input;
  cells[8] = "minecraft:compass";
  assert.equal(matchCraftingRecipe(cells)?.recipeId, "minecraft:empty_map_to_enhanced");
  assert.deepEqual(input, { item: "minecraft:empty_map", data: 0 });
  assert.deepEqual(cells, enhancedGrid);

  assert.equal(getCraftingRecipesByOutput("minecraft:empty_map").length, 4);
  assert.equal(getCraftingRecipesByOutput("minecraft:empty_map", 2).length, 3);
  assert.deepEqual(
    getCraftingRecipesByOutput("minecraft:empty_map", 0).map((recipe) => recipe.id),
    ["minecraft:map"],
  );
});

test("candidate buckets reproduce every official match across placements and mirroring", () => {
  let gridsChecked = 0;
  for (const recipe of officialRecipes) {
    const grids: CraftingGridCell[][] = [];
    if (recipe.kind === "shaped") {
      grids.push(gridFromShaped(recipe, 0, 0, false));
      grids.push(gridFromShaped(recipe, 3 - recipe.height, 3 - recipe.width, true));
    } else {
      grids.push(gridFromShapeless(recipe, false), gridFromShapeless(recipe, true));
    }
    for (const [variant, grid] of grids.entries()) {
      const context = `${recipe.id} variant ${variant}`;
      const all = matchAllCraftingRecipes(grid);
      const winner = matchCraftingRecipe(grid);
      assert.ok(all.length > 0, `${context} produced no match`);
      assert.ok(
        all.some((result) => result.recipeId === recipe.id),
        `${context} was not returned by its own grid`,
      );
      assert.deepEqual(winner, all[0], `${context} winner differs from matchAll[0]`);
      gridsChecked += 1;
    }
  }
  assert.ok(gridsChecked >= officialRecipes.length * 2);
});

test("match returns after the first hit while matchAll still evaluates tied candidates", () => {
  const ingredient: CraftingIngredient = { item: "minecraft:iron_ingot" };
  const early: CraftingShapedRecipe = {
    id: "minecraft:a_early",
    kind: "shaped",
    priority: 0,
    width: 1,
    height: 1,
    pattern: [ingredient],
    result: { id: "minecraft:early_output", count: 1 },
  };
  const latePattern: readonly (CraftingIngredient | null)[] = [ingredient];
  let latePatternReads = 0;
  const late: CraftingShapedRecipe = {
    id: "minecraft:z_late",
    kind: "shaped",
    priority: 0,
    width: 1,
    height: 1,
    get pattern(): readonly (CraftingIngredient | null)[] {
      latePatternReads += 1;
      return latePattern;
    },
    result: { id: "minecraft:late_output", count: 1 },
  };
  const index = createCraftingIndex([late, early]);
  const grid = emptyGrid();
  grid[4] = "minecraft:iron_ingot";
  latePatternReads = 0;

  const winner = index.match(grid);
  assert.equal(winner?.recipeId, "minecraft:a_early");
  assert.equal(
    latePatternReads,
    0,
    "match must not evaluate candidates after the first hit",
  );

  const all = index.matchAll(grid);
  assert.deepEqual(
    all.map((result) => result.recipeId),
    ["minecraft:a_early", "minecraft:z_late"],
  );
  assert.ok(latePatternReads > 0, "matchAll must evaluate the second tied candidate");
  assert.deepEqual(winner, all[0]);
});

test("database query helpers expose recipes, outputs and tags without matching", () => {
  const stairs = getCraftingRecipe("minecraft:oak_stairs");
  assert.equal(stairs?.kind, "shaped");
  assert.deepEqual(getCraftingRecipesById("minecraft:oak_planks").map((r) => r.kind), ["shaped"]);
  assert.deepEqual(
    getCraftingRecipesById("minecraft:FireCharge_coal_sulphur_recipeId").map((r) => r.priority),
    [-1, 0],
  );
  assert.equal(getCraftingRecipe("minecraft:no_such_recipe"), undefined);
  assert.deepEqual(getCraftingRecipesById("minecraft:no_such_recipe"), []);
  assert.deepEqual(getCraftingRecipesByOutput("minecraft:no_such_item"), []);
  assert.deepEqual(getCraftingRecipesByOutput("minecraft:empty_map", 1), []);
  const furnaceMakers = getCraftingRecipesByOutput("minecraft:furnace");
  assert.ok(furnaceMakers.some((recipe) => recipe.id === "minecraft:furnace"));
  assert.ok(furnaceMakers.some((recipe) => recipe.id === "minecraft:furnace_from_blackstone"));
  assert.equal(getCraftingTagMembers("minecraft:planks")?.includes("minecraft:poplar_planks"), true);
  assert.equal(getCraftingTagMembers("minecraft:planks")?.includes("minecraft:crimson_planks"), true);
  assert.equal(getCraftingTagMembers("minecraft:planks")?.includes("minecraft:oak_planks"), true);
});

test("invalid grid input is rejected safely and never matches", () => {
  const invalid: unknown[] = [
    [],
    new Array<CraftingGridCell>(8).fill(undefined),
    new Array<CraftingGridCell>(10).fill(undefined),
    new Array<CraftingGridCell>(9).fill(undefined),
  ];
  const malformedCells: unknown[] = [
    null,
    1,
    "",
    [],
    {},
    { item: "" },
    { item: 42 },
    { item: "minecraft:oak_planks", data: -1 },
    { item: "minecraft:oak_planks", data: 1.5 },
    { item: "minecraft:oak_planks", data: "0" },
    { item: "minecraft:oak_planks", data: null },
  ];
  for (const badCell of malformedCells) {
    const grid = new Array<unknown>(9).fill(undefined);
    grid[4] = badCell;
    invalid.push(grid);
  }
  for (const grid of invalid) {
    assert.equal(
      craftingIndex.match(grid as CraftingGridCell[]),
      undefined,
      JSON.stringify(grid),
    );
    assert.deepEqual(craftingIndex.matchAll(grid as CraftingGridCell[]), []);
  }
  assert.equal(matchCraftingRecipe(emptyGrid()), undefined);
  assert.deepEqual(matchAllCraftingRecipes(emptyGrid()), []);
});
