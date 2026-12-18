import assert from "node:assert/strict";
import test from "node:test";

import {
  HOPPER_FACING_DOWN,
  HOPPER_FACING_EAST,
  HOPPER_FACING_NORTH,
  HOPPER_FACING_SOUTH,
  HOPPER_FACING_UP,
  HOPPER_FACING_WEST,
  HOPPER_INCOMING_SPECS,
  HOPPER_OUTGOING_SPEC,
  HopperTransferService,
  hopperAcceptsIncoming,
  hopperCanPullFromPlacer,
  hopperNeighbourLocation,
  isHopperLockedByRedstone,
  parseHopperFacingDirection,
  parseHopperToggleBit,
  tryTransferOne,
  type HopperNeighbourSpec,
  type HopperStackView,
  type HopperTickEnvironment,
  type HopperTickReport,
  type ObservedHopper,
  type TransferAdapter,
  type TransferEndpoint,
} from "../src/hopper.js";
import type { Vec3 } from "../src/directions.js";

interface TestStack extends HopperStackView {
  typeId: string;
  amount: number;
  tag?: string;
  maxAmount?: number;
}

function makeStack(
  typeId: string,
  amount = 1,
  options: { tag?: string; maxAmount?: number } = {},
): TestStack {
  const stack: TestStack = { typeId, amount };
  if (options.tag !== undefined) stack.tag = options.tag;
  if (options.maxAmount !== undefined) stack.maxAmount = options.maxAmount;
  return stack;
}

interface WriteLogEntry {
  readonly slot: number;
  readonly stack: TestStack | undefined;
}

/** In-memory stand-in for a real ContainerSlot/ItemStack clone boundary. */
class FakeEndpoint implements TransferEndpoint<TestStack> {
  readonly identity: object = {};
  readonly slots: Array<TestStack | undefined>;
  readonly readCalls: number[] = [];
  readonly writeLog: WriteLogEntry[] = [];
  readonly throwOnReadCalls = new Set<number>();
  readonly throwOnWriteCalls = new Set<number>();
  readonly corruptWriteCalls = new Set<number>();
  readAttempts = 0;
  writeAttempts = 0;
  valid = true;
  reportedSize: number | undefined;

  constructor(size = 9) {
    this.slots = Array.from({ length: size }, () => undefined);
  }

  put(
    slot: number,
    typeId: string,
    amount = 1,
    options: { tag?: string; maxAmount?: number } = {},
  ): TestStack {
    const stack = makeStack(typeId, amount, options);
    this.slots[slot] = stack;
    return stack;
  }

  isValid(): boolean {
    return this.valid;
  }

  getSize(): number {
    return this.reportedSize ?? this.slots.length;
  }

  read(slot: number): TestStack | undefined {
    this.readAttempts++;
    this.readCalls.push(slot);
    if (this.throwOnReadCalls.has(this.readAttempts)) {
      throw new Error(`simulated read failure on call ${this.readAttempts}`);
    }
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.slots.length) {
      throw new RangeError(`bad slot ${slot}`);
    }
    const stack = this.slots[slot];
    return stack === undefined ? undefined : { ...stack };
  }

  write(slot: number, stack: TestStack | undefined): void {
    this.writeAttempts++;
    this.writeLog.push({ slot, stack: stack === undefined ? undefined : { ...stack } });
    if (this.throwOnWriteCalls.has(this.writeAttempts)) {
      throw new Error(`simulated write failure on call ${this.writeAttempts}`);
    }
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.slots.length) {
      throw new RangeError(`bad slot ${slot}`);
    }
    const stored = stack === undefined ? undefined : { ...stack };
    if (stored !== undefined && this.corruptWriteCalls.has(this.writeAttempts)) {
      stored.amount = Math.min(255, stored.amount + 1);
    }
    this.slots[slot] = stored;
  }
}

const adapter: TransferAdapter<TestStack> = {
  cloneStack(stack: TestStack): TestStack {
    return { ...stack };
  },
  setAmount(stack: TestStack, amount: number): void {
    stack.amount = amount;
  },
  maxAmount(stack: TestStack): number {
    return stack.maxAmount ?? 64;
  },
  canStack(first: TestStack, second: TestStack): boolean {
    return (
      (first.maxAmount ?? 64) > 1 &&
      (second.maxAmount ?? 64) > 1 &&
      first.typeId === second.typeId &&
      first.tag === second.tag
    );
  },
};

const STONE = "minecraft:stone";
const DIRT = "minecraft:dirt";
const SAND = "minecraft:sand";
const GLASS = "minecraft:glass";
const GOLD = "minecraft:gold_ingot";
const PLACER_LOCATION: Vec3 = { x: 0, y: 64, z: 0 };

function locationKey(location: Vec3): string {
  return `${location.x},${location.y},${location.z}`;
}

interface HopperCell {
  facingDirection: unknown;
  toggleBit: unknown;
  endpoint: FakeEndpoint | undefined;
  throws?: boolean;
}

class FakeHopperWorld implements HopperTickEnvironment<TestStack> {
  readonly hoppers = new Map<string, HopperCell>();
  readonly placerLocation: Vec3;
  readonly placer: FakeEndpoint | undefined;
  onGetPlacerInventory: (() => void) | undefined;

  constructor(placer: FakeEndpoint | undefined, placerLocation: Vec3 = PLACER_LOCATION) {
    this.placer = placer;
    this.placerLocation = placerLocation;
  }

  addAt(
    location: Vec3,
    facingDirection: unknown,
    toggleBit: unknown = false,
    size = 9,
  ): FakeEndpoint {
    const endpoint = new FakeEndpoint(size);
    this.hoppers.set(locationKey(location), {
      facingDirection,
      toggleBit,
      endpoint,
    });
    return endpoint;
  }

  addNeighbour(
    spec: HopperNeighbourSpec,
    facingDirection: unknown,
    toggleBit: unknown = false,
    size = 9,
  ): FakeEndpoint {
    return this.addAt(
      hopperNeighbourLocation(this.placerLocation, spec),
      facingDirection,
      toggleBit,
      size,
    );
  }

  getPlacerInventory(location: Vec3): TransferEndpoint<TestStack> | undefined {
    this.onGetPlacerInventory?.();
    if (locationKey(location) !== locationKey(this.placerLocation)) return undefined;
    return this.placer;
  }

  getHopper(location: Vec3): ObservedHopper<TestStack> | undefined {
    const cell = this.hoppers.get(locationKey(location));
    if (cell === undefined) return undefined;
    if (cell.throws === true) throw new Error("simulated hopper lookup failure");
    return {
      facingDirection: cell.facingDirection,
      toggleBit: cell.toggleBit,
      inventory: cell.endpoint,
    };
  }
}

interface Rig {
  readonly placer: FakeEndpoint;
  readonly world: FakeHopperWorld;
  readonly critical: string[];
  readonly service: HopperTransferService<TestStack>;
}

function makeRig(): Rig {
  const placer = new FakeEndpoint(9);
  const world = new FakeHopperWorld(placer);
  const critical: string[] = [];
  const service = new HopperTransferService<TestStack>(
    adapter,
    (message) => critical.push(message),
  );
  return { placer, world, critical, service };
}

function runRig(rig: Rig, key = "minecraft:overworld|0,64,0"): HopperTickReport {
  return rig.service.tick(key, PLACER_LOCATION, rig.world);
}

function incomingSpec(label: string): HopperNeighbourSpec {
  const spec = HOPPER_INCOMING_SPECS.find((candidate) => candidate.label === label);
  assert.ok(spec !== undefined);
  return spec;
}

test("hopper facing numbers, redstone lock values, and neighbour offsets match vanilla 1.26.50", () => {
  assert.equal(parseHopperFacingDirection(0), HOPPER_FACING_DOWN);
  assert.equal(parseHopperFacingDirection(1), HOPPER_FACING_UP);
  assert.equal(parseHopperFacingDirection(2), HOPPER_FACING_NORTH);
  assert.equal(parseHopperFacingDirection(3), HOPPER_FACING_SOUTH);
  assert.equal(parseHopperFacingDirection(4), HOPPER_FACING_WEST);
  assert.equal(parseHopperFacingDirection(5), HOPPER_FACING_EAST);
  assert.equal(parseHopperFacingDirection("down"), HOPPER_FACING_DOWN);
  assert.equal(parseHopperFacingDirection(" EAST "), HOPPER_FACING_EAST);
  assert.equal(parseHopperFacingDirection("5"), HOPPER_FACING_EAST);
  for (const bad of [6, -1, 2.5, Number.NaN, "", "sideways", null, undefined, {}]) {
    assert.equal(parseHopperFacingDirection(bad), undefined);
  }

  assert.equal(parseHopperToggleBit(false), false);
  assert.equal(parseHopperToggleBit(true), true);
  assert.equal(parseHopperToggleBit(0), false);
  assert.equal(parseHopperToggleBit(1), true);
  assert.equal(isHopperLockedByRedstone(false), false);
  assert.equal(isHopperLockedByRedstone(true), true);
  assert.equal(isHopperLockedByRedstone(undefined), true, "unreadable state fails closed");
  assert.equal(isHopperLockedByRedstone("maybe"), true);

  assert.equal(hopperAcceptsIncoming(0, false, HOPPER_FACING_DOWN), true);
  assert.equal(hopperAcceptsIncoming(1, false, HOPPER_FACING_DOWN), false);
  assert.equal(hopperAcceptsIncoming(0, true, HOPPER_FACING_DOWN), false);
  assert.equal(hopperAcceptsIncoming(3, false, HOPPER_FACING_SOUTH), true);
  assert.equal(hopperAcceptsIncoming(2, false, HOPPER_FACING_SOUTH), false);
  assert.equal(hopperCanPullFromPlacer(1, false), true);
  assert.equal(hopperCanPullFromPlacer(1, true), false);
  assert.equal(hopperCanPullFromPlacer(undefined, false), false);

  assert.deepEqual(hopperNeighbourLocation(PLACER_LOCATION, HOPPER_OUTGOING_SPEC), {
    x: 0,
    y: 63,
    z: 0,
  });
  assert.deepEqual(
    HOPPER_INCOMING_SPECS.map((spec) => [spec.label, hopperNeighbourLocation(PLACER_LOCATION, spec), spec.requiredFacing]),
    [
      ["above", { x: 0, y: 65, z: 0 }, HOPPER_FACING_DOWN],
      ["north", { x: 0, y: 64, z: -1 }, HOPPER_FACING_SOUTH],
      ["east", { x: 1, y: 64, z: 0 }, HOPPER_FACING_WEST],
      ["south", { x: 0, y: 64, z: 1 }, HOPPER_FACING_NORTH],
      ["west", { x: -1, y: 64, z: 0 }, HOPPER_FACING_EAST],
    ],
  );
});

test("all five aimed hoppers feed one item per eight-tick call and stop when empty", () => {
  const rig = makeRig();
  const types = [STONE, DIRT, SAND, GLASS, GOLD];
  const endpoints = HOPPER_INCOMING_SPECS.map((spec, index) => {
    const endpoint = rig.world.addNeighbour(spec, spec.requiredFacing, false);
    endpoint.put(0, types[index] ?? STONE, 2);
    return endpoint;
  });

  const first = runRig(rig);
  assert.equal(first.skippedBusy, false);
  assert.equal(first.incomingMoved, 5);
  assert.equal(first.outgoingMoved, 0);
  assert.equal(first.attempts.length, 5);
  assert.deepEqual(first.attempts.map((attempt) => attempt.label), ["above", "north", "east", "south", "west"]);
  for (const endpoint of endpoints) {
    assert.deepEqual(endpoint.slots[0], makeStack(endpoint.slots[0]?.typeId ?? "", 1));
  }
  for (const [index, typeId] of types.entries()) {
    assert.deepEqual(rig.placer.slots[index], makeStack(typeId, 1));
  }

  const second = runRig(rig);
  assert.equal(second.incomingMoved, 5);
  assert.equal(second.outgoingMoved, 0);
  for (const endpoint of endpoints) assert.equal(endpoint.slots[0], undefined);
  for (const [index, typeId] of types.entries()) {
    assert.deepEqual(rig.placer.slots[index], makeStack(typeId, 2));
  }

  const third = runRig(rig);
  assert.equal(third.incomingMoved, 0);
  assert.equal(third.outgoingMoved, 0);
  assert.equal(third.attempts.length, 5);
  assert.deepEqual(
    third.attempts.map((attempt) => attempt.outcome.status),
    ["source-empty", "source-empty", "source-empty", "source-empty", "source-empty"],
    "empty incoming hoppers are inspected once each but perform no writes",
  );
  for (const endpoint of endpoints) assert.equal(endpoint.writeAttempts, 2);
  assert.equal(rig.placer.writeAttempts, 10, "five commits per full tick, no writes once empty");
});

test("sideways, upward, wrongly directed, locked, or state-less neighbours are ignored", () => {
  const wrongFacing: Array<[string, unknown]> = [
    ["above", HOPPER_FACING_UP],
    ["north", HOPPER_FACING_NORTH],
    ["east", HOPPER_FACING_EAST],
    ["south", HOPPER_FACING_SOUTH],
    ["west", HOPPER_FACING_WEST],
  ];
  const rig = makeRig();
  for (const [label, facing] of wrongFacing) {
    const endpoint = rig.world.addNeighbour(incomingSpec(label), facing, false);
    endpoint.put(0, STONE, 2);
  }
  assert.deepEqual(runRig(rig).attempts, []);
  assert.equal(rig.placer.slots.every((stack) => stack === undefined), true);

  const lockedRig = makeRig();
  for (const spec of HOPPER_INCOMING_SPECS) {
    const endpoint = lockedRig.world.addNeighbour(spec, spec.requiredFacing, true);
    endpoint.put(0, STONE, 2);
  }
  assert.deepEqual(runRig(lockedRig).attempts, []);
  assert.equal(lockedRig.placer.slots.every((stack) => stack === undefined), true);

  const brokenRig = makeRig();
  const brokenStates: Array<[unknown, unknown]> = [
    [undefined, false],
    [9, false],
    ["down", undefined],
    ["down", "maybe"],
  ];
  for (const [index, spec] of HOPPER_INCOMING_SPECS.entries()) {
    const state = brokenStates[index];
    if (state === undefined) continue;
    const endpoint = brokenRig.world.addNeighbour(spec, state[0], state[1]);
    endpoint.put(0, STONE, 2);
  }
  assert.deepEqual(runRig(brokenRig).attempts, []);
  assert.equal(brokenRig.placer.slots.every((stack) => stack === undefined), true);
});

test("the hopper below pulls one item for each valid facing, but not while locked", () => {
  for (const facing of [0, 1, 2, 3, 4, 5]) {
    const rig = makeRig();
    rig.placer.put(0, STONE, 3);
    rig.placer.put(2, DIRT, 2);
    const lower = rig.world.addNeighbour(HOPPER_OUTGOING_SPEC, facing, false);
    const report = runRig(rig);
    assert.equal(report.outgoingMoved, 1, `facing ${facing} should pull from the placer above`);
    assert.equal(report.incomingMoved, 0);
    assert.equal(report.attempts.length, 1);
    assert.equal(report.attempts[0]?.label, "below");
    assert.deepEqual(rig.placer.slots[0], makeStack(STONE, 2));
    assert.deepEqual(rig.placer.slots[2], makeStack(DIRT, 2));
    assert.deepEqual(lower.slots[0], makeStack(STONE, 1));
  }

  const locked = makeRig();
  locked.placer.put(0, STONE, 3);
  const lower = locked.world.addNeighbour(HOPPER_OUTGOING_SPEC, HOPPER_FACING_UP, true);
  assert.deepEqual(runRig(locked).attempts, []);
  assert.deepEqual(locked.placer.slots[0], makeStack(STONE, 3));
  assert.equal(lower.slots[0], undefined);
});

test("one tick moves one item per eligible neighbour, outgoing before incoming", () => {
  const rig = makeRig();
  rig.placer.put(0, STONE, 2);
  const lower = rig.world.addNeighbour(HOPPER_OUTGOING_SPEC, HOPPER_FACING_DOWN, false);

  let incomingInitialTotal = 0;
  for (const spec of HOPPER_INCOMING_SPECS) {
    const endpoint = rig.world.addNeighbour(spec, spec.requiredFacing, false);
    endpoint.put(1, GOLD, 2);
    incomingInitialTotal += 2;
  }

  const report = runRig(rig);
  assert.equal(report.outgoingMoved, 1);
  assert.equal(report.incomingMoved, 5);
  assert.equal(report.attempts.length, 6);
  assert.deepEqual(report.attempts.map((attempt) => attempt.label), [
    "below",
    "above",
    "north",
    "east",
    "south",
    "west",
  ]);
  assert.deepEqual(report.attempts[0]?.outcome, {
    status: "moved",
    sourceSlot: 0,
    destinationSlot: 0,
    rollbackFailures: [],
  });
  assert.deepEqual(rig.placer.slots[0], makeStack(STONE, 1));
  assert.deepEqual(rig.placer.slots[1], makeStack(GOLD, 5));
  assert.deepEqual(lower.slots[0], makeStack(STONE, 1));
  for (const spec of HOPPER_INCOMING_SPECS) {
    const endpoint = rig.world.hoppers.get(
      locationKey(hopperNeighbourLocation(PLACER_LOCATION, spec)),
    )?.endpoint;
    assert.deepEqual(endpoint?.slots[1], makeStack(GOLD, 1));
  }
  const finalTotal =
    rig.placer.slots.reduce((sum, stack) => sum + (stack?.amount ?? 0), 0) +
    lower.slots.reduce((sum, stack) => sum + (stack?.amount ?? 0), 0) +
    [...rig.world.hoppers.values()]
      .filter((cell) => cell.endpoint !== lower)
      .reduce(
        (sum, cell) =>
          sum + (cell.endpoint?.slots.reduce((inner, stack) => inner + (stack?.amount ?? 0), 0) ?? 0),
        0,
      );
  assert.equal(finalTotal, 2 + incomingInitialTotal);
  assert.deepEqual(rig.critical, []);
});

test("stacks merge only with equal stackable data; empty slots preserve distinct data", () => {
  const source = new FakeEndpoint(2);
  const destination = new FakeEndpoint(5);
  source.put(0, STONE, 2, { tag: "alpha" });
  destination.put(0, DIRT, 1);
  destination.put(1, STONE, 3, { tag: "beta" });
  destination.put(3, STONE, 5, { tag: "alpha" });
  assert.equal(tryTransferOne(source, destination, adapter).status, "moved");
  assert.deepEqual(source.slots[0], makeStack(STONE, 1, { tag: "alpha" }));
  assert.deepEqual(destination.slots[1], makeStack(STONE, 3, { tag: "beta" }));
  assert.deepEqual(destination.slots[2], undefined, "compatible partial stack is preferred over empty");
  assert.deepEqual(destination.slots[3], makeStack(STONE, 6, { tag: "alpha" }));

  const uniqueSource = new FakeEndpoint(2);
  const uniqueDestination = new FakeEndpoint(2);
  uniqueSource.put(0, STONE, 1, { tag: "different-custom-data" });
  uniqueDestination.put(0, STONE, 1, { tag: "original" });
  assert.equal(tryTransferOne(uniqueSource, uniqueDestination, adapter).status, "moved");
  assert.deepEqual(uniqueSource.slots[0], undefined);
  assert.deepEqual(uniqueDestination.slots[0], makeStack(STONE, 1, { tag: "original" }));
  assert.deepEqual(uniqueDestination.slots[1], makeStack(STONE, 1, { tag: "different-custom-data" }));

  const sword = "minecraft:diamond_sword";
  const toolSource = new FakeEndpoint(2);
  const toolDestination = new FakeEndpoint(2);
  toolSource.put(0, sword, 1, { maxAmount: 1, tag: "sharp" });
  assert.equal(tryTransferOne(toolSource, toolDestination, adapter).status, "moved");
  assert.deepEqual(toolDestination.slots[0], makeStack(sword, 1, { maxAmount: 1, tag: "sharp" }));
});

test("moving one item clones both resulting stacks instead of mutating snapshots in place", () => {
  const source = new FakeEndpoint(1);
  const destination = new FakeEndpoint(1);
  const originalSource = source.put(0, STONE, 3, { tag: "fortune", maxAmount: 64 });
  const outcome = tryTransferOne(source, destination, adapter);
  assert.equal(outcome.status, "moved");
  assert.deepEqual(originalSource, makeStack(STONE, 3, { tag: "fortune", maxAmount: 64 }));
  assert.deepEqual(source.slots[0], makeStack(STONE, 2, { tag: "fortune", maxAmount: 64 }));
  assert.deepEqual(destination.slots[0], makeStack(STONE, 1, { tag: "fortune", maxAmount: 64 }));
  assert.notEqual(source.slots[0], originalSource);
  assert.notEqual(destination.slots[0], originalSource);
  assert.notEqual(destination.slots[0], destination.writeLog[0]?.stack, "endpoint stores its own copy");
});

test("empty sources, full destinations, invalid endpoints, and bad sizes fail closed without writes", () => {
  const empty = new FakeEndpoint(2);
  const target = new FakeEndpoint(2);
  assert.deepEqual(tryTransferOne(empty, target, adapter), {
    status: "source-empty",
    rollbackFailures: [],
  });
  assert.equal(target.writeAttempts, 0);

  const fullSource = new FakeEndpoint(1);
  const fullTarget = new FakeEndpoint(1);
  fullSource.put(0, STONE, 2);
  fullTarget.put(0, STONE, 64);
  assert.deepEqual(tryTransferOne(fullSource, fullTarget, adapter), {
    status: "destination-full",
    rollbackFailures: [],
  });
  assert.deepEqual(fullSource.slots[0], makeStack(STONE, 2));
  assert.deepEqual(fullTarget.slots[0], makeStack(STONE, 64));
  assert.equal(fullTarget.writeAttempts, 0);

  const wrongTypeSource = new FakeEndpoint(1);
  wrongTypeSource.put(0, STONE, 1);
  const wrongTypeTarget = new FakeEndpoint(1);
  wrongTypeTarget.put(0, DIRT, 1);
  assert.deepEqual(tryTransferOne(wrongTypeSource, wrongTypeTarget, adapter), {
    status: "destination-full",
    rollbackFailures: [],
  });

  assert.equal(tryTransferOne(wrongTypeSource, wrongTypeSource, adapter).status, "unavailable");
  wrongTypeSource.valid = false;
  assert.equal(tryTransferOne(wrongTypeSource, target, adapter).status, "unavailable");
  wrongTypeSource.valid = true;
  wrongTypeSource.reportedSize = 0;
  assert.equal(tryTransferOne(wrongTypeSource, target, adapter).status, "unavailable");
  wrongTypeSource.reportedSize = 1000;
  assert.equal(tryTransferOne(wrongTypeSource, target, adapter).status, "unavailable");
  assert.equal(wrongTypeSource.writeAttempts, 0);
  assert.equal(target.writeAttempts, 0);
});

test("malformed slots and read exceptions are reported as failed without writes", () => {
  const blank = new FakeEndpoint(2);
  const malformed = new FakeEndpoint(2);
  malformed.slots[0] = { typeId: STONE, amount: 0 };
  const malformedOutcome = tryTransferOne(malformed, blank, adapter);
  assert.equal(malformedOutcome.status, "failed");
  assert.match(malformedOutcome.message ?? "", /source\[0\] contained an invalid stack/);
  assert.equal(blank.writeAttempts, 0);

  const readableSource = new FakeEndpoint(2);
  readableSource.put(0, STONE, 2);
  readableSource.throwOnReadCalls.add(1);
  const sourceReadFailure = tryTransferOne(readableSource, blank, adapter);
  assert.equal(sourceReadFailure.status, "failed");
  assert.match(sourceReadFailure.message ?? "", /source\[0\] read failed: simulated read failure/);
  assert.equal(blank.writeAttempts, 0);

  const readFailureTarget = new FakeEndpoint(2);
  readFailureTarget.throwOnReadCalls.add(1);
  const targetReadFailure = tryTransferOne(readableSource, readFailureTarget, adapter);
  assert.equal(targetReadFailure.status, "failed");
  assert.match(
    targetReadFailure.message ?? "",
    /destination read failed: simulated read failure/,
  );
  assert.equal(readableSource.writeAttempts, 0);
});

test("a destination write failure restores the original slot and never touches the source", () => {
  const source = new FakeEndpoint(2);
  const destination = new FakeEndpoint(2);
  source.put(0, STONE, 2);
  destination.put(1, DIRT, 1);
  destination.throwOnWriteCalls.add(1);
  const critical: string[] = [];
  const service = new HopperTransferService(adapter, (message) => critical.push(message));
  const world = new FakeHopperWorld(source);
  world.addNeighbour(HOPPER_OUTGOING_SPEC, HOPPER_FACING_DOWN, false);
  const destinationCell = world.hoppers.get("0,63,0");
  assert.ok(destinationCell !== undefined);
  destinationCell.endpoint = destination;
  const report = service.tick("k", PLACER_LOCATION, world);
  assert.equal(report.outgoingMoved, 0);
  assert.equal(report.attempts.length, 1);
  assert.equal(report.attempts[0]?.direction, "outgoing");
  assert.equal(report.attempts[0]?.label, "below");
  assert.equal(report.attempts[0]?.outcome.status, "failed");
  assert.match(report.attempts[0]?.outcome.message ?? "", /destination\[0\] write failed: simulated write failure/);
  assert.deepEqual(source.slots[0], makeStack(STONE, 2));
  assert.equal(destination.slots[0], undefined);
  assert.deepEqual(destination.slots[1], makeStack(DIRT, 1));
  assert.deepEqual(report.attempts[0]?.outcome.rollbackFailures, []);
  assert.deepEqual(critical, []);

  const directSource = new FakeEndpoint(1);
  const directDestination = new FakeEndpoint(2);
  directSource.put(0, STONE, 2);
  directDestination.put(1, DIRT, 1);
  directDestination.throwOnWriteCalls.add(1);
  const outcome = tryTransferOne(directSource, directDestination, adapter);
  assert.equal(outcome.status, "failed");
  assert.equal(directSource.writeAttempts, 0);
  assert.equal(directDestination.writeAttempts, 2, "failed write plus one restoring write");
  assert.deepEqual(directDestination.slots[1], makeStack(DIRT, 1));
  assert.deepEqual(directDestination.slots, [undefined, makeStack(DIRT, 1)]);
  assert.equal(outcome.rollbackFailures.length, 0);
});

test("a source write failure rolls back both slots to their exact original stacks", () => {
  const source = new FakeEndpoint(2);
  const destination = new FakeEndpoint(2);
  source.put(0, STONE, 2, { tag: "alpha" });
  destination.put(1, STONE, 1, { tag: "alpha" });
  source.throwOnWriteCalls.add(1);
  const outcome = tryTransferOne(source, destination, adapter);
  assert.equal(outcome.status, "failed");
  assert.match(outcome.message ?? "", /source\[0\] write failed: simulated write failure/);
  assert.deepEqual(outcome.rollbackFailures, []);
  assert.deepEqual(source.slots[0], makeStack(STONE, 2, { tag: "alpha" }));
  assert.deepEqual(destination.slots[1], makeStack(STONE, 1, { tag: "alpha" }));
  assert.equal(source.writeAttempts, 2, "failed write plus one restoring write");
  assert.equal(destination.writeAttempts, 2, "committed write plus one restoring write");
});

test("a readback mismatch after writing is rolled back and reported as failure", () => {
  const source = new FakeEndpoint(1);
  const destination = new FakeEndpoint(1);
  source.put(0, STONE, 2);
  destination.corruptWriteCalls.add(1);
  const outcome = tryTransferOne(source, destination, adapter);
  assert.equal(outcome.status, "failed");
  assert.match(outcome.message ?? "", /destination\[0\] readback mismatch/);
  assert.deepEqual(outcome.rollbackFailures, []);
  assert.deepEqual(source.slots[0], makeStack(STONE, 2));
  assert.equal(destination.slots[0], undefined);
  assert.equal(source.writeAttempts, 0, "source is not touched until destination readback matches");
  assert.equal(destination.writeAttempts, 2);
});

test("an incomplete rollback is left visible, logged as critical, and never hidden", () => {
  const source = new FakeEndpoint(2);
  const destination = new FakeEndpoint(2);
  source.put(0, STONE, 2);
  destination.put(0, STONE, 1);
  destination.throwOnWriteCalls.add(2); // first write succeeds; restoring write fails
  source.throwOnWriteCalls.add(1); // source write fails, then restoring write succeeds

  const world = new FakeHopperWorld(undefined);
  world.onGetPlacerInventory = undefined;
  // Drive via a service facing a one-hopper environment to reach onCritical.
  const env: HopperTickEnvironment<TestStack> = {
    getPlacerInventory: () => source,
    getHopper: (location): ObservedHopper<TestStack> | undefined => {
      if (locationKey(location) !== "0,63,0") return undefined;
      return { facingDirection: 0, toggleBit: false, inventory: destination };
    },
  };
  const critical: string[] = [];
  const service = new HopperTransferService(adapter, (message) => critical.push(message));
  const report = service.tick("k", PLACER_LOCATION, env);
  assert.equal(report.outgoingMoved, 0);
  assert.equal(report.attempts[0]?.outcome.status, "failed");
  assert.equal(report.attempts[0]?.outcome.rollbackFailures.length, 1);
  assert.match(
    report.attempts[0]?.outcome.rollbackFailures[0] ?? "",
    /destination\[0\] restore write failed: simulated write failure on call 2/,
  );
  assert.equal(critical.length, 1);
  assert.match(critical[0] ?? "", /rollback incomplete: destination\[0\] restore write failed/);
  // The fake violated atomicity; both the original source and the duplicated item
  // remain visible rather than silently pretending the transfer did not happen.
  assert.deepEqual(source.slots[0], makeStack(STONE, 2));
  assert.deepEqual(destination.slots[0], makeStack(STONE, 2));
  assert.ok(world !== undefined);
});

test("same-key reentrancy is skipped while the outer tick completes and releases its guard", () => {
  const rig = makeRig();
  const upper = rig.world.addNeighbour(incomingSpec("above"), HOPPER_FACING_DOWN, false);
  upper.put(0, STONE, 2);
  let nested: HopperTickReport | undefined;
  rig.world.onGetPlacerInventory = () => {
    if (nested === undefined) {
      nested = runRig(rig);
    }
  };
  const outer = runRig(rig);
  assert.equal(nested?.skippedBusy, true);
  assert.equal(nested?.attempts.length, 0);
  assert.equal(outer.skippedBusy, false);
  assert.equal(outer.incomingMoved, 1);
  assert.deepEqual(rig.placer.slots[0], makeStack(STONE, 1));
  assert.deepEqual(upper.slots[0], makeStack(STONE, 1));

  rig.world.onGetPlacerInventory = undefined;
  const next = runRig(rig);
  assert.equal(next.skippedBusy, false);
  assert.equal(next.incomingMoved, 1);
  assert.deepEqual(rig.placer.slots[0], makeStack(STONE, 2));
  assert.equal(upper.slots[0], undefined);
});

test("unavailable or throwing environment lookups never escape a scheduled tick", () => {
  const rig = makeRig();
  rig.world.onGetPlacerInventory = () => {
    throw new Error("placer lookup exploded");
  };
  const noPlacer = runRig(rig);
  assert.equal(noPlacer.skippedBusy, false);
  assert.deepEqual(noPlacer.attempts, []);

  rig.world.onGetPlacerInventory = undefined;
  rig.placer.put(0, STONE, 2);
  const lower = rig.world.addNeighbour(HOPPER_OUTGOING_SPEC, HOPPER_FACING_DOWN, false);
  const upper = rig.world.addNeighbour(incomingSpec("above"), HOPPER_FACING_DOWN, false);
  upper.put(0, GOLD, 1);
  const lowerCell = rig.world.hoppers.get("0,63,0");
  assert.ok(lowerCell !== undefined);
  lowerCell.throws = true;
  rig.world.hoppers.get("0,65,0")!.throws = true;
  const report = runRig(rig);
  assert.equal(report.outgoingMoved, 0);
  assert.equal(report.incomingMoved, 0);
  assert.deepEqual(report.attempts, []);
  assert.deepEqual(lower.slots[0], undefined);
  assert.deepEqual(upper.slots[0], makeStack(GOLD, 1));
  assert.deepEqual(rig.placer.slots[0], makeStack(STONE, 2));
  assert.deepEqual(rig.critical, []);
});
