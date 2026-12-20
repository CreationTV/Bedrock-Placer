#!/usr/bin/env node
/**
 * Read-only release verification for the Placer + Destroyer add-on.
 *
 * Checks the editable packs, the built output directory (dist/ by default, or a
 * fresh dist-check-<digits>/ selected with PLACER_OUT) and the packed .mcaddon
 * as one unit. It never starts Minecraft, never edits files and never downloads
 * anything. Runtime behaviour is covered separately by `npm test`.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import pngjs from "pngjs";

const { PNG } = pngjs;
const ADDON = join(dirname(fileURLToPath(import.meta.url)), "..");
const PACKS = join(ADDON, "packs");
const OUTPUT_NAME_PATTERN = /^dist-check-[0-9]+$/;
const requestedOutput = process.env.PLACER_OUT;
if (requestedOutput !== undefined && !OUTPUT_NAME_PATTERN.test(requestedOutput)) {
  console.error("[placer verify] PLACER_OUT must be unset (default dist) or exactly dist-check-<digits>, for example dist-check-1");
  process.exit(1);
}
const OUTPUT_NAME = requestedOutput ?? "dist";
const DIST = join(ADDON, OUTPUT_NAME);
const ARCHIVE = join(DIST, "More Functional block.mcaddon");
const BP = "Placer_BP";
const RP = "Placer_RP";
const ID = "mineblyat:placer";
const DESTROYER_ID = "mineblyat:destroyer";
const CUSTOM_COMPONENT = "mineblyat:placer_logic";
const FACING = "minecraft:facing_direction";
const FACES = ["north", "south", "east", "west", "up", "down"];
const ADDON_VERSION = "1.3.0";
const PACK_VERSION = [1, 3, 0];
const ROTATIONS = {
  north: [0, 0, 0],
  south: [0, 180, 0],
  west: [0, 90, 0],
  east: [0, -90, 0],
  down: [-90, 0, 0],
  up: [90, 0, 0],
};
const DESTROYER_FACE_TEXTURES = {
  north: "destroyer_front",
  south: "destroyer_back",
  west: "destroyer_left",
  east: "destroyer_right",
  up: "destroyer_top",
  down: "destroyer_bottom",
};
const results = [];

function check(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name, ok: false, detail });
  }
}

/** Top-level runtime declarations that share one scope once build.mjs flattens the modules. */
function runtimeDeclarations(source) {
  const pattern = /^(?:export\s+)?(?:(declare)\s+)?(?:abstract\s+)?(?:class|function|const|let|var|enum)\s+([A-Za-z_$][\w$]*)/gm;
  const names = [];
  for (const match of source.matchAll(pattern)) {
    if (match[1] === undefined) names.push(match[2]);
  }
  return names;
}

function read(path) {
  return readFileSync(path, "utf8");
}

function json(path) {
  return JSON.parse(read(path));
}

function readDist(relativePath) {
  return read(join(DIST, ...relativePath.split("/")));
}

function jsonDist(relativePath) {
  return JSON.parse(readDist(relativePath));
}

/** Deterministic recursive regular-file listing, returned with forward slashes. */
function listFiles(root, prefix = "") {
  const files = [];
  const entries = readdirSync(root, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listFiles(join(root, entry.name), rel));
    else if (entry.isFile()) files.push(rel);
    else throw new Error(`unsupported non-regular entry in ${OUTPUT_NAME}: ${rel}`);
  }
  return files;
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isVersion = (value) =>
  Array.isArray(value) && value.length === 3 && value.every((part) => Number.isInteger(part) && part >= 0);

let archiveEntries = {};
let archiveNames = [];
let diskNames = [];
let block;
let components;
let rpGeometry;

check("交付目录与可复现构建/测试入口齐全", () => {
  const required = [
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "tsconfig.test.json",
    "scripts/build.mjs",
    "scripts/run-tests.mjs",
    "scripts/verify.mjs",
    "src/main.ts",
    "src/destroyer.ts",
    "tests/destroyer.test.ts",
    "src/placementSounds.ts",
    "src/controller.ts",
    "src/registry.ts",
    "src/directions.ts",
    "src/hopper.ts",
    "tests/directions.test.ts",
    "tests/placement.test.ts",
    "tests/redstone.test.ts",
    "tests/registry.test.ts",
    "tests/hopper.test.ts",
  ];
  for (const rel of required) {
    assert.ok(existsSync(join(ADDON, ...rel.split("/"))), `missing ${rel}`);
  }
  const pkg = json(join(ADDON, "package.json"));
  assert.equal(pkg.version, ADDON_VERSION, "package.json version");
  const lock = json(join(ADDON, "package-lock.json"));
  assert.equal(lock.version, ADDON_VERSION, "package-lock.json version");
  assert.equal(lock.packages?.[""]?.version, ADDON_VERSION, "package-lock.json root package version");
  assert.equal(pkg.scripts.build, "node scripts/build.mjs");
  assert.equal(pkg.scripts.test, "node scripts/run-tests.mjs");
  assert.equal(pkg.scripts.verify, "node scripts/verify.mjs");
  assert.equal(pkg.devDependencies["@minecraft/server"], "2.10.0");
  assert.equal(pkg.devDependencies["@minecraft/vanilla-data"], "1.26.50");
});

check("输出目录同时包含两个包与 .mcaddon", () => {
  let outputInfo;
  try {
    outputInfo = lstatSync(DIST);
  } catch {
    assert.fail(`${OUTPUT_NAME} directory missing`);
  }
  assert.ok(outputInfo.isDirectory() && !outputInfo.isSymbolicLink(), `${OUTPUT_NAME} must be a real directory, not a symlink`);
  assert.deepEqual(readdirSync(DIST).sort(), [BP, RP, "More Functional block.mcaddon"].sort());
  assert.ok(lstatSync(ARCHIVE).isFile());
  assert.ok(lstatSync(ARCHIVE).size > 0);
  diskNames = [...listFiles(join(DIST, BP), BP), ...listFiles(join(DIST, RP), RP)].sort();
});

check("ZIP 可完整解码且只含常规相对路径", () => {
  archiveEntries = unzipSync(new Uint8Array(readFileSync(ARCHIVE)));
  archiveNames = Object.keys(archiveEntries)
    .filter((name) => !name.endsWith("/"))
    .sort();
  assert.ok(archiveNames.length > 0, "empty archive");
  for (const name of archiveNames) {
    assert.ok(!name.startsWith("/") && !name.includes("\\") && !name.split("/").includes(".."), `unsafe member ${name}`);
    assert.ok(name === BP || name.startsWith(`${BP}/`) || name === RP || name.startsWith(`${RP}/`), `unexpected member ${name}`);
  }
});

check("归档成员与输出目录文件一一对应", () => {
  assert.deepEqual(archiveNames, diskNames);
});

check("归档内每个文件逐字节等于输出目录文件", () => {
  for (const name of archiveNames) {
    const onDisk = readFileSync(join(DIST, ...name.split("/")));
    assert.equal(Buffer.compare(Buffer.from(archiveEntries[name]), onDisk), 0, `archive differs: ${name}`);
    if (name !== `${BP}/scripts/placer.js`) {
      assert.ok(onDisk.equals(readFileSync(join(PACKS, name))), `stale resource: ${name}`);
    }
  }
});

check("两个 manifest 的版本、UUID、模块与依赖正确", () => {
  const bp = jsonDist(`${BP}/manifest.json`);
  const rp = jsonDist(`${RP}/manifest.json`);
  for (const [label, manifest, built] of [
    ["BP", json(join(PACKS, BP, "manifest.json")), bp],
    ["RP", json(join(PACKS, RP, "manifest.json")), rp],
  ]) {
    assert.deepEqual(built, manifest, `${label} built manifest differs from the editable pack`);
    assert.equal(manifest.format_version, 2, `${label} format_version`);
    assert.deepEqual(manifest.header.version, PACK_VERSION, `${label} header version`);
    assert.deepEqual(manifest.header.min_engine_version, [1, 26, 50], `${label} min_engine_version`);
    assert.match(manifest.header.uuid, UUID, `${label} header UUID`);
    assert.ok(manifest.header.name && manifest.header.description, `${label} localization keys`);
    assert.ok(Array.isArray(manifest.modules) && manifest.modules.length >= 1, `${label} modules`);
    for (const module of manifest.modules) {
      assert.match(module.uuid, UUID, `${label} module UUID`);
      assert.deepEqual(module.version, PACK_VERSION, `${label} module version`);
    }
    assert.equal(manifest.metadata.product_type, "addon");
  }
  const uuids = [bp.header.uuid, ...bp.modules.map((m) => m.uuid), rp.header.uuid, ...rp.modules.map((m) => m.uuid)];
  assert.equal(new Set(uuids).size, uuids.length, "UUIDs must be unique");
  const bpTypes = bp.modules.map((m) => m.type).sort();
  assert.deepEqual(bpTypes, ["data", "script"]);
  assert.deepEqual(rp.modules.map((m) => m.type), ["resources"]);
  for (const packIcon of [`${BP}/pack_icon.png`, `${RP}/pack_icon.png`]) {
    assert.ok(archiveNames.includes(packIcon), `pack icon is not packed: ${packIcon}`);
  }
  const script = bp.modules.find((m) => m.type === "script");
  assert.equal(script.entry, "scripts/placer.js");
  assert.equal(script.language, "javascript");
  assert.ok(archiveNames.includes(`${BP}/${script.entry}`), "script entry is not packed");
  const rpDependency = bp.dependencies.find((d) => d.uuid === rp.header.uuid);
  assert.ok(rpDependency, "BP must depend on RP header UUID");
  assert.deepEqual(rpDependency.version, PACK_VERSION, "BP dependency on RP must use the release version");
  assert.ok(
    bp.dependencies.some((d) => d.module_name === "@minecraft/server" && d.version === "2.10.0"),
    "BP must depend on @minecraft/server 2.10.0",
  );
});

check("资源包在根级声明 PBR 能力且行为包没有 capabilities", () => {
  const bp = json(join(PACKS, BP, "manifest.json"));
  const rp = json(join(PACKS, RP, "manifest.json"));
  assert.ok(Object.hasOwn(rp, "capabilities"), "RP manifest must declare capabilities at its root");
  assert.deepEqual(rp.capabilities, ["pbr"], "RP root capabilities must be exactly ['pbr']");
  assert.equal(rp.metadata?.capabilities, undefined, "RP capabilities must be at the root, not inside metadata");
  assert.ok(!Object.hasOwn(bp, "capabilities"), "BP manifest must not declare capabilities");
});

check("所有 JSON 可解析且 JSON 文件已打包", () => {
  const jsonFiles = diskNames.filter((name) => name.endsWith(".json"));
  assert.equal(jsonFiles.length, 14);
  for (const name of jsonFiles) jsonDist(name);
});

check("方块格式版本、目标版本与六向 trait 位置正确", () => {
  const document = jsonDist(`${BP}/blocks/placer.json`);
  assert.equal(document.format_version, "1.26.50");
  block = document["minecraft:block"];
  assert.equal(block.description.identifier, ID);
  assert.deepEqual(block.description.menu_category, { category: "items" }, "block menu_category.category must be items");
  assert.deepEqual(block.description.states["mineblyat:horizontal"], ["north", "south", "west", "east"]);
  const trait = block.description.traits["minecraft:placement_direction"];
  assert.ok(trait, "placement_direction must be under description.traits");
  assert.deepEqual(trait.enabled_states, [FACING]);
  assert.equal(trait.y_rotation_offset, 180);
  assert.equal(block.components["minecraft:placement_direction"], undefined, "component misplaced in components");
  components = block.components;
});

check("原生容器、红石消费者、定时器与自定义组件声明一致", () => {
  const container = components["minecraft:block_entity"].container;
  assert.deepEqual(container, { slot_count: 9 }, "container may only use 26.51 schema fields");
  const consumer = components["minecraft:redstone_consumer"];
  assert.equal(consumer.min_power, 0);
  assert.equal(consumer.propagates_power, true);
  assert.deepEqual(components["minecraft:tick"], { interval_range: [8, 8], looping: true });
  assert.ok(Object.hasOwn(components, CUSTOM_COMPONENT), "script component registration name missing");
  assert.equal(components["minecraft:sound"].sound, "stone");
  const mining = components["minecraft:destructible_by_mining"];
  assert.ok(Math.abs(mining.seconds_to_destroy * 1.5 - 17.5) < 0.0001);
  assert.equal(mining.item_specific_speeds[0].destroy_speed, 3.5);
  assert.ok(mining.item_specific_speeds[0].item.tags.includes("minecraft:is_pickaxe"));
  assert.ok(components["minecraft:tags"].includes("minecraft:is_pickaxe_item_destructible"));
  assert.equal(components["minecraft:loot"], "loot_tables/blocks/placer.json");
});

check("六个朝向各有一个 permutation 且旋转表完整", () => {
  assert.equal(block.permutations.length, FACES.length);
  const seen = new Set();
  const rotationPattern = /q\.block_state\('minecraft:facing_direction'\)\s*==\s*'([^']+)'/;
  for (const permutation of block.permutations) {
    const match = rotationPattern.exec(permutation.condition);
    assert.ok(match, `unexpected condition: ${permutation.condition}`);
    const facing = match[1];
    assert.ok(Object.hasOwn(ROTATIONS, facing), `unknown facing ${facing}`);
    assert.ok(!seen.has(facing), `duplicate facing ${facing}`);
    seen.add(facing);
    assert.deepEqual(Object.keys(permutation.components), ["minecraft:transformation"]);
    assert.deepEqual(permutation.components["minecraft:transformation"].rotation, ROTATIONS[facing], facing);
  }
  assert.deepEqual([...seen].sort(), [...FACES].sort());
});

check("几何体标识、材质面和地形图集一一对应", () => {
  assert.ok(
    archiveNames.includes(`${RP}/models/entity/placer.geo.json`),
    "client block geometry is not packed at models/entity/placer.geo.json",
  );
  rpGeometry = jsonDist(`${RP}/models/entity/placer.geo.json`);
  const geo = rpGeometry["minecraft:geometry"];
  assert.ok(Array.isArray(geo) && geo.length >= 1);
  const geometryId = geo[0].description.identifier;
  assert.equal(components["minecraft:geometry"].identifier, geometryId);
  const terrain = jsonDist(`${RP}/textures/terrain_texture.json`);
  assert.equal(terrain.texture_name, "atlas.terrain");
  const instances = components["minecraft:material_instances"];
  assert.ok(instances["*"], "wildcard fallback material missing");
  assert.equal(instances["*"].render_method, "opaque");
  const blockTextures = new Set();
  for (const face of FACES) {
    assert.ok(instances[face], `material for ${face} missing`);
    assert.equal(instances[face].render_method, "opaque");
    assert.ok(Object.hasOwn(terrain.texture_data, instances[face].texture), `terrain short name missing: ${instances[face].texture}`);
    blockTextures.add(instances[face].texture);
  }
  assert.equal(blockTextures.size, 6, "each face must have a distinct texture");
  const cube = geo[0].bones[0].cubes[0];
  assert.deepEqual(cube.origin, [-8, 0, -8]);
  assert.deepEqual(cube.size, [16, 16, 16]);
  for (const face of FACES) {
    assert.ok(cube.uv[face], `geometry UV for ${face} missing`);
    assert.equal(cube.uv[face].material_instance, face);
    const texture = terrain.texture_data[instances[face].texture].textures;
    const shortPath = Array.isArray(texture) ? texture[0] : texture;
    assert.ok(archiveNames.includes(`${RP}/${shortPath}.png`), `texture file not packed: ${shortPath}`);
  }
});

check("Destroyer 方块复用共享包结构并声明自己的几何体、贴图与掉落", () => {
  const document = jsonDist(`${BP}/blocks/destroyer.json`);
  assert.equal(document.format_version, "1.26.50");
  const db = document["minecraft:block"];
  // The machines may differ in ID, loot path and artwork. Everything else,
  // including all placement and redstone permutations, must match exactly.
  assert.deepEqual(db.description, { ...block.description, identifier: DESTROYER_ID });
  assert.deepEqual(db.permutations, block.permutations);
  const dc = db.components;
  assert.deepEqual(dc, {
    ...components,
    "minecraft:loot": "loot_tables/blocks/destroyer.json",
    "minecraft:geometry": { identifier: "geometry.mineblyat_destroyer" },
    "minecraft:material_instances": dc["minecraft:material_instances"],
  });

  const destroyerGeometryPath = `${RP}/models/entity/destroyer.geo.json`;
  assert.ok(archiveNames.includes(destroyerGeometryPath), "Destroyer geometry is not packed at models/entity/destroyer.geo.json");
  const destroyerGeometry = jsonDist(destroyerGeometryPath);
  assert.equal(destroyerGeometry.format_version, "1.12.0");
  assert.equal(destroyerGeometry["minecraft:geometry"].length, 1);
  const geo = destroyerGeometry["minecraft:geometry"][0];
  assert.equal(geo.description.identifier, "geometry.mineblyat_destroyer");
  assert.equal(dc["minecraft:geometry"].identifier, geo.description.identifier);
  assert.notEqual(geo.description.identifier, rpGeometry["minecraft:geometry"][0].description.identifier, "Placer and Destroyer need distinct geometry identifiers");
  const cube = geo.bones[0].cubes[0];
  assert.deepEqual(cube.origin, [-8, 0, -8]);
  assert.deepEqual(cube.size, [16, 16, 16]);
  const terrain = jsonDist(`${RP}/textures/terrain_texture.json`);
  assert.equal(terrain.texture_name, "atlas.terrain");
  const instances = dc["minecraft:material_instances"];
  assert.ok(instances["*"], "Destroyer wildcard fallback material missing");
  assert.equal(instances["*"].render_method, "opaque");
  assert.equal(instances["*"].texture, "destroyer_right", "Destroyer fallback must use its own texture family");
  for (const material of Object.values(instances)) {
    assert.ok(material.texture.startsWith("destroyer_"), `Destroyer material reused a foreign texture: ${material.texture}`);
    assert.ok(Object.hasOwn(terrain.texture_data, material.texture), `terrain short name missing: ${material.texture}`);
  }
  const blockTextures = new Set();
  for (const face of FACES) {
    assert.ok(instances[face], `Destroyer material for ${face} missing`);
    assert.equal(instances[face].render_method, "opaque");
    assert.equal(instances[face].texture, DESTROYER_FACE_TEXTURES[face], `wrong Destroyer texture short-name for ${face}`);
    blockTextures.add(instances[face].texture);
    assert.ok(cube.uv[face], `Destroyer geometry UV for ${face} missing`);
    assert.equal(cube.uv[face].material_instance, face);
    assert.deepEqual(cube.uv[face].uv, [0, 0]);
    assert.deepEqual(cube.uv[face].uv_size, [16, 16]);
    const texture = terrain.texture_data[instances[face].texture].textures;
    const shortPath = Array.isArray(texture) ? texture[0] : texture;
    assert.equal(shortPath, `textures/blocks/${DESTROYER_FACE_TEXTURES[face]}`);
    assert.ok(archiveNames.includes(`${RP}/${shortPath}.png`), `Destroyer texture file not packed: ${shortPath}`);
  }
  assert.equal(blockTextures.size, 6, "each Destroyer face must have its own texture short-name");
});

check("只有一个行为包和一个资源包，Placer 原有定义仍只引用自己的资源", () => {
  assert.deepEqual(readdirSync(PACKS).sort(), [BP, RP].sort(), "the add-on must still be exactly one BP and one RP");
  const placerBlockDocument = jsonDist(`${BP}/blocks/placer.json`);
  const placerBlock = placerBlockDocument["minecraft:block"];
  assert.equal(placerBlock.description.identifier, ID);
  assert.equal(placerBlock.components["minecraft:loot"], "loot_tables/blocks/placer.json");
  for (const material of Object.values(placerBlock.components["minecraft:material_instances"])) {
    assert.ok(material.texture.startsWith("placer_"), `Placer material was pointed at a foreign texture: ${material.texture}`);
  }
  assert.ok(!JSON.stringify(placerBlockDocument).includes("destroyer"), "Placer block definition must not reference Destroyer resources");
  for (const rel of [
    `${BP}/blocks/placer.json`,
    `${BP}/items/placer.json`,
    `${BP}/recipes/placer.json`,
    `${BP}/loot_tables/blocks/placer.json`,
    `${RP}/models/entity/placer.geo.json`,
  ]) {
    assert.ok(!readDist(rel).includes("destroyer"), `${rel} was modified for Destroyer and is no longer the original Placer definition`);
  }
});

check("物品、合成配方、掉落表与中英文文本相互匹配", () => {
  const item = jsonDist(`${BP}/items/placer.json`);
  assert.equal(item.format_version, "1.26.50");
  const definition = item["minecraft:item"];
  assert.equal(definition.description.identifier, ID);
  assert.deepEqual(definition.description.menu_category, { category: "items" }, "item menu_category.category must be items");
  const placement = definition.components["minecraft:block_placer"];
  assert.equal(placement.block, ID);
  assert.equal(placement.replace_block_item, true);
  const icon = definition.components["minecraft:icon"];
  assert.equal(typeof icon, "string", "1.26.50 icon must be a texture short-name string");
  assert.equal(icon, "placer_icon");
  const itemAtlas = jsonDist(`${RP}/textures/item_texture.json`);
  assert.equal(itemAtlas.texture_name, "atlas.items");
  const itemTexture = itemAtlas.texture_data[icon].textures;
  const shortItemPath = Array.isArray(itemTexture) ? itemTexture[0] : itemTexture;
  assert.ok(archiveNames.includes(`${RP}/${shortItemPath}.png`), "item icon texture not packed");

  const recipeDocument = jsonDist(`${BP}/recipes/placer.json`);
  const recipeText = readDist(`${BP}/recipes/placer.json`);
  assert.deepEqual(
    recipeDocument,
    json(join(PACKS, BP, "recipes", "placer.json")),
    "built recipe differs from the editable pack",
  );
  assert.deepEqual(
    Object.keys(recipeDocument).sort(),
    ["format_version", "minecraft:recipe_shaped"],
    "recipe file must contain only the shaped placer recipe",
  );
  assert.ok(!recipeText.includes("RDR"), "legacy RDR recipe pattern must not be present");
  assert.ok(!recipeText.toLowerCase().includes("dispenser"), "legacy dispenser ingredient or unlock must not be present");
  const recipe = recipeDocument["minecraft:recipe_shaped"];
  assert.equal(recipe.description.identifier, ID);
  assert.deepEqual(recipe.tags, ["crafting_table"]);
  assert.deepEqual(recipe.pattern, ["CCC", "RQR", "CCC"], "recipe must have copper on the top and bottom, with redstone-quartz-redstone in the middle");
  assert.deepEqual(
    Object.keys(recipe).sort(),
    ["description", "key", "pattern", "result", "tags", "unlock"],
    "shaped recipe must contain only the expected fields",
  );
  assert.deepEqual(
    recipe.key,
    {
      C: { item: "minecraft:copper_ingot" },
      R: { item: "minecraft:redstone" },
      Q: { item: "minecraft:quartz" },
    },
    "recipe key must contain only copper ingots, redstone and nether quartz",
  );
  assert.deepEqual(Object.keys(recipe.key).sort(), ["C", "Q", "R"], "recipe key must not contain the legacy dispenser symbol");
  const expectedSlots = [
    ["minecraft:copper_ingot", "minecraft:copper_ingot", "minecraft:copper_ingot"],
    ["minecraft:redstone", "minecraft:quartz", "minecraft:redstone"],
    ["minecraft:copper_ingot", "minecraft:copper_ingot", "minecraft:copper_ingot"],
  ];
  assert.equal(recipe.pattern.length, expectedSlots.length, "recipe must have exactly three rows");
  for (let row = 0; row < expectedSlots.length; row += 1) {
    assert.equal(recipe.pattern[row].length, expectedSlots[row].length, `recipe row ${row + 1} must have exactly three slots`);
    for (let column = 0; column < expectedSlots[row].length; column += 1) {
      const symbol = recipe.pattern[row][column];
      assert.equal(
        recipe.key[symbol]?.item,
        expectedSlots[row][column],
        `recipe ingredient at row ${row + 1}, column ${column + 1}`,
      );
    }
  }
  const usedSymbols = [...new Set(recipe.pattern.join("").split(""))].sort();
  assert.deepEqual(usedSymbols, Object.keys(recipe.key).sort());
  for (const ingredient of Object.values(recipe.key)) {
    assert.deepEqual(Object.keys(ingredient), ["item"], "unexpected recipe ingredient shape");
    assert.match(ingredient.item, /^(minecraft|mineblyat):[a-z0-9_]+$/);
  }
  assert.deepEqual(recipe.result, { item: ID, count: 1 }, "recipe result must be exactly one placer");
  assert.ok(Array.isArray(recipe.unlock) && recipe.unlock.length > 0, "recipe unlock data missing");
  const ingredientItems = new Set(Object.values(recipe.key).map((ingredient) => ingredient.item));
  const unlockItems = recipe.unlock.map((unlock) => {
    assert.deepEqual(Object.keys(unlock), ["item"], "unexpected unlock entry shape");
    assert.equal(typeof unlock.item, "string");
    assert.ok(ingredientItems.has(unlock.item), `unlock item is not a recipe ingredient: ${unlock.item}`);
    return unlock.item;
  });
  assert.deepEqual(
    recipe.unlock,
    [{ item: "minecraft:copper_ingot" }, { item: "minecraft:redstone" }, { item: "minecraft:quartz" }],
    "recipe unlock entries must be exactly copper ingots, redstone and nether quartz",
  );
  assert.deepEqual(new Set(unlockItems), ingredientItems, "every recipe ingredient must be represented in unlock");

  const loot = jsonDist(`${BP}/loot_tables/blocks/placer.json`);
  assert.equal(loot.pools[0].rolls, 1);
  assert.deepEqual(loot.pools[0].conditions, [{
    condition: "match_tool", "minecraft:match_tool_filter_all": ["minecraft:is_tool", "minecraft:is_pickaxe"],
  }]);
  assert.ok(loot.pools[0].entries.some((entry) => entry.type === "item" && entry.name === ID));

  const bpEn = readDist(`${BP}/texts/en_US.lang`);
  const bpZh = readDist(`${BP}/texts/zh_CN.lang`);
  for (const key of [`item.${ID}`, `item.${ID}.name`, `item.${ID}.description`, `tile.${ID}.name`]) {
    assert.ok(bpEn.includes(`${key}=`), `en_US missing ${key}`);
    assert.ok(bpZh.includes(`${key}=`), `zh_CN missing ${key}`);
  }
  const langMap = (source) =>
    new Map(
      source
        .split(/\r?\n/)
        .filter((line) => line.includes("="))
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    );
  const bpZhKeys = langMap(bpZh);
  const bpEnKeys = langMap(bpEn);
  for (const key of [`item.${ID}`, `item.${ID}.name`, `tile.${ID}.name`, `entity.${ID}.name`]) {
    assert.equal(bpZhKeys.get(key), "放置器", `zh_CN ${key} must be exactly 放置器`);
    assert.equal(bpEnKeys.get(key), "Placer", `en_US ${key} must be exactly Placer`);
  }
  const rpZh = readDist(`${RP}/texts/zh_CN.lang`);
  assert.ok(rpZh.includes("pack.name=") && rpZh.includes("pack.description="));
  const rpEn = readDist(`${RP}/texts/en_US.lang`);
  assert.ok(rpEn.includes("pack.name=") && rpEn.includes("pack.description="));
});

check("Destroyer 的物品、配方、掉落表、物品图标与中英文文本相互匹配", () => {
  const item = jsonDist(`${BP}/items/destroyer.json`);
  assert.equal(item.format_version, "1.26.50");
  const definition = item["minecraft:item"];
  assert.equal(definition.description.identifier, DESTROYER_ID);
  assert.notEqual(definition.description.identifier, ID);
  assert.deepEqual(definition.description.menu_category, { category: "items" });
  assert.equal(definition.components["minecraft:icon"], "destroyer_icon");
  assert.equal(typeof definition.components["minecraft:icon"], "string");
  assert.deepEqual(definition.components["minecraft:display_name"], { value: `item.${DESTROYER_ID}.name` });
  assert.equal(definition.components["minecraft:max_stack_size"], 64);
  assert.deepEqual(definition.components["minecraft:block_placer"], { block: DESTROYER_ID, replace_block_item: true });
  const placerItem = jsonDist(`${BP}/items/placer.json`)["minecraft:item"];
  assert.ok(!JSON.stringify(placerItem).includes("destroyer"), "Placer item must still reference only Placer resources");
  assert.notEqual(definition.components["minecraft:icon"], placerItem.components["minecraft:icon"]);
  assert.notEqual(definition.components["minecraft:block_placer"].block, placerItem.components["minecraft:block_placer"].block);

  const itemAtlas = jsonDist(`${RP}/textures/item_texture.json`);
  assert.equal(itemAtlas.texture_name, "atlas.items");
  assert.equal(itemAtlas.texture_data.placer_icon.textures, "textures/items/placer_icon");
  assert.equal(itemAtlas.texture_data.destroyer_icon.textures, "textures/items/destroyer_icon");
  assert.deepEqual(Object.keys(itemAtlas.texture_data).sort(), ["destroyer_icon", "placer_icon"]);
  assert.ok(archiveNames.includes(`${RP}/textures/items/destroyer_icon.png`), "Destroyer item icon texture is not packed");
  assert.ok(archiveNames.includes(`${RP}/textures/items/placer_icon.png`), "original Placer item icon texture is not packed");

  const recipeDocument = jsonDist(`${BP}/recipes/destroyer.json`);
  const ingredients = {
    C: { item: "minecraft:copper_ingot" },
    R: { item: "minecraft:redstone" },
    P: { item: "minecraft:iron_pickaxe" },
  };
  assert.deepEqual(recipeDocument, {
    format_version: "1.20.10",
    "minecraft:recipe_shaped": {
      description: { identifier: DESTROYER_ID },
      tags: ["crafting_table"],
      pattern: ["CCC", "RPR", "CCC"],
      key: ingredients,
      unlock: Object.values(ingredients),
      result: { item: DESTROYER_ID, count: 1 },
    },
  });

  const loot = jsonDist(`${BP}/loot_tables/blocks/destroyer.json`);
  assert.equal(loot.pools.length, 1);
  assert.equal(loot.pools[0].rolls, 1);
  assert.deepEqual(loot.pools[0].conditions, [{
    condition: "match_tool", "minecraft:match_tool_filter_all": ["minecraft:is_tool", "minecraft:is_pickaxe"],
  }]);
  assert.deepEqual(loot.pools[0].entries, [{ type: "item", name: DESTROYER_ID, weight: 1 }]);
  assert.ok(!readDist(`${BP}/loot_tables/blocks/destroyer.json`).includes("mineblyat:placer"), "Destroyer loot must not drop Placer");
  assert.deepEqual(jsonDist(`${BP}/loot_tables/blocks/placer.json`).pools[0].entries[0].name, ID, "Placer loot must stay unchanged");

  for (const pack of [BP, RP]) {
    for (const lang of ["en_US", "zh_CN"]) {
      const source = readDist(`${pack}/texts/${lang}.lang`);
      const entries = new Map(
        source
          .split(/\r?\n/)
          .filter((line) => line.includes("="))
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
      );
      const expectedName = lang === "zh_CN" ? "破坏器" : "Destroyer";
      for (const key of [
        `item.${DESTROYER_ID}`,
        `item.${DESTROYER_ID}.name`,
        `tile.${DESTROYER_ID}.name`,
        `entity.${DESTROYER_ID}.name`,
      ]) {
        assert.equal(entries.get(key), expectedName, `${pack} ${lang} ${key}`);
      }
      const description = entries.get(`item.${DESTROYER_ID}.description`) ?? "";
      assert.ok(description.includes(lang === "zh_CN" ? "工具" : "tool"), `${pack} ${lang} missing tool instructions`);
      assert.equal(entries.get("pack.name"), "More Functional block", `${pack} ${lang} pack.name`);
      const header = jsonDist(`${pack}/manifest.json`).header;
      assert.ok(["pack.name", "More Functional block"].includes(header.name), `${pack} header name`);
      const packDescription = entries.get("pack.description") ?? "";
      assert.ok(packDescription.includes(lang === "zh_CN" ? "破坏器" : "Destroyer"), `${pack} ${lang} pack.description must mention Destroyer`);
      for (const key of [`item.${ID}`, `item.${ID}.name`, `tile.${ID}.name`, `entity.${ID}.name`]) {
        assert.equal(entries.get(key), lang === "zh_CN" ? "放置器" : "Placer", `${pack} ${lang} original ${key}`);
      }
    }
  }
});

check("16 张原创位图均可解码、尺寸正确且不是空白图", () => {
  const images = diskNames.filter((name) => name.endsWith(".png"));
  assert.equal(images.length, 16);
  for (const name of images) {
    const png = PNG.sync.read(readFileSync(join(DIST, name)));
    let expected;
    if (name.endsWith("/pack_icon.png")) expected = [128, 128];
    else if (name.includes("/textures/blocks/")) expected = [16, 16];
    else expected = [32, 32];
    assert.deepEqual([png.width, png.height], expected, name);
    assert.equal(png.data.length, png.width * png.height * 4);
    const colours = new Set();
    for (let index = 0; index < png.data.length; index += 4) {
      colours.add(png.data.readUInt32LE(index));
    }
    assert.ok(colours.size >= 4, `${name} appears blank or single-colour`);
  }
});

check("破坏器的徒手掉落和破坏音效已打包", () => {
  const bundle = readDist(`${BP}/scripts/placer.js`);
  assert.match(bundle, /generateLootFromBlock\(target\)/);
  assert.match(bundle, /function breakingSoundFor\(/);
  assert.match(bundle, /playDestroyerBreakSound\(dimension, center, plan\.targetTypeId\)/);
  for (const event of ["dig.wood", "dig.gravel", "dig.stone", "random.glass", "break.amethyst_block"]) {
    assert.ok(bundle.includes(`"${event}"`), `missing breaking sound ${event}`);
  }
});

check("打包脚本包含已实现的注册、朝向适配、调度与漏斗桥接代码", () => {
  const bundle = readDist(`${BP}/scripts/placer.js`);
  assert.match(bundle, /function placementSoundFor\(/);
  assert.doesNotMatch(bundle, /block\.dispenser\.launch/);
  assert.match(bundle, /["']mineblyat:destroyer["']/, "bundle must actually contain the mineblyat:destroyer identifier");
  const buildSource = read(join(ADDON, "scripts", "build.mjs"));
  const orderMatch = /^const moduleOrder = (\[[^\n]+\]);$/m.exec(buildSource);
  assert.ok(orderMatch, "build.mjs moduleOrder declaration not found");
  const moduleOrder = JSON.parse(orderMatch[1]);
  const expectedOrder = [
    "directions.js", "expansion.js", "agriculture.js", "registry.js", "controller.js", "hopper.js",
    "placementSounds.js", "destroyer.js", "main.js",
  ];
  assert.deepEqual(
    moduleOrder,
    expectedOrder,
    "build.mjs moduleOrder must contain all nine modules, with destroyer.js required between placementSounds.js and main.js",
  );
  const owners = new Map();
  for (const compiledName of moduleOrder) {
    const sourceName = compiledName.replace(/\.js$/, ".ts");
    for (const name of runtimeDeclarations(read(join(ADDON, "src", sourceName)))) {
      assert.ok(!owners.has(name), `duplicate top-level runtime name ${name} in ${owners.get(name)} and ${sourceName}`);
      owners.set(name, sourceName);
    }
  }

  const mainSource = read(join(ADDON, "src", "main.ts"));
  const hopperImport = /import\s*\{([^}]*)\}\s*from\s*"\.\/hopper\.js";/.exec(mainSource);
  assert.ok(hopperImport, "main.ts must import the hopper bridge");
  const runtimeHopperImports = hopperImport[1]
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "" && !entry.startsWith("type "));
  assert.ok(runtimeHopperImports.includes("HopperTransferService"), "main.ts must runtime-import HopperTransferService");
  for (const name of runtimeHopperImports) {
    assert.match(name, /^[A-Za-z_$][\w$]*$/, `main.ts hopper runtime import must not use an alias: ${name}`);
    assert.match(
      bundle,
      new RegExp(`^(?:class|function|const|let|var|enum)\\s+${name}\\b`, "m"),
      `main.ts runtime import ${name} has no matching top-level declaration in the bundle`,
    );
  }
  assert.match(bundle, /^class HopperTransferService\b[^\n]*\{/m, "bundle must define class HopperTransferService");
  assert.match(bundle, /\bnew HopperTransferService\b/, "main runtime must construct HopperTransferService by its direct name");

  for (const token of [
    `"${CUSTOM_COMPONENT}"`,
    "registerCustomComponent",
    "beforeOnPlayerPlace",
    "openingTowardPlayer",
    "runTimeout",
    "clearRun",
    "entityCollisionQuery",
    "excludeTypes",
    'minecraft:xp_orb',
    "minecraft:hopper",
    "toggle_bit",
    "hopperAcceptsIncoming",
    "onTick",
    "hopperTransfers.tick",
    "class RedstoneController",
    "class DestroyerController extends RedstoneController",
    "generateLootFromBlock",
    "decideToolWear",
  ]) {
    assert.ok(bundle.includes(token), `bundle missing ${token}`);
  }
  assert.ok(!bundle.includes("from \"./"), "bundle still contains unbundled relative imports");
  const sourceBlock = read(join(PACKS, BP, "blocks", "placer.json"));
  assert.deepEqual(JSON.parse(readDist(`${BP}/blocks/placer.json`)), JSON.parse(sourceBlock), "built block is stale");
});

check("源码核心规则在打包产物中可见", () => {
  const bundle = readDist(`${BP}/scripts/placer.js`);
  for (const token of [
    "previousPowerLevel !== 0",
    "removeBlockIfMatches",
    "consumeOne",
    "hasEntityCollision",
    "mending",
    "PLACER_INVENTORY_SIZE",
    "PLACER_DELAY_TICKS",
    "ENTITY_COLLISION_QUERY_RADIUS",
    "maxDistance: ENTITY_COLLISION_QUERY_RADIUS",
    "HOPPER_OUTGOING_SPEC",
    "HOPPER_INCOMING_SPECS",
    "HOPPER_MAX_TRANSFERS_PER_NEIGHBOUR",
    "tryTransferOne",
  ]) {
    assert.ok(bundle.includes(token), `bundle missing rule token ${token}`);
  }
});

const failed = results.filter((result) => !result.ok);
for (const result of results) {
  if (result.ok) console.log(`[placer verify] PASS  ${result.name}`);
  else console.log(`[placer verify] FAIL  ${result.name}\n    ${result.detail}`);
}
if (failed.length === 0) {
  const archiveBytes = readFileSync(ARCHIVE);
  const bundleBytes = Buffer.from(archiveEntries[`${BP}/scripts/placer.js`]);
  console.log(`[placer verify] ${results.length}/${results.length} checks passed`);
  console.log(`[placer verify] archive ${archiveNames.length} files, ${archiveBytes.length} bytes, sha256 ${sha256(archiveBytes)}`);
  console.log(`[placer verify] bundle ${bundleBytes.length} bytes, sha256 ${sha256(bundleBytes)}`);
} else {
  console.error(`[placer verify] ${failed.length} of ${results.length} checks FAILED`);
  process.exitCode = 1;
}
