/**
 * Generates src/crafting/data.ts from the official Minecraft Bedrock samples.
 *
 * Usage:
 *   node scripts/generate-crafting.mjs [samples-root] [output-file]
 *
 * Defaults:
 *   samples-root  ../recipe140/source  (relative to the addon directory)
 *   output-file   src/crafting/data.ts (relative to the addon directory)
 *
 * This is a development-time generator. It is not bundled into the addon and
 * never runs inside Minecraft. The emitted source is self-contained: runtime
 * code only reads generated data.ts, never the samples or the network.
 */

import {
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ADDON_ROOT = resolve(SCRIPT_DIR, "..");
const SAMPLES_ROOT = resolve(
  process.argv[2] ?? join(ADDON_ROOT, "..", "recipe140", "source"),
);
const OUTPUT_FILE = resolve(
  process.argv[3] ?? join(ADDON_ROOT, "src", "crafting", "data.ts"),
);
const TAGS_FILE = join(SCRIPT_DIR, "crafting-tags.json");
const SAMPLE_REVISION = "v1.26.50.4";
const NS = "minecraft:";

function fail(message) {
  throw new Error(`[generate-crafting] ${message}`);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function stripNamespace(item) {
  return item.startsWith(NS) ? item.slice(NS.length) : item;
}

function withNamespace(rawItem, context) {
  assert(
    typeof rawItem === "string" && rawItem.length > 0,
    `${context}: item must be a non-empty string, got ${JSON.stringify(rawItem)}`,
  );
  if (!rawItem.includes(":")) return `${NS}${rawItem}`;
  const separator = rawItem.indexOf(":");
  const namespace = rawItem.slice(0, separator);
  const path = rawItem.slice(separator + 1);
  assert(
    namespace === "minecraft" && path.length > 0,
    `${context}: unsupported namespace in ${JSON.stringify(rawItem)}`,
  );
  return rawItem;
}

const DYE_IDS = [
  "ink_sac",
  "red_dye",
  "green_dye",
  "cocoa_beans",
  "lapis_lazuli",
  "purple_dye",
  "cyan_dye",
  "light_gray_dye",
  "gray_dye",
  "pink_dye",
  "lime_dye",
  "yellow_dye",
  "light_blue_dye",
  "magenta_dye",
  "orange_dye",
  "bone_meal",
  "black_dye",
  "brown_dye",
  "blue_dye",
  "white_dye",
];

const CARPET_IDS = [
  "white_carpet",
  "orange_carpet",
  "magenta_carpet",
  "light_blue_carpet",
  "yellow_carpet",
  "lime_carpet",
  "pink_carpet",
  "gray_carpet",
  "light_gray_carpet",
  "cyan_carpet",
  "purple_carpet",
  "blue_carpet",
  "brown_carpet",
  "green_carpet",
  "red_carpet",
  "black_carpet",
];

const BOAT_FAMILIES = [
  "oak",
  "spruce",
  "birch",
  "jungle",
  "acacia",
  "dark_oak",
  "mangrove",
  "bamboo",
];

const SKULL_IDS = [
  "skeleton_skull",
  "wither_skeleton_skull",
  "zombie_head",
  "player_head",
  "creeper_head",
  "dragon_head",
];

const BANNER_PATTERN_IDS = [
  "creeper_banner_pattern",
  "skull_banner_pattern",
  "flower_banner_pattern",
  "mojang_banner_pattern",
  "field_masoned_banner_pattern",
  "bordure_indented_banner_pattern",
];

// These Bedrock items have meaningful aux data values even after flattening.
// Their official recipes spell both inputs and outputs with an explicit `data`
// field. Other non-zero data values in the snapshot are pre-flattening block
// states or stale metadata on flattened IDs and are intentionally dropped.
const VARIANT_DATA_ITEMS = new Set([
  "minecraft:empty_map",
  "minecraft:banner",
  "minecraft:suspicious_stew",
]);

// Legacy pre-flattening names whose modern item ID is a straightforward rename.
// Some old recipes spell the item without the minecraft: namespace.
const LEGACY_RENAMES = {
  appleenchanted: "enchanted_golden_apple",
  carrotonastick: "carrot_on_a_stick",
  chain: "iron_chain",
  chorus_fruit_popped: "popped_chorus_fruit",
  darkoak_sign: "dark_oak_sign",
  horsearmorleather: "leather_horse_armor",
  melon: "melon_slice",
  netherstar: "nether_star",
  record_5: "music_disc_5",
  reeds: "sugar_cane",
  sealantern: "sea_lantern",
  sign: "oak_sign",
  speckled_melon: "glistering_melon_slice",
  turtle_shell_piece: "turtle_scute",
};

// Old log/log2/wood items retained by a handful of campfire and smoker recipes.
// No data value appears on these ingredients in the snapshot, so each becomes
// an explicit any-of over the legacy variants.
const LEGACY_LOG_VARIANTS = {
  "minecraft:log": ["oak_log", "spruce_log", "birch_log", "jungle_log"],
  "minecraft:log2": ["acacia_log", "dark_oak_log"],
  "minecraft:wood": [
    "oak_wood",
    "spruce_wood",
    "birch_wood",
    "jungle_wood",
    "acacia_wood",
    "dark_oak_wood",
  ],
};

// Containers that are consumed and returned in the same crafting slot. The
// extra entries in a shaped result array are checked against these inputs.
const CONTAINER_RETURNS = {
  "minecraft:milk_bucket": "minecraft:bucket",
  "minecraft:honey_bottle": "minecraft:glass_bottle",
};

const vanilla = readJson(
  join(SAMPLES_ROOT, "metadata", "vanilladata_modules", "mojang-items.json"),
);
assert(Array.isArray(vanilla.data_items), "mojang-items.json has no data_items array");
const vanillaIds = new Set(vanilla.data_items.map((entry) => entry.name));
assert(vanillaIds.size > 1500, `unexpected vanilla item count: ${vanillaIds.size}`);

const tagsDocument = readJson(TAGS_FILE);
assert(
  tagsDocument.members !== null && typeof tagsDocument.members === "object",
  "crafting-tags.json has no members object",
);
const tagMembers = {};
for (const [tagName, rawMembers] of Object.entries(tagsDocument.members)) {
  assert(tagName.startsWith(NS), `tag ${tagName} lacks the minecraft namespace`);
  assert(Array.isArray(rawMembers) && rawMembers.length > 0, `tag ${tagName} is empty`);
  const unique = [...new Set(rawMembers)];
  assert(
    unique.length === rawMembers.length,
    `tag ${tagName} has duplicate members in the curated tag file`,
  );
  for (const member of unique) {
    assert(member.startsWith(NS), `tag ${tagName} member ${member} lacks the namespace`);
    assert(
      vanillaIds.has(member),
      `tag ${tagName} member ${member} is not a vanilla item in the official snapshot`,
    );
  }
  tagMembers[tagName] = unique.sort();
}
assert(Object.keys(tagMembers).length === 11, "expected the 11 crafting-relevant tags");

function readDataValue(rawData, context) {
  if (rawData === undefined || rawData === null) return undefined;
  assert(
    Number.isInteger(rawData) && rawData >= 0,
    `${context}: data must be a non-negative integer, got ${JSON.stringify(rawData)}`,
  );
  return rawData;
}

function dataLookup(table, data, label, context) {
  assert(data !== undefined, `${context}: ${label} requires a data value`);
  assert(
    Number.isInteger(data) && data >= 0 && data < table.length,
    `${context}: ${label} data ${data} is outside 0..${table.length - 1}`,
  );
  return `${NS}${table[data]}`;
}

function boatId(data, isChest, context) {
  assert(
    data !== undefined && Number.isInteger(data) && data >= 0 && data < BOAT_FAMILIES.length,
    `${context}: boat data must be 0..7, got ${JSON.stringify(data)}`,
  );
  const family = BOAT_FAMILIES[data];
  if (family === "bamboo") {
    return `minecraft:${isChest ? "bamboo_chest_raft" : "bamboo_raft"}`;
  }
  return `minecraft:${family}_${isChest ? "chest_boat" : "boat"}`;
}

function applyRename(itemId) {
  const base = stripNamespace(itemId);
  const renamed = LEGACY_RENAMES[base];
  return renamed === undefined ? itemId : `${NS}${renamed}`;
}

function canonicalizeOutput(rawItem, rawData, context) {
  let item = withNamespace(rawItem, context);
  const data = readDataValue(rawData, context);
  let carriesVariantData = false;

  if (item === "minecraft:dye") {
    item = dataLookup(DYE_IDS, data, "dye", context);
  } else if (item === "minecraft:bucket") {
    // Pre-split milk was bucket:1; result arrays spell the empty bucket as bucket:0.
    if (data === 1) item = "minecraft:milk_bucket";
    else if (data !== undefined && data !== 0) {
      fail(`${context}: unsupported bucket output data ${data}`);
    }
  } else if (item === "minecraft:carpet") {
    item = dataLookup(CARPET_IDS, data, "carpet", context);
  } else if (item === "minecraft:chest_boat" || item === "minecraft:boat") {
    item = boatId(data, item === "minecraft:chest_boat", context);
  } else if (item === "minecraft:banner_pattern") {
    item = dataLookup(BANNER_PATTERN_IDS, data, "banner_pattern", context);
  } else if (item === "minecraft:emptymap") {
    item = "minecraft:empty_map";
    carriesVariantData = true;
  } else if (item === "minecraft:quartz_block") {
    if (data === 2) item = "minecraft:quartz_pillar";
    else if (data !== undefined && data !== 0) {
      fail(`${context}: unsupported quartz_block output data ${data}`);
    }
  } else {
    item = applyRename(item);
  }

  assert(
    vanillaIds.has(item),
    `${context}: result ${JSON.stringify(rawItem)} (data ${String(rawData)}) does not resolve to a vanilla item (got ${item})`,
  );
  if (data !== undefined && (carriesVariantData || VARIANT_DATA_ITEMS.has(item))) {
    return { id: item, data };
  }
  return { id: item };
}

function canonicalizeIngredient(raw, context) {
  assert(
    raw !== null && typeof raw === "object" && !Array.isArray(raw),
    `${context}: ingredient must be an object`,
  );
  if (raw.tag !== undefined) {
    assert(raw.item === undefined, `${context}: ingredient cannot have both item and tag`);
    const tag = withNamespace(raw.tag, context);
    assert(Object.hasOwn(tagMembers, tag), `${context}: unknown or unsupported ingredient tag ${tag}`);
    return { tag };
  }
  assert(typeof raw.item === "string", `${context}: ingredient lacks an item or tag`);

  let item = withNamespace(raw.item, context);
  const data = readDataValue(raw.data, context);

  if (Object.hasOwn(LEGACY_LOG_VARIANTS, item)) {
    assert(
      data === undefined,
      `${context}: legacy ${stripNamespace(item)} unexpectedly carries data ${data}`,
    );
    return {
      anyOf: LEGACY_LOG_VARIANTS[item].map((variant) => `${NS}${variant}`),
    };
  }

  if (item === "minecraft:dye") {
    item = dataLookup(DYE_IDS, data, "dye", context);
  } else if (item === "minecraft:bucket") {
    if (data === 1) item = "minecraft:milk_bucket";
    else if (data !== undefined && data !== 0) {
      fail(`${context}: unsupported bucket input data ${data}`);
    }
  } else if (item === "minecraft:carpet") {
    item = dataLookup(CARPET_IDS, data, "carpet", context);
  } else if (item === "minecraft:boat" || item === "minecraft:chest_boat") {
    item = boatId(data, item === "minecraft:chest_boat", context);
  } else if (item === "minecraft:skull") {
    item = dataLookup(SKULL_IDS, data, "skull", context);
  } else if (item === "minecraft:emptymap") {
    assert(
      data === undefined || data === 0 || data === 1 || data === 2,
      `${context}: unsupported emptymap input data ${String(data)}`,
    );
    item = "minecraft:empty_map";
  } else if (item === "minecraft:banner_pattern") {
    item = dataLookup(BANNER_PATTERN_IDS, data, "banner_pattern", context);
  } else if (item === "minecraft:quartz_block") {
    if (data === 2) item = "minecraft:quartz_pillar";
    else if (data !== undefined && data !== 0) {
      fail(`${context}: unsupported quartz_block input data ${data}`);
    }
  } else {
    item = applyRename(item);
  }

  assert(
    vanillaIds.has(item),
    `${context}: ingredient ${JSON.stringify(raw.item)} (data ${String(raw.data)}) does not resolve to a vanilla item (got ${item})`,
  );
  // Only meaningful aux values survive. Modern flattened items and block-state
  // leftovers (for example bamboo_planks data 4 in bamboo_raft) match by ID.
  if (data !== undefined && VARIANT_DATA_ITEMS.has(item)) {
    return { item, data };
  }
  return { item };
}

function normalizeShaped(body, context) {
  assert(
    body.key !== null && typeof body.key === "object" && !Array.isArray(body.key),
    `${context}: shaped recipe has no key object`,
  );
  assert(Array.isArray(body.pattern), `${context}: shaped recipe has no pattern array`);
  assert(
    body.pattern.length >= 1 && body.pattern.length <= 3,
    `${context}: shaped pattern must have 1..3 rows`,
  );

  const rows = body.pattern.map((row, rowIndex) => {
    assert(typeof row === "string", `${context}: pattern row ${rowIndex} is not a string`);
    return row;
  });
  const fullWidth = Math.max(...rows.map((row) => row.length));
  assert(fullWidth >= 1 && fullWidth <= 3, `${context}: shaped pattern width must be 1..3`);
  const paddedRows = rows.map((row) => row.padEnd(fullWidth, " "));

  const keyIngredients = new Map();
  const compileKey = (character) => {
    const cached = keyIngredients.get(character);
    if (cached !== undefined) return cached;
    const raw = body.key[character];
    assert(raw !== undefined, `${context}: pattern character ${JSON.stringify(character)} is absent from key`);
    // Bedrock ignores an ingredient count on a shaped key; only the predicate
    // matters for each occupied slot.
    const ingredient = canonicalizeIngredient(raw, `${context} key[${character}]`);
    keyIngredients.set(character, ingredient);
    return ingredient;
  };

  let minRow = paddedRows.length;
  let maxRow = -1;
  let minCol = fullWidth;
  let maxCol = -1;
  for (let row = 0; row < paddedRows.length; row += 1) {
    const line = paddedRows[row];
    for (let col = 0; col < fullWidth; col += 1) {
      const character = line[col];
      if (character === " ") continue;
      compileKey(character);
      if (row < minRow) minRow = row;
      if (row > maxRow) maxRow = row;
      if (col < minCol) minCol = col;
      if (col > maxCol) maxCol = col;
    }
  }
  assert(maxRow >= 0, `${context}: shaped pattern is completely empty`);

  const width = maxCol - minCol + 1;
  const height = maxRow - minRow + 1;
  const pattern = [];
  for (let row = minRow; row <= maxRow; row += 1) {
    for (let col = minCol; col <= maxCol; col += 1) {
      const character = paddedRows[row][col];
      pattern.push(character === " " ? null : compileKey(character));
    }
  }
  return { kind: "shaped", width, height, pattern };
}

function normalizeShapeless(body, context) {
  assert(
    Array.isArray(body.ingredients) && body.ingredients.length > 0,
    `${context}: shapeless recipe has no ingredients array`,
  );
  const requirements = [];
  for (let index = 0; index < body.ingredients.length; index += 1) {
    const raw = body.ingredients[index];
    const ingredient = canonicalizeIngredient(raw, `${context} ingredients[${index}]`);
    const count = raw.count ?? 1;
    assert(
      Number.isInteger(count) && count >= 1 && count <= 9,
      `${context} ingredients[${index}]: count must be 1..9, got ${JSON.stringify(count)}`,
    );
    for (let repeat = 0; repeat < count; repeat += 1) requirements.push(ingredient);
  }
  assert(
    requirements.length <= 9,
    `${context}: expressed ingredient count ${requirements.length} exceeds nine slots`,
  );
  return { kind: "shapeless", ingredients: requirements };
}

function concreteInputCounts(specific) {
  const counts = new Map();
  const cells = specific.kind === "shaped" ? specific.pattern : specific.ingredients;
  for (const ingredient of cells) {
    if (ingredient !== null && "item" in ingredient) {
      counts.set(ingredient.item, (counts.get(ingredient.item) ?? 0) + 1);
    }
  }
  return counts;
}

function normalizeResults(rawResult, specific, context) {
  const rawEntries = Array.isArray(rawResult) ? rawResult : [rawResult];
  assert(rawEntries.length > 0, `${context}: empty result`);
  const entries = rawEntries.map((raw, index) => {
    assert(
      raw !== null && typeof raw === "object" && !Array.isArray(raw),
      `${context} result[${index}]: must be an object`,
    );
    const count = raw.count ?? 1;
    assert(
      Number.isInteger(count) && count >= 1,
      `${context} result[${index}]: count must be a positive integer`,
    );
    const mapped = canonicalizeOutput(raw.item, raw.data, `${context} result[${index}]`);
    return {
      ...mapped,
      count,
    };
  });
  const result = entries[0];
  const extraCounts = new Map();
  for (const extra of entries.slice(1)) {
    extraCounts.set(extra.id, (extraCounts.get(extra.id) ?? 0) + extra.count);
  }

  const inputs = concreteInputCounts(specific);
  const returnedByInput = {};
  const matchedExtras = new Set();
  for (const [input, byproduct] of Object.entries(CONTAINER_RETURNS)) {
    const inputCount = inputs.get(input) ?? 0;
    const extraCount = extraCounts.get(byproduct) ?? 0;
    assert(
      inputCount === extraCount,
      `${context}: container accounting mismatch for ${input}: ${inputCount} consumed, ${extraCount} ${byproduct} returned`,
    );
    if (inputCount > 0) {
      returnedByInput[input] = byproduct;
      matchedExtras.add(byproduct);
    }
  }
  for (const [byproduct, count] of extraCounts) {
    assert(
      matchedExtras.has(byproduct) && (extraCounts.get(byproduct) ?? 0) > 0,
      `${context}: cannot attribute extra result ${byproduct} x${count} to a consumed container`,
    );
  }

  const sortedReturns = Object.fromEntries(
    Object.entries(returnedByInput).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  return { result, remainders: sortedReturns, extraCounts };
}

const recipesDir = join(SAMPLES_ROOT, "behavior_pack", "recipes");
const recipeFiles = readdirSync(recipesDir)
  .filter((name) => name.endsWith(".json"))
  .sort();
const recipes = [];
let multiOutputCount = 0;
const usedTags = new Set();

function collectTags(specific) {
  const cells = specific.kind === "shaped" ? specific.pattern : specific.ingredients;
  for (const ingredient of cells) {
    if (ingredient !== null && "tag" in ingredient) usedTags.add(ingredient.tag);
  }
}

for (const fileName of recipeFiles) {
  const filePath = join(recipesDir, fileName);
  const document = readJson(filePath);
  assert(
    document !== null && typeof document === "object" && !Array.isArray(document),
    `${fileName}: recipe document must be an object`,
  );
  for (const [kindName, body] of Object.entries(document)) {
    if (kindName !== "minecraft:recipe_shaped" && kindName !== "minecraft:recipe_shapeless") {
      continue;
    }
    assert(
      body !== null && typeof body === "object" && !Array.isArray(body),
      `${fileName}: ${kindName} body must be an object`,
    );
    if (!Array.isArray(body.tags) || !body.tags.includes("crafting_table")) continue;

    const id = body.description?.identifier;
    assert(
      typeof id === "string" && id.length > 0,
      `${fileName}: crafting recipe has no description.identifier`,
    );
    const priority = body.priority ?? 0;
    assert(
      typeof priority === "number" && Number.isFinite(priority),
      `${fileName} ${id}: priority must be a finite number`,
    );
    const context = `${fileName} [${id}]`;
    const specific =
      kindName === "minecraft:recipe_shaped"
        ? normalizeShaped(body, context)
        : normalizeShapeless(body, context);
    collectTags(specific);
    const normalizedResults = normalizeResults(body.result, specific, context);
    if (normalizedResults.extraCounts.size > 0) multiOutputCount += 1;
    const recipe = {
      id,
      kind: specific.kind,
      priority,
    };
    if (specific.kind === "shaped") {
      recipe.width = specific.width;
      recipe.height = specific.height;
      recipe.pattern = specific.pattern;
    } else {
      recipe.ingredients = specific.ingredients;
    }
    recipe.result = normalizedResults.result;
    if (Object.keys(normalizedResults.remainders).length > 0) {
      recipe.remainders = normalizedResults.remainders;
    }
    recipes.push(recipe);
  }
}

assert(
  usedTags.size === Object.keys(tagMembers).length,
  `expected every curated tag to be used; used ${usedTags.size}, curated ${Object.keys(tagMembers).length}`,
);

function compareForOutput(a, b) {
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.kind !== b.kind) return a.kind === "shaped" ? -1 : 1;
  return 0;
}
recipes.sort(compareForOutput);

const shapedCount = recipes.filter((recipe) => recipe.kind === "shaped").length;
const shapelessCount = recipes.length - shapedCount;
const uniqueIds = new Set(recipes.map((recipe) => recipe.id));
const duplicateIds = [...recipes.reduce((map, recipe) => {
  const values = map.get(recipe.id) ?? [];
  values.push(recipe);
  map.set(recipe.id, values);
  return map;
}, new Map())].filter(([, values]) => values.length > 1).map(([id]) => id);

assert(recipes.length === 1281, `expected 1,281 recipes, built ${recipes.length}`);
assert(shapedCount === 1049, `expected 1,049 shaped recipes, built ${shapedCount}`);
assert(shapelessCount === 232, `expected 232 shapeless recipes, built ${shapelessCount}`);
assert(multiOutputCount === 3, `expected 3 multi-output recipes, built ${multiOutputCount}`);
assert(duplicateIds.length === 5, `expected 5 duplicated identifiers, found ${duplicateIds.length}`);

const header = [
  "/*",
  " * Generated by scripts/generate-crafting.mjs. Do not edit by hand.",
  ` * Recipe facts derive from Mojang/bedrock-samples ${SAMPLE_REVISION} behavior_pack/recipes`,
  " * and the snapshot's mojang-items.json (vanilla item IDs).",
  " * Tag membership comes from the Bedrock Wiki vanilla-item-tags table; see",
  " * scripts/crafting-tags.json and docs/crafting.md for attribution and scope.",
  " */",
  "",
  'import type { CraftingRecipe } from "./engine.js";',
  "",
].join("\n");

const tagsBody = JSON.stringify(tagMembers, null, 2);
const recipeLines = recipes.map((recipe) => `  ${JSON.stringify(recipe)},`).join("\n");
const output = [
  header,
  `export const CRAFTING_TAGS = ${tagsBody} as const satisfies Readonly<Record<string, readonly string[]>>;`,
  "export type CraftingTagId = keyof typeof CRAFTING_TAGS;",
  "",
  `export const CRAFTING_RECIPES = [`,
  recipeLines,
  `] as const satisfies readonly CraftingRecipe[];`,
  'export type CraftingRecipeId = (typeof CRAFTING_RECIPES)[number]["id"];',
  "",
].join("\n");

mkdirSync(dirname(OUTPUT_FILE), { recursive: true });
writeFileSync(OUTPUT_FILE, output, "utf8");

console.log(`[generate-crafting] samples: ${SAMPLES_ROOT} (${SAMPLE_REVISION})`);
console.log(`[generate-crafting] output:  ${OUTPUT_FILE} (${Buffer.byteLength(output, "utf8")} bytes)`);
console.log(
  `[generate-crafting] recipes: ${recipes.length} total, ${shapedCount} shaped, ${shapelessCount} shapeless`,
);
console.log(
  `[generate-crafting] unique identifiers: ${uniqueIds.size}; duplicated identifiers: ${duplicateIds.length}`,
);
for (const id of duplicateIds) console.log(`  duplicate: ${id}`);
console.log(
  `[generate-crafting] tags: ${Object.keys(tagMembers).length}; multi-output recipes: ${multiOutputCount}`,
);
for (const recipe of recipes) {
  if (recipe.remainders !== undefined) {
    console.log(
      `  returns: ${recipe.id} ${JSON.stringify(recipe.remainders)} -> ${recipe.result.id} x${recipe.result.count}`,
    );
  }
}
