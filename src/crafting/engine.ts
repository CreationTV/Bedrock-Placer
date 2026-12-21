/**
 * Pure, offline matching engine for Bedrock crafting-table recipes.
 *
 * The engine has no @minecraft/server dependency. Callers pass the nine cells
 * of a crafting grid and can query the normalized recipe database directly.
 * The generated data.ts feeds the default index in index.ts; tests and tools
 * may also call createCraftingIndex with a small custom recipe set.
 */

/** One concrete canonical item ID, optionally constrained to an aux value. */
export interface CraftingItemIngredient {
  readonly item: string;
  /**
   * Required Bedrock aux value. Absent means any aux value, as in the official
   * recipe format. Only variant-bearing items (maps, banners, suspicious stew)
   * carry this field in the generated database.
   */
  readonly data?: number;
}

/** Any member of a generated vanilla item tag. */
export interface CraftingTagIngredient {
  readonly tag: string;
}

/** Any one of a fixed set of canonical item IDs (used for legacy log variants). */
export interface CraftingAnyOfIngredient {
  readonly anyOf: readonly string[];
}

export type CraftingIngredient =
  | CraftingItemIngredient
  | CraftingTagIngredient
  | CraftingAnyOfIngredient;

/** A result or byproduct, including meaningful aux data when present. */
export interface CraftingResultStack {
  readonly id: string;
  readonly count: number;
  /** Bedrock data value for items that use aux variants (for example banner color). */
  readonly data?: number;
}

interface CraftingRecipeBase {
  readonly id: string;
  readonly priority: number;
  readonly result: CraftingResultStack;
  /**
   * Maps a consumed input item ID to the container returned in that same slot
   * (for example "minecraft:milk_bucket" -> "minecraft:bucket").
   */
  readonly remainders?: Readonly<Record<string, string>>;
}

export interface CraftingShapedRecipe extends CraftingRecipeBase {
  readonly kind: "shaped";
  /** Width and height of the trimmed effective pattern, from 1 through 3. */
  readonly width: number;
  readonly height: number;
  /** Row-major cells; null requires an empty slot inside the bounding box. */
  readonly pattern: readonly (CraftingIngredient | null)[];
}

export interface CraftingShapelessRecipe extends CraftingRecipeBase {
  readonly kind: "shapeless";
  /**
   * One entry per required occupied slot. An official ingredient with count N
   * has already been expanded to N entries by the offline generator.
   */
  readonly ingredients: readonly CraftingIngredient[];
}

export type CraftingRecipe = CraftingShapedRecipe | CraftingShapelessRecipe;

/** An item plus optional aux value, for cells whose data value matters. */
export interface CraftingGridItem {
  readonly item: string;
  readonly data?: number;
}

/**
 * One cell in a nine-slot grid. A bare string is an item ID with unspecified
 * aux data; use an object with `data` for variant-bearing inputs such as an
 * empty map with data 0 or 1.
 */
export type CraftingGridCell = string | CraftingGridItem | undefined;

/** A winning match for a nine-slot grid, indexed row-major from top-left. */
export interface CraftingResult {
  /** Identifier of the recipe that won this match. */
  readonly recipeId: string;
  readonly id: string;
  readonly count: number;
  /** Output aux value, present only when the matched recipe specifies one. */
  readonly data?: number;
  /**
   * Always length 9. Each occupied slot that returns a container contains its
   * canonical item ID; every other slot is undefined.
   */
  readonly remainders: readonly (string | undefined)[];
}

export interface CraftingIndex {
  readonly recipeCount: number;
  readonly shapedCount: number;
  readonly shapelessCount: number;
  readonly uniqueRecipeIdCount: number;
  readonly tagCount: number;
  /** All recipes in the index's deterministic recipe order. */
  readonly recipes: readonly CraftingRecipe[];
  /** Returns the first (highest-priority) matching recipe, if any. */
  match(grid: readonly CraftingGridCell[]): CraftingResult | undefined;
  /** Returns every matching recipe in priority order. */
  matchAll(grid: readonly CraftingGridCell[]): readonly CraftingResult[];
  /** Returns the first recipe with this identifier (duplicates exist upstream). */
  getRecipe(id: string): CraftingRecipe | undefined;
  /** Returns every recipe with this identifier, preserving priority order. */
  getRecipesById(id: string): readonly CraftingRecipe[];
  /** Returns recipes producing an item; optional data filters an aux variant. */
  getRecipesByOutput(item: string, data?: number): readonly CraftingRecipe[];
  /** Returns sorted tag members, or undefined for an unknown tag. */
  getTagMembers(tag: string): readonly string[] | undefined;
}

interface NormalizedCell {
  readonly item: string;
  readonly data?: number;
}

interface NormalizedGrid {
  readonly cells: readonly (NormalizedCell | undefined)[];
  readonly occupied: readonly NormalizedCell[];
  readonly occupiedCount: number;
  /** Item in the first occupied row-major cell, or undefined for an empty grid. */
  readonly firstItem: string | undefined;
  readonly minRow: number;
  readonly maxRow: number;
  readonly minCol: number;
  readonly maxCol: number;
}

type TagLookup = ReadonlyMap<string, ReadonlySet<string>>;
type TagValueLookup = ReadonlyMap<string, readonly string[]>;

const GRID_SIZE = 9;
const GRID_WIDTH = 3;

function compareRecipes(a: CraftingRecipe, b: CraftingRecipe): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.kind !== b.kind) return a.kind === "shaped" ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function buildTagLookup(tags: Readonly<Record<string, readonly string[]>>): {
  readonly lookup: TagLookup;
  readonly values: TagValueLookup;
} {
  const lookup = new Map<string, ReadonlySet<string>>();
  const values = new Map<string, readonly string[]>();
  for (const [tag, members] of Object.entries(tags)) {
    const normalized = [...new Set(members)].sort();
    lookup.set(tag, new Set(normalized));
    values.set(tag, Object.freeze(normalized));
  }
  return { lookup, values };
}

function matchesIngredient(
  ingredient: CraftingIngredient,
  cell: NormalizedCell,
  tags: TagLookup,
): boolean {
  if ("item" in ingredient) {
    if (ingredient.item !== cell.item) return false;
    return ingredient.data === undefined || ingredient.data === cell.data;
  }
  if ("tag" in ingredient) return tags.get(ingredient.tag)?.has(cell.item) ?? false;
  return ingredient.anyOf.includes(cell.item);
}

/**
 * Runtime guard for untrusted callers. The typed API takes a nine-element
 * array; at runtime the array must contain only non-empty item IDs/objects and
 * undefined holes. Invalid cells or an invalid grid simply never match.
 */
function normalizeGrid(
  grid: unknown,
): NormalizedGrid | undefined {
  if (!Array.isArray(grid) || grid.length !== GRID_SIZE) return undefined;
  const cells: (NormalizedCell | undefined)[] = new Array<NormalizedCell | undefined>(
    GRID_SIZE,
  ).fill(undefined);
  const occupied: NormalizedCell[] = [];
  let firstItem: string | undefined;
  let minRow = GRID_WIDTH;
  let maxRow = -1;
  let minCol = GRID_WIDTH;
  let maxCol = -1;
  for (let index = 0; index < GRID_SIZE; index += 1) {
    const raw: unknown = grid[index];
    if (raw === undefined) continue;
    let cell: NormalizedCell;
    if (typeof raw === "string") {
      if (raw.length === 0) return undefined;
      cell = { item: raw };
    } else {
      if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
      const item = (raw as { item?: unknown }).item;
      const data = (raw as { data?: unknown }).data;
      if (typeof item !== "string" || item.length === 0) return undefined;
      if (
        data !== undefined &&
        (typeof data !== "number" || !Number.isInteger(data) || data < 0)
      ) {
        return undefined;
      }
      cell = data === undefined ? { item } : { item, data };
    }
    cells[index] = cell;
    occupied.push(cell);
    if (firstItem === undefined) firstItem = cell.item;
    const row = Math.floor(index / GRID_WIDTH);
    const col = index % GRID_WIDTH;
    if (row < minRow) minRow = row;
    if (row > maxRow) maxRow = row;
    if (col < minCol) minCol = col;
    if (col > maxCol) maxCol = col;
  }
  return {
    cells,
    occupied,
    occupiedCount: occupied.length,
    firstItem,
    minRow,
    maxRow,
    minCol,
    maxCol,
  };
}

function matchShaped(
  recipe: CraftingShapedRecipe,
  grid: NormalizedGrid,
  tags: TagLookup,
): boolean {
  if (
    !Number.isInteger(recipe.width) ||
    !Number.isInteger(recipe.height) ||
    recipe.width < 1 ||
    recipe.height < 1 ||
    recipe.width > GRID_WIDTH ||
    recipe.height > GRID_WIDTH ||
    recipe.pattern.length !== recipe.width * recipe.height
  ) {
    return false;
  }

  if (grid.occupiedCount === 0 || grid.maxRow < 0) return false;
  if (grid.maxRow - grid.minRow + 1 !== recipe.height) return false;
  if (grid.maxCol - grid.minCol + 1 !== recipe.width) return false;

  const width = recipe.width;
  const height = recipe.height;
  const { cells, minRow, minCol } = grid;
  let direct = true;
  let mirrored = true;

  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const cell = cells[(minRow + row) * GRID_WIDTH + (minCol + col)];
      const expected = recipe.pattern[row * width + col] ?? null;
      if (expected === null) {
        if (cell !== undefined) direct = false;
      } else if (cell === undefined || !matchesIngredient(expected, cell, tags)) {
        direct = false;
      }

      // Vanilla shaped recipes are horizontally symmetric. Passing
      // assume_symmetry: false is not present in the official snapshot.
      const mirrorExpected = recipe.pattern[row * width + (width - 1 - col)] ?? null;
      if (mirrorExpected === null) {
        if (cell !== undefined) mirrored = false;
      } else if (cell === undefined || !matchesIngredient(mirrorExpected, cell, tags)) {
        mirrored = false;
      }
    }
    if (!direct && !mirrored) return false;
  }
  return direct || mirrored;
}

function matchShapeless(
  recipe: CraftingShapelessRecipe,
  grid: NormalizedGrid,
  tags: TagLookup,
): boolean {
  const { occupied } = grid;
  const ingredients = recipe.ingredients;
  if (grid.occupiedCount !== ingredients.length) return false;

  // Maximum bipartite matching: each ingredient requirement must be assigned
  // to a distinct occupied slot that satisfies it. This handles duplicate
  // requirements and overlapping tags without assuming ingredient order.
  const requirementForSlot: number[] = new Array<number>(occupied.length).fill(-1);
  const augment = (requirementIndex: number, seen: boolean[]): boolean => {
    const requirement = ingredients[requirementIndex];
    if (requirement === undefined) return false;
    for (let slot = 0; slot < occupied.length; slot += 1) {
      if (seen[slot]) continue;
      const cell = occupied[slot];
      if (cell === undefined || !matchesIngredient(requirement, cell, tags)) continue;
      seen[slot] = true;
      const previous = requirementForSlot[slot] ?? -1;
      if (previous === -1 || augment(previous, seen)) {
        requirementForSlot[slot] = requirementIndex;
        return true;
      }
    }
    return false;
  };

  for (let requirementIndex = 0; requirementIndex < ingredients.length; requirementIndex += 1) {
    const seen: boolean[] = new Array<boolean>(occupied.length).fill(false);
    if (!augment(requirementIndex, seen)) return false;
  }
  return true;
}

/**
 * Adds every concrete item ID that can satisfy an ingredient. A candidate
 * bucket never needs to retain the tag or anyOf object itself.
 */
function addIngredientItems(
  ingredient: CraftingIngredient,
  items: Set<string>,
  tags: TagLookup,
): boolean {
  if ("item" in ingredient) {
    items.add(ingredient.item);
    return true;
  }
  if ("tag" in ingredient) {
    const members = tags.get(ingredient.tag);
    if (members === undefined || members.size === 0) return false;
    for (const member of members) items.add(member);
    return true;
  }
  if (ingredient.anyOf.length === 0) return false;
  for (const item of ingredient.anyOf) items.add(item);
  return true;
}

type RecipeCandidates = ReadonlyMap<number, ReadonlyMap<string, readonly CraftingRecipe[]>>;

/**
 * Builds count -> first occupied item -> recipes buckets in the final sorted
 * recipe order. Correctness of the lookup key:
 *
 * - Every matching grid has exactly as many occupied cells as the recipe
 *   requires (shaped pattern non-null cells, or shapeless ingredient entries).
 * - For a shaped match, the first occupied grid cell is either the leftmost or
 *   (after horizontal mirroring) the rightmost required ingredient of the
 *   recipe's topmost occupied pattern row. Both anchors are indexed.
 * - For a shapeless match, the first occupied grid cell must satisfy some
 *   ingredient, so the recipe is indexed under every concrete item that any
 *   ingredient can accept.
 *
 * Buckets are filled by walking the ordered array once and appending each
 * recipe to each anchor item once. A bucket therefore preserves the original
 * priority / kind / identifier ordering without a second sort.
 */
function buildCandidateBuckets(
  ordered: readonly CraftingRecipe[],
  tags: TagLookup,
): RecipeCandidates {
  const buckets = new Map<number, Map<string, CraftingRecipe[]>>();
  const append = (item: string, count: number, recipe: CraftingRecipe): void => {
    let byItem = buckets.get(count);
    if (byItem === undefined) {
      byItem = new Map<string, CraftingRecipe[]>();
      buckets.set(count, byItem);
    }
    let candidates = byItem.get(item);
    if (candidates === undefined) {
      candidates = [];
      byItem.set(item, candidates);
    }
    candidates.push(recipe);
  };

  for (const recipe of ordered) {
    if (recipe.kind === "shaped") {
      const { width, height, pattern } = recipe;
      if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 1 ||
        height < 1 ||
        width > GRID_WIDTH ||
        height > GRID_WIDTH ||
        pattern.length !== width * height
      ) {
        continue;
      }
      let occupied = 0;
      let firstRow = -1;
      for (let index = 0; index < pattern.length; index += 1) {
        if (pattern[index] !== null && pattern[index] !== undefined) {
          occupied += 1;
          if (firstRow < 0) firstRow = Math.floor(index / width);
        }
      }
      if (firstRow < 0 || occupied < 1 || occupied > GRID_SIZE) continue;
      let leftCol = -1;
      let rightCol = -1;
      for (let col = 0; col < width; col += 1) {
        if (pattern[firstRow * width + col] !== null &&
            pattern[firstRow * width + col] !== undefined) {
          if (leftCol < 0) leftCol = col;
          rightCol = col;
        }
      }
      const items = new Set<string>();
      const left = leftCol >= 0 ? pattern[firstRow * width + leftCol] : undefined;
      if (left !== undefined && left !== null) addIngredientItems(left, items, tags);
      const right = rightCol >= 0 ? pattern[firstRow * width + rightCol] : undefined;
      if (right !== undefined && right !== null) addIngredientItems(right, items, tags);
      for (const item of items) append(item, occupied, recipe);
      continue;
    }

    const ingredients = recipe.ingredients;
    if (ingredients.length < 1 || ingredients.length > GRID_SIZE) continue;
    const items = new Set<string>();
    let satisfiable = true;
    for (const ingredient of ingredients) {
      if (!addIngredientItems(ingredient, items, tags)) {
        satisfiable = false;
        break;
      }
    }
    if (!satisfiable) continue;
    for (const item of items) append(item, ingredients.length, recipe);
  }
  return buckets;
}

function buildResult(
  recipe: CraftingRecipe,
  grid: readonly (NormalizedCell | undefined)[],
): CraftingResult {
  const remainders: (string | undefined)[] = new Array<string | undefined>(GRID_SIZE).fill(
    undefined,
  );
  const returned = recipe.remainders;
  if (returned !== undefined) {
    for (let index = 0; index < GRID_SIZE; index += 1) {
      const cell = grid[index];
      if (cell !== undefined && Object.hasOwn(returned, cell.item)) {
        remainders[index] = returned[cell.item];
      }
    }
  }
  return {
    recipeId: recipe.id,
    id: recipe.result.id,
    count: recipe.result.count,
    ...(recipe.result.data !== undefined ? { data: recipe.result.data } : {}),
    remainders,
  };
}

/**
 * Builds a query facade over a normalized recipe array. The default generated
 * data is passed by index.ts; tests may supply a small custom array to verify
 * priority, conflict, shorthand and mirror behavior.
 */
export function createCraftingIndex(
  recipes: readonly CraftingRecipe[],
  tags: Readonly<Record<string, readonly string[]>> = {},
): CraftingIndex {
  const ordered = Object.freeze([...recipes].sort(compareRecipes));
  const { lookup: tagLookup, values: tagValues } = buildTagLookup(tags);
  let shapedCount = 0;
  let shapelessCount = 0;
  const ids = new Set<string>();
  for (const recipe of ordered) {
    if (recipe.kind === "shaped") shapedCount += 1;
    else shapelessCount += 1;
    ids.add(recipe.id);
  }

  const recipesById = new Map<string, CraftingRecipe[]>();
  const recipesByOutput = new Map<string, CraftingRecipe[]>();
  for (const recipe of ordered) {
    const byId = recipesById.get(recipe.id);
    if (byId === undefined) recipesById.set(recipe.id, [recipe]);
    else byId.push(recipe);
    const byOutput = recipesByOutput.get(recipe.result.id);
    if (byOutput === undefined) recipesByOutput.set(recipe.result.id, [recipe]);
    else byOutput.push(recipe);
  }
  const candidatesByCount = buildCandidateBuckets(ordered, tagLookup);

  const candidatesFor = (grid: NormalizedGrid): readonly CraftingRecipe[] => {
    if (grid.firstItem === undefined) return [];
    return candidatesByCount.get(grid.occupiedCount)?.get(grid.firstItem) ?? [];
  };

  const matchesRecipe = (
    recipe: CraftingRecipe,
    grid: NormalizedGrid,
  ): boolean =>
    recipe.kind === "shaped"
      ? matchShaped(recipe, grid, tagLookup)
      : matchShapeless(recipe, grid, tagLookup);

  const matchAll = (grid: readonly CraftingGridCell[]): readonly CraftingResult[] => {
    const cells = normalizeGrid(grid as unknown);
    if (cells === undefined || cells.occupiedCount === 0) return [];
    const results: CraftingResult[] = [];
    for (const recipe of candidatesFor(cells)) {
      if (matchesRecipe(recipe, cells)) results.push(buildResult(recipe, cells.cells));
    }
    return results;
  };

  return {
    recipeCount: ordered.length,
    shapedCount,
    shapelessCount,
    uniqueRecipeIdCount: ids.size,
    tagCount: tagLookup.size,
    recipes: ordered,
    match(grid: readonly CraftingGridCell[]): CraftingResult | undefined {
      const cells = normalizeGrid(grid as unknown);
      if (cells === undefined || cells.occupiedCount === 0) return undefined;
      for (const recipe of candidatesFor(cells)) {
        if (matchesRecipe(recipe, cells)) return buildResult(recipe, cells.cells);
      }
      return undefined;
    },
    matchAll,
    getRecipe(id: string): CraftingRecipe | undefined {
      return recipesById.get(id)?.[0];
    },
    getRecipesById(id: string): readonly CraftingRecipe[] {
      return [...(recipesById.get(id) ?? [])];
    },
    getRecipesByOutput(item: string, data?: number): readonly CraftingRecipe[] {
      const candidates = recipesByOutput.get(item) ?? [];
      if (data === undefined) return [...candidates];
      return candidates.filter((recipe) => recipe.result.data === data);
    },
    getTagMembers(tag: string): readonly string[] | undefined {
      return tagValues.get(tag);
    },
  };
}
