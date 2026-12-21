/**
 * ID-only recipe adapter for the Enhanced Crafter.
 *
 * The generated vanilla index keeps aux data on variant-bearing recipes so
 * offline callers can match maps, banners and suspicious stew precisely. The
 * crafter matcher and recipe book only carry item type IDs, so this adapter
 * exposes a strict subset whose matching and output are fully represented by
 * IDs alone. It also adds the add-on's three machine recipes.
 */

import { CRAFTING_RECIPES, CRAFTING_TAGS } from "./crafting/data.js";
import {
  createCraftingIndex,
  type CraftingIngredient,
  type CraftingRecipe,
  type CraftingShapedRecipe,
} from "./crafting/engine.js";

/**
 * Outputs whose different aux values are distinct products and which therefore
 * cannot be represented by an item ID alone, even if a future snapshot omitted
 * an explicit data field on one recipe.
 */
const ID_ONLY_VARIANT_OUTPUTS: ReadonlySet<string> = new Set([
  "minecraft:banner",
  "minecraft:empty_map",
  "minecraft:suspicious_stew",
]);

function ingredientHasData(ingredient: CraftingIngredient): boolean {
  return "item" in ingredient && ingredient.data !== undefined;
}

function isIdOnlySafe(recipe: CraftingRecipe): boolean {
  if (recipe.result.data !== undefined || ID_ONLY_VARIANT_OUTPUTS.has(recipe.result.id)) {
    return false;
  }
  if (recipe.kind === "shaped") {
    return !recipe.pattern.some(
      (ingredient) => ingredient !== null && ingredientHasData(ingredient),
    );
  }
  return !recipe.ingredients.some(ingredientHasData);
}

const copperIngot = { item: "minecraft:copper_ingot" } as const;
const redstone = { item: "minecraft:redstone" } as const;
const quartz = { item: "minecraft:quartz" } as const;
const ironPickaxe = { item: "minecraft:iron_pickaxe" } as const;
const craftingTable = { item: "minecraft:crafting_table" } as const;
const dropper = { item: "minecraft:dropper" } as const;

/**
 * Keep these in step with packs/Placer_BP/recipes/{placer,destroyer,
 * enhanced_crafter}.json. tests/crafterRecipes.test.ts reads the pack JSON and
 * fails if an identifier, pattern, ingredient or result drifts.
 */
const ADDON_MACHINE_RECIPES: readonly CraftingShapedRecipe[] = [
  {
    id: "mineblyat:placer",
    kind: "shaped",
    priority: 0,
    width: 3,
    height: 3,
    pattern: [
      copperIngot,
      copperIngot,
      copperIngot,
      redstone,
      quartz,
      redstone,
      copperIngot,
      copperIngot,
      copperIngot,
    ],
    result: { id: "mineblyat:placer", count: 1 },
  },
  {
    id: "mineblyat:destroyer",
    kind: "shaped",
    priority: 0,
    width: 3,
    height: 3,
    pattern: [
      copperIngot,
      copperIngot,
      copperIngot,
      redstone,
      ironPickaxe,
      redstone,
      copperIngot,
      copperIngot,
      copperIngot,
    ],
    result: { id: "mineblyat:destroyer", count: 1 },
  },
  {
    id: "mineblyat:enhanced_crafter",
    kind: "shaped",
    priority: 0,
    width: 3,
    height: 3,
    pattern: [
      copperIngot,
      copperIngot,
      copperIngot,
      copperIngot,
      craftingTable,
      copperIngot,
      redstone,
      dropper,
      redstone,
    ],
    result: { id: "mineblyat:enhanced_crafter", count: 1 },
  },
];

const officialRecipes: readonly CraftingRecipe[] = CRAFTING_RECIPES;
const idOnlyOfficialRecipes: readonly CraftingRecipe[] = officialRecipes.filter(isIdOnlySafe);

/** Official crafting-table records that are safe to match and display by item ID. */
export const CRAFTER_ID_ONLY_OFFICIAL_RECIPE_COUNT = idOnlyOfficialRecipes.length;
/** Official safe records plus the three More Functional block machine recipes. */
export const CRAFTER_ID_ONLY_RECIPE_COUNT =
  idOnlyOfficialRecipes.length + ADDON_MACHINE_RECIPES.length;

const crafterRecipes: readonly CraftingRecipe[] = Object.freeze([
  ...idOnlyOfficialRecipes,
  ...ADDON_MACHINE_RECIPES,
]);

/** Private matcher index; it contains only ID-only-safe recipes and add-on machines. */
const crafterIndex = createCraftingIndex(crafterRecipes, CRAFTING_TAGS);

/** One ID-only recipe as consumed by the crafter recipe book UI. */
export interface CrafterRecipeBookEntry {
  readonly id: string;
  readonly ingredients: readonly string[];
  readonly result: {
    readonly id: string;
    readonly count: number;
  };
}

function formatIngredient(ingredient: CraftingIngredient): string {
  if ("item" in ingredient) return ingredient.item;
  if ("tag" in ingredient) return `#${ingredient.tag}`;
  return ingredient.anyOf.join(" | ");
}

function toBookEntry(recipe: CraftingRecipe): CrafterRecipeBookEntry {
  const ingredients =
    recipe.kind === "shaped"
      ? recipe.pattern.flatMap((ingredient) =>
          ingredient === null ? [] : [formatIngredient(ingredient)],
        )
      : recipe.ingredients.map(formatIngredient);
  return Object.freeze({
    id: recipe.id,
    ingredients: Object.freeze(ingredients),
    result: Object.freeze({ id: recipe.result.id, count: recipe.result.count }),
  });
}

/** Read-only ID-only recipe list rendered by the Enhanced Crafter recipe book. */
export const crafterRecipeBook: readonly CrafterRecipeBookEntry[] = Object.freeze(
  crafterRecipes.map(toBookEntry),
);

/** Result returned to the crafter core; `id` is the output item ID, not the recipe ID. */
export interface CrafterRecipeMatch {
  readonly id: string;
  readonly count: number;
  readonly remainders: readonly (string | undefined)[];
}

/**
 * Matches a row-major nine-cell grid against ID-only recipes.
 *
 * Cells are canonical item IDs or undefined for empty slots. Object cells
 * carrying aux data, malformed arrays and invalid cells are rejected so a
 * data-bearing variant recipe can never be matched by ID alone.
 */
export function matchCrafterRecipe(
  grid: readonly (string | undefined)[],
): CrafterRecipeMatch | undefined {
  if (!Array.isArray(grid) || grid.length !== 9) return undefined;
  const cells: (string | undefined)[] = new Array<string | undefined>(9).fill(undefined);
  for (let index = 0; index < grid.length; index += 1) {
    const cell: unknown = grid[index];
    if (cell === undefined) continue;
    if (typeof cell !== "string" || cell.length === 0) return undefined;
    cells[index] = cell;
  }
  const result = crafterIndex.match(cells);
  if (result === undefined) return undefined;
  return {
    id: result.id,
    count: result.count,
    remainders: result.remainders.slice(),
  };
}
