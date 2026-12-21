#!/usr/bin/env node
/**
 * Read-only release verification for the Placer + Destroyer + Enhanced Crafter add-on.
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
const CRAFTER_ID = "mineblyat:enhanced_crafter";
const CUSTOM_COMPONENT = "mineblyat:placer_logic";
const CRAFTER_COMPONENT = "mineblyat:enhanced_crafter";
const FACING = "minecraft:facing_direction";
const FACES = ["north", "south", "east", "west", "up", "down"];
const ADDON_VERSION = "1.4.0";
const PACK_VERSION = [1, 4, 0];
const PROJECT_LICENSE = "PolyForm-Noncommercial-1.0.0";
const REQUIRED_NOTICE = "Required Notice: Copyright (c) 2026 CreationTV";
const PROJECT_LICENSE_SHA256 = "360e5c32b107ee54f313dfc827a560a58cd029317b0eb79d513b154061edc147";
const EXPECTED_UUIDS = {
  bpHeader: "8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d01",
  bpData: "8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d02",
  bpScript: "8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d03",
  rpHeader: "8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d05",
  rpResources: "8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d06",
};
const GENERATED_LICENSE_FILES = new Set([
  `${BP}/LICENSE.txt`,
  `${RP}/LICENSE.txt`,
  `${BP}/THIRD_PARTY_NOTICES.txt`,
  `${RP}/THIRD_PARTY_NOTICES.txt`,
]);
const CRAFTER_FACE_TEXTURES = {
  north: "front",
  south: "back",
  west: "left",
  east: "right",
  up: "top",
  down: "bottom",
};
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
const CRAFTER_UI_TEXTURES = {
  "crafter_close.png": [16, 16],
  "crafter_inventory.png": [16, 16],
  "crafter_lock.png": [16, 16],
  "crafter_put_one.png": [16, 16],
  "crafter_put_stack.png": [16, 16],
  "crafter_slot_disabled.png": [16, 16],
  "crafter_slot_empty.png": [16, 16],
  "crafter_slot_filled.png": [16, 16],
  "crafter_take.png": [16, 16],
  "crafter_unlock.png": [16, 16],
  "mfb_crafter_arrow.png": [16, 16],
  "mfb_crafter_bag.png": [36, 18],
  "mfb_crafter_bag_hover.png": [36, 18],
  "mfb_crafter_bag_pressed.png": [36, 18],
  "mfb_crafter_close.png": [20, 20],
  "mfb_crafter_close_hover.png": [20, 20],
  "mfb_crafter_close_pressed.png": [20, 20],
  "mfb_crafter_lock.png": [38, 46],
  "mfb_crafter_lock_hover.png": [38, 46],
  "mfb_crafter_lock_pressed.png": [38, 46],
  "mfb_crafter_panel.png": [225, 200],
  "mfb_crafter_result.png": [34, 34],
  "mfb_crafter_slot.png": [36, 36],
  "mfb_crafter_slot_hover.png": [36, 36],
  "mfb_crafter_slot_pressed.png": [36, 36],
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
    "scripts/generate-crafter-assets.mjs",
    "src/main.ts",
    "src/destroyer.ts",
    "src/crafter.ts",
    "src/crafterUI.ts",
    "src/crafterRecipes.ts",
    "src/crafting/data.ts",
    "src/crafting/engine.ts",
    "src/crafting/index.ts",
    "src/crafterRuntime.ts",
    "tests/destroyer.test.ts",
    "tests/crafterUI.test.ts",
    "tests/crafterRecipes.test.ts",
    "tests/crafting.test.ts",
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
    if (name !== `${BP}/scripts/placer.js` && !GENERATED_LICENSE_FILES.has(name)) {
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
    assert.equal(manifest.metadata.license, PROJECT_LICENSE, `${label} metadata.license`);
  }
  assert.equal(bp.header.uuid, EXPECTED_UUIDS.bpHeader, "BP header UUID must stay stable");
  assert.equal(bp.modules.find((m) => m.type === "data").uuid, EXPECTED_UUIDS.bpData, "BP data module UUID must stay stable");
  assert.equal(bp.modules.find((m) => m.type === "script").uuid, EXPECTED_UUIDS.bpScript, "BP script module UUID must stay stable");
  assert.equal(rp.header.uuid, EXPECTED_UUIDS.rpHeader, "RP header UUID must stay stable");
  assert.equal(rp.modules.find((m) => m.type === "resources").uuid, EXPECTED_UUIDS.rpResources, "RP resources module UUID must stay stable");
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
  assert.ok(
    bp.dependencies.some((d) => d.module_name === "@minecraft/server-ui" && d.version === "2.2.0"),
    "BP must depend on @minecraft/server-ui 2.2.0",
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
  const sourceJsonFiles = [...listFiles(join(PACKS, BP), BP), ...listFiles(join(PACKS, RP), RP)]
    .filter((name) => name.endsWith(".json"))
    .sort();
  assert.deepEqual(jsonFiles, sourceJsonFiles, "the packaged JSON file set must match the editable packs");
  for (const name of jsonFiles) {
    jsonDist(name);
    assert.ok(archiveNames.includes(name), `JSON file is not packed: ${name}`);
  }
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

check("Enhanced Crafter 方块使用独立纹理家族、18 格容器与三种状态模型臂", () => {
  const document = jsonDist(`${BP}/blocks/enhanced_crafter.json`);
  assert.deepEqual(Object.keys(document).sort(), ["format_version", "minecraft:block"]);
  assert.equal(document.format_version, "1.26.50");
  const cb = document["minecraft:block"];
  assert.deepEqual(Object.keys(cb).sort(), ["components", "description", "permutations"]);
  assert.equal(cb.description.identifier, CRAFTER_ID);
  assert.deepEqual(cb.description.menu_category, { category: "items" });
  assert.deepEqual(cb.description.traits, block.description.traits, "Enhanced Crafter must reuse Placer placement traits");
  assert.deepEqual(
    cb.description.states,
    { "mineblyat:triggered": [false, true], "mineblyat:crafting": [false, true] },
    "Enhanced Crafter must expose the triggered and crafting block states",
  );
  assert.deepEqual(cb.permutations, block.permutations, "Enhanced Crafter must reuse all six placement permutations");

  const cc = cb.components;
  assert.deepEqual(
    Object.keys(cc).sort(),
    [
      "minecraft:block_entity",
      "minecraft:collision_box",
      "minecraft:destructible_by_explosion",
      "minecraft:destructible_by_mining",
      "minecraft:geometry",
      "minecraft:loot",
      "minecraft:material_instances",
      "minecraft:redstone_consumer",
      "minecraft:selection_box",
      "minecraft:sound",
      "minecraft:tags",
      "minecraft:tick",
      CRAFTER_COMPONENT,
    ].sort(),
  );
  const fullBox = { origin: [-8, 0, -8], size: [16, 16, 16] };
  assert.deepEqual(cc["minecraft:collision_box"], fullBox);
  assert.deepEqual(cc["minecraft:selection_box"], fullBox);
  assert.deepEqual(cc["minecraft:geometry"], {
    identifier: "geometry.mineblyat_enhanced_crafter",
    bone_visibility: {
      base: "true",
      active: "q.block_state('mineblyat:triggered')",
      crafting: "q.block_state('mineblyat:crafting')",
    },
  });
  assert.deepEqual(cc["minecraft:block_entity"], {
    dynamic_properties: true,
    container: { slot_count: 18 },
  });
  assert.deepEqual(cc["minecraft:destructible_by_mining"], {
    seconds_to_destroy: 2.25,
    item_specific_speeds: [
      { item: { tags: "q.all_tags('minecraft:is_pickaxe', 'minecraft:wooden_tier')" }, destroy_speed: 1.15 },
      { item: { tags: "q.all_tags('minecraft:is_pickaxe', 'minecraft:stone_tier')" }, destroy_speed: 0.6 },
      { item: { tags: "q.all_tags('minecraft:is_pickaxe', 'minecraft:copper_tier')" }, destroy_speed: 0.45 },
      { item: { tags: "q.all_tags('minecraft:is_pickaxe', 'minecraft:iron_tier')" }, destroy_speed: 0.4 },
      { item: { tags: "q.all_tags('minecraft:is_pickaxe', 'minecraft:golden_tier')" }, destroy_speed: 0.2 },
      { item: { tags: "q.all_tags('minecraft:is_pickaxe', 'minecraft:diamond_tier')" }, destroy_speed: 0.3 },
      { item: { tags: "q.all_tags('minecraft:is_pickaxe', 'minecraft:netherite_tier')" }, destroy_speed: 0.25 },
    ],
  });
  assert.deepEqual(cc["minecraft:destructible_by_explosion"], { explosion_resistance: 3.5 });
  assert.equal(cc["minecraft:loot"], "loot_tables/blocks/enhanced_crafter.json");
  assert.deepEqual(cc["minecraft:sound"], { sound: "stone" });
  assert.deepEqual(cc["minecraft:redstone_consumer"], { min_power: 0, propagates_power: true });
  assert.deepEqual(cc["minecraft:tick"], { interval_range: [8, 8], looping: true });
  assert.deepEqual(cc[CRAFTER_COMPONENT], {}, "custom component binding must be an empty component object");
  assert.deepEqual(cc["minecraft:tags"], ["minecraft:is_pickaxe_item_destructible"]);

  const instances = cc["minecraft:material_instances"];
  const expectedMaterialKeys = ["*"];
  for (const mode of ["", "active_", "crafting_"]) {
    for (const face of FACES) expectedMaterialKeys.push(`${mode}${face}`);
  }
  assert.deepEqual(Object.keys(instances).sort(), expectedMaterialKeys.sort());
  assert.deepEqual(instances["*"], {
    texture: "enhanced_crafter_right",
    render_method: "opaque",
    ambient_occlusion: 1,
    face_dimming: true,
  });
  for (const mode of ["", "active_", "crafting_"]) {
    for (const face of FACES) {
      const materialKey = `${mode}${face}`;
      const shortTexture = `enhanced_crafter_${mode}${CRAFTER_FACE_TEXTURES[face]}`;
      assert.equal(instances[materialKey].texture, shortTexture, `wrong Enhanced Crafter texture short-name for ${materialKey}`);
      assert.deepEqual(instances[materialKey], {
        texture: shortTexture,
        render_method: "opaque",
        ambient_occlusion: 1,
        face_dimming: true,
      });
    }
  }

  const terrain = jsonDist(`${RP}/textures/terrain_texture.json`);
  assert.equal(terrain.texture_name, "atlas.terrain");
  const originalTerrainKeys = Object.keys(terrain.texture_data).filter((key) => !key.startsWith("enhanced_crafter_"));
  assert.equal(originalTerrainKeys.length, 12, "original Placer and Destroyer terrain texture entries must remain");
  for (const face of FACES) {
    const baseKey = `enhanced_crafter_${CRAFTER_FACE_TEXTURES[face]}`;
    const basePath = `textures/blocks/${baseKey}`;
    assert.deepEqual(terrain.texture_data[baseKey], { textures: basePath }, `terrain entry ${baseKey}`);
    assert.equal(instances[face].texture, baseKey);
    assert.ok(archiveNames.includes(`${RP}/${basePath}.png`), `Enhanced Crafter base texture not packed: ${basePath}`);
    for (const mode of ["active", "crafting"]) {
      const stateKey = `enhanced_crafter_${mode}_${CRAFTER_FACE_TEXTURES[face]}`;
      const statePath = `textures/blocks/${stateKey}`;
      assert.deepEqual(
        terrain.texture_data[stateKey],
        { textures: statePath },
        `terrain state entry ${stateKey} must directly reference its own finished PNG`,
      );
      assert.equal(typeof terrain.texture_data[stateKey].textures, "string", `terrain state entry ${stateKey} must not use an object tint`);
      assert.notEqual(statePath, basePath, `terrain state entry ${stateKey} must not reuse the neutral base PNG`);
      assert.equal(instances[`${mode}_${face}`].texture, stateKey);
      assert.ok(archiveNames.includes(`${RP}/${statePath}.png`), `Enhanced Crafter local-light texture not packed: ${statePath}`);
    }
  }
  // Pixel comparison against the neutral face: only the redstone ramp may
  // change, and each ramp color must move to its exact active/crafting color.
  const litRamps = {
    active: new Map([
      [0x2d090d, 0x6e1116],
      [0x471015, 0xb51c1b],
      [0x641617, 0xec3323],
      [0x811b18, 0xff6b3e],
    ]),
    crafting: new Map([
      [0x2d090d, 0x8f1718],
      [0x471015, 0xdf2a1e],
      [0x641617, 0xff6b37],
      [0x811b18, 0xffe2a0],
    ]),
  };
  const rgbAt = (png, offset) => (png.data[offset] << 16) | (png.data[offset + 1] << 8) | png.data[offset + 2];
  for (const face of FACES) {
    const basePng = PNG.sync.read(readFileSync(join(DIST, RP, "textures", "blocks", `enhanced_crafter_${CRAFTER_FACE_TEXTURES[face]}.png`)));
    for (const mode of ["active", "crafting"]) {
      const stateKey = `enhanced_crafter_${mode}_${CRAFTER_FACE_TEXTURES[face]}`;
      const statePng = PNG.sync.read(readFileSync(join(DIST, RP, "textures", "blocks", `${stateKey}.png`)));
      let litPixels = 0;
      for (let offset = 0; offset < basePng.data.length; offset += 4) {
        const baseColour = rgbAt(basePng, offset);
        const expected = litRamps[mode].get(baseColour) ?? baseColour;
        assert.equal(
          rgbAt(statePng, offset),
          expected,
          `${stateKey} may only light its redstone pixels; mismatch at pixel ${offset / 4}`,
        );
        if (expected !== baseColour) litPixels += 1;
      }
      assert.ok(litPixels > 0, `${stateKey} has no lit redstone pixels`);
    }
  }

  const crafterGeometryPath = `${RP}/models/entity/enhanced_crafter.geo.json`;
  assert.ok(archiveNames.includes(crafterGeometryPath), "Enhanced Crafter geometry is not packed");
  const crafterGeometry = jsonDist(crafterGeometryPath);
  assert.equal(crafterGeometry.format_version, "1.12.0");
  assert.equal(crafterGeometry["minecraft:geometry"].length, 1);
  const geo = crafterGeometry["minecraft:geometry"][0];
  assert.deepEqual(geo.description, {
    identifier: "geometry.mineblyat_enhanced_crafter",
    texture_width: 16,
    texture_height: 16,
    visible_bounds_width: 2,
    visible_bounds_height: 2.5,
    visible_bounds_offset: [0, 0.75, 0],
  });
  assert.ok(!Object.hasOwn(geo.description, "bone_visibility"), "geometry bone_visibility belongs in the BP block definition");
  assert.notEqual(geo.description.identifier, rpGeometry["minecraft:geometry"][0].description.identifier);
  assert.notEqual(geo.description.identifier, "geometry.mineblyat_destroyer");
  assert.deepEqual(geo.bones.map((bone) => bone.name), ["base", "active", "crafting"]);
  const boneLayouts = [
    { mode: "", origin: [-8, 0, -8], size: [16, 16, 16] },
    { mode: "active", origin: [-8.04, -0.04, -8.04], size: [16.08, 16.08, 16.08] },
    { mode: "crafting", origin: [-8.08, -0.08, -8.08], size: [16.16, 16.16, 16.16] },
  ];
  for (let index = 0; index < boneLayouts.length; index += 1) {
    const { mode, origin, size } = boneLayouts[index];
    const bone = geo.bones[index];
    assert.deepEqual(bone.pivot, [0, 0, 0], `${bone.name} bone pivot`);
    assert.equal(bone.cubes.length, 1, `${bone.name} must contain exactly one cube`);
    const cube = bone.cubes[0];
    assert.deepEqual(cube.origin, origin, `${bone.name} cube origin`);
    assert.deepEqual(cube.size, size, `${bone.name} cube size`);
    assert.deepEqual(cube.pivot, [0, 8, 0], `${bone.name} cube pivot`);
    assert.deepEqual(Object.keys(cube.uv).sort(), [...FACES].sort());
    const prefix = mode === "" ? "" : `${mode}_`;
    for (const face of FACES) {
      const materialKey = `${prefix}${face}`;
      assert.deepEqual(cube.uv[face], { material_instance: materialKey, uv: [0, 0], uv_size: [16, 16] });
      assert.ok(instances[materialKey], `geometry material ${materialKey} has no block material instance`);
      assert.ok(Object.hasOwn(terrain.texture_data, instances[materialKey].texture));
    }
  }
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
  assert.deepEqual(Object.keys(itemAtlas.texture_data).sort(), ["destroyer_icon", "enhanced_crafter_icon", "placer_icon"]);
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

check("Enhanced Crafter 的物品、配方、掉落表、物品图标与中英文文本相互匹配", () => {
  const item = jsonDist(`${BP}/items/enhanced_crafter.json`);
  assert.deepEqual(item, {
    format_version: "1.26.50",
    "minecraft:item": {
      description: { identifier: CRAFTER_ID, menu_category: { category: "items" } },
      components: {
        "minecraft:icon": "enhanced_crafter_icon",
        "minecraft:display_name": { value: `item.${CRAFTER_ID}.name` },
        "minecraft:max_stack_size": 64,
        "minecraft:block_placer": { block: CRAFTER_ID, replace_block_item: true },
      },
    },
  });
  const itemAtlas = jsonDist(`${RP}/textures/item_texture.json`);
  assert.equal(itemAtlas.texture_name, "atlas.items");
  assert.deepEqual(Object.keys(itemAtlas.texture_data).sort(), ["destroyer_icon", "enhanced_crafter_icon", "placer_icon"]);
  assert.deepEqual(itemAtlas.texture_data.enhanced_crafter_icon, { textures: "textures/items/enhanced_crafter_icon" });
  assert.ok(archiveNames.includes(`${RP}/textures/items/enhanced_crafter_icon.png`), "Enhanced Crafter item icon texture is not packed");

  const ingredients = {
    C: { item: "minecraft:copper_ingot" },
    T: { item: "minecraft:crafting_table" },
    R: { item: "minecraft:redstone" },
    D: { item: "minecraft:dropper" },
  };
  assert.deepEqual(jsonDist(`${BP}/recipes/enhanced_crafter.json`), {
    format_version: "1.20.10",
    "minecraft:recipe_shaped": {
      description: { identifier: CRAFTER_ID },
      tags: ["crafting_table"],
      pattern: ["CCC", "CTC", "RDR"],
      key: ingredients,
      unlock: Object.values(ingredients),
      result: { item: CRAFTER_ID, count: 1 },
    },
  });

  assert.deepEqual(jsonDist(`${BP}/loot_tables/blocks/enhanced_crafter.json`), {
    pools: [{ rolls: 1, entries: [{ type: "item", name: CRAFTER_ID, weight: 1 }] }],
  });

  for (const pack of [BP, RP]) {
    for (const lang of ["en_US", "zh_CN"]) {
      const source = readDist(`${pack}/texts/${lang}.lang`);
      const entries = new Map(
        source
          .split(/\r?\n/)
          .filter((line) => line.includes("="))
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
      );
      const expectedName = lang === "zh_CN" ? "增强型合成器" : "Enhanced Crafter";
      for (const key of [`item.${CRAFTER_ID}`, `item.${CRAFTER_ID}.name`, `tile.${CRAFTER_ID}.name`, `entity.${CRAFTER_ID}.name`]) {
        assert.equal(entries.get(key), expectedName, `${pack} ${lang} ${key}`);
      }
      const description = entries.get(`item.${CRAFTER_ID}.description`) ?? "";
      assert.ok(
        description.includes(lang === "zh_CN" ? "合成" : "crafting"),
        `${pack} ${lang} Enhanced Crafter description must explain its crafting purpose`,
      );
      const packDescription = entries.get("pack.description") ?? "";
      assert.ok(
        packDescription.includes(lang === "zh_CN" ? "增强型合成器" : "Enhanced Crafter"),
        `${pack} ${lang} pack.description must mention Enhanced Crafter`,
      );
      assert.equal(entries.get("pack.name"), "More Functional block", `${pack} ${lang} pack.name`);
      assert.equal(jsonDist(`${pack}/manifest.json`).header.name, "More Functional block", `${pack} header name`);
    }
  }
});

check("全部原创位图可解码、尺寸正确且不是空白图，含 Enhanced Crafter UI 贴图", () => {
  const images = diskNames.filter((name) => name.endsWith(".png"));
  const sourceImages = [...listFiles(join(PACKS, BP), BP), ...listFiles(join(PACKS, RP), RP)]
    .filter((name) => name.endsWith(".png"))
    .sort();
  assert.deepEqual(images, sourceImages, "the packaged PNG file set must match the editable packs");
  const uiPrefix = `${RP}/textures/ui/`;
  const uiImages = images.filter((name) => name.startsWith(uiPrefix)).map((name) => name.slice(uiPrefix.length));
  assert.deepEqual(uiImages, Object.keys(CRAFTER_UI_TEXTURES).sort(), "the Enhanced Crafter UI texture set is incomplete or has unexpected files");
  for (const name of images) {
    const png = PNG.sync.read(readFileSync(join(DIST, name)));
    let expected;
    if (name.endsWith("/pack_icon.png")) expected = [128, 128];
    else if (name.includes("/textures/blocks/")) expected = [16, 16];
    else if (name.startsWith(uiPrefix)) expected = CRAFTER_UI_TEXTURES[name.slice(uiPrefix.length)];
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

check("Enhanced Crafter 自定义 UI 定义可解析且引用的贴图全部随包交付", () => {
  const defs = jsonDist(`${RP}/ui/_ui_defs.json`);
  assert.deepEqual(defs, { ui_defs: ["ui/mfb_crafter_ui.json"] }, "the resource pack must include the Enhanced Crafter UI definition");
  assert.ok(archiveNames.includes(`${RP}/ui/mfb_crafter_ui.json`), "mfb_crafter_ui.json is not packed");
  const ui = jsonDist(`${RP}/ui/mfb_crafter_ui.json`);
  assert.equal(ui.namespace, "server_form", "the Enhanced Crafter UI must live in the server_form namespace");
  const textures = new Set();
  const visit = (value) => {
    if (typeof value === "string") {
      if (value.startsWith("textures/ui/")) textures.add(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (value !== null && typeof value === "object") {
      for (const item of Object.values(value)) visit(item);
    }
  };
  visit(ui);
  for (const shortName of [
    "textures/ui/mfb_crafter_panel",
    "textures/ui/mfb_crafter_slot",
    "textures/ui/mfb_crafter_lock",
    "textures/ui/mfb_crafter_bag",
    "textures/ui/mfb_crafter_close",
    "textures/ui/mfb_crafter_close_hover",
    "textures/ui/mfb_crafter_close_pressed",
    "textures/ui/mfb_crafter_result",
    "textures/ui/mfb_crafter_arrow",
  ]) {
    assert.ok(textures.has(shortName), `the Enhanced Crafter UI definition is missing ${shortName}`);
  }
  for (const texture of textures) {
    assert.ok(
      archiveNames.includes(`${RP}/${texture}.png`),
      `the Enhanced Crafter UI references a texture that is not packed: ${texture}`,
    );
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

check("Enhanced Crafter 的实际 UI 与配方模块已编译进产物并由入口注册", () => {
  const bundle = readDist(`${BP}/scripts/placer.js`);
  const functionBody = (name) => {
    const start = bundle.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `bundle missing function ${name}`);
    const end = bundle.indexOf("\n}", start);
    assert.ok(end > start, `could not delimit bundled function ${name}`);
    return bundle.slice(start, end + 2);
  };
  for (const token of [
    CRAFTER_ID,
    "EnhancedCrafterCore",
    "registerEnhancedCrafter",
    "openEnhancedCrafterUi",
    "showCrafterUI",
    "matchCrafterRecipe",
    "defaultRecipeMatcher",
    "createCraftingIndex",
    "matchShaped",
    "CRAFTING_RECIPES",
    "ActionFormData",
    'from "@minecraft/server-ui"',
    "registerCustomComponent",
    "playerInteractWithBlock",
  ]) {
    assert.ok(bundle.includes(token), `bundle missing Enhanced Crafter runtime/UI/recipe token: ${token}`);
  }
  assert.match(
    bundle,
    /import\s*\{\s*ActionFormData\s*\}\s*from\s*"@minecraft\/server-ui";/,
    "the bundled UI must import the real ActionFormData component",
  );
  const presentFormBody = functionBody("presentForm");
  assert.match(presentFormBody, /return await form\.show\(player\);/, "the UI must show its form to the player");
  const runSessionBody = functionBody("runSession");
  assert.match(runSessionBody, /new ActionFormData\(\)/, "the player session must build real ActionFormData pages");
  assert.match(runSessionBody, /await presentForm\(/, "the player session must display those pages");
  const showCrafterUIBody = functionBody("showCrafterUI");
  assert.match(showCrafterUIBody, /void runSession\(player, read, act\)/, "showCrafterUI must start the real player session");
  assert.match(
    bundle,
    /this\.matcher\s*=\s*options\.recipeMatcher\s*\?\?\s*defaultRecipeMatcher;/,
    "EnhancedCrafterCore must default to the bundled recipe matcher",
  );
  const defaultMatcherBody = functionBody("defaultRecipeMatcher");
  assert.match(
    defaultMatcherBody,
    /return matchCrafterRecipe\(grid\);/,
    "defaultRecipeMatcher must call the bundled matchCrafterRecipe",
  );
  assert.match(
    bundle,
    /var crafterIndex = createCraftingIndex\(crafterRecipes, CRAFTING_TAGS\);/,
    "the bundled recipe index must be built from the loaded recipe data",
  );
  const matchShapedBody = functionBody("matchShaped");
  assert.ok(matchShapedBody.length > 100, "the bundled recipe engine must contain a real matchShaped implementation");
  const createIndexBody = functionBody("createCraftingIndex");
  assert.match(createIndexBody, /matchShaped\(/, "the bundled recipe index must use the compiled shaped matcher");
  const openUiBody = functionBody("openEnhancedCrafterUi");
  const createRecordBody = functionBody("createRecord");
  assert.match(
    createRecordBody,
    /record\.core = new EnhancedCrafterCore\(\{[\s\S]*?\bcontainer,\s*metadata,\s*ops: itemOps\b[\s\S]*?\}\);/,
    "the runtime must construct the compiled EnhancedCrafterCore with its container, metadata and item operations",
  );
  assert.match(openUiBody, /const record = ensureController\(block\);/, "the opened UI must obtain the live crafter controller");
  assert.match(openUiBody, /record\.core\.buildView\(playerInventoryAdapter\(player\)\)/, "the UI reader must query the live crafter core");
  assert.match(openUiBody, /record\.core\.applyAction\(action, playerInventoryAdapter\(player\)\)/, "the UI action handler must delegate to the live crafter core");
  assert.match(openUiBody, /showCrafterUI\(player, read, act\);/, "the opened crafter must be connected to the real UI session");
  const registerBody = functionBody("registerEnhancedCrafter");
  assert.match(registerBody, /world\.beforeEvents\.playerInteractWithBlock\.subscribe\(/, "the crafter must subscribe to block interaction");
  assert.match(registerBody, /system\.run\(\(\) => \{[\s\S]*?openEnhancedCrafterUi\(player, block\);/, "block interaction must open the crafter UI on the next tick");
  assert.match(
    registerBody,
    /event\.blockComponentRegistry\.registerCustomComponent\(\s*ENHANCED_CRAFTER_ID,\s*enhancedCrafterComponent\s*\)/,
    "the enhanced crafter must register its own block component",
  );
  assert.match(bundle, /^\s*registerEnhancedCrafter\(\);\s*$/m, "the finished bundle must call registerEnhancedCrafter()");
  const mainSource = read(join(ADDON, "src", "main.ts"));
  assert.match(
    mainSource,
    /import\s*\{[^}]*\bregisterEnhancedCrafter\b[^}]*\}\s*from\s*"\.\/crafterRuntime\.js";/,
    "main.ts must import the real Enhanced Crafter runtime entry",
  );
  assert.match(mainSource, /^\s*registerEnhancedCrafter\(\);\s*$/m, "main.ts must call registerEnhancedCrafter()");
});

check("项目采用 PolyForm 非商业许可，产物随包附带完整许可与第三方声明", () => {
  const rootLicense = read(join(ADDON, "LICENSE")).replace(/\r\n?/g, "\n").trimEnd() + "\n";
  assert.equal(sha256(rootLicense), PROJECT_LICENSE_SHA256, "root LICENSE must be the reviewed PolyForm text plus the required notice");
  assert.ok(rootLicense.startsWith("# PolyForm Noncommercial License 1.0.0\n"), "root LICENSE heading");
  assert.ok(rootLicense.endsWith(`\n\n${REQUIRED_NOTICE}\n`), "root LICENSE required notice");
  const projectPackage = json(join(ADDON, "package.json"));
  assert.equal(projectPackage.license, PROJECT_LICENSE, "package.json license");
  const projectLock = json(join(ADDON, "package-lock.json"));
  assert.equal(projectLock.packages?.[""]?.license, PROJECT_LICENSE, "package-lock root license");
  for (const rel of [`${BP}/manifest.json`, `${RP}/manifest.json`]) {
    assert.equal(jsonDist(rel).metadata?.license, PROJECT_LICENSE, `${rel} metadata.license`);
  }
  const rootNoticePath = join(ADDON, "THIRD_PARTY_NOTICES.md");
  assert.ok(existsSync(rootNoticePath), "project root must contain THIRD_PARTY_NOTICES.md");
  const rootNotice = read(rootNoticePath).replace(/\r\n?/g, "\n").trimEnd() + "\n";
  assert.ok(rootNotice.length > 50000, "root THIRD_PARTY_NOTICES.md is unexpectedly short");

  const requiredIntroduction = [
    "THIRD-PARTY NOTICES",
    "More Functional block 1.4.0",
    "More Functional block 1.4.0 is source-available software, not OSI-approved open source software.",
    "Commercial use is prohibited.",
    "Releases up to and including version 1.3.0 were previously published under the MIT License.",
    "The rights already granted under the MIT License for those releases and copies remain in effect.",
    "The noncommercial license applies to version 1.4.0 and later versions.",
    REQUIRED_NOTICE,
    "2. RUNTIME PLATFORM MODULES (EXTERNAL)",
    "3. BUILD AND TEST TOOLS (DEVELOPMENT ONLY)",
    "4. LICENSE TEXTS AND THIRD-PARTY NOTICES",
  ];
  const requiredPackageLines = [
    "- @minecraft/server 2.10.0 - MIT License",
    "- @minecraft/server-ui 2.2.0 - MIT License",
    "- @minecraft/common 1.3.0 - MIT License",
    "- @minecraft/vanilla-data 1.26.50 - MIT License",
    "- esbuild 0.28.2 - MIT License",
    "- fflate 0.8.2 - MIT License",
    "- pngjs 7.0.0 - MIT License",
    "- typescript 5.8.3 - Apache-2.0 License",
    "- @types/node 22.15.3 - MIT License",
    "- @types/pngjs 6.0.5 - MIT License",
    "- undici-types 6.21.0 - MIT License",
    "supplied by Minecraft Bedrock, not redistributed in this archive",
    "development/test data only; not included in this archive",
  ];
  const requiredLicenseSections = [
    "---- esbuild 0.28.2 - LICENSE.md (MIT) ----",
    "---- fflate 0.8.2 - LICENSE (MIT) ----",
    "---- pngjs 7.0.0 - LICENSE (MIT) ----",
    "---- typescript 5.8.3 - LICENSE.txt (Apache-2.0) ----",
    "---- typescript 5.8.3 - ThirdPartyNoticeText.txt (Apache-2.0) ----",
    "---- @types/node 22.15.3 - LICENSE (MIT) ----",
    "---- @types/pngjs 6.0.5 - LICENSE (MIT) ----",
    "---- undici-types 6.21.0 - LICENSE (MIT) ----",
  ];
  for (const pack of [BP, RP]) {
    const licenseRel = `${pack}/LICENSE.txt`;
    const noticeRel = `${pack}/THIRD_PARTY_NOTICES.txt`;
    assert.ok(archiveNames.includes(licenseRel), `${licenseRel} is not packed`);
    assert.ok(archiveNames.includes(noticeRel), `${noticeRel} is not packed`);
    const license = readDist(licenseRel).replace(/\r\n?/g, "\n");
    assert.equal(license, rootLicense, `${licenseRel} must equal the root project license`);
    assert.equal(sha256(license), PROJECT_LICENSE_SHA256, `${licenseRel} digest`);
    const notice = readDist(noticeRel).replace(/\r\n?/g, "\n");
    assert.equal(notice, rootNotice, `${noticeRel} must be the project root THIRD_PARTY_NOTICES.md`);
    assert.ok(notice.length > 50000, `${noticeRel} is unexpectedly short`);
    const noticeFlat = notice.replace(/\s+/g, " ");
    for (const phrase of requiredIntroduction) {
      assert.ok(noticeFlat.includes(phrase), `${noticeRel} missing licensing statement: ${phrase}`);
    }
    for (const line of requiredPackageLines) {
      assert.ok(notice.includes(`${line}\n`), `${noticeRel} missing package disclosure: ${line}`);
    }
    for (const section of requiredLicenseSections) {
      assert.ok(notice.includes(`${section}\n`), `${noticeRel} missing license section: ${section}`);
    }
    assert.ok(
      notice.includes("Permission is hereby granted, free of charge, to any person obtaining a copy"),
      `${noticeRel} must include the full MIT license text for bundled build tools`,
    );
    assert.ok(
      notice.includes("Apache License") && notice.includes("Version 2.0, January 2004"),
      `${noticeRel} must include the TypeScript Apache-2.0 license text`,
    );
  }
});

check("构建入口用固定版本 esbuild 打 ES 模块包，并保留暂存发布与许可注入", () => {
  const projectPackage = json(join(ADDON, "package.json"));
  assert.equal(projectPackage.devDependencies.esbuild, "0.28.2");
  assert.equal(projectPackage.devDependencies["@minecraft/server"], "2.10.0");
  assert.equal(projectPackage.devDependencies["@minecraft/server-ui"], "2.2.0");
  assert.equal(json(join(ADDON, "node_modules", "esbuild", "package.json")).version, "0.28.2");
  assert.equal(json(join(ADDON, "node_modules", "@minecraft", "server-ui", "package.json")).version, "2.2.0");
  const buildSource = read(join(ADDON, "scripts", "build.mjs"));
  for (const expected of [
    'import { build as esbuild } from "esbuild";',
    "const OUTPUT_NAME_PATTERN = /^dist-check-[0-9]+$/;",
    'const PROJECT_LICENSE = "PolyForm-Noncommercial-1.0.0";',
    "bundle: true,",
    "write: false,",
    'format: "esm",',
    'platform: "neutral",',
    'external: ["@minecraft/server", "@minecraft/server-ui"],',
    'const allowedExternalImports = new Set(["@minecraft/server", "@minecraft/server-ui"]);',
    "stagingDir = mkdtempSync(join(root, \".placer-staging-\"));",
    "renameSync(stagingDir, outDir);",
    'writeFileSync(join(directory, "LICENSE.txt"), projectLicense, "utf8");',
    'writeFileSync(join(directory, "THIRD_PARTY_NOTICES.txt"), thirdPartyNotices, "utf8");',
    'const noticePath = join(root, "THIRD_PARTY_NOTICES.md");',
    'function readThirdPartyNotices() {',
    'const thirdPartyNotices = readThirdPartyNotices();',
    'run(process.execPath, ["--check", bundleDestination]);',
    "const FIXED_MTIME = new Date(2026, 0, 1, 8, 0, 0);",
  ]) {
    assert.ok(buildSource.includes(expected), `build.mjs missing esbuild/licensing requirement: ${expected}`);
  }
  assert.ok(!buildSource.includes("moduleOrder"), "build.mjs must rely on esbuild module resolution, not manual moduleOrder concatenation");
  assert.ok(!buildSource.includes('from "typescript"'), "build.mjs must not concatenate TypeScript transpile output by hand");
});

check("打包产物包含已实现的注册、朝向适配、调度与漏斗桥接代码", () => {
  const bundle = readDist(`${BP}/scripts/placer.js`);
  assert.match(bundle, /function placementSoundFor\(/);
  assert.doesNotMatch(bundle, /block\.dispenser\.launch/);
  assert.match(bundle, /["']mineblyat:destroyer["']/, "bundle must actually contain the mineblyat:destroyer identifier");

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
  assert.match(bundle, /^var HopperTransferService = class\b[^\n]*\{/m, "bundle must define class HopperTransferService");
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
    "var RedstoneController = class",
    "var DestroyerController = class extends RedstoneController",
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
