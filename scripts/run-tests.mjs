import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Each run compiles into a fresh directory. This keeps repeated test runs from
// failing when an earlier build directory is still held by the sandbox/AV, and
// makes concurrent runs independent without sharing generated JavaScript.
// Keep transient compiler output outside the project tree. Exit handlers and
// sandboxes cannot always remove an in-workspace build folder immediately.
const testBuildDir = mkdtempSync(join(tmpdir(), "placer-tests-"));
const tscBin = join(root, "node_modules", "typescript", "bin", "tsc");
// The temporary directory lives outside the project, so declare ESM there explicitly.
writeFileSync(join(testBuildDir, "package.json"), '{"type":"module"}\n', "utf8");
// Let the registry test resolve the package's pure-data vanilla snapshot. Copy it
// locally instead of symlinking, because symlink creation may be restricted.
const vanillaTarget = join(testBuildDir, "node_modules", "@minecraft", "vanilla-data");
mkdirSync(dirname(vanillaTarget), { recursive: true });
cpSync(join(root, "node_modules", "@minecraft", "vanilla-data"), vanillaTarget, { recursive: true });

if (!existsSync(tscBin)) {
  console.error(`[placer test] TypeScript is not installed at ${tscBin}; run npm install first.`);
  process.exit(1);
}

function run(command, args, label) {
  console.log(`[placer test] ${label}`);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const reason = result.signal !== null ? `signal ${result.signal}` : `exit code ${result.status}`;
    console.error(`[placer test] ${label} failed (${reason}).`);
    process.exit(result.status ?? 1);
  }
}

run(
  process.execPath,
  [tscBin, "-p", "tsconfig.test.json", "--outDir", testBuildDir, "--pretty", "false"],
  "compile tests",
);

const testsDir = join(testBuildDir, "tests");
const testFiles = existsSync(testsDir)
  ? readdirSync(testsDir)
      .filter((name) => name.endsWith(".test.js"))
      .sort()
      .map((name) => join(testsDir, name))
  : [];
if (testFiles.length === 0) {
  console.error(`[placer test] No compiled tests found under ${testsDir}.`);
  process.exit(1);
}

run(
  process.execPath,
  // In-process isolation avoids spawning nested child processes (blocked by some
  // restricted runners) and each test file still uses its own imports.
  ["--test", "--test-isolation=none", "--test-reporter=spec", ...testFiles],
  `run ${testFiles.length} test files with node:test`,
);
console.log("[placer test] all test files passed.");
