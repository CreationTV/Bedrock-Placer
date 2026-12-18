import assert from "node:assert/strict";
import test from "node:test";

import {
  ENTITY_COLLISION_EXCLUDED_TYPES,
  ENTITY_COLLISION_QUERY_RADIUS,
  FACINGS,
  aabbIntersectsUnitCell,
  blockInFront,
  entityCollisionQuery,
  isFacing,
  locationKey,
  normalizeFacing,
  openingTowardPlayer,
  pillarAxisForFacing,
  sameLocation,
  type Aabb,
  type Facing,
  type Vec3,
} from "../src/directions.js";

test("FACINGS exposes exactly the six Bedrock facing directions", () => {
  assert.deepEqual([...FACINGS], ["down", "up", "north", "south", "west", "east"]);
  assert.equal(Object.isFrozen(FACINGS), true);
});

test("normalizeFacing maps numeric states 0..5 in Bedrock order", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((value) => normalizeFacing(value)),
    ["down", "up", "north", "south", "west", "east"],
  );
  assert.equal(normalizeFacing(2.0), "north");
  assert.equal(normalizeFacing(-0), "down");
});

test("normalizeFacing accepts names case-insensitively", () => {
  for (const facing of FACINGS) {
    assert.equal(normalizeFacing(facing), facing);
    assert.equal(normalizeFacing(facing.toUpperCase()), facing);
    assert.equal(normalizeFacing(`  ${facing}  `), undefined, "whitespace is not silently ignored");
  }
});

test("normalizeFacing rejects out-of-range numbers, non-integers, and non-values", () => {
  const invalid: unknown[] = [
    -1,
    6,
    100,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    "",
    "north_east",
    "minecraft:north",
    "__proto__",
    "constructor",
    null,
    undefined,
    true,
    false,
    {},
    ["north"],
  ];
  for (const value of invalid) {
    assert.equal(normalizeFacing(value), undefined, `expected ${String(value)} to be rejected`);
  }
});

test("normalizeFacing handles numeric objects without trusting their valueOf", () => {
  let called = false;
  const value = {
    valueOf() {
      called = true;
      return 2;
    },
  };
  assert.equal(normalizeFacing(value), undefined);
  assert.equal(called, false);
});

test("isFacing is a strict lower-case string guard", () => {
  for (const facing of FACINGS) assert.equal(isFacing(facing), true);
  for (const value of ["North", "up ", 0, "", null, undefined, {}, "__proto__"]) {
    assert.equal(isFacing(value), false);
  }
});

test("openingTowardPlayer reverses only the pitch values", () => {
  assert.equal(openingTowardPlayer("down"), "up");
  assert.equal(openingTowardPlayer("up"), "down");
  assert.equal(openingTowardPlayer(0), "up");
  assert.equal(openingTowardPlayer(1), "down");
  for (const horizontal of ["north", "south", "west", "east"] as const) {
    assert.equal(openingTowardPlayer(horizontal), horizontal);
  }
  for (const invalid of [-1, 6, 1.5, NaN, "sideways", null, undefined]) {
    assert.equal(openingTowardPlayer(invalid), undefined);
  }
});

const ORIGIN: Vec3 = { x: 10, y: 64, z: -20 };
const OFFSETS: Readonly<Record<Facing, Vec3>> = {
  down: { x: 0, y: -1, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  north: { x: 0, y: 0, z: -1 },
  south: { x: 0, y: 0, z: 1 },
  west: { x: -1, y: 0, z: 0 },
  east: { x: 1, y: 0, z: 0 },
};

test("blockInFront returns the adjacent cell in each of the six directions", () => {
  for (const facing of FACINGS) {
    assert.deepEqual(blockInFront(ORIGIN, facing), {
      x: ORIGIN.x + OFFSETS[facing].x,
      y: ORIGIN.y + OFFSETS[facing].y,
      z: ORIGIN.z + OFFSETS[facing].z,
    });
  }
});

test("blockInFront does not mutate its input location", () => {
  const original = { x: 1, y: 2, z: 3 };
  const result = blockInFront(original, "west");
  assert.deepEqual(original, { x: 1, y: 2, z: 3 });
  assert.notEqual(result, original);
});

test("pillarAxisForFacing follows the facing axis for logs and pillars", () => {
  assert.equal(pillarAxisForFacing("east"), "x");
  assert.equal(pillarAxisForFacing("west"), "x");
  assert.equal(pillarAxisForFacing("up"), "y");
  assert.equal(pillarAxisForFacing("down"), "y");
  assert.equal(pillarAxisForFacing("north"), "z");
  assert.equal(pillarAxisForFacing("south"), "z");
});

test("locationKey distinguishes dimensions and negative coordinates", () => {
  const a = locationKey("minecraft:overworld", { x: -1, y: 0, z: 2 });
  const b = locationKey("minecraft:nether", { x: -1, y: 0, z: 2 });
  const c = locationKey("minecraft:overworld", { x: 1, y: 0, z: 2 });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.equal(a, locationKey("minecraft:overworld", { x: -1, y: 0, z: 2 }));
});

test("sameLocation compares all three coordinates by value", () => {
  assert.equal(sameLocation({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 }), true);
  assert.equal(sameLocation({ x: 1, y: 2, z: 3 }, { x: 0, y: 2, z: 3 }), false);
  assert.equal(sameLocation({ x: 1, y: 2, z: 3 }, { x: 1, y: 0, z: 3 }), false);
  assert.equal(sameLocation({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 0 }), false);
});

const CELL: Vec3 = { x: 2, y: 5, z: -3 };
const cellAabb = (overrides: Partial<Aabb> = {}): Aabb => ({
  center: { x: CELL.x + 0.5, y: CELL.y + 0.5, z: CELL.z + 0.5 },
  extent: { x: 0.3, y: 0.9, z: 0.3 },
  ...overrides,
});

test("aabbIntersectsUnitCell detects boxes inside and overlapping the closed unit cell", () => {
  assert.equal(aabbIntersectsUnitCell(cellAabb(), CELL), true);
  assert.equal(
    aabbIntersectsUnitCell(
      { center: { x: CELL.x, y: CELL.y, z: CELL.z }, extent: { x: 0.01, y: 0.01, z: 0.01 } },
      CELL,
    ),
    true,
  );
  assert.equal(
    aabbIntersectsUnitCell(
      { center: { x: CELL.x + 1, y: CELL.y + 1, z: CELL.z + 1 }, extent: { x: 0.1, y: 0.1, z: 0.1 } },
      CELL,
    ),
    true,
  );
});

test("aabbIntersectsUnitCell treats exact face and edge contact as a collision", () => {
  const eps = 1e-7;
  // Player standing exactly on the top face of the target cell.
  assert.equal(
    aabbIntersectsUnitCell(
      { center: { x: CELL.x + 0.5, y: CELL.y + 1 + 0.9, z: CELL.z + 0.5 }, extent: { x: 0.3, y: 0.9, z: 0.3 } },
      CELL,
    ),
    true,
  );
  // Box touching only the west face.
  assert.equal(
    aabbIntersectsUnitCell(
      { center: { x: CELL.x - 0.5, y: CELL.y + 0.5, z: CELL.z + 0.5 }, extent: { x: 0.5, y: 0.3, z: 0.3 } },
      CELL,
    ),
    true,
  );
  // Box ending one epsilon outside the east face is still conservatively retained.
  assert.equal(
    aabbIntersectsUnitCell(
      { center: { x: CELL.x + 1 + eps / 2, y: CELL.y + 0.5, z: CELL.z + 0.5 }, extent: { x: eps / 2, y: 0.2, z: 0.2 } },
      CELL,
    ),
    true,
  );
});

test("aabbIntersectsUnitCell rejects boxes that are clearly separated on any axis", () => {
  const base = cellAabb();
  const gap = 0.05;
  const separated: Vec3[] = [
    { x: base.center.x + 0.3 + gap + 0.5, y: base.center.y, z: base.center.z },
    { x: base.center.x - 0.3 - gap - 0.5, y: base.center.y, z: base.center.z },
    { x: base.center.x, y: base.center.y + 0.9 + gap + 0.5, z: base.center.z },
    { x: base.center.x, y: base.center.y - 0.9 - gap - 0.5, z: base.center.z },
    { x: base.center.x, y: base.center.y, z: base.center.z + 0.3 + gap + 0.5 },
    { x: base.center.x, y: base.center.y, z: base.center.z - 0.3 - gap - 0.5 },
  ];
  for (const center of separated) {
    assert.equal(aabbIntersectsUnitCell({ center, extent: base.extent }, CELL), false);
  }
});

test("aabbIntersectsUnitCell treats negative extents as magnitudes", () => {
  const inside = cellAabb({ extent: { x: -0.3, y: -0.9, z: -0.3 } });
  assert.equal(aabbIntersectsUnitCell(inside, CELL), true);
  const far = cellAabb({
    center: { x: CELL.x + 100, y: CELL.y + 100, z: CELL.z + 100 },
    extent: { x: -0.3, y: -0.9, z: -0.3 },
  });
  assert.equal(aabbIntersectsUnitCell(far, CELL), false);
});

test("aabbIntersectsUnitCell is conservative with a degenerate zero-volume box", () => {
  assert.equal(
    aabbIntersectsUnitCell(
      { center: { x: CELL.x + 0.5, y: CELL.y + 0.5, z: CELL.z + 0.5 }, extent: { x: 0, y: 0, z: 0 } },
      CELL,
    ),
    true,
  );
  assert.equal(
    aabbIntersectsUnitCell(
      { center: { x: CELL.x - 1, y: CELL.y + 0.5, z: CELL.z + 0.5 }, extent: { x: 0, y: 0, z: 0 } },
      CELL,
    ),
    false,
  );
});

test("entity collision query uses a bounded radius and excludes only items and XP orbs", () => {
  assert.equal(ENTITY_COLLISION_QUERY_RADIUS, 16);
  assert.ok(ENTITY_COLLISION_QUERY_RADIUS > 0 && ENTITY_COLLISION_QUERY_RADIUS < 64);
  assert.deepEqual([...ENTITY_COLLISION_EXCLUDED_TYPES], ["minecraft:item", "minecraft:xp_orb"]);
  assert.ok(Object.isFrozen(ENTITY_COLLISION_EXCLUDED_TYPES));
});

test("entityCollisionQuery is centered on the target cell and returns fresh query objects", () => {
  const cell = { x: -3, y: 70, z: 12 };
  const first = entityCollisionQuery(cell);
  assert.deepEqual(first, {
    location: { x: -2.5, y: 70.5, z: 12.5 },
    maxDistance: 16,
    excludeTypes: ["minecraft:item", "minecraft:xp_orb"],
  });
  assert.deepEqual(cell, { x: -3, y: 70, z: 12 }, "input cell must not be mutated");

  const second = entityCollisionQuery(cell);
  assert.notEqual(first, second);
  assert.notEqual(first.location, second.location);
  assert.notEqual(first.excludeTypes, second.excludeTypes);
  first.excludeTypes.push("minecraft:cow");
  first.location.x = 999;
  assert.deepEqual(second.excludeTypes, ["minecraft:item", "minecraft:xp_orb"]);
  assert.equal(second.location.x, -2.5);
  assert.deepEqual([...ENTITY_COLLISION_EXCLUDED_TYPES], ["minecraft:item", "minecraft:xp_orb"]);
});
