import assert from "node:assert/strict";
import test from "node:test";

import { sameLocation } from "../src/directions.js";
import {
  FakeInventory,
  NETHER,
  OVERWORLD,
  SOURCE,
  TARGET_FOR_FACING,
  changeBlock,
  drop,
  makeHarness,
  rise,
  updateFor,
  type Harness,
} from "./harness.js";

const STONE = "minecraft:stone";
const SAND = "minecraft:sand";

function ready(amount = 1, rng?: () => number): Harness {
  const h = makeHarness({ rng });
  h.inventory.set(0, STONE, amount);
  return h;
}

test("only a transition from zero to a positive power level schedules an attempt", () => {
  for (const powerLevel of [1, 7, 15]) {
    const h = ready();
    rise(h, { previousPowerLevel: 0, powerLevel });
    assert.equal(h.controller.pendingCount, 1, `0 -> ${powerLevel} should schedule`);
    assert.equal(h.clock.scheduleLog.length, 1);
    assert.equal(h.clock.tasks.size, 1);
  }

  const rejected: Array<[number, number]> = [
    [0, 0],
    [0, -1],
    [0, Number.NaN],
    [1, 1],
    [1, 15],
    [7, 15],
    [15, 15],
    [5, 0],
    [15, 0],
    [15, -1],
  ];
  for (const [previousPowerLevel, powerLevel] of rejected) {
    const h = ready();
    rise(h, { previousPowerLevel, powerLevel });
    assert.equal(h.controller.pendingCount, 0, `${previousPowerLevel} -> ${powerLevel} should not schedule`);
    assert.equal(h.clock.scheduleLog.length, 0);
    assert.equal(h.world.getBlockCalls.length, 0);
  }
});

test("events with a missing or unknown facing do not schedule work", () => {
  for (const facing of [undefined, "", "sideways", "north ", 6, -1, 2.5, null, {}]) {
    const h = ready();
    h.controller.onRedstoneUpdate(updateFor(h, { facing: facing as never }));
    assert.equal(h.controller.pendingCount, 0, `facing ${String(facing)} should be ignored`);
    assert.equal(h.clock.scheduleLog.length, 0);
  }
});

test("an accepted rising edge waits exactly four game ticks, then performs one attempt", () => {
  const h = ready(3);
  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 1);
  assert.equal(h.clock.scheduleLog[0].delay, 4);
  assert.equal(h.clock.scheduleLog[0].at, 4);
  assert.equal(h.world.getBlockCalls.length, 0, "nothing should be evaluated eagerly");

  h.clock.advance(3);
  assert.equal(h.clock.currentTick(), 3);
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.world.getBlockCalls.length, 0);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.inventory.consumeLog.length, 0);

  h.clock.advance(1);
  assert.equal(h.clock.currentTick(), 4);
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.tasks.size, 0);
  assert.equal(h.world.getBlockCalls.length, 2, "only source and target are read on firing");
  assert.equal(h.world.placeCalls.length, 1);
  assert.deepEqual(h.world.placeCalls[0], {
    dimensionId: OVERWORLD,
    cell: TARGET_FOR_FACING.north,
    plan: { typeId: STONE },
  });
  assert.equal(h.inventory.slots[0]?.amount, 2);
  assert.equal(h.world.successSounds.length, 1);
  assert.equal(h.world.failureSounds.length, 0);
  assert.deepEqual(h.logs.errors, []);
});

test("a fired placer does not poll or fire again while left alone", () => {
  const h = ready(5);
  rise(h);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  const callsAfterFire = h.world.getBlockCalls.length;
  h.clock.advance(100);
  assert.equal(h.clock.currentTick(), 104);
  assert.equal(h.world.getBlockCalls.length, callsAfterFire);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.clock.scheduleLog.length, 1);
  assert.equal(h.inventory.slots[0]?.amount, 4);
  assert.equal(h.controller.pendingCount, 0);
});

test("duplicate rising reports, sustained high power, and further increases are ignored", () => {
  const h = ready(3);
  rise(h, { powerLevel: 1 });
  rise(h, { powerLevel: 15 }); // same tick, still pending
  h.clock.advance(1);
  rise(h, { powerLevel: 15 }); // repeated high while pending
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 1);

  h.clock.advance(3);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0]?.amount, 2);

  rise(h, { previousPowerLevel: 15, powerLevel: 15 });
  rise(h, { previousPowerLevel: 1, powerLevel: 15 });
  h.clock.advance(20);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0]?.amount, 2);
  assert.equal(h.clock.scheduleLog.length, 1);
});

test("a completed attempt leaves no cooldown: the next rising edge replays at once", () => {
  const h = ready(2);
  rise(h);
  h.clock.advance(4);
  assert.equal(h.world.successSounds.length, 1);
  assert.equal(h.inventory.slots[0]?.amount, 1);

  h.world.setAir(OVERWORLD, TARGET_FOR_FACING.north);
  h.clock.advance(1); // tick 5
  drop(h);
  rise(h);
  assert.equal(h.controller.pendingCount, 1, "a fresh rising edge is accepted immediately");
  assert.equal(h.clock.scheduleLog.length, 2);
  assert.equal(h.clock.scheduleLog[1].at, 9);

  h.clock.advance(3);
  assert.equal(h.world.placeCalls.length, 1);
  h.clock.advance(1);
  assert.equal(h.world.placeCalls.length, 2);
  assert.equal(h.inventory.slots[0], undefined, "both stone items were consumed");
  assert.equal(h.world.successSounds.length, 2);
});

test("a failed attempt leaves no hidden cooldown and can be retried immediately", () => {
  const h = makeHarness(); // inventory empty
  rise(h);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.controller.pendingCount, 0);

  h.inventory.set(0, STONE, 1);
  h.clock.advance(1); // tick 5
  drop(h);
  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 2);
  assert.equal(h.clock.scheduleLog[1].at, 9);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.successSounds.length, 1);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.inventory.slots[0], undefined);
});

test("an exception during the attempt is contained and does not block the next edge", () => {
  const h = ready();
  h.world.collision = () => {
    throw new Error("collision probe exploded");
  };
  rise(h);
  assert.doesNotThrow(() => h.clock.advance(4));
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /Placer attempt threw: collision probe exploded/);

  h.world.collision = false;
  h.clock.advance(1); // tick 5
  drop(h);
  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 2);
  assert.equal(h.clock.scheduleLog[1].at, 9);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.world.successSounds.length, 1);
  assert.equal(h.world.failureSounds.length, 1);
  assert.equal(h.inventory.slots[0], undefined);
});

test("different placer coordinates have independent pending state and replay", () => {
  const h = ready(3);
  const secondSource = { x: 5, y: 64, z: 0 };
  h.world.placePlacer(OVERWORLD, secondSource, "north", h.inventory);

  rise(h);
  h.controller.onRedstoneUpdate({
    dimensionId: OVERWORLD,
    location: secondSource,
    previousPowerLevel: 0,
    powerLevel: 5,
    facing: "north",
  });
  assert.equal(h.controller.pendingCount, 2);
  assert.equal(h.clock.scheduleLog.length, 2);

  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 2);
  assert.deepEqual(
    h.world.placeCalls.map((call) => call.cell),
    [TARGET_FOR_FACING.north, { x: 5, y: 64, z: -1 }],
  );
  assert.equal(h.inventory.slots[0]?.amount, 1);

  // Replaying one coordinate does not disturb the other.
  h.world.setAir(OVERWORLD, TARGET_FOR_FACING.north);
  h.clock.advance(1);
  drop(h);
  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 3);
  assert.equal(h.clock.scheduleLog[2].at, 9);
});

test("the same coordinates in different dimensions are independent, including break events", () => {
  const h = ready();
  h.inventory.slots[0] = { typeId: STONE, amount: 1 };
  const netherInventory = new FakeInventory().set(0, SAND, 1);
  h.world.placePlacer(NETHER, SOURCE, "north", netherInventory);

  rise(h);
  h.controller.onRedstoneUpdate({
    dimensionId: NETHER,
    location: SOURCE,
    previousPowerLevel: 0,
    powerLevel: 15,
    facing: "north",
  });
  assert.equal(h.controller.pendingCount, 2);

  // Breaking only the overworld placer must not cancel the Nether one.
  h.controller.onBreak({ dimensionId: OVERWORLD, location: SOURCE });
  assert.equal(h.controller.pendingCount, 1);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.deepEqual(h.world.placeCalls[0], {
    dimensionId: NETHER,
    cell: TARGET_FOR_FACING.north,
    plan: { typeId: SAND },
  });
  assert.equal(h.world.inspect(NETHER, TARGET_FOR_FACING.north)?.typeId, SAND);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north), undefined);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(netherInventory.slots[0], undefined);

  // The overworld location can already be scheduled again; the Nether wait stays or ends independently.
  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  h.clock.advance(4);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north)?.typeId, STONE);
  assert.equal(h.inventory.slots[0], undefined);
});

test("breaking the placer cancels its pending attempt and allows a later clean replay", () => {
  const h = ready();
  rise(h);
  const runId = h.clock.scheduleLog[0].id;
  h.clock.advance(3);
  h.controller.onBreak({ dimensionId: OVERWORLD, location: { ...SOURCE } });
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.tasks.size, 0);
  assert.deepEqual(h.clock.cleared, [runId]);

  h.clock.advance(5);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.world.successSounds.length, 0);

  // A cancelled attempt leaves no pending entry, so a fresh rising edge works immediately.
  rise(h, { powerLevel: 4 });
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 2);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0], undefined);
});

test("placing a new placer cancels the old pending attempt", () => {
  const h = ready();
  rise(h);
  h.clock.advance(1);
  h.controller.onPlace({ dimensionId: OVERWORLD, location: SOURCE });
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.tasks.size, 0);
  h.clock.advance(10);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);

  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0], undefined);
});

test("onPlace after a completed attempt leaves no lingering gate", () => {
  const h = ready(2);
  rise(h);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  h.world.setAir(OVERWORLD, TARGET_FOR_FACING.north);

  h.clock.advance(1); // tick 5
  h.controller.onPlace({ dimensionId: OVERWORLD, location: SOURCE });
  drop(h);
  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  assert.equal(h.clock.scheduleLog.length, 2);
  assert.equal(h.clock.scheduleLog[1].at, 9);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 2);
  assert.equal(h.inventory.slots[0], undefined);
});

test("shutdown clears all pending runs and ignores all later events", () => {
  const h = ready(2);
  const secondSource = { x: 1, y: 64, z: 0 };
  h.world.placePlacer(OVERWORLD, secondSource, "north", h.inventory);
  rise(h);
  h.controller.onRedstoneUpdate({
    dimensionId: OVERWORLD,
    location: secondSource,
    previousPowerLevel: 0,
    powerLevel: 15,
    facing: "north",
  });
  assert.equal(h.controller.pendingCount, 2);
  const runIds = [...h.clock.tasks.keys()];
  assert.equal(runIds.length, 2);

  h.clock.advance(2);
  h.controller.shutdown();
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.tasks.size, 0);
  assert.deepEqual(new Set(h.clock.cleared), new Set(runIds));

  h.controller.shutdown();
  assert.equal(h.clock.cleared.length, 2, "second shutdown is a no-op");
  h.controller.onBreak({ dimensionId: OVERWORLD, location: SOURCE });
  h.controller.onPlace({ dimensionId: OVERWORLD, location: SOURCE });
  drop(h);
  rise(h);
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.scheduleLog.length, 2);
  h.clock.advance(20);
  assert.equal(h.world.getBlockCalls.length, 0);
  assert.equal(h.world.placeCalls.length, 0);
});

test("an unloaded source at firing time aborts silently and consumes nothing", () => {
  const h = ready();
  rise(h);
  h.world.setUnloaded(OVERWORLD, SOURCE);
  h.clock.advance(4);
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.tasks.size, 0);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.world.failureSounds.length, 0);
  assert.equal(h.inventory.consumeLog.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.deepEqual(h.logs.errors, []);
});

test("a replaced source block aborts the scheduled attempt", () => {
  const h = ready();
  rise(h);
  changeBlock(h, OVERWORLD, h.source, { typeId: STONE, isAir: false });
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.world.failureSounds.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north), undefined);
});

test("a changed facing on the source block aborts the old scheduled direction", () => {
  const h = ready();
  rise(h); // captured facing north
  changeBlock(h, OVERWORLD, h.source, {
    typeId: "mineblyat:placer",
    isAir: false,
    facing: "south",
    inventory: h.inventory,
  });
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.north), undefined);
  assert.equal(h.world.inspect(OVERWORLD, TARGET_FOR_FACING.south), undefined);
  assert.equal(h.world.successSounds.length, 0);
  assert.equal(h.world.failureSounds.length, 0);
});

test("a source read exception is logged, does not crash, and does not consume", () => {
  const h = ready();
  h.world.throwOnGetBlock = (dimensionId, cell) =>
    dimensionId === OVERWORLD && sameLocation(cell, SOURCE);
  rise(h);
  assert.doesNotThrow(() => h.clock.advance(4));
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.world.failureSounds.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /could not read its source block: simulated getBlock failure/);
});

test("a clock scheduling failure leaves no pending entry and a later edge can retry", () => {
  const h = ready();
  h.clock.failNextSchedule = true;
  assert.doesNotThrow(() => rise(h));
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.scheduleLog.length, 0);
  assert.equal(h.clock.tasks.size, 0);
  assert.equal(h.logs.errors.length, 1);
  assert.match(h.logs.errors[0].message, /could not schedule an attempt: simulated schedule failure/);
  assert.equal(h.world.getBlockCalls.length, 0);

  rise(h); // same tick; no pending entry was recorded for the scheduling failure
  assert.equal(h.controller.pendingCount, 1);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0], undefined);
});

test("a synchronous clock callback completes cleanly and is cleaned up", () => {
  const h = ready();
  h.clock.synchronousNext = true;
  assert.doesNotThrow(() => rise(h));
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.tasks.size, 0);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0], undefined);
  assert.equal(h.world.successSounds.length, 1);
  assert.equal(h.clock.cleared.length, 1);
  assert.equal(h.logs.errors.length, 0);
  h.clock.advance(20);
  assert.equal(h.world.placeCalls.length, 1);
});

test("a clearRun failure is reported, but a stale callback cannot act or block replay", () => {
  const h = ready();
  rise(h);
  h.clock.clearRunThrows = true;
  assert.doesNotThrow(() => h.controller.onBreak({ dimensionId: OVERWORLD, location: SOURCE }));
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.clock.tasks.size, 1, "the fake clock could not cancel the underlying task");
  assert.equal(h.logs.warns.length, 1);
  assert.match(h.logs.warns[0], /could not clear a scheduled run: simulated clearRun failure/);

  h.clock.advance(5); // the stale task matures and returns without touching the world
  assert.equal(h.world.getBlockCalls.length, 0);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);

  rise(h);
  assert.equal(h.controller.pendingCount, 1);
  h.clock.advance(4);
  assert.equal(h.world.placeCalls.length, 1);
  assert.equal(h.inventory.slots[0], undefined);
  assert.equal(h.world.successSounds.length, 1);
});

test("a shutdown during a synchronous callback is also safe", () => {
  const h = ready();
  // Wrap the clock's synchronous callback so it represents a callback that stops the controller.
  const originalRunTimeout = h.clock.runTimeout.bind(h.clock);
  h.clock.runTimeout = (callback, delay) => {
    return originalRunTimeout(() => {
      h.controller.shutdown();
      callback();
    }, delay);
  };
  h.clock.synchronousNext = true;
  assert.doesNotThrow(() => rise(h));
  assert.equal(h.controller.pendingCount, 0);
  assert.equal(h.world.placeCalls.length, 0);
  assert.equal(h.inventory.slots[0]?.amount, 1);
  h.clock.advance(10);
  assert.equal(h.world.placeCalls.length, 0);
});
