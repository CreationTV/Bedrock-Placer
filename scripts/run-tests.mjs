import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Compile into a fresh directory under the operating system's standard temp
// root. This stays outside the addon and works in checkouts without any
// pre-existing sibling build directory; stale output cannot leak between runs.
const testBuildDir = mkdtempSync(join(tmpdir(), "placer-tests-"));
const tscBin = join(root, "node_modules", "typescript", "bin", "tsc");

try {
  // The temporary directory lives outside the addon, so declare ESM there explicitly.
  writeFileSync(join(testBuildDir, "package.json"), '{"type":"module"}\n', "utf8");
  // Let the registry test resolve the package's pure-data vanilla snapshot. Copy it
  // locally instead of symlinking, because symlink creation may be restricted.
  const vanillaTarget = join(testBuildDir, "node_modules", "@minecraft", "vanilla-data");
  mkdirSync(dirname(vanillaTarget), { recursive: true });
  cpSync(join(root, "node_modules", "@minecraft", "vanilla-data"), vanillaTarget, { recursive: true });

  if (!existsSync(tscBin)) {
    console.error(`[placer test] TypeScript is not installed at ${tscBin}; run npm install first.`);
    process.exitCode = 1;
  } else {
    // Bound Node heap usage for the compiler and the test process. Preserve any
    // caller-provided NODE_OPTIONS, appending the deterministic test limit last.
    const nodeOptions = [process.env.NODE_OPTIONS, "--max-old-space-size=1024"].filter(Boolean).join(" ");
    const env = { ...process.env, NODE_OPTIONS: nodeOptions };

    function run(command, args, label) {
      console.log(`[placer test] ${label}`);
      const result = spawnSync(command, args, {
        cwd: root,
        stdio: "inherit",
        windowsHide: true,
        env,
      });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        const reason = result.signal !== null ? `signal ${result.signal}` : `exit code ${result.status}`;
        const error = new Error(`${label} failed (${reason}).`);
        error.exitCode = result.status ?? 1;
        throw error;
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
      const error = new Error(`No compiled tests found under ${testsDir}.`);
      error.exitCode = 1;
      throw error;
    }

    run(
      process.execPath,
      // In-process isolation avoids spawning nested child processes (blocked by some
      // restricted runners) and each test file still uses its own imports.
      ["--test", "--test-isolation=none", "--test-reporter=spec", ...testFiles],
      `run ${testFiles.length} test files with node:test`,
    );
    console.log("[placer test] all test files passed.");
  }
} catch (error) {
  console.error(`[placer test] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = error?.exitCode ?? 1;
} finally {
  try {
    rmSync(testBuildDir, { recursive: true, force: true });
  } catch (error) {
    console.warn(`[placer test] could not remove temporary test directory ${testBuildDir}: ${error.message}`);
  }
}
