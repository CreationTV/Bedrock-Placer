/**
 * Public offline crafting interface and the default vanilla-data index.
 *
 * Callers can match a nine-cell grid with matchCraftingRecipe (or its alias
 * getCraftingResult), or query the generated database directly through the
 * helpers below. No Minecraft runtime is required.
 */

import {
  CRAFTING_RECIPES,
  CRAFTING_TAGS,
} from "./data.js";
import {
  createCraftingIndex,
  type CraftingGridCell,
  type CraftingIndex,
  type CraftingRecipe,
  type CraftingResult,
} from "./engine.js";

export {
  createCraftingIndex,
  type CraftingAnyOfIngredient,
  type CraftingGridCell,
  type CraftingGridItem,
  type CraftingIndex,
  type CraftingIngredient,
  type CraftingItemIngredient,
  type CraftingRecipe,
  type CraftingResult,
  type CraftingResultStack,
  type CraftingShapedRecipe,
  type CraftingShapelessRecipe,
  type CraftingTagIngredient,
} from "./engine.js";
export {
  CRAFTING_RECIPES,
  CRAFTING_TAGS,
  type CraftingRecipeId,
  type CraftingTagId,
} from "./data.js";

/** Default recipe index built from the generated snapshot. */
export const craftingIndex: CraftingIndex = createCraftingIndex(
  CRAFTING_RECIPES,
  CRAFTING_TAGS,
);

/** Number of official crafting-table records indexed (1,281 for this snapshot). */
export const CRAFTING_RECIPE_COUNT = craftingIndex.recipeCount;
export const CRAFTING_SHAPED_COUNT = craftingIndex.shapedCount;
export const CRAFTING_SHAPELESS_COUNT = craftingIndex.shapelessCount;
export const CRAFTING_UNIQUE_RECIPE_ID_COUNT = craftingIndex.uniqueRecipeIdCount;
export const CRAFTING_TAG_COUNT = craftingIndex.tagCount;

/**
 * Finds the winning vanilla crafting-table recipe for a nine-slot grid.
 *
 * @param grid Row-major array of length 9, read from the top-left slot. Each
 *             element is a canonical namespaced item ID (for example
 *             "minecraft:oak_planks"), an object `{ item, data }` for a variant
 *             whose aux value matters (for example an empty map with data 0),
 *             or undefined for an empty slot. A string leaves data unspecified,
 *             which matches ingredients without a data constraint.
 * @returns `{ recipeId, id, count, data?, remainders }` for the first recipe in
 *          priority order, or undefined when the grid is invalid or unmatched.
 *          `data` is present only when the output specifies an aux value.
 *          `remainders` always has nine entries aligned with the input slots.
 */
export function matchCraftingRecipe(
  grid: readonly CraftingGridCell[],
): CraftingResult | undefined {
  return craftingIndex.match(grid);
}

/** Convenience alias for matchCraftingRecipe. */
export const getCraftingResult = matchCraftingRecipe;

/**
 * Returns every recipe matching the grid in deterministic priority order.
 * Useful for inspecting conflicts; the first entry is what match() returns.
 */
export function matchAllCraftingRecipes(
  grid: readonly CraftingGridCell[],
): readonly CraftingResult[] {
  return craftingIndex.matchAll(grid);
}

/** Returns the first recipe with this identifier (duplicated IDs are preserved). */
export function getCraftingRecipe(id: string): CraftingRecipe | undefined {
  return craftingIndex.getRecipe(id);
}

/** Returns every recipe carrying this identifier, including format duplicates. */
export function getCraftingRecipesById(id: string): readonly CraftingRecipe[] {
  return craftingIndex.getRecipesById(id);
}

/**
 * Returns recipes producing the given canonical item ID in priority order.
 * Pass `data` to restrict results to one aux variant, or omit it for all.
 */
export function getCraftingRecipesByOutput(
  item: string,
  data?: number,
): readonly CraftingRecipe[] {
  return craftingIndex.getRecipesByOutput(item, data);
}

/** Returns sorted members of a vanilla item tag, or undefined when unknown. */
export function getCraftingTagMembers(
  tag: string,
): readonly string[] | undefined {
  return craftingIndex.getTagMembers(tag);
}
