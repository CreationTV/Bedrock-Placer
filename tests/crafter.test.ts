import assert from "node:assert/strict";
import test from "node:test";
import {
  CRAFTER_INVENTORY_SLOTS,
  CRAFTER_PRODUCTION_SLOTS,
  CRAFTER_TOTAL_SLOTS,
  ENHANCED_CRAFTER_POWER_DELAY_TICKS,
  EnhancedCrafterCore,
  type CoreActionResult,
  type CraftResult,
  type CrafterContainer,
  type CrafterDelivery,
  type CrafterDropHandle,
  type CrafterMetadataStore,
  type CrafterRecipeMatcher,
  type CrafterStackOps,
  type CrafterStackView,
  type HopperTransferResult,
} from "../src/crafter.js";

interface TestStack extends CrafterStackView {
  readonly data?: string;
}

const clone = (stack: TestStack): TestStack => ({ ...stack });

function maxFor(typeId: string): number {
  if (
    typeId === "minecraft:iron_pickaxe" ||
    typeId === "minecraft:diamond_pickaxe" ||
    typeId === "minecraft:water_bucket" ||
    typeId === "minecraft:milk_bucket"
  ) {
    return 1;
  }
  if (typeId === "minecraft:bucket" || typeId === "minecraft:oak_sign") return 16;
  return 64;
}

function makeStack(typeId: string, amount = 1, data?: string): TestStack {
  const stack: TestStack = { typeId, amount, maxAmount: maxFor(typeId), ...(data === undefined ? {} : { data }) };
  if (amount < 1 || amount > stack.maxAmount) throw new Error(`bad test stack ${typeId} x${amount}`);
  return stack;
}

const ops: CrafterStackOps<TestStack> = {
  clone,
  create(typeId, amount) {
    if (typeId.includes("ghost")) throw new Error(`cannot create ${typeId}`);
    return makeStack(typeId, amount);
  },
  setAmount(stack, amount) {
    if (!Number.isInteger(amount) || amount < 1 || amount > stack.maxAmount) {
      throw new Error(`bad amount ${amount}`);
    }
    return { ...stack, amount };
  },
  sameItem(a, b) {
    return a.typeId === b.typeId && a.data === b.data;
  },
  canStack(a, b) {
    return a.typeId === b.typeId && a.data === b.data && a.maxAmount > 1 && b.maxAmount > 1;
  },
  maxAmount(stack) {
    return stack.maxAmount;
  },
};

class MemoryContainer implements CrafterContainer<TestStack> {
  readonly slots: (TestStack | undefined)[];
  writes = 0;
  failSlotsOnce = new Set<number>();
  onWrite?: (slot: number, next: TestStack | undefined) => void;
  onRead?: (slot: number) => void;

  constructor(size: number, initial?: (TestStack | undefined)[]) {
    this.slots = new Array<TestStack | undefined>(size).fill(undefined);
    if (initial) {
      for (let i = 0; i < initial.length && i < size; i += 1) {
        const stack = initial[i];
        this.slots[i] = stack === undefined ? undefined : clone(stack);
      }
    }
  }

  getSize(): number {
    return this.slots.length;
  }

  read(slot: number): TestStack | undefined {
    if (slot < 0 || slot >= this.slots.length) return undefined;
    this.onRead?.(slot);
    const stack = this.slots[slot];
    return stack === undefined ? undefined : clone(stack);
  }

  write(slot: number, stack: TestStack | undefined): void {
    this.writes += 1;
    if (this.failSlotsOnce.delete(slot)) throw new Error(`injected write failure on slot ${slot}`);
    this.onWrite?.(slot, stack);
    if (slot < 0 || slot >= this.slots.length) throw new Error("slot out of bounds");
    this.slots[slot] = stack === undefined ? undefined : clone(stack);
  }

  peek(slot: number): TestStack | undefined {
    const stack = this.slots[slot];
    return stack === undefined ? undefined : clone(stack);
  }
}

class MemoryMetadata implements CrafterMetadataStore {
  raw: string | undefined;
  writes = 0;
  failOnWrites = new Set<number>();
  alwaysFail = false;
  onWrite?: (raw: string | undefined) => void;

  constructor(raw?: string) {
    this.raw = raw;
  }

  read(): string | undefined {
    return this.raw;
  }

  write(raw: string | undefined): void {
    this.writes += 1;
    if (this.alwaysFail || this.failOnWrites.delete(this.writes)) throw new Error("injected metadata failure");
    this.onWrite?.(raw);
    this.raw = raw;
  }
}

class DropSink {
  readonly dropped: { stack: TestStack; removed: boolean }[] = [];
  calls = 0;
  failOnCall?: number;
  failRemove = false;

  drop(stack: TestStack): CrafterDropHandle | undefined {
    this.calls += 1;
    if (this.failOnCall === this.calls) return undefined;
    const entry = { stack: clone(stack), removed: false };
    this.dropped.push(entry);
    return {
      remove: () => {
        if (this.failRemove) throw new Error("injected drop cleanup failure");
        entry.removed = true;
      },
    };
  }

  active(): TestStack[] {
    return this.dropped.filter((entry) => !entry.removed).map((entry) => clone(entry.stack));
  }
}

function emptyGrid(): (string | undefined)[] {
  return new Array<string | undefined>(9).fill(undefined);
}

const TEST_MATCHER: CrafterRecipeMatcher = (grid) => {
  const [a, b] = grid;
  const only = (index: number, value: string | undefined): boolean =>
    grid.every((cell, i) => cell === (i === index ? value : undefined));

  if (only(0, "minecraft:oak_planks")) {
    return { id: "minecraft:stick", count: 4, remainders: emptyGrid() };
  }
  if (a === "minecraft:oak_planks" && b === "minecraft:oak_planks") {
    return { id: "minecraft:oak_sign", count: 1, remainders: emptyGrid() };
  }
  if (a === "minecraft:milk_bucket" && b === "minecraft:sugar") {
    return {
      id: "minecraft:cake",
      count: 1,
      remainders: ["minecraft:bucket", ...emptyGrid().slice(0, 8)],
    };
  }
  if (only(0, "minecraft:iron_pickaxe")) {
    return { id: "minecraft:iron_ingot", count: 1, remainders: emptyGrid() };
  }
  if (only(0, "minecraft:ghost_ingredient")) {
    return { id: "minecraft:ghost_result", count: 1, remainders: emptyGrid() };
  }
  if (only(0, "minecraft:broken_remainder")) {
    return {
      id: "minecraft:stick",
      count: 1,
      remainders: ["minecraft:ghost_remainder", ...emptyGrid().slice(0, 8)],
    };
  }
  return undefined;
};

interface Harness {
  core: EnhancedCrafterCore<TestStack>;
  container: MemoryContainer;
  meta: MemoryMetadata;
  inv: MemoryContainer;
  out: MemoryContainer;
  drops: DropSink;
  delivery: () => CrafterDelivery<TestStack>;
}

function makeHarness(options?: {
  matcher?: CrafterRecipeMatcher;
  useDefaultMatcher?: boolean;
  rawMeta?: string;
  containerSize?: number;
  outEnabled?: boolean;
}): Harness {
  const container = new MemoryContainer(options?.containerSize ?? CRAFTER_TOTAL_SLOTS);
  const meta = new MemoryMetadata(options?.rawMeta);
  const inv = new MemoryContainer(CRAFTER_INVENTORY_SLOTS);
  const out = new MemoryContainer(3);
  const drops = new DropSink();
  let outEnabled = options?.outEnabled === true;
  const core = new EnhancedCrafterCore<TestStack>({
    container,
    metadata: meta,
    ops,
    ...(options?.useDefaultMatcher === true
      ? {}
      : { recipeMatcher: options?.matcher ?? TEST_MATCHER }),
  });
  const delivery = (): CrafterDelivery<TestStack> => ({
    getOutputTarget: () => (outEnabled ? out : undefined),
    drop: (stack) => drops.drop(stack),
  });
  return {
    core,
    container,
    meta,
    inv,
    out,
    drops,
    delivery,
  };
}

function act(harness: Harness, action: Parameters<EnhancedCrafterCore<TestStack>["applyAction"]>[0]): CoreActionResult {
  return harness.core.applyAction(action, harness.inv);
}

function place(harness: Harness, slot: number, stack: TestStack | undefined): void {
  harness.container.slots[slot] = stack === undefined ? undefined : clone(stack);
}

function outputState(harness: Harness): {
  grid: (TestStack | undefined)[];
  templates: (TestStack | undefined)[];
} {
  return {
    grid: harness.container.slots.slice(0, 9).map((stack) => (stack === undefined ? undefined : clone(stack))),
    templates: harness.container.slots.slice(9, 18).map((stack) => (stack === undefined ? undefined : clone(stack))),
  };
}

test("fresh crafter has normalized metadata, 18 slots and detached views", () => {
  const h = makeHarness();
  const view = h.core.buildView(h.inv);
  assert.equal(view.locked, false);
  assert.equal(view.grid.length, CRAFTER_PRODUCTION_SLOTS);
  assert.equal(view.templates.length, 9);
  assert.equal(view.inventory.length, CRAFTER_INVENTORY_SLOTS);
  assert.deepEqual(view.disabled, new Array(9).fill(false));
  assert.ok(view.grid.every((stack) => stack === undefined));
  assert.equal(view.result, undefined);

  h.inv.slots[0] = makeStack("minecraft:cobblestone", 7);
  place(h, 0, makeStack("minecraft:oak_planks", 2));
  const matched = h.core.buildView(h.inv);
  assert.equal(matched.result?.typeId, "minecraft:stick");
  assert.equal(matched.result?.amount, 4);
  if (matched.grid[0]) (matched.grid[0] as unknown as { amount: number }).amount = 99;
  if (matched.result) (matched.result as unknown as { amount: number }).amount = 99;
  assert.equal(h.container.peek(0)?.amount, 2);
  assert.equal(h.core.buildView(h.inv).result?.amount, 4);
});

test("corrupt metadata falls back to an unlocked empty state without hiding templates", () => {
  for (const raw of ["not-json", "{}", JSON.stringify({ v: 2, locked: true, disabled: new Array(9).fill(false) }), JSON.stringify({ v: 1, locked: true, disabled: [true] })]) {
    const h = makeHarness({ rawMeta: raw });
    const view = h.core.buildView();
    assert.equal(view.locked, false, raw);
    assert.deepEqual(view.disabled, new Array(9).fill(false));
    assert.equal(h.core.buildView().result, undefined);
  }

  const recovered = makeHarness({
    rawMeta: JSON.stringify({ v: 1, locked: false, disabled: new Array(9).fill(false) }),
  });
  place(recovered, 9, makeStack("minecraft:oak_planks", 1));
  const view = recovered.core.buildView();
  assert.equal(view.locked, true, "a physical template must force locked mode");
  assert.equal(view.templates[0]?.typeId, "minecraft:oak_planks");
  assert.equal(view.disabled[0], false);
  assert.equal(view.disabled[1], true);
  assert.equal(act(recovered, { kind: "take", slot: 0 }).ok, false);
});

test("wrong container size is rejected by views and actions", () => {
  const h = makeHarness({ containerSize: 17 });
  assert.throws(() => h.core.buildView(), /18/);
  assert.equal(act(h, { kind: "toggle", slot: 1 }).ok, false);
  assert.equal(h.core.revision, 0);
});

test("manual put splits stacks, preserves variant data and enforces stack limits", () => {
  const h = makeHarness();
  h.inv.slots[0] = makeStack("minecraft:oak_planks", 5, "a");

  const one = act(h, { kind: "put", slot: 2, source: 0, all: false });
  assert.equal(one.ok, true);
  assert.equal(h.inv.peek(0)?.amount, 4);
  assert.equal(h.container.peek(2)?.amount, 1);
  assert.equal(h.container.peek(2)?.data, "a");

  const rest = act(h, { kind: "put", slot: 2, source: 0, all: true });
  assert.equal(rest.ok, true);
  assert.equal(h.inv.peek(0), undefined);
  assert.equal(h.container.peek(2)?.amount, 5);
  assert.equal(h.container.peek(2)?.data, "a");

  const before = h.core.revision;
  h.inv.slots[1] = makeStack("minecraft:oak_planks", 1, "b");
  const variant = act(h, { kind: "put", slot: 2, source: 1, all: true });
  assert.equal(variant.ok, false);
  assert.match(variant.error ?? "", /相同物品/);
  assert.equal(h.core.revision, before);
  assert.equal(h.container.peek(2)?.amount, 5);
  assert.equal(h.container.peek(2)?.data, "a");
  assert.equal(h.inv.peek(1)?.amount, 1);

  h.inv.slots[3] = makeStack("minecraft:iron_pickaxe", 1);
  assert.equal(act(h, { kind: "put", slot: 4, source: 3, all: true }).ok, true);
  assert.equal(h.container.peek(4)?.typeId, "minecraft:iron_pickaxe");
  h.inv.slots[4] = makeStack("minecraft:iron_pickaxe", 1);
  const noStack = act(h, { kind: "put", slot: 4, source: 4, all: true });
  assert.equal(noStack.ok, false);
  assert.match(noStack.error ?? "", /无法叠加/);
  assert.equal(h.container.peek(4)?.amount, 1);
});

test("manual put/take reject disabled, invalid and full targets atomically", () => {
  const h = makeHarness();
  assert.equal(act(h, { kind: "toggle", slot: 1 }).ok, true);
  assert.equal(h.core.buildView().disabled[1], true);
  h.inv.slots[0] = makeStack("minecraft:cobblestone", 4);
  const disabledPut = act(h, { kind: "put", slot: 1, source: 0, all: false });
  assert.equal(disabledPut.ok, false);
  assert.match(disabledPut.error ?? "", /禁用/);
  assert.equal(h.container.peek(1), undefined);
  assert.equal(h.inv.peek(0)?.amount, 4);

  place(h, 2, makeStack("minecraft:cobblestone", 2));
  assert.equal(act(h, { kind: "toggle", slot: 2 }).ok, false, "occupied slots cannot be disabled");
  assert.equal(h.core.buildView().disabled[2], false);

  assert.equal(act(h, { kind: "take", slot: 2 }).ok, true);
  assert.equal(h.inv.peek(0)?.amount, 6, "take merges into an existing compatible stack");
  assert.equal(h.container.peek(2), undefined);

  assert.equal(act(h, { kind: "put", slot: 2, source: 99, all: false }).ok, false);
  assert.equal(act(h, { kind: "put", slot: 9, source: 0, all: false }).ok, false);
  assert.equal(act(h, { kind: "take", slot: 9 }).ok, false);

  place(h, 3, makeStack("minecraft:oak_planks", 3));
  for (let i = 0; i < CRAFTER_INVENTORY_SLOTS; i += 1) h.inv.slots[i] = makeStack("minecraft:dirt", 64);
  const beforeInv = h.inv.slots.map((stack) => (stack ? clone(stack) : undefined));
  const fullTake = act(h, { kind: "take", slot: 3 });
  assert.equal(fullTake.ok, false);
  assert.match(fullTake.error ?? "", /背包已满/);
  assert.equal(h.container.peek(3)?.amount, 3);
  assert.deepEqual(h.inv.slots, beforeInv);
});

test("lock splits one template item, validates recipe creation and keeps revision on rejects", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  assert.equal(act(h, { kind: "lock" }).ok, false, "empty grid cannot lock");
  place(h, 0, makeStack("minecraft:oak_planks", 3));
  const before = h.core.revision;
  const locked = act(h, { kind: "lock" });
  assert.equal(locked.ok, true);
  assert.equal(h.core.revision, before + 1);
  const state = outputState(h);
  assert.equal(state.templates[0]?.amount, 1);
  assert.equal(state.grid[0]?.amount, 2);
  assert.equal(state.grid[0]?.typeId, "minecraft:oak_planks");

  const view = h.core.buildView(h.inv);
  assert.equal(view.locked, true);
  assert.equal(view.result?.typeId, "minecraft:stick");
  assert.equal(view.result?.amount, 4);
  assert.deepEqual(view.disabled, [false, true, true, true, true, true, true, true, true]);
  assert.equal(act(h, { kind: "lock" }).ok, false, "already locked");
  assert.equal(act(h, { kind: "toggle", slot: 1 }).ok, false);

  h.inv.slots[0] = makeStack("minecraft:oak_planks", 2);
  assert.equal(act(h, { kind: "put", slot: 0, source: 0, all: false }).ok, false);
  assert.equal(act(h, { kind: "take", slot: 0 }).ok, false);
  assert.equal(h.container.peek(0)?.amount, 2);
});

test("lock rejects unmatchable and uncreatable outputs or remainders without mutation", () => {
  const unmatched = makeHarness({ matcher: TEST_MATCHER });
  place(unmatched, 0, makeStack("minecraft:cobblestone", 2));
  const noMatch = act(unmatched, { kind: "lock" });
  assert.equal(noMatch.ok, false);
  assert.match(noMatch.error ?? "", /有效/);
  assert.equal(unmatched.core.revision, 0);
  assert.equal(unmatched.container.peek(0)?.amount, 2);

  const ghost = makeHarness({ matcher: TEST_MATCHER });
  place(ghost, 0, makeStack("minecraft:ghost_ingredient", 2));
  const ghostResult = act(ghost, { kind: "lock" });
  assert.equal(ghostResult.ok, false);
  assert.equal(ghostResult.rollbackFailures, undefined);
  assert.equal(ghost.core.revision, 0);
  assert.equal(outputState(ghost).templates.every((stack) => stack === undefined), true);
  assert.equal(ghost.container.peek(0)?.amount, 2);

  const broken = makeHarness({ matcher: TEST_MATCHER });
  place(broken, 0, makeStack("minecraft:broken_remainder", 2));
  const brokenResult = act(broken, { kind: "lock" });
  assert.equal(brokenResult.ok, false);
  assert.equal(broken.core.revision, 0);
  assert.equal(broken.container.peek(0)?.amount, 2);

});

test("lock uses only enabled slots and rolls back every write on failure", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  assert.equal(act(h, { kind: "toggle", slot: 7 }).ok, true);
  const beforeLock = h.core.revision;
  const beforeMeta = h.meta.read();
  place(h, 0, makeStack("minecraft:oak_planks", 2));
  place(h, 7, makeStack("minecraft:dirt", 5));
  // A disabled slot must normally be empty; external forced contents must not
  // become a hidden ingredient, be silently deleted or be written around.
  const blocked = act(h, { kind: "lock" });
  assert.equal(blocked.ok, false);
  assert.match(blocked.error ?? "", /禁用槽位/);
  assert.equal(h.core.buildView().locked, false);
  assert.equal(h.container.peek(7)?.amount, 5);
  assert.equal(h.container.peek(0)?.amount, 2);
  assert.equal(h.core.revision, beforeLock);
  place(h, 7, undefined);

  h.container.failSlotsOnce.add(9);
  const failed = act(h, { kind: "lock" });
  assert.equal(failed.ok, false);
  assert.equal(failed.rollbackFailures, undefined);
  assert.equal(h.core.buildView().locked, false);
  assert.equal(h.container.peek(0)?.amount, 2);
  assert.equal(h.container.peek(9), undefined);
  assert.equal(h.container.peek(7), undefined);
  assert.equal(h.meta.read(), beforeMeta);
  assert.equal(h.core.revision, beforeLock);

  h.container.failSlotsOnce.clear();
  const retry = act(h, { kind: "lock" });
  assert.equal(retry.ok, true);
  assert.equal(h.core.buildView().disabled[7], true);
  assert.equal(h.container.peek(9)?.amount, 1);
});

test("unlock restores templates into production, merges partial stacks and re-enables all slots", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  place(h, 0, makeStack("minecraft:oak_planks", 3));
  assert.equal(act(h, { kind: "lock" }).ok, true);
  h.inv.slots[5] = makeStack("minecraft:coal", 7);
  const unlocked = act(h, { kind: "unlock" });
  assert.equal(unlocked.ok, true);
  const state = outputState(h);
  assert.equal(state.grid[0]?.typeId, "minecraft:oak_planks");
  assert.equal(state.grid[0]?.amount, 3, "template merges back into the matching production stack");
  assert.equal(state.templates.every((stack) => stack === undefined), true);
  assert.deepEqual(h.core.buildView().disabled, new Array(9).fill(false));
  assert.equal(h.core.buildView().locked, false);
  assert.equal(h.inv.peek(5)?.amount, 7);
});

test("unlock spills templates into inventory when a slot cannot merge and fails atomically if inventory is full", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  place(h, 0, makeStack("minecraft:oak_planks", 1));
  assert.equal(act(h, { kind: "lock" }).ok, true);
  // Simulate external contents blocking the original slot while locked.
  place(h, 0, makeStack("minecraft:cobblestone", 64));
  h.inv.slots[3] = makeStack("minecraft:oak_planks", 15, "different");
  const spilled = act(h, { kind: "unlock" });
  assert.equal(spilled.ok, true);
  assert.equal(h.inv.peek(0)?.typeId, "minecraft:oak_planks");
  assert.equal(h.inv.peek(0)?.amount, 1);
  assert.equal(h.container.peek(0)?.typeId, "minecraft:cobblestone");
  assert.equal(h.core.buildView().locked, false);
  assert.equal(h.core.buildView().disabled.every((flag) => flag === false), true);

  const full = makeHarness({ matcher: TEST_MATCHER });
  place(full, 0, makeStack("minecraft:oak_planks", 1));
  assert.equal(act(full, { kind: "lock" }).ok, true);
  place(full, 0, makeStack("minecraft:cobblestone", 64));
  for (let i = 0; i < CRAFTER_INVENTORY_SLOTS; i += 1) full.inv.slots[i] = makeStack("minecraft:dirt", 64);
  const rejected = act(full, { kind: "unlock" });
  assert.equal(rejected.ok, false);
  assert.match(rejected.error ?? "", /背包已满/);
  assert.equal(full.core.buildView().locked, true);
  assert.equal(full.container.peek(0)?.typeId, "minecraft:cobblestone");
  assert.equal(full.container.peek(9)?.typeId, "minecraft:oak_planks");
  assert.equal(full.inv.peek(0)?.typeId, "minecraft:dirt");
});

test("unlock rolls back template, inventory and metadata together on a written-output failure", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  place(h, 0, makeStack("minecraft:oak_planks", 1));
  assert.equal(act(h, { kind: "lock" }).ok, true);
  place(h, 0, makeStack("minecraft:cobblestone", 64));
  const revision = h.core.revision;
  h.inv.failSlotsOnce.add(0);
  const failed = act(h, { kind: "unlock" });
  assert.equal(failed.ok, false);
  assert.equal(failed.rollbackFailures, undefined);
  assert.equal(h.core.revision, revision);
  assert.equal(h.inv.peek(0), undefined);
  assert.equal(h.container.peek(9)?.typeId, "minecraft:oak_planks");
  assert.equal(h.container.peek(0)?.typeId, "minecraft:cobblestone");
  assert.equal(h.core.buildView().locked, true);
  assert.equal(JSON.parse(h.meta.read() ?? "{}").locked, true);
});

test("real ID-only recipe index locks, previews and crafts the add-on placer recipe", () => {
  const h = makeHarness({ useDefaultMatcher: true });
  const pattern = [
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:redstone",
    "minecraft:quartz",
    "minecraft:redstone",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
  ];
  pattern.forEach((id, index) => place(h, index, makeStack(id, 2)));
  const locked = act(h, { kind: "lock" });
  assert.equal(locked.ok, true);
  assert.equal(h.core.buildView().result?.typeId, "mineblyat:placer");
  const rise = h.core.observePower(true, 10);
  assert.equal(rise.kind === "rise" ? rise.token : -1, 1);
  const result = h.core.craftAt(1, 10 + ENHANCED_CRAFTER_POWER_DELAY_TICKS, h.delivery());
  assert.equal(result.status, "crafted");
  assert.equal(result.sound, "crafter.craft");
  for (let i = 0; i < 9; i += 1) {
    assert.equal(h.container.peek(i), undefined, `production stock ${i} was one and is now consumed`);
    assert.equal(h.container.peek(9 + i)?.amount, 1, `template ${i} untouched`);
  }
  assert.deepEqual(h.drops.active(), [makeStack("mineblyat:placer", 1)]);
});

test("redstone rising edge is debounced at tick+4 and a short low pulse never cancels it", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  place(h, 0, makeStack("minecraft:oak_planks", 3));
  assert.equal(act(h, { kind: "lock" }).ok, true);

  assert.deepEqual(h.core.observePower(false, 99), { kind: "none" });
  assert.equal(h.core.triggered, false);
  const rise = h.core.observePower(true, 100);
  assert.deepEqual(rise, { kind: "rise", token: 1, dueTick: 104 });
  assert.equal(h.core.pendingDueTick, 104);
  assert.equal(h.core.triggered, true);
  assert.deepEqual(h.core.observePower(true, 101), { kind: "none" }, "sustained high does not retrigger");

  assert.deepEqual(h.core.observePower(false, 102), { kind: "fall" });
  assert.equal(h.core.pendingDueTick, 104, "falling edge keeps the pending craft");
  assert.equal(h.core.triggered, true, "triggered stays latched until execution");
  assert.deepEqual(h.core.observePower(true, 103), { kind: "none" }, "new rise while pending does not duplicate");
  assert.equal(h.core.pendingDueTick, 104);

  const early = h.core.craftAt(1, 103, h.delivery());
  assert.equal(early.status, "early");
  assert.equal(early.crafted, false);
  assert.equal(early.dueTick, 104);
  assert.equal(h.core.pendingDueTick, 104);
  assert.equal(h.core.triggered, true);

  const stale = h.core.craftAt(99, 104, h.delivery());
  assert.equal(stale.status, "stale");
  assert.equal(h.core.pendingDueTick, 104);

  const crafted = h.core.craftAt(1, 104, h.delivery());
  assert.equal(crafted.status, "crafted");
  assert.equal(crafted.crafted, true);
  assert.equal(crafted.sound, "crafter.craft");
  assert.equal(h.core.pendingDueTick, undefined);
  assert.equal(h.core.triggered, false);
  assert.equal(h.core.crafting, true);
  assert.equal(h.core.finishCraftingPulse(), true);
  assert.equal(h.core.finishCraftingPulse(), false);
  assert.equal(h.core.crafting, false);
  assert.equal(h.container.peek(0)?.amount, 1);
  assert.deepEqual(h.drops.active(), [makeStack("minecraft:stick", 4)]);

  assert.deepEqual(h.core.observePower(false, 105), { kind: "fall" });
  const second = h.core.observePower(true, 106);
  assert.deepEqual(second, { kind: "rise", token: 2, dueTick: 110 });
  assert.equal(h.core.craftAt(1, 110, h.delivery()).status, "stale");
  assert.equal(h.core.craftAt(2, 110, h.delivery()).status, "crafted");
  assert.equal(h.container.peek(0), undefined, "second craft consumes last stock item");

  assert.deepEqual(h.core.observePower(false, 111), { kind: "fall" });
  const third = h.core.observePower(true, 112);
  assert.equal(third.kind, "rise");
  const failed = h.core.craftAt(third.kind === "rise" ? third.token : -1, 116, h.delivery());
  assert.equal(failed.status, "failed");
  assert.equal(failed.crafted, false);
  assert.equal(failed.sound, "crafter.fail");
  assert.equal(h.core.pendingDueTick, undefined);
  assert.equal(h.core.triggered, false, "failed craft clears trigger latch");
  assert.equal(h.container.peek(9)?.amount, 1, "template survives a failed craft");
});

test("unlocked redstone crafts consume materials without templates and support non-stackable items", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  place(h, 0, makeStack("minecraft:iron_pickaxe", 1));
  const rise = h.core.observePower(true, 0);
  assert.equal(rise.kind, "rise");
  const result = h.core.craftAt(rise.kind === "rise" ? rise.token : -1, 4, h.delivery());
  assert.equal(result.status, "crafted");
  assert.equal(h.container.peek(0), undefined);
  assert.deepEqual(h.drops.active(), [makeStack("minecraft:iron_ingot", 1)]);
  assert.ok(outputState(h).templates.every((stack) => stack === undefined));
});

test("craft delivers product and bucket remainder to front container, filling partial stacks first", () => {
  const h = makeHarness({ matcher: TEST_MATCHER, outEnabled: true });
  h.out.slots[1] = makeStack("minecraft:stick", 63);
  place(h, 0, makeStack("minecraft:oak_planks", 2));
  assert.equal(act(h, { kind: "lock" }).ok, true);
  const rise = h.core.observePower(true, 0);
  const token = rise.kind === "rise" ? rise.token : -1;
  assert.equal(h.core.craftAt(token, 4, h.delivery()).status, "crafted");
  assert.equal(h.out.peek(0)?.typeId, "minecraft:stick");
  assert.equal(h.out.peek(0)?.amount, 3, "overflow past the filled slot goes to the first empty slot");
  assert.equal(h.out.peek(1)?.amount, 64, "one fills existing stack 63 -> 64 first");
  assert.deepEqual(h.drops.active(), []);

  const cake = makeHarness({ matcher: TEST_MATCHER, outEnabled: true });
  place(cake, 0, makeStack("minecraft:milk_bucket", 1));
  place(cake, 1, makeStack("minecraft:sugar", 1));
  // Unlocked crafting consumes the ingredients in place and routes the cake
  // plus empty bucket without creating templates.
  const riseCake = cake.core.observePower(true, 20);
  const cakeResult = cake.core.craftAt(riseCake.kind === "rise" ? riseCake.token : -1, 24, cake.delivery());
  assert.equal(cakeResult.status, "crafted");
  assert.equal(cake.container.peek(0), undefined);
  assert.equal(cake.container.peek(1), undefined);
  assert.equal(cake.out.peek(0)?.typeId, "minecraft:cake");
  assert.equal(cake.out.peek(1)?.typeId, "minecraft:bucket");
  assert.equal(cake.out.peek(1)?.amount, 1);
});

test("craft spills output overflow at the front and rolls back ingredients and drops on failure", () => {
  const success = makeHarness({ matcher: TEST_MATCHER, outEnabled: true });
  success.out.slots[0] = makeStack("minecraft:stick", 62);
  place(success, 0, makeStack("minecraft:oak_planks", 2));
  const riseOk = success.core.observePower(true, 0);
  const ok = success.core.craftAt(riseOk.kind === "rise" ? riseOk.token : -1, 4, success.delivery());
  assert.equal(ok.status, "crafted");
  assert.equal(success.out.peek(0)?.amount, 64);
  assert.equal(success.out.peek(1)?.typeId, "minecraft:stick");
  assert.equal(success.out.peek(1)?.amount, 2);
  assert.deepEqual(success.drops.active(), []);

  const fail = makeHarness({ matcher: TEST_MATCHER, outEnabled: true });
  fail.out.slots[0] = makeStack("minecraft:stick", 63);
  fail.out.slots[1] = makeStack("minecraft:stick", 63);
  fail.out.slots[2] = makeStack("minecraft:stick", 63);
  fail.drops.failOnCall = 1;
  place(fail, 0, makeStack("minecraft:oak_planks", 2));
  const riseFail = fail.core.observePower(true, 0);
  const token = riseFail.kind === "rise" ? riseFail.token : -1;
  const revision = fail.core.revision;
  const failed = fail.core.craftAt(token, 4, fail.delivery());
  assert.equal(failed.status, "error");
  assert.equal(failed.crafted, false);
  assert.equal(failed.rollbackFailures, undefined);
  assert.equal(fail.core.revision, revision);
  assert.equal(fail.out.peek(0)?.amount, 63, "partial output stack restored");
  assert.equal(fail.out.peek(1)?.amount, 63);
  assert.equal(fail.out.peek(2)?.amount, 63);
  assert.equal(fail.container.peek(0)?.amount, 2, "ingredients restored");
  assert.deepEqual(fail.drops.active(), []);
  assert.equal(fail.core.pendingDueTick, undefined);
  assert.equal(fail.core.triggered, false);
});

test("craft rolls back container writes, remainder drops and reports drop cleanup failures", () => {
  const writeFail = makeHarness({ matcher: TEST_MATCHER });
  place(writeFail, 0, makeStack("minecraft:oak_planks", 2));
  const rise = writeFail.core.observePower(true, 0);
  const token = rise.kind === "rise" ? rise.token : -1;
  writeFail.container.failSlotsOnce.add(0);
  const failedWrite = writeFail.core.craftAt(token, 4, writeFail.delivery());
  assert.equal(failedWrite.status, "error");
  assert.equal(failedWrite.rollbackFailures, undefined);
  assert.equal(writeFail.container.peek(0)?.amount, 2);
  assert.deepEqual(writeFail.drops.active(), []);
  assert.equal(writeFail.core.revision, 0);

  const remainderFail = makeHarness({ matcher: TEST_MATCHER });
  place(remainderFail, 0, makeStack("minecraft:milk_bucket", 1));
  place(remainderFail, 1, makeStack("minecraft:sugar", 2));
  remainderFail.drops.failOnCall = 2; // cake drops, then bucket drop fails
  const rise2 = remainderFail.core.observePower(true, 0);
  const failedDrop = remainderFail.core.craftAt(rise2.kind === "rise" ? rise2.token : -1, 4, remainderFail.delivery());
  assert.equal(failedDrop.status, "error");
  assert.equal(remainderFail.container.peek(0)?.amount, 1);
  assert.equal(remainderFail.container.peek(1)?.amount, 2);
  assert.deepEqual(remainderFail.drops.active(), [], "first drop handle removed during rollback");

  const cleanup = makeHarness({ matcher: TEST_MATCHER });
  place(cleanup, 0, makeStack("minecraft:milk_bucket", 1));
  place(cleanup, 1, makeStack("minecraft:sugar", 1));
  cleanup.drops.failOnCall = 2;
  cleanup.drops.failRemove = true;
  const rise3 = cleanup.core.observePower(true, 0);
  const failedCleanup = cleanup.core.craftAt(rise3.kind === "rise" ? rise3.token : -1, 4, cleanup.delivery());
  assert.equal(failedCleanup.status, "error");
  assert.equal(failedCleanup.crafted, false);
  assert.equal(failedCleanup.rollbackFailures?.length, 1);
  assert.equal(cleanup.container.peek(0)?.amount, 1, "physical materials still restored");
  assert.equal(cleanup.container.peek(1)?.amount, 1);
  assert.equal(cleanup.core.crafting, false);
});

test("craft errors for missing delivery, create failure or missing output read leave stock intact", () => {
  const noDelivery = makeHarness({ matcher: TEST_MATCHER });
  place(noDelivery, 0, makeStack("minecraft:oak_planks", 2));
  const r1 = noDelivery.core.observePower(true, 0);
  const noOut = noDelivery.core.craftAt(r1.kind === "rise" ? r1.token : -1, 4);
  assert.equal(noOut.status, "error");
  assert.equal(noDelivery.container.peek(0)?.amount, 2);
  assert.equal(noDelivery.core.crafting, false);

  const createFail = makeHarness({ matcher: TEST_MATCHER });
  place(createFail, 0, makeStack("minecraft:broken_remainder", 2));
  const r2 = createFail.core.observePower(true, 0);
  const create = createFail.core.craftAt(r2.kind === "rise" ? r2.token : -1, 4, createFail.delivery());
  assert.equal(create.status, "error");
  assert.equal(createFail.container.peek(0)?.amount, 2);
  assert.deepEqual(createFail.drops.active(), []);

  const readFail = makeHarness({ matcher: TEST_MATCHER, outEnabled: true });
  readFail.out.getSize = () => -1;
  place(readFail, 0, makeStack("minecraft:oak_planks", 2));
  const r3 = readFail.core.observePower(true, 0);
  const read = readFail.core.craftAt(r3.kind === "rise" ? r3.token : -1, 4, readFail.delivery());
  assert.equal(read.status, "error");
  assert.equal(readFail.container.peek(0)?.amount, 2);
  assert.deepEqual(readFail.drops.active(), []);

  const noRecipe = makeHarness({ matcher: TEST_MATCHER });
  place(noRecipe, 0, makeStack("minecraft:dirt", 2));
  const r4 = noRecipe.core.observePower(true, 0);
  const unmatched = noRecipe.core.craftAt(r4.kind === "rise" ? r4.token : -1, 4, noRecipe.delivery());
  assert.equal(unmatched.status, "failed");
  assert.equal(unmatched.sound, "crafter.fail");
  assert.equal(noRecipe.container.peek(0)?.amount, 2);
});

test("finishCraftingPulse, invalidate and resetOnPlace clear only runtime-only state", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  place(h, 0, makeStack("minecraft:oak_planks", 3));
  assert.equal(act(h, { kind: "lock" }).ok, true);
  const rise = h.core.observePower(true, 0);
  assert.equal(rise.kind, "rise");
  h.core.invalidate();
  assert.equal(h.core.pendingDueTick, undefined);
  assert.equal(h.core.triggered, false);
  assert.equal(h.core.craftAt(rise.kind === "rise" ? rise.token : -1, 4, h.delivery()).status, "stale");
  assert.equal(h.core.buildView().locked, true, "invalidate keeps persisted lock/templates");
  assert.equal(h.container.peek(9)?.amount, 1);
  const rise2 = h.core.observePower(false, 5);
  assert.equal(rise2.kind, "fall");
  const rise3 = h.core.observePower(true, 6);
  assert.equal(rise3.kind, "rise");
  assert.equal(h.core.craftAt(rise3.kind === "rise" ? rise3.token : -1, 10, h.delivery()).status, "crafted");
  assert.equal(h.core.crafting, true);
  h.core.resetOnPlace();
  assert.equal(h.core.crafting, false);
  assert.equal(h.core.pendingDueTick, undefined);
});

test("observed power transaction failure leaves persisted edge state untouched", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  h.meta.failOnWrites.add(1);
  assert.throws(() => h.core.observePower(true, 0), /无法保存供电状态/);
  assert.equal(JSON.parse(h.meta.read() ?? "{}").powered, undefined);
  const rise = h.core.observePower(true, 1);
  assert.equal(rise.kind, "rise");
  assert.equal(JSON.parse(h.meta.read() ?? "{}").powered, true);
});

test("unlocked hopper insertion fills empty slots first, then balances the least matching stock", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  assert.equal(act(h, { kind: "toggle", slot: 0 }).ok, true);
  place(h, 1, makeStack("minecraft:oak_planks", 10, "a"));
  place(h, 2, makeStack("minecraft:oak_planks", 10, "a"));
  place(h, 3, makeStack("minecraft:oak_planks", 5, "b"));
  const source = new MemoryContainer(4, [
    makeStack("minecraft:oak_planks", 3, "a"),
    makeStack("minecraft:oak_planks", 2, "b"),
    makeStack("minecraft:cobblestone", 1),
    makeStack("minecraft:oak_planks", 1, "a"),
  ]);

  for (const slot of [4, 5, 6]) {
    assert.deepEqual(h.core.hopperInsertFrom(source), { ok: true, moved: true });
    assert.equal(h.container.peek(slot)?.typeId, "minecraft:oak_planks");
    assert.equal(h.container.peek(slot)?.amount, 1);
    assert.equal(h.container.peek(slot)?.data, "a");
  }
  assert.equal(source.peek(0), undefined);
  assert.equal(h.container.peek(0), undefined, "disabled slot is never filled");
  assert.equal(h.container.peek(1)?.amount, 10, "an existing partial stack is not preferred over an empty slot");
  assert.equal(h.container.peek(2)?.amount, 10);

  for (const slot of [7, 8]) {
    assert.equal(h.core.hopperInsertFrom(source).moved, true);
    assert.equal(h.container.peek(slot)?.data, "b");
    assert.equal(h.container.peek(slot)?.amount, 1);
  }
  assert.equal(source.peek(1), undefined);
  assert.equal(h.container.peek(3)?.amount, 5, "different metadata never merges");

  assert.equal(h.core.hopperInsertFrom(source).moved, true, "after empties are full, balance into the least stock");
  assert.equal(source.peek(3), undefined);
  assert.equal(h.container.peek(4)?.amount, 2, "slots 4/5/6 tie at one; the lowest index receives the item");
  assert.equal(h.container.peek(5)?.amount, 1);
  assert.equal(h.container.peek(6)?.amount, 1);
  assert.equal(h.core.revision, 7, "toggle plus six successful transfers");

  assert.deepEqual(h.core.hopperInsertFrom(source), { ok: true, moved: false }, "unusable item stays in source");
  assert.equal(source.peek(2)?.typeId, "minecraft:cobblestone");
  assert.equal(source.peek(2)?.amount, 1);
  assert.equal(h.core.revision, 7, "a refused transfer does not advance the revision");
});

test("locked hopper insertion matches templates exactly, distributes stock 3:2 and keeps templates across pulses", () => {
  const h = makeHarness({ matcher: TEST_MATCHER, outEnabled: true });
  place(h, 0, makeStack("minecraft:oak_planks", 1));
  place(h, 1, makeStack("minecraft:oak_planks", 1));
  assert.equal(act(h, { kind: "lock" }).ok, true);
  assert.equal(h.container.peek(9)?.typeId, "minecraft:oak_planks");
  assert.equal(h.container.peek(9)?.amount, 1);
  assert.equal(h.container.peek(10)?.amount, 1);

  const source = new MemoryContainer(4, [
    makeStack("minecraft:cobblestone", 2),
    makeStack("minecraft:birch_planks", 1),
    makeStack("minecraft:oak_planks", 1, "different_metadata"),
    makeStack("minecraft:oak_planks", 5),
  ]);
  for (let call = 0; call < 5; call += 1) {
    assert.deepEqual(h.core.hopperInsertFrom(source), { ok: true, moved: true });
  }
  assert.equal(h.container.peek(0)?.amount, 3);
  assert.equal(h.container.peek(1)?.amount, 2);
  assert.equal(h.container.peek(9)?.amount, 1, "stock 3:2 never changes the first protected template");
  assert.equal(h.container.peek(10)?.amount, 1);
  assert.equal(h.container.peek(9)?.typeId, "minecraft:oak_planks");
  assert.equal(h.container.peek(10)?.typeId, "minecraft:oak_planks");
  assert.equal(h.container.peek(9)?.data, undefined, "template retains its exact metadata");
  for (let slot = 2; slot < 9; slot += 1) assert.equal(h.container.peek(slot), undefined, `disabled slot ${slot}`);
  for (let slot = 11; slot < 18; slot += 1) assert.equal(h.container.peek(slot), undefined, `empty template ${slot}`);
  assert.deepEqual(source.slots.slice(0, 3), [
    makeStack("minecraft:cobblestone", 2),
    makeStack("minecraft:birch_planks", 1),
    makeStack("minecraft:oak_planks", 1, "different_metadata"),
  ], "wrong type, a real different wood and mismatched metadata all stay in the hopper");
  assert.equal(source.peek(3), undefined);
  assert.equal(h.core.revision, 6, "lock plus five accepted items");

  const first = h.core.observePower(true, 100);
  assert.equal(first.kind, "rise");
  assert.equal(h.core.craftAt(first.kind === "rise" ? first.token : -1, 104, h.delivery()).status, "crafted");
  assert.equal(h.container.peek(0)?.amount, 2);
  assert.equal(h.container.peek(1)?.amount, 1);
  assert.equal(h.core.observePower(false, 105).kind, "fall");
  const second = h.core.observePower(true, 106);
  assert.equal(second.kind, "rise");
  assert.equal(h.core.craftAt(second.kind === "rise" ? second.token : -1, 110, h.delivery()).status, "crafted");
  assert.equal(h.container.peek(0)?.amount, 1, "3:2 stock becomes 1:0 after two crafts");
  assert.equal(h.container.peek(1), undefined);
  assert.equal(h.container.peek(9)?.amount, 1, "the first template survives both crafts");
  assert.equal(h.container.peek(10)?.amount, 1, "the second template survives both crafts");
  assert.equal(h.out.peek(0)?.typeId, "minecraft:oak_sign");
  assert.equal(h.out.peek(0)?.amount, 2);
});

test("locked hopper insertion rejects wrong variants, full stacks and stacks capped below 64", () => {
  const variant = makeHarness({ matcher: TEST_MATCHER });
  place(variant, 0, makeStack("minecraft:oak_planks", 2, "variant_a"));
  place(variant, 1, makeStack("minecraft:oak_planks", 2, "variant_a"));
  assert.equal(act(variant, { kind: "lock" }).ok, true);
  const wrongVariant = new MemoryContainer(1, [makeStack("minecraft:oak_planks", 4)]);
  assert.deepEqual(variant.core.hopperInsertFrom(wrongVariant), { ok: true, moved: false });
  assert.equal(wrongVariant.peek(0)?.amount, 4);
  const rightVariant = new MemoryContainer(1, [makeStack("minecraft:oak_planks", 4, "variant_a")]);
  assert.equal(variant.core.hopperInsertFrom(rightVariant).moved, true);
  assert.equal(variant.container.peek(0)?.amount, 2, "existing stock in the lowest partial slot is topped up");
  assert.equal(variant.container.peek(1)?.amount, 1);

  const full = makeHarness({ matcher: TEST_MATCHER });
  place(full, 0, makeStack("minecraft:oak_planks", 64));
  place(full, 1, makeStack("minecraft:oak_planks", 64));
  assert.equal(act(full, { kind: "lock" }).ok, true);
  const source = new MemoryContainer(1, [makeStack("minecraft:oak_planks", 3)]);
  assert.equal(full.core.hopperInsertFrom(source).moved, true);
  assert.equal(full.container.peek(0)?.amount, 64);
  assert.equal(full.container.peek(1)?.amount, 63);
  assert.equal(full.core.hopperInsertFrom(source).moved, true);
  assert.equal(full.container.peek(1)?.amount, 64);
  assert.deepEqual(full.core.hopperInsertFrom(source), { ok: true, moved: false });
  assert.equal(source.peek(0)?.amount, 1, "no transfer above 64");
  assert.equal(full.container.peek(9)?.amount, 1);
  assert.equal(full.container.peek(10)?.amount, 1);

  const signsMatcher: CrafterRecipeMatcher = (grid) =>
    grid[0] === "minecraft:oak_sign" && grid.slice(1).every((cell) => cell === undefined)
      ? { id: "minecraft:stick", count: 1, remainders: emptyGrid() }
      : undefined;
  const signs = makeHarness({ matcher: signsMatcher });
  place(signs, 0, makeStack("minecraft:oak_sign", 16));
  assert.equal(act(signs, { kind: "lock" }).ok, true);
  const signSource = new MemoryContainer(1, [makeStack("minecraft:oak_sign", 2)]);
  assert.equal(signs.core.hopperInsertFrom(signSource).moved, true);
  assert.equal(signs.container.peek(0)?.amount, 16, "an item's maxAmount of 16 wins over the global 64 cap");
  assert.deepEqual(signs.core.hopperInsertFrom(signSource), { ok: true, moved: false });
  assert.equal(signSource.peek(0)?.amount, 1);

  const bigMatcher: CrafterRecipeMatcher = (grid) =>
    grid[0] === "minecraft:oversized_test" && grid.slice(1).every((cell) => cell === undefined)
      ? { id: "minecraft:stick", count: 1, remainders: emptyGrid() }
      : undefined;
  const big = makeHarness({ matcher: bigMatcher });
  const oversized = (amount: number): TestStack => ({
    typeId: "minecraft:oversized_test",
    amount,
    maxAmount: 128,
  });
  place(big, 0, oversized(65));
  assert.equal(act(big, { kind: "lock" }).ok, true);
  assert.equal(big.container.peek(0)?.amount, 64);
  const bigSource = new MemoryContainer(1, [oversized(2)]);
  assert.deepEqual(big.core.hopperInsertFrom(bigSource), { ok: true, moved: false }, "maxAmount 128 is still capped at 64");
  assert.equal(bigSource.peek(0)?.amount, 2);
  assert.equal(big.container.peek(0)?.amount, 64);
  assert.equal(big.container.peek(9)?.amount, 1);
});

test("hopper insertion refuses empty, full, invalid and wrong-ingredient inputs without mutation", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  const source = new MemoryContainer(2);
  assert.deepEqual(h.core.hopperInsertFrom(source), { ok: true, moved: false }, "empty source");
  source.slots[0] = makeStack("minecraft:oak_planks", 2);
  assert.equal(h.core.hopperInsertFrom(source).moved, true);

  const full = makeHarness({ matcher: TEST_MATCHER });
  for (let i = 0; i < 9; i += 1) place(full, i, makeStack("minecraft:oak_planks", 64, "other"));
  const blockedSource = new MemoryContainer(1, [makeStack("minecraft:oak_planks", 2)]);
  assert.deepEqual(full.core.hopperInsertFrom(blockedSource), { ok: true, moved: false });
  assert.equal(blockedSource.peek(0)?.amount, 2);
  assert.equal(full.core.revision, 0);

  const onlyFirstTemplate = makeHarness({ matcher: TEST_MATCHER });
  place(onlyFirstTemplate, 0, makeStack("minecraft:oak_planks", 1));
  assert.equal(act(onlyFirstTemplate, { kind: "lock" }).ok, true);
  const mixed = new MemoryContainer(2, [
    makeStack("minecraft:stick", 2),
    makeStack("minecraft:oak_planks", 2),
  ]);
  assert.equal(onlyFirstTemplate.core.hopperInsertFrom(mixed).moved, true);
  assert.equal(mixed.peek(0)?.amount, 2, "wrong first source stack is left untouched");
  assert.equal(mixed.peek(1)?.amount, 1);
  assert.equal(onlyFirstTemplate.container.peek(0)?.amount, 1);
  assert.equal(onlyFirstTemplate.container.peek(9)?.amount, 1);

  const bad = makeHarness({ matcher: TEST_MATCHER });
  for (const size of [0, -1, 257, 1.5]) {
    const bogus = { getSize: () => size, read: () => undefined, write: () => undefined } as CrafterContainer<TestStack>;
    const result = bad.core.hopperInsertFrom(bogus);
    assert.equal(result.ok, false);
    assert.equal(result.moved, false);
  }
  const invalidAmount = new MemoryContainer(2, [
    { typeId: "minecraft:oak_planks", amount: 0, maxAmount: 64 },
    makeStack("minecraft:oak_planks", 2),
  ]);
  const invalid = bad.core.hopperInsertFrom(invalidAmount);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.moved, false);
  assert.equal(invalidAmount.peek(1)?.amount, 2, "malformed input is rejected before touching a later slot");
  assert.equal(bad.container.peek(0), undefined);
});

test("hopper insertion is fully transactional on source, container or metadata write failures", () => {
  const first = makeHarness({ matcher: TEST_MATCHER });
  const source = new MemoryContainer(1, [makeStack("minecraft:oak_planks", 2)]);
  first.container.failSlotsOnce.add(0);
  const failedContainer = first.core.hopperInsertFrom(source);
  assert.equal(failedContainer.ok, false);
  assert.equal(failedContainer.moved, false);
  assert.equal(failedContainer.rollbackFailures, undefined);
  assert.equal(first.container.peek(0), undefined);
  assert.equal(source.peek(0)?.amount, 2);
  assert.equal(first.core.revision, 0);

  const second = makeHarness({ matcher: TEST_MATCHER });
  const source2 = new MemoryContainer(1, [makeStack("minecraft:oak_planks", 2)]);
  source2.failSlotsOnce.add(0);
  const failedSource = second.core.hopperInsertFrom(source2);
  assert.equal(failedSource.ok, false);
  assert.equal(failedSource.moved, false);
  assert.equal(second.container.peek(0), undefined);
  assert.equal(source2.peek(0)?.amount, 2);
  assert.equal(second.core.revision, 0);
});

test("hopper extraction takes production stock while locked and unlocked, merging downstream before using empty slots", () => {
  const h = makeHarness();
  const dest = new MemoryContainer(2);
  dest.slots[0] = makeStack("minecraft:oak_planks", 10, "a");
  place(h, 0, makeStack("minecraft:oak_planks", 2, "a"));
  assert.deepEqual(h.core.hopperExtractTo(dest), { ok: true, moved: true });
  assert.equal(h.container.peek(0)?.amount, 1);
  assert.equal(dest.peek(0)?.amount, 11);
  assert.equal(dest.peek(1), undefined);
  assert.equal(h.core.revision, 1);

  place(h, 0, undefined);
  place(h, 1, makeStack("minecraft:cobblestone", 2));
  assert.equal(h.core.hopperExtractTo(dest).moved, true);
  assert.equal(dest.peek(1)?.typeId, "minecraft:cobblestone");
  assert.equal(dest.peek(1)?.amount, 1);
  assert.equal(h.container.peek(1)?.amount, 1);

  place(h, 0, undefined);
  place(h, 1, undefined);
  for (const slot of [0, 1, 2, 3]) place(h, slot, undefined);
  const destFull = new MemoryContainer(1, [makeStack("minecraft:dirt", 64)]);
  place(h, 2, makeStack("minecraft:stick", 2, "other"));
  assert.deepEqual(h.core.hopperExtractTo(destFull), { ok: true, moved: false });
  assert.equal(destFull.peek(0)?.typeId, "minecraft:dirt");
  assert.equal(h.container.peek(2)?.amount, 2);

  const downstream = new MemoryContainer(2, [makeStack("minecraft:dirt", 63), undefined]);
  place(h, 2, undefined);
  place(h, 3, makeStack("minecraft:dirt", 2));
  assert.equal(h.core.hopperExtractTo(downstream).moved, true);
  assert.equal(downstream.peek(0)?.amount, 64, "a compatible existing stack is filled before an empty slot");
  assert.equal(downstream.peek(1), undefined);
  assert.equal(h.container.peek(3)?.amount, 1);
  assert.equal(h.core.hopperExtractTo(downstream).moved, true);
  assert.equal(downstream.peek(0)?.amount, 64);
  assert.equal(downstream.peek(1)?.typeId, "minecraft:dirt", "once the partial stack is full, the empty slot receives the item");
  assert.equal(downstream.peek(1)?.amount, 1);
  assert.equal(h.container.peek(3), undefined);

  const onlyStickSpace = new MemoryContainer(1, [makeStack("minecraft:stick", 63)]);
  place(h, 1, makeStack("minecraft:dirt", 2));
  place(h, 3, undefined);
  place(h, 4, makeStack("minecraft:stick", 2));
  assert.equal(h.core.hopperExtractTo(onlyStickSpace).moved, true);
  assert.equal(h.container.peek(1)?.amount, 2, "an earlier production stack that cannot fit is skipped");
  assert.equal(onlyStickSpace.peek(0)?.amount, 64);
  assert.equal(h.container.peek(4)?.amount, 1);
  assert.deepEqual(h.core.hopperExtractTo(onlyStickSpace), { ok: true, moved: false });
  assert.equal(h.container.peek(1)?.amount, 2);

  const locked = makeHarness({ matcher: TEST_MATCHER });
  place(locked, 0, makeStack("minecraft:oak_planks", 5));
  place(locked, 1, makeStack("minecraft:oak_planks", 4));
  assert.equal(act(locked, { kind: "lock" }).ok, true);
  const templatesBefore = outputState(locked).templates;
  assert.equal(locked.container.peek(0)?.amount, 4);
  assert.equal(locked.container.peek(1)?.amount, 3);
  const lockedDest = new MemoryContainer(2);
  for (let call = 0; call < 7; call += 1) {
    assert.deepEqual(locked.core.hopperExtractTo(lockedDest), { ok: true, moved: true });
  }
  assert.equal(locked.container.peek(0), undefined);
  assert.equal(locked.container.peek(1), undefined);
  assert.equal(lockedDest.peek(0)?.typeId, "minecraft:oak_planks");
  assert.equal(lockedDest.peek(0)?.amount, 7);
  assert.deepEqual(locked.core.hopperExtractTo(lockedDest), { ok: true, moved: false });
  assert.deepEqual(outputState(locked).templates, templatesBefore, "locked extraction never touches any of the 9 templates");
  assert.equal(locked.container.peek(9)?.amount, 1);
  assert.equal(locked.container.peek(10)?.amount, 1);
  for (let slot = 11; slot < 18; slot += 1) assert.equal(locked.container.peek(slot), undefined);
});

test("hopper extraction rolls back both sides on destination write failure and rejects invalid destinations", () => {
  const h = makeHarness();
  place(h, 0, makeStack("minecraft:oak_planks", 2));
  const dest = new MemoryContainer(2, [makeStack("minecraft:oak_planks", 3)]);
  dest.failSlotsOnce.add(0);
  const failed = h.core.hopperExtractTo(dest);
  assert.equal(failed.ok, false);
  assert.equal(failed.moved, false);
  assert.equal(failed.rollbackFailures, undefined);
  assert.equal(h.container.peek(0)?.amount, 2);
  assert.equal(dest.peek(0)?.amount, 3);
  assert.equal(h.core.revision, 0);

  const bogus = { getSize: () => 0, read: () => undefined, write: () => undefined } as CrafterContainer<TestStack>;
  const invalid = h.core.hopperExtractTo(bogus);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.moved, false);
  assert.equal(h.container.peek(0)?.amount, 2);

  const empty = makeHarness();
  assert.deepEqual(empty.core.hopperExtractTo(new MemoryContainer(1)), { ok: true, moved: false });
});

test("actions report reentrant busy calls as errors and rollback metadata failures", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  place(h, 0, makeStack("minecraft:oak_planks", 2));
  const nested: CoreActionResult[] = [];
  let attempts = 0;
  h.container.onWrite = (slot) => {
    if (slot === 0 && attempts === 0) {
      attempts += 1;
      assert.equal(h.core.busy, true);
      nested.push(act(h, { kind: "toggle", slot: 1 }));
      nested.push(h.core.applyAction({ kind: "take", slot: 0 }, h.inv));
    }
  };
  assert.equal(act(h, { kind: "lock" }).ok, true, "outer action completes after nested calls are rejected");
  assert.equal(nested.length, 2);
  for (const result of nested) {
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /正忙/);
  }
  assert.equal(h.core.busy, false);
  assert.equal(h.core.buildView().locked, true);
  h.container.onWrite = undefined;

  const metaFail = makeHarness();
  metaFail.meta.failOnWrites.add(1);
  const toggle = act(metaFail, { kind: "toggle", slot: 3 });
  assert.equal(toggle.ok, false);
  assert.equal(toggle.rollbackFailures, undefined);
  assert.equal(metaFail.core.buildView().disabled[3], false);
  assert.equal(metaFail.core.revision, 0);

  const fatal = makeHarness();
  fatal.meta.alwaysFail = true;
  const persistent = act(fatal, { kind: "toggle", slot: 3 });
  assert.equal(persistent.ok, false);
  assert.equal(persistent.rollbackFailures?.length, 1);
  assert.match(persistent.error ?? "", /回滚不完整/);
  assert.equal(fatal.core.revision, 0);
});

test("invalid actions and craft results are rejected without changing state", () => {
  const h = makeHarness({ matcher: TEST_MATCHER });
  const before = h.core.revision;
  assert.equal(act(h, { kind: "take", slot: -1 }).ok, false);
  assert.equal(act(h, { kind: "take", slot: 18 }).ok, false);
  assert.equal(act(h, { kind: "toggle", slot: 1.5 }).ok, false);
  assert.equal(act(h, { kind: "put", slot: 0, source: 0, all: "yes" as unknown as boolean }).ok, false);
  assert.equal(h.core.applyAction(null as never, h.inv).ok, false);
  assert.equal(h.core.applyAction({ kind: "unknown" } as never, h.inv).ok, false);
  assert.equal(h.core.revision, before);
  assert.equal(h.core.craftAt(1, 100, h.delivery()).status, "stale");
  assert.equal(h.core.finishCraftingPulse(), false);
  assert.equal(h.core.buildView().result, undefined);
});

test("unlocked actual cake consumes non-stackable milk buckets in place without creating templates", () => {
  const h = makeHarness({ useDefaultMatcher: true, outEnabled: true });
  const ingredients = [
    "minecraft:milk_bucket",
    "minecraft:milk_bucket",
    "minecraft:milk_bucket",
    "minecraft:sugar",
    "minecraft:egg",
    "minecraft:sugar",
    "minecraft:wheat",
    "minecraft:wheat",
    "minecraft:wheat",
  ];
  ingredients.forEach((typeId, slot) => place(h, slot, makeStack(typeId, 1)));
  assert.equal(h.core.buildView().locked, false);
  assert.deepEqual(outputState(h).templates, new Array(9).fill(undefined));

  const rise = h.core.observePower(true, 300);
  assert.equal(rise.kind, "rise");
  const crafted = h.core.craftAt(rise.kind === "rise" ? rise.token : -1, 304, h.delivery());
  assert.equal(crafted.status, "crafted");
  assert.equal(crafted.crafted, true);
  assert.equal(h.core.buildView().locked, false);
  for (let slot = 0; slot < ingredients.length; slot += 1) {
    assert.equal(h.container.peek(slot), undefined, `unlocked production slot ${slot} is consumed in place`);
  }
  assert.deepEqual(outputState(h).templates, new Array(9).fill(undefined), "unlocked crafting creates no templates");
  const outputCounts = new Map<string, number>();
  for (const item of [h.out.peek(0), h.out.peek(1), h.out.peek(2), ...h.drops.active()]) {
    if (item === undefined) continue;
    outputCounts.set(item.typeId, (outputCounts.get(item.typeId) ?? 0) + item.amount);
  }
  assert.deepEqual([...outputCounts.entries()].sort(), [
    ["minecraft:bucket", 3],
    ["minecraft:cake", 1],
  ]);
});

test("actual cake recipe locks three maxAmount-1 milk buckets and six stackable slots, accepts one-by-one hopper refills and outputs cake with three buckets", () => {
  const h = makeHarness({ useDefaultMatcher: true, outEnabled: true });
  const ingredients = [
    "minecraft:milk_bucket",
    "minecraft:milk_bucket",
    "minecraft:milk_bucket",
    "minecraft:sugar",
    "minecraft:egg",
    "minecraft:sugar",
    "minecraft:wheat",
    "minecraft:wheat",
    "minecraft:wheat",
  ];
  ingredients.forEach((typeId, slot) => place(h, slot, makeStack(typeId, 1)));

  const locked = act(h, { kind: "lock" });
  assert.equal(locked.ok, true, locked.error);
  const templatesBefore = outputState(h).templates;
  assert.equal(templatesBefore.length, 9);
  ingredients.forEach((typeId, slot) => {
    assert.equal(templatesBefore[slot]?.typeId, typeId, `template ${slot}`);
    assert.equal(templatesBefore[slot]?.amount, 1, `template ${slot} keeps one item`);
    assert.equal(h.container.peek(slot), undefined, `production ${slot} starts empty after a one-item lock`);
  });

  // A bucket with different item data must not satisfy the milk template.
  const wrongVariant = new MemoryContainer(1, [makeStack("minecraft:milk_bucket", 1, "variant-b")]);
  assert.deepEqual(h.core.hopperInsertFrom(wrongVariant), { ok: true, moved: false });
  assert.equal(wrongVariant.peek(0)?.amount, 1);
  assert.equal(h.container.peek(0), undefined);

  for (let slot = 0; slot < ingredients.length; slot += 1) {
    const source = new MemoryContainer(1, [makeStack(ingredients[slot], 1)]);
    const refill = h.core.hopperInsertFrom(source);
    assert.equal(refill.moved, true, `milk buckets and normal ingredients both refill slot ${slot}`);
    assert.equal(source.peek(0), undefined, `source slot ${slot} is consumed`);
    assert.equal(h.container.peek(slot)?.typeId, ingredients[slot]);
    assert.equal(h.container.peek(slot)?.amount, 1);
    assert.deepEqual(outputState(h).templates, templatesBefore, `feeding slot ${slot} never edits templates`);
  }

  const rise = h.core.observePower(true, 100);
  assert.equal(rise.kind, "rise");
  const crafted = h.core.craftAt(rise.kind === "rise" ? rise.token : -1, 104, h.delivery());
  assert.equal(crafted.status, "crafted");
  assert.equal(crafted.crafted, true);
  for (let slot = 0; slot < ingredients.length; slot += 1) {
    assert.equal(h.container.peek(slot), undefined, `production slot ${slot} is consumed`);
  }
  assert.deepEqual(outputState(h).templates, templatesBefore, "all nine protected templates survive crafting");
  const outputCounts = new Map<string, number>();
  for (const item of [h.out.peek(0), h.out.peek(1), h.out.peek(2), ...h.drops.active()]) {
    if (item === undefined) continue;
    outputCounts.set(item.typeId, (outputCounts.get(item.typeId) ?? 0) + item.amount);
  }
  assert.deepEqual([...outputCounts.entries()].sort(), [
    ["minecraft:bucket", 3],
    ["minecraft:cake", 1],
  ]);
});

test("unlocking a locked actual cake is atomic and fails when full production makes every template spill into a full inventory", () => {
  const h = makeHarness({ useDefaultMatcher: true });
  const ingredients = [
    "minecraft:milk_bucket",
    "minecraft:milk_bucket",
    "minecraft:milk_bucket",
    "minecraft:sugar",
    "minecraft:egg",
    "minecraft:sugar",
    "minecraft:wheat",
    "minecraft:wheat",
    "minecraft:wheat",
  ];
  ingredients.forEach((typeId, slot) => place(h, slot, makeStack(typeId, 1)));
  assert.equal(act(h, { kind: "lock" }).ok, true);

  // This is a legal locked stock state: hoppers can fill each production slot
  // to its own cap while the protected template remains in its separate slot.
  ingredients.forEach((typeId, slot) => place(h, slot, makeStack(typeId, maxFor(typeId))));
  for (let slot = 0; slot < CRAFTER_INVENTORY_SLOTS; slot += 1) {
    h.inv.slots[slot] = makeStack("minecraft:dirt", 64);
  }
  const templatesBefore = outputState(h).templates;
  const metaBefore = h.meta.read();
  const revisionBefore = h.core.revision;

  const result = act(h, { kind: "unlock" });
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /背包已满/);
  assert.equal(result.rollbackFailures, undefined);
  assert.equal(h.core.buildView().locked, true, "failed unlock keeps the crafter locked");
  assert.deepEqual(outputState(h).templates, templatesBefore, "every cake template stays protected");
  ingredients.forEach((typeId, slot) => {
    assert.equal(h.container.peek(slot)?.typeId, typeId);
    assert.equal(h.container.peek(slot)?.amount, maxFor(typeId), `full production slot ${slot} is unchanged`);
  });
  for (let slot = 0; slot < CRAFTER_INVENTORY_SLOTS; slot += 1) {
    assert.equal(h.inv.peek(slot)?.typeId, "minecraft:dirt");
    assert.equal(h.inv.peek(slot)?.amount, 64, `full inventory slot ${slot} is unchanged`);
  }
  assert.equal(h.meta.read(), metaBefore);
  assert.equal(h.core.revision, revisionBefore);
});

test("actual destroyer recipe locks an iron pickaxe template, takes a refill into production and crafts the destroyer", () => {
  const h = makeHarness({ useDefaultMatcher: true, outEnabled: true });
  const ingredients = [
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:redstone",
    "minecraft:iron_pickaxe",
    "minecraft:redstone",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
    "minecraft:copper_ingot",
  ];
  ingredients.forEach((typeId, slot) => place(h, slot, makeStack(typeId, 1)));

  const locked = act(h, { kind: "lock" });
  assert.equal(locked.ok, true, locked.error);
  const templatesBefore = outputState(h).templates;
  assert.equal(templatesBefore[4]?.typeId, "minecraft:iron_pickaxe");
  assert.equal(templatesBefore[4]?.amount, 1);
  for (let slot = 0; slot < ingredients.length; slot += 1) {
    assert.equal(h.container.peek(slot), undefined, `destroyer production slot ${slot} starts empty`);
  }

  for (let slot = 0; slot < ingredients.length; slot += 1) {
    const source = new MemoryContainer(1, [makeStack(ingredients[slot], 1)]);
    assert.equal(h.core.hopperInsertFrom(source).moved, true, `destroyer production slot ${slot} accepts a refill`);
    assert.equal(h.container.peek(slot)?.typeId, ingredients[slot]);
    assert.equal(h.container.peek(slot)?.amount, 1);
    assert.equal(source.peek(0), undefined);
    assert.deepEqual(outputState(h).templates, templatesBefore);
  }
  assert.equal(h.container.peek(4)?.typeId, "minecraft:iron_pickaxe");
  assert.equal(h.container.peek(4)?.amount, 1);

  const rise = h.core.observePower(true, 200);
  assert.equal(rise.kind, "rise");
  const crafted = h.core.craftAt(rise.kind === "rise" ? rise.token : -1, 204, h.delivery());
  assert.equal(crafted.status, "crafted");
  assert.equal(crafted.crafted, true);
  for (let slot = 0; slot < ingredients.length; slot += 1) {
    assert.equal(h.container.peek(slot), undefined, `destroyer production slot ${slot} is consumed`);
  }
  assert.equal(h.container.peek(4), undefined, "the refilled pickaxe is consumed");
  assert.deepEqual(outputState(h).templates, templatesBefore, "the protected pickaxe template remains");
  assert.equal(h.out.peek(0)?.typeId, "mineblyat:destroyer");
  assert.equal(h.out.peek(0)?.amount, 1);
  assert.deepEqual(h.drops.active(), []);
});
