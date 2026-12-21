#!/usr/bin/env node
/**
 * Build a self-contained Bedrock add-on.
 *
 * 1. Bundle src/main.ts and its TypeScript modules with the pinned esbuild.
 *    Only the Bedrock @minecraft/server and @minecraft/server-ui imports stay
 *    external; relative modules are resolved by esbuild without globals or Node APIs.
 * 2. Inject the project license and the root THIRD_PARTY_NOTICES.md into both packs.
 * 3. Assemble the two pack folders and archive in a fresh staging directory.
 * 4. Publish the complete staging directory to dist/ (default) or a fresh
 *    addon/dist-check-<digits>/ selected with PLACER_OUT.
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import { zipSync } from "fflate";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const OUTPUT_NAME_PATTERN = /^dist-check-[0-9]+$/;
const PROJECT_LICENSE = "PolyForm-Noncommercial-1.0.0";
const REQUIRED_NOTICE = "Required Notice: Copyright (c) 2026 CreationTV";
const BUNDLE_NAME = "placer.js";
const NOTICE_PACKAGES = [
  ["@minecraft/server", "2.10.0", "MIT"],
  ["@minecraft/server-ui", "2.2.0", "MIT"],
  ["@minecraft/common", "1.3.0", "MIT"],
  ["@minecraft/vanilla-data", "1.26.50", "MIT"],
  ["esbuild", "0.28.2", "MIT"],
  ["fflate", "0.8.2", "MIT"],
  ["pngjs", "7.0.0", "MIT"],
  ["typescript", "5.8.3", "Apache-2.0"],
  ["@types/node", "22.15.3", "MIT"],
  ["@types/pngjs", "6.0.5", "MIT"],
  ["undici-types", "6.21.0", "MIT"],
];

function fail(message) {
  throw new Error(`[placer build] ${message}`);
}

function pathExistsNoFollow(path) {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

function normalizeText(content) {
  return content.replace(/\r\n?/g, "\n").trimEnd() + "\n";
}

function readPackageJson(directory) {
  return assertJsonFile(join(directory, "package.json"));
}

function assertJsonFile(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`invalid JSON in ${relative(root, file)}: ${error.message}`);
  }
}

// PLACER_OUT is intentionally a single validated segment, never a free-form path.
const requestedOutput = process.env.PLACER_OUT;
let outputName = "dist";
if (requestedOutput !== undefined) {
  if (!OUTPUT_NAME_PATTERN.test(requestedOutput)) {
    fail("PLACER_OUT must be unset (default dist) or exactly dist-check-<digits>, for example dist-check-1");
  }
  outputName = requestedOutput;
}
const outDir = resolve(root, outputName);
if (dirname(outDir) !== root) fail("build output must stay directly inside the addon directory");
const freshCheckOutput = requestedOutput !== undefined;
if (freshCheckOutput && pathExistsNoFollow(outDir)) {
  fail(`PLACER_OUT target already exists; choose a fresh dist-check-<digits> directory: ${outputName}`);
}

const packsDir = join(root, "packs");
// ZIP stores local wall-clock time. Preserve the tested archive in every timezone.
const FIXED_MTIME = new Date(2026, 0, 1, 8, 0, 0);

const projectPackage = readPackageJson(root);
const addonVersion = projectPackage.version;
if (typeof addonVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(addonVersion)) {
  fail(`package.json has an invalid version: ${String(addonVersion)}`);
}
if (projectPackage.license !== PROJECT_LICENSE) {
  fail(`package.json license must be ${PROJECT_LICENSE}`);
}

const projectLicense = normalizeText(readFileSync(join(root, "LICENSE"), "utf8"));
if (!projectLicense.includes(REQUIRED_NOTICE)) {
  fail(`LICENSE must include exactly the required notice: ${REQUIRED_NOTICE}`);
}

/** Read the reviewed project notice; both packs must carry it verbatim. */
function readThirdPartyNotices() {
  const noticePath = join(root, "THIRD_PARTY_NOTICES.md");
  if (!existsSync(noticePath) || !statSync(noticePath).isFile()) {
    fail("missing THIRD_PARTY_NOTICES.md at the repository root; it is required in both packs");
  }
  const notice = normalizeText(readFileSync(noticePath, "utf8"));
  if (!notice.includes(REQUIRED_NOTICE) || !notice.includes("not OSI-approved open source software")) {
    fail("THIRD_PARTY_NOTICES.md is missing the project source-available licensing statement");
  }
  const noticeFlat = notice.replace(/\s+/g, " ");
  const requiredStatements = [
    `More Functional block ${addonVersion} is source-available software, not OSI-approved open source software.`,
    "Releases up to and including version 1.3.0 were previously published under the MIT License.",
    "The rights already granted under the MIT License for those releases and copies remain in effect.",
    "2. RUNTIME PLATFORM MODULES (EXTERNAL)",
    "3. BUILD AND TEST TOOLS (DEVELOPMENT ONLY)",
    "4. LICENSE TEXTS AND THIRD-PARTY NOTICES",
    "5. ENHANCED CRAFTER RECIPE AND TAG DATA SOURCES",
    "(c) Mojang AB. All rights reserved.",
    "This source is NOT MIT-licensed.",
    "Creative Commons Attribution 4.0 International License",
  ];
  for (const statement of requiredStatements) {
    if (!noticeFlat.includes(statement)) fail(`THIRD_PARTY_NOTICES.md is missing required statement: ${statement}`);
  }
  // Reject drift between installed package metadata and the reviewed root disclosure.
  for (const [name, version, license] of NOTICE_PACKAGES) {
    const installed = readPackageJson(join(root, "node_modules", ...name.split("/")));
    if (installed.version !== version || installed.license !== license) {
      fail(`third-party package ${name} is ${String(installed.version)} (${String(installed.license)}), expected ${version} (${license}); review THIRD_PARTY_NOTICES.md before building`);
    }
    const disclosure = `- ${name} ${version} - ${license} License\n`;
    if (!notice.includes(disclosure)) fail(`THIRD_PARTY_NOTICES.md is missing package disclosure: ${disclosure.trim()}`);
  }
  for (const text of [
    "Permission is hereby granted, free of charge, to any person obtaining a copy",
    "Apache License",
    "Version 2.0, January 2004",
    "---- typescript 5.8.3 - ThirdPartyNoticeText.txt (Apache-2.0) ----",
  ]) {
    if (!notice.includes(text)) fail(`THIRD_PARTY_NOTICES.md is missing bundled license text: ${text}`);
  }
  if (notice.length <= 50000) fail("THIRD_PARTY_NOTICES.md is unexpectedly short; expected full third-party license texts");
  return notice;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0) {
    fail(`${command} ${args.join(" ")} exited with status ${String(result.status)}`);
  }
  return result;
}

function toPosix(path) {
  return path.split(sep).join("/");
}

function listFiles(directory, base = directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isSymbolicLink()) fail(`symlinks are not allowed in a server add-on: ${full}`);
    if (entry.isDirectory()) files.push(...listFiles(full, base));
    else if (entry.isFile()) files.push({ full, relative: toPosix(relative(base, full)) });
    else fail(`unsupported directory entry: ${full}`);
  }
  return files.sort((a, b) => a.relative.localeCompare(b.relative));
}

// ---------------------------------------------------------------------------
// 1. Bundle TypeScript with pinned esbuild
// ---------------------------------------------------------------------------
console.log("[placer build] bundling TypeScript with esbuild 0.28.2");
const banner = [
  "// Generated by scripts/build.mjs. Edit src/*.ts and rebuild instead of editing this file.",
  `// More Functional block ${addonVersion} - Minecraft Bedrock 26.51 (BDS 1.26.51.1).`,
  `// License: ${PROJECT_LICENSE}. ${REQUIRED_NOTICE}.`,
].join("\n");
let buildResult;
try {
  buildResult = await esbuild({
    absWorkingDir: root,
    entryPoints: [join(root, "src", "main.ts")],
    outfile: join(root, "scripts", BUNDLE_NAME),
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2020",
    external: ["@minecraft/server", "@minecraft/server-ui"],
    banner: { js: banner },
    charset: "utf8",
    legalComments: "none",
    treeShaking: true,
    minify: false,
    sourcemap: false,
    metafile: true,
    logLevel: "silent",
  });
} catch (error) {
  const details = error?.errors?.length
    ? error.errors.map((item) => `${item.location?.file ?? "src"}:${item.location?.line ?? 0}:${item.location?.column ?? 0} ${item.text}`).join("; ")
    : error?.message ?? String(error);
  fail(`esbuild failed: ${details}`);
}
const outputFiles = buildResult.outputFiles ?? [];
const jsOutput = outputFiles.find((file) => file.path.endsWith(".js"));
if (outputFiles.length !== 1 || jsOutput === undefined) fail("esbuild must produce exactly one JavaScript bundle");
let bundle = jsOutput.text;
if (!bundle.endsWith("\n")) bundle += "\n";

const metaOutputs = Object.values(buildResult.metafile?.outputs ?? {});
if (metaOutputs.length !== 1) fail("esbuild metafile must describe exactly one bundle output");
const allowedExternalImports = new Set(["@minecraft/server", "@minecraft/server-ui"]);
const observedExternalImports = new Set();
for (const imported of metaOutputs[0].imports ?? []) {
  if (!imported.external || !allowedExternalImports.has(imported.path)) {
    fail(`unexpected import in bundle: ${imported.path} (${imported.kind})`);
  }
  observedExternalImports.add(imported.path);
}
if (!observedExternalImports.has("@minecraft/server")) fail("bundle does not import @minecraft/server");
if (/require\(|process\.|node:/.test(bundle)) fail("bundle contains a non-Bedrock runtime reference");
if (/\bfrom\s+["']\.{1,2}\//.test(bundle)) fail("bundle still contains a relative import");

// ---------------------------------------------------------------------------
// 2. Assemble dist/ and inject licenses
// ---------------------------------------------------------------------------
console.log("[placer build] assembling Placer_BP and Placer_RP");
const bpSource = join(packsDir, "Placer_BP");
const rpSource = join(packsDir, "Placer_RP");
for (const [label, source] of [["BP", bpSource], ["RP", rpSource]]) {
  if (!existsSync(source) || !statSync(source).isDirectory()) fail(`missing pack source ${label}: ${source}`);
}
const thirdPartyNotices = readThirdPartyNotices();

// Build into a complete sibling staging directory on the same volume. Nothing in
// the destination is changed until every pack file, script, license and archive is ready.
let stagingDir;
try {
  stagingDir = mkdtempSync(join(root, ".placer-staging-"));
} catch (error) {
  fail(`cannot create the staging directory inside the addon (${error.code ?? error.message}); no existing output was changed`);
}
function cleanupStaging() {
  if (stagingDir === undefined) return;
  try {
    rmSync(stagingDir, { recursive: true, force: true });
  } catch (error) {
    console.warn(`[placer build] could not remove temporary staging directory ${relative(root, stagingDir)}: ${error.message}`);
  }
  stagingDir = undefined;
}
process.once("exit", cleanupStaging);
for (const [source, folder] of [[bpSource, "Placer_BP"], [rpSource, "Placer_RP"]]) {
  for (const file of listFiles(source)) {
    const destination = join(stagingDir, folder, file.relative);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(file.full, destination);
  }
}

const bpDir = join(stagingDir, "Placer_BP");
const rpDir = join(stagingDir, "Placer_RP");
const bpManifest = assertJsonFile(join(bpDir, "manifest.json"));
const rpManifest = assertJsonFile(join(rpDir, "manifest.json"));
const scriptModules = (bpManifest.modules ?? []).filter((module) => module.type === "script");
if (scriptModules.length !== 1) fail("BP manifest must declare exactly one script module");
const expectedEntry = scriptModules[0].entry;
if (typeof expectedEntry !== "string" || !expectedEntry.startsWith("scripts/") ||
    expectedEntry.includes("\\") || expectedEntry.split("/").some((part) => part === "" || part === "." || part === "..")) {
  fail("BP script entry must be a safe path below scripts/");
}
const bundleDestination = join(bpDir, ...expectedEntry.split("/"));
mkdirSync(dirname(bundleDestination), { recursive: true });
writeFileSync(bundleDestination, bundle, "utf8");
// esbuild parsing catches syntax errors; Node's own parser adds a second check
// against the exact emitted bundle before anything is published.
run(process.execPath, ["--check", bundleDestination]);
if (expectedEntry !== `scripts/${BUNDLE_NAME}`) {
  fail(`BP manifest entry ${expectedEntry} disagrees with build output scripts/${BUNDLE_NAME}`);
}

for (const [moduleName, expectedVersion] of [["@minecraft/server", "2.10.0"], ["@minecraft/server-ui", "2.2.0"]]) {
  const dependency = (bpManifest.dependencies ?? []).find((item) => item?.module_name === moduleName);
  if (!dependency || dependency.module_name !== moduleName) fail(`BP manifest is missing the ${moduleName} dependency`);
  const installed = readPackageJson(join(root, "node_modules", ...moduleName.split("/")));
  if (installed.version !== expectedVersion) {
    fail(`expected installed ${moduleName} ${expectedVersion}, found ${String(installed.version)}`);
  }
  if (dependency.version !== installed.version) {
    fail(`BP ${moduleName} version ${dependency.version} differs from installed ${installed.version}`);
  }
  if (projectPackage.devDependencies?.[moduleName] !== installed.version) {
    fail(`package.json devDependencies.${moduleName} must be pinned exactly to ${installed.version}`);
  }
}
if (rpManifest.header?.version === undefined) fail("RP manifest is missing its header version");

// Both packs carry the exact project license and one shared third-party notices file.
for (const directory of [bpDir, rpDir]) {
  writeFileSync(join(directory, "LICENSE.txt"), projectLicense, "utf8");
  writeFileSync(join(directory, "THIRD_PARTY_NOTICES.txt"), thirdPartyNotices, "utf8");
}

// ---------------------------------------------------------------------------
// 3. Zip .mcaddon with deterministic ordering + entry timestamps
// ---------------------------------------------------------------------------
console.log("[placer build] packing the staged More Functional block.mcaddon");
const files = listFiles(stagingDir);
if (files.length === 0) fail("build staging directory is empty");
const archiveEntries = {};
for (const file of files) {
  archiveEntries[file.relative] = [
    new Uint8Array(readFileSync(file.full)),
    { mtime: FIXED_MTIME, level: 9 },
  ];
}
const zipBytes = zipSync(archiveEntries, { level: 9, mtime: FIXED_MTIME });
// Put the archive into staging too, so the final directory rename publishes the
// complete package in one step rather than leaving a half-written destination.
const archivePath = join(outDir, "More Functional block.mcaddon");
writeFileSync(join(stagingDir, "More Functional block.mcaddon"), zipBytes);

if (freshCheckOutput && pathExistsNoFollow(outDir)) {
  fail(`PLACER_OUT target appeared during the build; choose a fresh dist-check-<digits> directory: ${outputName}`);
}
let backupDir;
if (pathExistsNoFollow(outDir)) {
  backupDir = join(root, `.placer-backup-${process.pid}-${Date.now()}`);
  if (pathExistsNoFollow(backupDir)) fail("temporary backup path unexpectedly exists");
  try {
    renameSync(outDir, backupDir);
  } catch (error) {
    fail(`could not move aside the previous ${outputName}; existing output was left untouched: ${error.message}`);
  }
}
try {
  renameSync(stagingDir, outDir);
} catch (error) {
  let restoration = "";
  if (backupDir !== undefined) {
    try {
      renameSync(backupDir, outDir);
      backupDir = undefined;
    } catch (restoreError) {
      const preservedStaging = stagingDir;
      stagingDir = undefined;
      fail(
        `could not publish ${outputName} (${error.message}); previous output remains at ${relative(root, backupDir)} ` +
        `and the complete staging output remains at ${relative(root, preservedStaging)}; restore failed: ${restoreError.message}`,
      );
    }
  }
  restoration = backupDir === undefined && pathExistsNoFollow(outDir) ? " previous output restored" : " previous output unchanged";
  fail(`could not publish ${outputName}${restoration}: ${error.message}`);
}
stagingDir = undefined;
process.removeListener("exit", cleanupStaging);
if (backupDir !== undefined) {
  try {
    rmSync(backupDir, { recursive: true, force: true });
  } catch (error) {
    console.warn(
      `[placer build] new ${outputName} is complete, but the previous-output backup could not be removed: ` +
      `${relative(root, backupDir)} (${error.code ?? error.message})`,
    );
  }
}

const sha256 = createHash("sha256").update(zipBytes).digest("hex");
const bundleSha256 = createHash("sha256").update(bundle, "utf8").digest("hex");
console.log(`[placer build] bundle ${expectedEntry} (${Buffer.byteLength(bundle, "utf8")} bytes, sha256 ${bundleSha256})`);
console.log(`[placer build] external imports: ${[...observedExternalImports].sort().join(", ")}`);
console.log(`[placer build] ${files.length} files + archive -> ${relative(root, archivePath)} (${zipBytes.length} bytes)`);
console.log(`[placer build] mcaddon sha256 ${sha256}`);
