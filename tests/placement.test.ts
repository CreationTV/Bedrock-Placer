import assert from "node:assert/strict";
import test from "node:test";

import { FACINGS, sameLocation, type Facing } from "../src/directions.js";
import { GRAVITY_IDS, PILLAR_IDS } from "../src/registry.js";
import {
  FakeInventory,
  OVERWORLD,
  TARGET_FOR_FACING,
  changeBlock,
  drop,
  makeHarness,
  rise,
  type Harness,
} from "./harness.js";

const STONE = "minecraft:stone";
const OAK_LOG = "minecraft:oak_log";
const SAND = "minecraft:sand";

type StackSpec = readonly [slot: number, typeId: string, amount: number];

function withStacks(
  stacks: readonly StackSpec[],
  options: { facing?: string | number; rng?: () => number } = {},
): Harness {
  const h = makeHarness({ facing: options.facing ?? "north", rng: options.rng });
  for (const [slot, typeId, amount] of stacks) {
    h.inventory.slots[slot] = { typeId, amount };
  }
  return h;
}

function fire(h: Harness, facingOverride?: string | number): void {
  rise(h, facingOverride === undefined ? {} : { facing: facingOverride });
  assert.equal(h.controller.pendingCount, 1);
  h.clock.advance(4);
  assert.equal(h.controller.pendingCount, 0);
}

test("stone follows each of the six facings to the adjacent target cell", () => {
  for (const facing of FACINGS) {
    const h = withStacks([[0, STONE, 2]], { facing });
    fire(h);
    const target = TARGET_FOR_FACING[facing];
    assert.deepEqual(h.world.placeCalls, [
      { dimensionId: OVERWORLD, cell: target, plan: { typeId: STONE } },
    ]);
    const placed = h.world.inspect(OVERWORLD, target);
    assert.equal(placed?.typeId, STONE);
    assert.equal(placed?.states, undefined);
    assert.equal(h.inventory.slots[0]?.amount, 1);
    assert.equal(h.inventory.consumeLog.length, 1);
    assert.deepEqual(h.inventory.consumeLog[0], { slot: 0, expectedTypeId: STONE });
    assert.deepEqual(h.world.successSounds, [
      { dimensionId: OVERWORLD, cell: target, facing, typeId: STONE },
    ]);
    assert.equal(h.world.failureSounds.length, 0);
    assert.equal(h.world.removeCalls.length, 0);
    assert.deepEqual(h.logs.errors, []);
  }
});

test("columns and other pillar blocks align their axis with the placement facing", () => {
  for (const facing of FACINGS) {
    const h = withStacks([[0, OAK_LOG, 1]], { facing });
    fire(h);
    const target = TARGET_FOR_FACING[facing];
    const axis = facing === "east" || facing === "west" ? "x" : facing === "up" || facing === "down" ? "y" : "z";
    assert.deepEqual(h.world.placeCalls[0], {
      dimensionId: OVERWORLD,
      cell: target,
      plan: { typeId: OAK_LOG, states: { pillar_axis: axis } },
    });
    assert.equal(h.world.inspect(OVERWORLD, target)?.states?.pillar_axis, axis);
    assert.equal(h.inventory.slots[0], undefined);
    assert.equal(h.world.successSounds.length, 1);
  }
});

test("pillar blocks that look like cubes also rotate and consume exactly once", () => {
  const visuallyCubicPillars = [
    "minecraft:deepslate",
    "minecraft:quartz_block",
    "minecraft:chiseled_quartz_block",
    "minecraft:smooth_quartz",
    "minecraft:purpur_block",
    "minecraft:ochre_froglight",
    "minecraft:verdant_froglight",
    "minecraft:pearlescent_froglight",
  ];
  for (const typeId of visuallyCubicPillars) {
    const h = withStacks([[3, typeId, 2]], { facing: "east" });
    fire(h);
    const target = TARGET_FOR_FACING.east;
    assert.deepEqual(h.world.placeCalls[0].plan, { typeId, states: { pillar_axis: "x" } });
    assert.equal(h.world.inspect(OVERWORLD, target)?.typeId, typeId);
    assert.equal(h.world.inspect(OVERWORLD, target)?.states?.pillar_axis, "x");
    assert.equal(h.inventory.slots[3]?.amount, 1);
  }
  // Every declared pillar can be placed through the controller.
  for (const typeId of PILLAR_IDS) {
    const h = withStacks([[0, typeId, 1]], { facing: "down" });
    fire(h);
    assert.equal(h.world.placeCalls[0].plan.typeId, typeId);
    assert.deepEqual(h.world.placeCalls[0].plan.states, { pillar_axis: "y" });
    assert.equal(h.inventory.slots[0], undefined);
    assert.equal(h.world.successSounds.length, 1);
  }
});

test("sand, gravel, and every concrete powder are placed as ordinary state-free blocks", () => {
  for (const typeId of GRAVITY_IDS) {
    const h = withStacks([[8, typeId, 1]]);
    fire(h);
    assert.deepEqual(h.world.placeCalls[0], {
      dimensionId: OVERWORLD,
      cell: TARGET_FOR_FACING.north,
      plan: { typeId },
    });
    const placed = h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north);
    assert.equal(placed?.typeId, typeId);
    assert.equal(placed?.states, undefined);
    assert.equal(h.inventory.slots[8], undefined);
    assert.equal(h.world.successSounds.length, 1);
  }
});

test("numeric and upper-case facing values normalize identically for event and source", () => {
  const numeric = withStacks([[0, STONE, 1]], { facing: 1 });
  fire(numeric, 1);
  assert.deepEqual(numeric.world.placeCalls[0].cell, TARGET_FOR_FACING.up);
  assert.equal(numeric.world.inspect(OVERWORLD, TARGET_FOR_FACING.up)?.typeId, STONE);

  const named = withStacks([[0, STONE, 1]], { facing: "SOUTH" });
  fire(named, "SOUTH");
  assert.deepEqual(named.world.placeCalls[0].cell, TARGET_FOR_FACING.south);
  assert.deepEqual(named.world.successSounds[0], {
    dimensionId: OVERWORLD,
    cell: TARGET_FOR_FACING.south,
    facing: "south",
    typeId: STONE,
  });
});

test("a non-air target is never overwritten and no item is consumed", () => {
  for (const existing of [STONE, "minecraft:water", "minecraft:chest"]) {
    const h = withStacks([[0, STONE, 2]]);
    h.world.setBlock(OVERWORLD, TARGET_FOR_FACING.north, { typeId: existing, isAir: false });
    fire(h);
    assert.equal(h.world.placeCalls.length, 0);
    assert.equal(h.world.successSounds.length, 0);
    assert.deepEqual(h.world.failureSounds, [
      { dimensionId: OVERWORLD, cell: TARGET_FOR_FACING.north, facing: "north" },
    ]);
    assert.equal(h.inventory.consumeLog.length, 0);
    assert.equal(h.inventory.slots[0]?.amount, 2);
    assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, existing);
    assert.deepEqual(h.logs.errors, []);
  }
});

test("an unloaded or unresolvable target fails closed without placing or consuming", () => {
  const h = withStacks([[0, STONE, 1]]);
  h.world.setUnloaded(OVERWORLD, TARGET_FOR_FACING.north);
  fire(h);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.collisionCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.inventory.consumeLog.length, 0);
  assert.deepEqual(h.logs.errors, []);
});

test("an exception while reading the target is contained as a failed attempt", () => {
  const h = withStacks([[0, STONE, 1]]);
  h.world.throwOnGetBlock = (dimensionId, cell) =>
    dimensionId === OVERWORLD && sameLocation(cell, TARGET_FOR_FACING.north);
  assert.doesNotThrow(() => fire(h));
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /Placer attempt threw: simulated getBlock failure/);
});

test("an entity collision blocks placement before random selection or consumption", () => {
  let rngCalls = 0;
  const h = withStacks([[0, STONE, 1]], {
    rng: () => {
      rngCalls++;
      return 0;
    },
  });
  h.world.collision = (dimensionId, cell) =>
    dimensionId === OVERWORLD && sameLocation(cell, TARGET_FOR_FACING.north);
  fire(h);
  assert.equal(rngCalls, 0);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.inventory.consumeLog.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north), undefined);
  assert.deepEqual(h.world.collisionCalls, [
    { dimensionId: OVERWORLD, cell: TARGET_FOR_FACING.north },
  ]);
});

test("a missing or wrongly sized inventory fails without touching the world", () => {
  const missing = withStacks([[0, STONE, 1]]);
  changeBlock(missing, OVERWORLD, missing.source, {
    typeId: "mineblyat:placer",
    isAir: false,
    facing: "north",
  });
  fire(missing);
  assert.equal(missing.world.placeCalls.length, 0);
  assert.equal(missing.world.failureSounds.length, 1);
  assert.equal(missing.inventory.slots[0]?.amount, 1);
  assert.equal(missing.inventory.getItemLog.length, 0);

  for (const size of [0, 8, 10]) {
    const inv = new FakeInventory(size).set(0, STONE, 1);
    const h = makeHarness({ inventory: inv });
    fire(h);
    assert.equal(h.world.placeCalls.length, 0, `size ${size}`);
    assert.equal(h.world.failureSounds.length, 1);
    assert.equal(inv.slots[0]?.amount, 1);
    assert.equal(inv.getItemLog.length, 0);
  }
});

test("non-block, unsupported, zero, and negative stacks are skipped; others stay untouched", () => {
  const stacks: StackSpec[] = [
    [0, "minecraft:diamond", 64],
    [1, "minecraft:oak_stairs", 10],
    [2, "minecraft:bedrock", 1],
    [3, "custom:not_a_block", 2],
    [4, STONE, 2],
    [5, "minecraft:water_bucket", 1],
    [6, STONE, 0],
    [7, SAND, -4],
    [8, "minecraft:air", 1],
  ];
  const h = withStacks(stacks, { rng: () => 0 });
  fire(h);
  assert.equal(h.world.placeCalls.length, 1);
  assert.deepEqual(h.world.placeCalls[0].plan, { typeId: STONE });
  assert.equal(h.inventory.slots[4]?.amount, 1);
  for (const slot of [0, 1, 2, 3, 5, 6, 7, 8]) {
    assert.deepEqual(h.inventory.slots[slot], { typeId: stacks[slot][1], amount: stacks[slot][2] }, `slot ${slot}`);
  }
  assert.equal(h.inventory.slots[4]?.typeId, STONE);
  assert.deepEqual(h.inventory.consumeLog, [{ slot: 4, expectedTypeId: STONE }]);
  assert.deepEqual(h.inventory.getItemLog, [0, 1, 2, 3, 4, 5, 6, 7, 8, 4]);
});

test("only unsupported or empty stacks fail cleanly without placement or consumption", () => {
  const h = withStacks(
    [
      [0, "minecraft:diamond_block_item_not_in_registry", 9],
      [1, "minecraft:bedrock", 9],
      [2, "minecraft:oak_slab", 9],
      [3, STONE, 0],
      [4, OAK_LOG, -1],
    ],
    { rng: () => 0 },
  );
  fire(h);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.removeCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.inventory.consumeLog.length, 0);
  assert.deepEqual(h.inventory.getItemLog, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(h.inventory.slots[4]?.amount, -1);
  assert.deepEqual(h.logs.errors, []);
});

test("eligible slots are sampled uniformly by index regardless of item type or stack size", () => {
  // Candidates occupy slots 0, 2, 4 and 8; unsupported/zero stacks must not join the pool.
  const stacks: StackSpec[] = [
    [0, STONE, 3],
    [2, OAK_LOG, 2],
    [4, "minecraft:glass", 1],
    [6, "minecraft:diamond", 64],
    [8, SAND, 5],
  ];
  const picks = new Map<number, number>();
  const trials = 400;
  for (let i = 0; i < trials; i++) {
    const roll = (i + 0.5) / trials;
    const h = withStacks(stacks, { rng: () => roll });
    fire(h);
    assert.equal(h.world.placeCalls.length, 1);
    assert.equal(h.inventory.consumeLog.length, 1);
    const picked = h.inventory.consumeLog[0].slot;
    picks.set(picked, (picks.get(picked) ?? 0) + 1);
    const before = stacks.find((item) => item[0] === picked);
    assert.ok(before !== undefined);
    assert.equal(h.world.placeCalls[0].plan.typeId, before[1]);
    assert.equal(h.inventory.consumeLog[0].expectedTypeId, before[1]);
    assert.equal(h.world.successSounds.length, 1);
    for (const [slot, typeId, amount] of stacks) {
      if (slot === picked) {
        if (amount === 1) assert.equal(h.inventory.slots[slot], undefined);
        else assert.deepEqual(h.inventory.slots[slot], { typeId, amount: amount - 1 });
      } else {
        assert.deepEqual(h.inventory.slots[slot], { typeId, amount });
      }
    }
  }
  assert.deepEqual(Object.fromEntries([...picks.entries()].sort((a, b) => a[0] - b[0])), {
    0: 100,
    2: 100,
    4: 100,
    8: 100,
  });
});

test("random index boundaries and invalid rolls are clamped deterministically", () => {
  const typesByIndex = [STONE, OAK_LOG, "minecraft:glass", SAND];
  const stacks: StackSpec[] = typesByIndex.map((typeId, index) => [index * 2, typeId, 1]);
  const cases: Array<[number, string, number]> = [
    [0, STONE, 0],
    [0.249999999, STONE, 0],
    [0.25, OAK_LOG, 2],
    [0.499999999, OAK_LOG, 2],
    [0.5, "minecraft:glass", 4],
    [0.749999999, "minecraft:glass", 4],
    [0.75, SAND, 6],
    [0.999999999, SAND, 6],
    [1, SAND, 6],
    [2, SAND, 6],
    [Number.MAX_VALUE, SAND, 6],
    [Number.POSITIVE_INFINITY, STONE, 0],
    [-0.0001, STONE, 0],
    [-100, STONE, 0],
    [Number.NEGATIVE_INFINITY, STONE, 0],
    [Number.NaN, STONE, 0],
  ];
  for (const [roll, expectedType, expectedSlot] of cases) {
    const h = withStacks(stacks, { rng: () => roll });
    fire(h);
    assert.equal(h.world.placeCalls.length, 1, `roll ${roll}`);
    assert.equal(h.world.placeCalls[0].plan.typeId, expectedType, `roll ${roll}`);
    assert.deepEqual(h.inventory.consumeLog, [{ slot: expectedSlot, expectedTypeId: expectedType }], `roll ${roll}`);
    assert.equal(h.inventory.slots[expectedSlot], undefined);
    assert.equal(h.world.successSounds.length, 1);
  }
});

test("a single eligible stack is always selected even for extreme valid rolls", () => {
  for (const roll of [0, 0.5, 0.9999999999999999, 1, -1, Number.NaN]) {
    const h = withStacks([[7, SAND, 1]], { rng: () => roll });
    fire(h);
    assert.deepEqual(h.world.placeCalls[0].plan, { typeId: SAND });
    assert.deepEqual(h.inventory.consumeLog, [{ slot: 7, expectedTypeId: SAND }]);
    assert.equal(h.inventory.slots[7], undefined);
  }
});

test("re-reading the chosen slot rejects a concurrently removed or unsupported stack", () => {
  let h!: Harness;
  h = makeHarness({
    rng: () => {
      h.inventory.slots[0] = { typeId: "minecraft:bedrock", amount: 1 };
      return 0;
    },
  });
  h.inventory.slots[0] = { typeId: STONE, amount: 1 };
  fire(h);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.removeCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.deepEqual(h.inventory.consumeLog, []);
  assert.deepEqual(h.inventory.slots[0], { typeId: "minecraft:bedrock", amount: 1 });
});

test("a chosen stack zeroed during random selection aborts before placement", () => {
  let h!: Harness;
  h = makeHarness({
    rng: () => {
      h.inventory.slots[0] = { typeId: STONE, amount: 0 };
      return 0;
    },
  });
  h.inventory.slots[0] = { typeId: STONE, amount: 2 };
  fire(h);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.removeCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.deepEqual(h.inventory.consumeLog, []);
  assert.deepEqual(h.inventory.slots[0], { typeId: STONE, amount: 0 });
});

test("a chosen stack changed to another supported block during selection uses the live item", () => {
  let h!: Harness;
  h = makeHarness({
    rng: () => {
      h.inventory.slots[0] = { typeId: SAND, amount: 1 };
      return 0;
    },
  });
  h.inventory.slots[0] = { typeId: STONE, amount: 1 };
  fire(h);
  assert.equal(h.world.placeCalls.length, 1);
  assert.deepEqual(h.world.placeCalls[0].plan, { typeId: SAND });
  assert.deepEqual(h.inventory.consumeLog, [{ slot: 0, expectedTypeId: SAND }]);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, SAND);
  assert.equal(h.inventory.slots[0], undefined);
  assert.deepEqual(h.world.successSounds, [
    { dimensionId: OVERWORLD, cell: TARGET_FOR_FACING.north, facing: "north", typeId: SAND },
  ]);
  assert.equal(h.world.removeCalls.length, 0);
});

test("an RNG exception is logged as a failed attempt without placing or consuming", () => {
  const h = withStacks([[0, STONE, 1]], {
    rng: () => {
      throw new Error("random source unavailable");
    },
  });
  assert.doesNotThrow(() => fire(h));
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /Placer attempt threw: random source unavailable/);
});

test("placeBlock returning false keeps the stack and emits failure feedback", () => {
  const h = withStacks([[0, STONE, 2]]);
  h.world.placeReturnsFalse = true;
  fire(h);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north), undefined);
  assert.equal(h.inventory.consumeLog.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 2);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.world.removeCalls.length, 0);
  assert.deepEqual(h.logs.errors, []);
});

test("placeBlock throwing is logged, consumes nothing, and emits failure feedback", () => {
  const h = withStacks([[0, STONE, 2]]);
  h.world.throwOnPlace = true;
  assert.doesNotThrow(() => fire(h));
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north), undefined);
  assert.equal(h.inventory.consumeLog.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 2);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.world.removeCalls.length, 0);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /could not place minecraft:stone: simulated placeBlock throw/);
});

test("a one-item stack disappears while a larger stack loses exactly one item", () => {
  const one = withStacks([[4, STONE, 1]]);
  fire(one);
  assert.equal(one.inventory.slots[4], undefined);

  const many = withStacks([[4, STONE, 7]]);
  fire(many);
  assert.deepEqual(many.inventory.slots[4], { typeId: STONE, amount: 6 });
  assert.equal(many.inventory.consumeLog.length, 1);
  assert.equal(many.world.placeCalls.length, 1);
  assert.equal(many.world.removeCalls.length, 0);
});

test("consumeOne returning false rolls back the placed block exactly and keeps the item", () => {
  const h = withStacks([[0, STONE, 2]]);
  h.inventory.consumeMode = "return-false";
  fire(h);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.removeCalls.length, 1);
  assert.deepEqual(h.world.removeCalls[0], {
    dimensionId: OVERWORLD,
    cell: TARGET_FOR_FACING.north,
    plan: { typeId: STONE },
  });
  assert.equal(h.world.rolledBack, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, "minecraft:air");
  assert.deepEqual(h.inventory.slots[0], { typeId: STONE, amount: 2 });
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.deepEqual(h.logs.errors, []);
});

test("consumeOne throwing logs the error, rolls back, and keeps the item", () => {
  const h = withStacks([[0, STONE, 1]]);
  h.inventory.consumeMode = "throw";
  assert.doesNotThrow(() => fire(h));
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.removeCalls.length, 1);
  assert.equal(h.world.rolledBack, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, "minecraft:air");
  assert.deepEqual(h.inventory.slots[0], { typeId: STONE, amount: 1 });
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /could not consume from slot 0: simulated consume failure/);
});

test("rollback reporting failure emits CRITICAL so the residual duplicate can be inspected", () => {
  const h = withStacks([[0, STONE, 1]]);
  h.inventory.consumeMode = "return-false";
  h.world.rollbackReturnsFalse = true;
  fire(h);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.removeCalls.length, 1);
  assert.equal(h.world.rolledBack, 0);
  // The fake world models the worst case: remove failed, so the placed block is still present.
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, STONE);
  assert.deepEqual(h.inventory.slots[0], { typeId: STONE, amount: 1 });
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /CRITICAL: failed to roll back minecraft:stone at 0,64,-1; inspect the area/);
});

test("a throwing rollback is logged along with CRITICAL", () => {
  const h = withStacks([[0, STONE, 1]]);
  h.inventory.consumeMode = "throw";
  h.world.rollbackThrows = true;
  assert.doesNotThrow(() => fire(h));
  assert.equal(h.world.rolledBack, 0);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, STONE);
  assert.deepEqual(h.inventory.slots[0], { typeId: STONE, amount: 1 });
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.logs.errors.length, 3);
  assert.match(h.logs.errors[0].message, /could not consume from slot 0: simulated consume failure/);
  assert.match(h.logs.errors[1].message, /rollback threw: simulated rollback throw/);
  assert.match(h.logs.errors[2].message, /CRITICAL: failed to roll back minecraft:stone/);
});

test("a success-feedback exception is only a warning and keeps the committed placement", () => {
  const h = withStacks([[0, STONE, 1]]);
  h.world.successSoundThrows = true;
  assert.doesNotThrow(() => fire(h));
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.rolledBack, 0);
  assert.equal(h.world.removeCalls.length, 0);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, STONE);
  assert.deepEqual(h.inventory.slots[0], undefined);
  assert.equal(h.world.successSounds.length, 0, "the fake world throws before recording");
  assert.equal(h.world.failureSounds.length, 0);
  assert.deepEqual(h.logs.errors, []);
  assert.equal(h.logs.warns.length, 1);
  assert.match(h.logs.warns[0], /Placer success feedback threw: simulated success sound failure/);
});

test("a failure-feedback exception is warned and does not block immediate retry", () => {
  const h = withStacks([[0, STONE, 1]]);
  h.world.failureSoundThrows = true;
  h.world.collision = true;
  assert.doesNotThrow(() => fire(h));
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.logs.warns.length, 1);
  assert.match(h.logs.warns[0], /Placer failure feedback threw: simulated failure sound failure/);

  h.world.failureSoundThrows = false;
  h.world.collision = false;
  h.clock.advance(1); // tick 5
  drop(h);
  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 2);
  assert.equal(h.clock.scheduleLog[1].at, 9);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, STONE);
  assert.equal(h.inventory.slots[0], undefined);
});

test("the original placer remains intact after successful placement", () => {
  const facing: Facing = "west";
  const h = withStacks([[0, STONE, 1]], { facing });
  fire(h);
  const source = h.world.inspect(OVERWORLD, h.source);
  assert.equal(source?.typeId, "mineblyat:placer");
  assert.equal(source?.facing, facing);
  assert.equal(source?.inventory, h.inventory);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.west)?.typeId, STONE);
});
