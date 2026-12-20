#!/usr/bin/env node
/**
 * Build a self-contained Bedrock add-on.
 *
 * 1. Compile TypeScript with the pinned compiler.
 * 2. Inline the small generated ES modules into one Bedrock script entry.
 *    (No globals, no Node APIs, only the @minecraft/server import remains.)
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
import { tmpdir } from "node:os";
import { dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const OUTPUT_NAME_PATTERN = /^dist-check-[0-9]+$/;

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

// Compile generated JavaScript into a fresh temporary directory. No stale
// compiler output can leak into the bundle, and restricted Windows runners that
// lock files under build/ can still rebuild cleanly.
const compiledDir = mkdtempSync(join(tmpdir(), "placer-tsc-"));
const packsDir = join(root, "packs");
// ZIP stores local wall-clock time. Preserve the tested archive in every timezone.
const FIXED_MTIME = new Date(2026, 0, 1, 8, 0, 0);
const BUNDLE_NAME = "placer.js";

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

function assertJsonFile(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`invalid JSON in ${relative(root, file)}: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// 1. TypeScript
// ---------------------------------------------------------------------------
console.log("[placer build] compiling TypeScript");
const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
if (!existsSync(tsc)) fail("TypeScript is missing; run npm install first");
run(process.execPath, [tsc, "-p", join(root, "tsconfig.json"), "--outDir", compiledDir]);

// ---------------------------------------------------------------------------
// 2. Bundle generated ESM files
// ---------------------------------------------------------------------------
const moduleOrder = ["directions.js", "expansion.js", "agriculture.js", "registry.js", "controller.js", "hopper.js", "placementSounds.js", "destroyer.js", "main.js"];
const externalImports = [];
const bodies = [];

for (const filename of moduleOrder) {
  const file = join(compiledDir, filename);
  if (!existsSync(file)) fail(`missing compiler output: ${relative(root, file)}`);
  const lines = readFileSync(file, "utf8").replace(/\r\n/g, "\n").split("\n");
  const body = [];
  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index];
    const trimmed = line.trim();
    if (/^import\b/.test(trimmed)) {
      // tsc emits one single-line import per module with our source style.
      const match = /^import \{.*\} from "([^"]+)";$/.exec(trimmed);
      if (!match) fail(`unexpected import shape in ${filename}:${index + 1}: ${trimmed}`);
      if (match[1].startsWith("@minecraft/")) externalImports.push(trimmed);
      else if (!match[1].startsWith("./")) fail(`unexpected bare import ${match[1]}`);
      continue;
    }
    if (/^export \{[^}]*\};?$/.test(trimmed)) fail(`unexpected export list in ${filename}:${index + 1}`);
    if (/^export\s+/.test(line)) line = line.replace(/^export\s+/, "");
    body.push(line);
  }
  bodies.push(`// ---- ${filename} ----\n${body.join("\n").trim()}\n`);
}

const bundle = [
  "// Generated by scripts/build.mjs. Edit src/*.ts and rebuild instead of editing this file.",
  "// Placer target: Minecraft Bedrock 26.51 (BDS 1.26.51.1), @minecraft/server 2.10.0.",
  ...externalImports,
  "",
  ...bodies,
].join("\n");

if (/^\s*(?:import|export)\b/m.test(bundle.replace(/^import \{.*$/gm, ""))) {
  fail("bundle still contains an import/export declaration");
}
if (/require\(|process\.|node:/.test(bundle)) fail("bundle contains a non-Bedrock runtime reference");

const syntax = ts.transpileModule(bundle, {
  fileName: BUNDLE_NAME,
  reportDiagnostics: true,
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
});
if ((syntax.diagnostics ?? []).length > 0) {
  fail(`bundle syntax check failed: ${syntax.diagnostics.map((item) => item.messageText).join("; ")}`);
}

// ---------------------------------------------------------------------------
// 3. Assemble dist/
// ---------------------------------------------------------------------------
console.log("[placer build] assembling Placer_BP and Placer_RP");
const bpSource = join(packsDir, "Placer_BP");
const rpSource = join(packsDir, "Placer_RP");
for (const [label, source] of [["BP", bpSource], ["RP", rpSource]]) {
  if (!existsSync(source) || !statSync(source).isDirectory()) fail(`missing pack source ${label}: ${source}`);
}

// Build into a complete sibling staging directory on the same volume. Nothing in
// the destination is changed until every pack file, script and archive is ready.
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
if (typeof expectedEntry !== "string" || !expectedEntry.startsWith("scripts/")) {
  fail("BP script entry must live below scripts/");
}
const bundleDestination = join(bpDir, ...expectedEntry.split("/"));
mkdirSync(dirname(bundleDestination), { recursive: true });
writeFileSync(bundleDestination, bundle, "utf8");
// Check the combined module: TypeScript transpilation alone misses duplicate
// declarations from different source files after the imports are removed.
run(process.execPath, ["--check", bundleDestination]);
if (expectedEntry !== `scripts/${BUNDLE_NAME}`) {
  fail(`BP manifest entry ${expectedEntry} disagrees with build output scripts/${BUNDLE_NAME}`);
}

const dependency = (bpManifest.dependencies ?? []).find((item) => typeof item?.module_name === "string");
if (!dependency || dependency.module_name !== "@minecraft/server") fail("BP manifest is missing the @minecraft/server dependency");
const installedServer = assertJsonFile(join(root, "node_modules", "@minecraft", "server", "package.json"));
if (dependency.version !== installedServer.version) {
  fail(`BP @minecraft/server version ${dependency.version} differs from installed ${installedServer.version}`);
}

// ---------------------------------------------------------------------------
// 4. Zip .mcaddon with deterministic ordering + entry timestamps
// ---------------------------------------------------------------------------
console.log("[placer build] packing dist/More Functional block.mcaddon");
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
console.log(`[placer build] ${files.length} files + archive -> ${relative(root, archivePath)} (${zipBytes.length} bytes)`);
console.log(`[placer build] mcaddon sha256 ${sha256}`);
