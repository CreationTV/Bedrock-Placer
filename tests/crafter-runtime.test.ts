/**
 * Enhanced Crafter runtime-adapter tests.
 *
 * The real runtime module is loaded against small in-memory fakes of the
 * Minecraft server API. These tests exercise the exported UI entry point and
 * the registered block component: player/dimension/distance/block-marker
 * checks, presented-snapshot validation, and hopper tick compensation.
 */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const FAKE_SERVER_URL = "crafter-runtime-test:fake-server";
const FAKE_UI_URL = "crafter-runtime-test:fake-ui";
const FAKE_UI_SOURCE = [
  "export function showCrafterUI(player, read, act) {",
  "  globalThis.__crafterRuntimeTestHost.sessions.push({ player, read, act });",
  "}",
].join("\n");

const FAKE_SERVER_SOURCE = [
  "const host = globalThis.__crafterRuntimeTestHost;",
  "class FakeItemStack {",
  "  constructor(typeId, amount = 1) {",
  "    this.typeId = typeId; this.amount = amount; this._nameTag = undefined; this._hiddenNbt = undefined; this._lockMode = 'none';",
  "    this._lore = []; this._rawLore = []; this._tags = [];",
  "    this._canDestroy = []; this._canPlaceOn = []; this._keepOnDeath = false;",
  "    this._dynamic = new Map();",
  "  }",
  "  get maxAmount() { return host.maxAmount(this.typeId); }",
  "  get lockMode() { return this._lockMode; }",
  "  set lockMode(value) { this._lockMode = value; }",
  "  get isStackable() { return host.isStackable(this); }",
  "  isStackableWith(other) { return host.isStackableWith(this, other); }",
  "  get nameTag() { return this._nameTag; }",
  "  set nameTag(value) { this._nameTag = value; }",
  "  get keepOnDeath() { return this._keepOnDeath; }",
  "  set keepOnDeath(value) { this._keepOnDeath = value; }",
  "  clone() {",
  "    const copy = new FakeItemStack(this.typeId, this.amount);",
  "    copy._nameTag = this._nameTag;",
  "    copy._lore = this._lore.slice(); copy._rawLore = this._rawLore.slice();",
  "    copy._tags = this._tags.slice(); copy._canDestroy = this._canDestroy.slice();",
  "    copy._canPlaceOn = this._canPlaceOn.slice(); copy._keepOnDeath = this._keepOnDeath;",
  "    copy._dynamic = new Map(this._dynamic); copy._hiddenNbt = this._hiddenNbt; copy._lockMode = this._lockMode;",
  "    return copy;",
  "  }",
  "  getLore() { return this._lore.slice(); }",
  "  getRawLore() { return this._rawLore.slice(); }",
  "  getTags() { return this._tags.slice(); }",
  "  getCanDestroy() { return this._canDestroy.slice(); }",
  "  getCanPlaceOn() { return this._canPlaceOn.slice(); }",
  "  getDynamicPropertyIds() { return Array.from(this._dynamic.keys()); }",
  "  getDynamicProperty(id) { return this._dynamic.get(id); }",
  "  setDynamicProperty(id, value) { this._dynamic.set(id, value); }",
  "  getComponents() { return []; }",
  "}",
  "host.ItemStack = FakeItemStack;",
  "class FakeContainer {",
  "  constructor(size) { this._slots = new Array(size); this.isValid = true; }",
  "  get size() { return this._slots.length; }",
  "  getItem(index) {",
  "    if (index < 0 || index >= this._slots.length) return undefined;",
  "    const stack = this._slots[index];",
  "    return stack === undefined ? undefined : stack.clone();",
  "  }",
  "  setItem(index, stack) {",
  "    if (index < 0 || index >= this._slots.length) throw new Error('slot out of range');",
  "    this._slots[index] = stack === undefined ? undefined : stack.clone();",
  "  }",
  "}",
  "class FakeBlock {",
  "  constructor(typeId, dimension, x, y, z) {",
  "    this.typeId = typeId; this.isValid = true;",
  "    this.location = { x, y, z }; this.dimension = dimension; this.redstone = 0;",
  "    this.states = { facing_direction: 0, toggle_bit: false, 'mineblyat:triggered': false, 'mineblyat:crafting': false };",
  "    this.dynamic = new Map();",
  "    if (typeId === 'mineblyat:enhanced_crafter') this.container = new FakeContainer(18);",
  "    else if (typeId === 'minecraft:hopper') this.container = new FakeContainer(5);",
  "    dimension.blocks.set(Math.floor(x) + ',' + Math.floor(y) + ',' + Math.floor(z), this);",
  "  }",
  "  get permutation() {",
  "    const block = this;",
  "    return {",
  "      getState(name) { return block.states[name]; },",
  "      withState(name, value) { return { stateName: name, stateValue: value }; },",
  "    };",
  "  }",
  "  setPermutation(permutation) {",
  "    if (permutation && permutation.stateName !== undefined) this.states[permutation.stateName] = permutation.stateValue;",
  "  }",
  "  getComponent(name) {",
  "    if (!this.isValid) return undefined;",
  "    if (name === 'minecraft:inventory') return { container: this.container };",
  "    if (name === 'minecraft:dynamic_properties') {",
  "      const block = this;",
  "      return {",
  "        get(key) { return block.dynamic.get(key); },",
  "        set(key, value) { block.dynamic.set(key, value); },",
  "      };",
  "    }",
  "    return undefined;",
  "  }",
  "  getRedstonePower() { return this.redstone; }",
  "}",
  "class FakePlayer {",
  "  constructor(dimensionId, x, y, z) {",
  "    this.isValid = true; this.playerPermissionLevel = 1;",
  "    this.location = { x, y, z }; this.dimension = host.getDimension(dimensionId);",
  "    this.health = { currentValue: 20 }; this.gameMode = 'Survival';",
  "    this.inventory = new FakeContainer(36); this.messages = [];",
  "  }",
  "  getComponent(name) {",
  "    if (!this.isValid) return undefined;",
  "    if (name === 'minecraft:health') return this.health;",
  "    if (name === 'minecraft:inventory') return { container: this.inventory };",
  "    return undefined;",
  "  }",
  "  getGameMode() { return this.gameMode; }",
  "  sendMessage(message) { this.messages.push(String(message)); }",
  "}",
  "const dimensions = new Map();",
  "host.getDimension = function(id) {",
  "  let dimension = dimensions.get(id);",
  "  if (!dimension) {",
  "    dimension = {",
  "      id, blocks: new Map(),",
  "      getBlock(location) {",
  "        return this.blocks.get(Math.floor(location.x) + ',' + Math.floor(location.y) + ',' + Math.floor(location.z));",
  "      },",
  "      playSound(soundId, location, options) { host.sounds.push({ dimension: id, soundId, location, options }); },",
  "      spawnItem() { return { isValid: true, remove() {} }; },",
  "    };",
  "    dimensions.set(id, dimension);",
  "  }",
  "  return dimension;",
  "};",
  "host.createBlock = function(typeId, dimensionId, x, y, z) {",
  "  return new FakeBlock(typeId, host.getDimension(dimensionId), x, y, z);",
  "};",
  "host.createPlayer = function(dimensionId, x, y, z) { return new FakePlayer(dimensionId, x, y, z); };",
  "host.resetWorld = function() {",
  "  dimensions.clear(); host.sessions.length = 0; host.startupSubscribers.length = 0; host.sounds.length = 0;",
  "  host.nativeStackableCalls = 0; host.nativeStackableWithOverride = undefined;",
  "  host.interactSubscribers.length = 0; host.component = undefined; host.system.currentTick = 0;",
  "};",
  "const system = {",
  "  currentTick: 0,",
  "  beforeEvents: { startup: { subscribe(callback) { host.startupSubscribers.push(callback); return callback; } } },",
  "  run(callback) { callback(); return 0; },",
  "  runTimeout(callback, delay) { host.timeouts.push({ callback, delay }); return host.timeouts.length; },",
  "  clearRun(id) { host.clearedRuns.push(id); },",
  "};",
  "const world = { beforeEvents: { playerInteractWithBlock: { subscribe(callback) { host.interactSubscribers.push(callback); return callback; } } } };",
  "host.system = system;",
  "const ItemLockMode = Object.freeze({ none: 'none', inventory: 'inventory', slot: 'slot' });",
  "export { FakeItemStack as ItemStack, ItemLockMode, system, world };",
].join("\n");

const host: any = {
  sessions: [],
  startupSubscribers: [],
  interactSubscribers: [],
  timeouts: [],
  clearedRuns: [],
  sounds: [] as { dimension: string; soundId: string; location: any; options: any }[],
  maxAmount(typeId: string) {
    if (typeId === "minecraft:oak_sign" || typeId === "minecraft:bucket") return 16;
    if (typeId.includes("pickaxe") || typeId.includes("bucket") || typeId === "minecraft:breezeblade") return 1;
    return 64;
  },
  nativeStackableCalls: 0,
  nativeStackableWithOverride: undefined as
    | ((a: any, b: any) => boolean)
    | undefined,
  nativeStackKey(item: any): string {
    return JSON.stringify({
      typeId: item.typeId,
      nameTag: item._nameTag ?? null,
      lore: item._lore,
      rawLore: item._rawLore,
      tags: [...item._tags].sort(),
      canDestroy: [...item._canDestroy].sort(),
      canPlaceOn: [...item._canPlaceOn].sort(),
      keepOnDeath: item._keepOnDeath,
      dynamic: [...item._dynamic.entries()].sort((a: any[], b: any[]) => a[0].localeCompare(b[0])),
      hiddenNbt: item._hiddenNbt ?? null,
    });
  },
  isStackable(item: any): boolean {
    return (
      this.maxAmount(item.typeId) > 1 &&
      item._nameTag === undefined &&
      item._lore.length === 0 &&
      item._rawLore.length === 0 &&
      item._tags.length === 0 &&
      item._canDestroy.length === 0 &&
      item._canPlaceOn.length === 0 &&
      item._keepOnDeath !== true &&
      item._dynamic.size === 0 &&
      item._hiddenNbt === undefined
    );
  },
  isStackableWith(a: any, b: any): boolean {
    this.nativeStackableCalls += 1;
    if (this.nativeStackableWithOverride) return this.nativeStackableWithOverride(a, b) === true;
    if (this.maxAmount(a.typeId) <= 1 || this.maxAmount(b.typeId) <= 1) return false;
    return a.typeId === b.typeId && this.nativeStackKey(a) === this.nativeStackKey(b);
  },
};
(globalThis as any).__crafterRuntimeTestHost = host;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@minecraft/server") return { url: FAKE_SERVER_URL, shortCircuit: true };
    if (
      specifier === "./crafterUI.js" &&
      typeof context.parentURL === "string" &&
      context.parentURL.endsWith("/src/crafterRuntime.js")
    ) {
      return { url: FAKE_UI_URL, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === FAKE_SERVER_URL) return { format: "module", source: FAKE_SERVER_SOURCE, shortCircuit: true };
    if (url === FAKE_UI_URL) return { format: "module", source: FAKE_UI_SOURCE, shortCircuit: true };
    return nextLoad(url, context);
  },
});

const { openEnhancedCrafterUi, registerEnhancedCrafter } = await import("../src/crafterRuntime.js");
const { ItemLockMode } = await import("@minecraft/server");

function stack(typeId: string, amount = 1): any {
  return new host.ItemStack(typeId, amount);
}

function openSession(block: any, player: any): { read(): any; act(action: any): string | undefined } {
  openEnhancedCrafterUi(player, block);
  return host.sessions[host.sessions.length - 1];
}

function rawState(block: any): any {
  const raw = block.dynamic.get("mineblyat:crafter_state");
  return raw === undefined ? undefined : JSON.parse(raw);
}

test("runtime UI enforces live distance, dimension, life, permission and block identity", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  const session = openSession(block, player);
  assert.ok(session, "openEnhancedCrafterUi registers a read/act session");
  assert.equal(session.read().locked, false);
  const originalState = rawState(block);
  const denied = (label: string, pattern: RegExp): void => {
    const message = session.act({ kind: "toggle", slot: 0 });
    assert.match(message ?? "", pattern, label);
    assert.equal(session.read(), undefined, `${label}: no new view may be read while denied`);
    assert.deepEqual(rawState(block) ?? null, originalState ?? null, `${label}: denied action does not write metadata`);
    assert.equal(block.container.getItem(0), undefined, `${label}: denied action does not write the container`);
  };

  player.location.x = 6.51;
  denied("too far (3D reach exceeds 6)", /太远/);
  player.location.x = 6.5;
  assert.ok(session.read(), "the exact 6-block boundary remains usable");
  assert.equal(session.act({ kind: "toggle", slot: 0 }), undefined, "allowed boundary action succeeds");
  assert.equal(rawState(block).disabled[0], true);
  // Re-open at the same block for the remaining denial checks; the first
  // session has already consumed its presented snapshot.
  const second = openSession(block, player);
  assert.ok(second.read());

  player.dimension = host.getDimension("nether");
  assert.match(second.act({ kind: "toggle", slot: 1 }) ?? "", /维度/);
  assert.equal(second.read(), undefined);
  player.dimension = host.getDimension("overworld");
  assert.ok(second.read());

  player.health.currentValue = 0;
  assert.match(second.act({ kind: "toggle", slot: 1 }) ?? "", /无法操作/);
  assert.equal(second.read(), undefined);
  player.health.currentValue = 20;
  assert.ok(second.read());

  player.playerPermissionLevel = 0;
  assert.match(second.act({ kind: "toggle", slot: 1 }) ?? "", /权限/);
  assert.equal(second.read(), undefined);
  player.playerPermissionLevel = 1;
  assert.ok(second.read());

  player.gameMode = "Spectator";
  assert.match(second.act({ kind: "toggle", slot: 1 }) ?? "", /权限/);
  player.gameMode = "Survival";
  assert.ok(second.read());

  player.isValid = false;
  assert.match(second.act({ kind: "toggle", slot: 1 }) ?? "", /无法操作/);
  player.isValid = true;
  assert.ok(second.read());

  const marker = block.dynamic.get("mineblyat:crafter_runtime");
  assert.equal(typeof marker, "string");
  block.dynamic.set("mineblyat:crafter_runtime", "someone-else");
  assert.match(second.act({ kind: "toggle", slot: 1 }) ?? "", /合成器不可用/);
  assert.equal(second.read(), undefined);
  block.dynamic.set("mineblyat:crafter_runtime", marker);
  assert.ok(second.read());

  block.location.x = 1;
  assert.match(second.act({ kind: "toggle", slot: 1 }) ?? "", /合成器不可用/);
  assert.equal(second.read(), undefined);
  assert.equal(rawState(block).disabled[1], false, "none of the rejected toggles changed slot 1");
});

test("runtime UI rejects stale put/lock snapshots and allows unlock only when templates stayed identical", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  const session = openSession(block, player);
  player.inventory.setItem(0, stack("minecraft:oak_planks", 5));
  assert.equal(session.read().inventory[0].amount, 5);
  // Player inventory changes after the form was presented: the old put button
  // must neither insert cobblestone nor consume the newly moved stack.
  player.inventory.setItem(0, stack("minecraft:cobblestone", 3));
  assert.match(
    session.act({ kind: "put", slot: 2, source: 0, all: false }) ?? "",
    /界面内容已发生变化/,
  );
  assert.equal(block.container.getItem(2), undefined);
  assert.equal(player.inventory.getItem(0)?.typeId, "minecraft:cobblestone");
  assert.equal(player.inventory.getItem(0)?.amount, 3);
  // A fresh read is required and then the exact same action is accepted.
  assert.equal(session.read().inventory[0].typeId, "minecraft:cobblestone");
  assert.equal(session.act({ kind: "put", slot: 2, source: 0, all: false }), undefined);
  assert.equal(block.container.getItem(2)?.typeId, "minecraft:cobblestone");
  assert.equal(block.container.getItem(2)?.amount, 1);
  assert.equal(player.inventory.getItem(0)?.amount, 2);

  const lockBlock = host.createBlock("mineblyat:enhanced_crafter", "overworld", 1, 0, 0);
  const lockPlayer = host.createPlayer("overworld", 1.5, 0.5, 0.5);
  lockBlock.container.setItem(0, stack("minecraft:oak_log", 2));
  const lockSession = openSession(lockBlock, lockPlayer);
  const shown = lockSession.read();
  assert.equal(shown.locked, false);
  assert.equal(shown.grid[0].amount, 2);
  // The target slot changed after presentation. Reject before the core can
  // lock a different recipe or consume a newly-added stack.
  lockBlock.container.setItem(0, stack("minecraft:oak_log", 3));
  assert.match(lockSession.act({ kind: "lock" }) ?? "", /界面内容已发生变化/);
  assert.equal(rawState(lockBlock)?.locked ?? false, false);
  assert.equal(lockBlock.container.getItem(9), undefined);
  assert.equal(lockBlock.container.getItem(0)?.amount, 3);
  assert.equal(lockSession.read().grid[0].amount, 3);
  assert.equal(lockSession.act({ kind: "lock" }), undefined, "fresh read permits locking the current target slot");
  assert.equal(rawState(lockBlock).locked, true);
  assert.equal(lockBlock.container.getItem(9)?.typeId, "minecraft:oak_log");
  assert.equal(lockBlock.container.getItem(9)?.amount, 1);
  assert.equal(lockBlock.container.getItem(0)?.amount, 2);

  // Automation removes production stock after the unlock form is presented.
  // Locked state and templates are unchanged, so unlocking is still allowed.
  assert.equal(lockSession.read().locked, true);
  lockBlock.container.setItem(0, undefined);
  assert.equal(lockSession.act({ kind: "unlock" }), undefined);
  assert.equal(rawState(lockBlock).locked, false);
  assert.equal(lockBlock.container.getItem(9), undefined);
  assert.equal(lockBlock.container.getItem(0)?.typeId, "minecraft:oak_log");
  assert.equal(lockBlock.container.getItem(0)?.amount, 1);

  const templateBlock = host.createBlock("mineblyat:enhanced_crafter", "overworld", 2, 0, 0);
  const templatePlayer = host.createPlayer("overworld", 2.5, 0.5, 0.5);
  templateBlock.container.setItem(0, stack("minecraft:oak_log", 2));
  const templateSession = openSession(templateBlock, templatePlayer);
  assert.equal(templateSession.read().locked, false);
  assert.equal(templateSession.act({ kind: "lock" }), undefined);
  assert.equal(templateSession.read().templates[0].amount, 1);
  // A changed template invalidates the previously presented unlock, even
  // though both views are still locked.
  templateBlock.container.setItem(9, stack("minecraft:birch_log", 1));
  assert.match(templateSession.act({ kind: "unlock" }) ?? "", /界面内容已发生变化/);
  assert.equal(rawState(templateBlock).locked, true);
  assert.equal(templateBlock.container.getItem(9)?.typeId, "minecraft:birch_log");
  assert.equal(templateBlock.container.getItem(0)?.amount, 1);
});

test("registered runtime tick feeds a locked crafter through an aimed hopper and honours toggle_bit on both sides", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  block.container.setItem(0, stack("minecraft:oak_log", 1));
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  const session = openSession(block, player);
  assert.equal(session.read().grid[0].typeId, "minecraft:oak_log");
  assert.equal(session.act({ kind: "lock" }), undefined);
  assert.equal(rawState(block).locked, true);
  assert.equal(block.container.getItem(9)?.typeId, "minecraft:oak_log");
  assert.equal(block.container.getItem(0), undefined);

  const above = host.createBlock("minecraft:hopper", "overworld", 0, 1, 0);
  above.states.facing_direction = 0; // down, into the crafter below
  above.states.toggle_bit = true;
  above.redstone = 0;
  above.container.setItem(0, stack("minecraft:oak_log", 5));

  registerEnhancedCrafter();
  assert.equal(host.startupSubscribers.length, 1);
  host.startupSubscribers[0]({
    blockComponentRegistry: {
      registerCustomComponent(id: string, component: any) {
        assert.equal(id, "mineblyat:enhanced_crafter");
        host.component = component;
      },
    },
  });
  assert.ok(host.component?.onTick);
  registeredComponent = host.component;

  const tick = (at: number): void => {
    host.system.currentTick = at;
    host.component.onTick({ block });
  };
  tick(0);
  assert.equal(block.container.getItem(0), undefined, "toggle_bit alone locks the incoming hopper");
  assert.equal(above.container.getItem(0)?.amount, 5);
  above.states.toggle_bit = false;
  above.redstone = 1;
  tick(8);
  assert.equal(block.container.getItem(0), undefined, "redstone power alone locks the incoming hopper");
  assert.equal(above.container.getItem(0)?.amount, 5);
  above.states.toggle_bit = true;
  above.redstone = 0;
  tick(16);
  assert.equal(above.container.getItem(0)?.amount, 5);

  above.states.toggle_bit = false;
  tick(24);
  assert.equal(block.container.getItem(0)?.typeId, "minecraft:oak_log");
  assert.equal(block.container.getItem(0)?.amount, 1, "matching locked ingredient enters production slot 0");
  assert.equal(block.container.getItem(9)?.amount, 1, "feeding never edits the template");
  assert.equal(above.container.getItem(0)?.amount, 4);
  tick(32);
  assert.equal(block.container.getItem(0)?.amount, 2);
  assert.equal(above.container.getItem(0)?.amount, 3);

  const below = host.createBlock("minecraft:hopper", "overworld", 0, -1, 0);
  below.states.toggle_bit = true;
  below.redstone = 0;
  above.redstone = 1; // stop further insertion to observe extraction alone
  tick(40);
  assert.equal(block.container.getItem(0)?.amount, 2, "powered input adds nothing");
  assert.equal(below.container.getItem(0), undefined, "toggle_bit alone locks the outgoing hopper");
  below.states.toggle_bit = false;
  tick(48);
  assert.equal(below.container.getItem(0)?.typeId, "minecraft:oak_log");
  assert.equal(below.container.getItem(0)?.amount, 1, "unlocked outgoing hopper extracts real locked stock");
  assert.equal(block.container.getItem(0)?.amount, 1);
  assert.equal(block.container.getItem(9)?.amount, 1, "outgoing extraction never takes the protected template");
  tick(56);
  assert.equal(below.container.getItem(0)?.amount, 2);
  assert.equal(block.container.getItem(0), undefined);
  tick(64);
  assert.equal(below.container.getItem(0)?.amount, 2);
  assert.equal(block.container.getItem(0), undefined);
  tick(72);
  assert.equal(below.container.getItem(0)?.amount, 2, "empty production stops extraction while the template remains");
  assert.equal(block.container.getItem(9)?.typeId, "minecraft:oak_log");
  assert.equal(block.container.getItem(9)?.amount, 1);
  for (let slot = 10; slot < 18; slot += 1) assert.equal(block.container.getItem(slot), undefined);
});

function tickCrafter(block: any, at: number): void {
  assert.ok(registeredComponent?.onTick, "runtime component was captured from the earlier tick test");
  host.system.currentTick = at;
  registeredComponent.onTick({ block });
}

let registeredComponent: any;

test("runtime sameItem prefers native equality for ordinary stackable ingredients", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  block.container.setItem(0, stack("minecraft:oak_log", 2));
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  const session = openSession(block, player);
  assert.equal(session.read().locked, false);

  // The plain stack is natively stackable, but the engine currently reports it
  // incompatible. A signature-only sameItem would miss this and accept toggle.
  host.nativeStackableWithOverride = (a: any, b: any) =>
    !(a.typeId === "minecraft:oak_log" && b.typeId === "minecraft:oak_log");
  const callsBefore = host.nativeStackableCalls;
  const rejected = session.act({ kind: "toggle", slot: 5 });
  assert.match(rejected ?? "", /界面内容已发生变化/);
  assert.ok(host.nativeStackableCalls > callsBefore, "native ItemStack.isStackableWith was consulted");
  assert.equal(session.read().disabled[5], false);
  assert.equal(rawState(block)?.disabled?.[5] ?? false, false);

  host.nativeStackableWithOverride = undefined;
  assert.equal(session.act({ kind: "toggle", slot: 5 }), undefined);
  assert.equal(session.read().disabled[5], true);
  assert.equal(rawState(block).disabled[5], true);
});

test("runtime canStack defers to native isStackableWith so hidden NBT never merges into production stock", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  block.container.setItem(0, stack("minecraft:oak_log", 2));
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  const session = openSession(block, player);
  assert.equal(session.read().locked, false);
  assert.equal(session.act({ kind: "lock" }), undefined);
  assert.equal(block.container.getItem(9)?.typeId, "minecraft:oak_log");
  assert.equal(block.container.getItem(9)?.amount, 1);
  assert.equal(block.container.getItem(0)?.amount, 1);

  const above = host.createBlock("minecraft:hopper", "overworld", 0, 1, 0);
  above.states.facing_direction = 0;
  above.states.toggle_bit = false;
  above.redstone = 0;
  const variant = stack("minecraft:oak_log", 1);
  // This property is deliberately hidden from the JS attribute snapshot used
  // by itemSignature; only the native stack comparison can see the difference.
  variant._hiddenNbt = "native-only-tag";
  above.container.setItem(0, variant);
  host.nativeStackableCalls = 0;

  tickCrafter(block, 0);
  assert.ok(host.nativeStackableCalls > 0, "mergeability came from the native method");
  assert.equal(block.container.getItem(0)?.amount, 1, "different native NBT is not merged into stocked production");
  assert.equal(block.container.getItem(9)?.amount, 1);
  assert.equal(above.container.getItem(0)?.amount, 1, "rejected source item stays in the hopper");

  const renamed = stack("minecraft:oak_log", 1);
  renamed._nameTag = "Renamed";
  above.container.setItem(0, renamed);
  tickCrafter(block, 8);
  assert.equal(block.container.getItem(0)?.amount, 1, "different visible item properties are not merged either");
  assert.equal(above.container.getItem(0)?.amount, 1);

  above.container.setItem(0, stack("minecraft:oak_log", 1));
  tickCrafter(block, 16);
  assert.equal(block.container.getItem(0)?.amount, 2, "identical plain logs merge through native compatibility");
  assert.equal(block.container.getItem(9)?.amount, 1);
  assert.equal(above.container.getItem(0), undefined);
});

test("runtime sameItem falls back to item attributes for non-stackable locked ingredients", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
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
  ingredients.forEach((typeId, slot) => block.container.setItem(slot, stack(typeId, 1)));
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  const session = openSession(block, player);
  assert.equal(session.read().locked, false);
  assert.equal(session.act({ kind: "lock" }), undefined, "native lock accepts maxAmount-1 milk buckets");
  assert.equal(block.container.getItem(9)?.typeId, "minecraft:milk_bucket");
  assert.equal(block.container.getItem(9)?.amount, 1);
  assert.equal(block.container.getItem(0), undefined);

  const above = host.createBlock("minecraft:hopper", "overworld", 0, 1, 0);
  above.states.facing_direction = 0;
  above.states.toggle_bit = false;
  above.redstone = 0;
  const wrongBucket = stack("minecraft:milk_bucket", 1);
  wrongBucket._nameTag = "Different";
  above.container.setItem(0, wrongBucket);
  tickCrafter(block, 0);
  assert.equal(block.container.getItem(0), undefined, "non-stackable same-type item with different attributes is rejected");
  assert.equal(above.container.getItem(0)?.amount, 1);
  assert.equal(block.container.getItem(9)?.amount, 1);

  above.container.setItem(0, stack("minecraft:milk_bucket", 1));
  tickCrafter(block, 8);
  assert.equal(block.container.getItem(0)?.typeId, "minecraft:milk_bucket");
  assert.equal(block.container.getItem(0)?.amount, 1, "plain milk bucket matches template via attribute snapshot");
  assert.equal(block.container.getItem(9)?.amount, 1, "template stays protected");
  assert.equal(above.container.getItem(0), undefined);
});

test("locked runtime UI rejects forced take, put and toggle actions without touching protected stock or the backpack", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  block.container.setItem(0, stack("minecraft:oak_log", 2));
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  player.inventory.setItem(0, stack("minecraft:cobblestone", 64));
  player.inventory.setItem(1, stack("minecraft:oak_log", 3));
  const session = openSession(block, player);
  const initial = session.read();
  assert.equal(initial.grid[0]?.amount, 2);
  assert.equal(session.act({ kind: "lock" }), undefined);
  assert.equal(session.read().locked, true);
  const metaBefore = rawState(block);
  const templateBefore = block.container.getItem(9);

  assert.match(session.act({ kind: "take", slot: 0 }) ?? "", /合成器已锁定/);
  assert.match(session.act({ kind: "take", slot: 1 }) ?? "", /合成器已锁定/);
  assert.match(session.act({ kind: "put", slot: 0, source: 1, all: false }) ?? "", /合成器已锁定/);
  assert.match(session.act({ kind: "put", slot: 1, source: 1, all: true }) ?? "", /合成器已锁定/);
  assert.match(session.act({ kind: "toggle", slot: 2 }) ?? "", /合成器已锁定/);
  assert.match(session.act({ kind: "take", slot: 9 }) ?? "", /无效的合成器槽位/);

  assert.equal(session.read().locked, true);
  assert.equal(block.container.getItem(0)?.typeId, "minecraft:oak_log");
  assert.equal(block.container.getItem(0)?.amount, 1, "locked production stock cannot be taken");
  assert.equal(block.container.getItem(1), undefined, "locked empty slots cannot be filled by put");
  assert.equal(block.container.getItem(9)?.typeId, "minecraft:oak_log");
  assert.equal(block.container.getItem(9)?.amount, 1, "template cannot be forged out with an out-of-range take");
  assert.equal(block.container.getItem(9)?.nameTag, templateBefore?.nameTag);
  assert.equal(player.inventory.getItem(0)?.typeId, "minecraft:cobblestone");
  assert.equal(player.inventory.getItem(0)?.amount, 64);
  assert.equal(player.inventory.getItem(1)?.typeId, "minecraft:oak_log");
  assert.equal(player.inventory.getItem(1)?.amount, 3, "backpack stock stays untouched by forbidden put actions");
  assert.deepEqual(rawState(block), metaBefore);

  // Only the explicit unlock action returns the protected template to stock.
  assert.equal(session.act({ kind: "unlock" }), undefined);
  assert.equal(session.read().locked, false);
  assert.equal(block.container.getItem(9), undefined);
  assert.equal(block.container.getItem(0)?.typeId, "minecraft:oak_log");
  assert.equal(block.container.getItem(0)?.amount, 2);
  assert.equal(player.inventory.getItem(1)?.amount, 3);
  assert.equal(rawState(block).locked, false);
});

test("runtime UI put rejects inventory- and slot-locked source stacks from the live backpack without mutation", () => {
  host.resetWorld();
  assert.deepEqual({ ...ItemLockMode }, { none: "none", inventory: "inventory", slot: "slot" });
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  const inventoryLocked = stack("minecraft:cobblestone", 5);
  inventoryLocked.lockMode = ItemLockMode.inventory;
  const slotLocked = stack("minecraft:dirt", 4);
  slotLocked.lockMode = ItemLockMode.slot;
  const unlocked = stack("minecraft:oak_planks", 3);
  const legacy = stack("minecraft:gravel", 2);
  legacy.lockMode = undefined;
  player.inventory.setItem(0, inventoryLocked);
  player.inventory.setItem(1, slotLocked);
  player.inventory.setItem(2, unlocked);
  player.inventory.setItem(3, legacy);
  // Pre-fill a target slot so a rejected locked put must leave existing stock intact.
  block.container.setItem(0, stack("minecraft:stone", 2));
  const session = openSession(block, player);
  const shown = session.read();
  assert.equal(shown.inventory[0].lockMode, "inventory");
  assert.equal(shown.inventory[1].lockMode, "slot");
  assert.equal(shown.inventory[2].lockMode, "none");
  assert.equal(shown.inventory[3].lockMode, undefined);
  const metaBefore = rawState(block);

  for (const attempt of [
    { kind: "put", slot: 0, source: 0, all: false },
    { kind: "put", slot: 1, source: 0, all: true },
    { kind: "put", slot: 0, source: 1, all: false },
    { kind: "put", slot: 1, source: 1, all: true },
  ]) {
    assert.match(session.act(attempt) ?? "", /该物品已锁定，无法手动放入合成器/);
  }
  assert.equal(block.container.getItem(0)?.typeId, "minecraft:stone");
  assert.equal(block.container.getItem(0)?.amount, 2);
  assert.equal(block.container.getItem(1), undefined);
  assert.equal(block.container.getItem(2), undefined);
  assert.equal(player.inventory.getItem(0)?.amount, 5);
  assert.equal(player.inventory.getItem(0)?.lockMode, "inventory");
  assert.equal(player.inventory.getItem(1)?.amount, 4);
  assert.equal(player.inventory.getItem(1)?.lockMode, "slot");
  assert.equal(player.inventory.getItem(2)?.amount, 3);
  assert.equal(player.inventory.getItem(3)?.amount, 2);
  assert.deepEqual(rawState(block) ?? null, metaBefore ?? null);

  // Mocks that omit lockMode, and the explicit vanilla "none" value, remain usable.
  block.container.setItem(0, undefined);
  assert.ok(session.read());
  assert.equal(session.act({ kind: "put", slot: 2, source: 3, all: false }), undefined);
  assert.equal(block.container.getItem(2)?.typeId, "minecraft:gravel");
  assert.equal(block.container.getItem(2)?.amount, 1);
  assert.equal(player.inventory.getItem(3)?.amount, 1);
  assert.ok(session.read());
  assert.equal(session.act({ kind: "put", slot: 1, source: 2, all: true }), undefined);
  assert.equal(block.container.getItem(1)?.typeId, "minecraft:oak_planks");
  assert.equal(block.container.getItem(1)?.amount, 3);
  assert.equal(player.inventory.getItem(2), undefined);
  assert.equal(block.container.getItem(0), undefined);
});

test("runtime UI put checks the live source lock mode even when the presented snapshot predates the lock", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 0, 0, 0);
  const player = host.createPlayer("overworld", 0.5, 0.5, 0.5);
  player.inventory.setItem(0, stack("minecraft:cobblestone", 4));
  const session = openSession(block, player);
  assert.equal(session.read().inventory[0].lockMode, "none");
  // Even if native stack comparison notices the lock difference, the live
  // source lock must reject the put before snapshot validation or mutation.
  host.nativeStackableWithOverride = (a: any, b: any) => a.lockMode === b.lockMode;
  const metaBefore = rawState(block);
  for (const lockMode of [ItemLockMode.slot, ItemLockMode.inventory]) {
    const lockedNow = stack("minecraft:cobblestone", 4);
    lockedNow.lockMode = lockMode;
    player.inventory.setItem(0, lockedNow);
    assert.match(
      session.act({ kind: "put", slot: 0, source: 0, all: false }) ?? "",
      /该物品已锁定，无法手动放入合成器/,
    );
  }
  assert.equal(block.container.getItem(0), undefined);
  assert.equal(player.inventory.getItem(0)?.amount, 4);
  assert.equal(player.inventory.getItem(0)?.lockMode, "inventory");
  assert.deepEqual(rawState(block) ?? null, metaBefore ?? null);
});

test("runtime UI plays the vanilla slot-click sound only for successful toggle actions", () => {
  host.resetWorld();
  const block = host.createBlock("mineblyat:enhanced_crafter", "overworld", 7, -12, 23);
  block.container.setItem(2, stack("minecraft:oak_log", 1));
  const player = host.createPlayer("overworld", 7.5, -11.5, 23.5);
  player.inventory.setItem(0, stack("minecraft:oak_log", 2));
  const session = openSession(block, player);
  assert.equal(session.read().disabled[0], false);
  assert.deepEqual(host.sounds, []);

  // Disabling and re-enabling both use Bedrock's single slot-click event.
  assert.equal(session.act({ kind: "toggle", slot: 0 }), undefined);
  assert.equal(rawState(block).disabled[0], true);
  assert.equal(host.sounds.length, 1);
  assert.equal(host.sounds[0].soundId, "crafter.disable_slot");
  assert.equal(host.sounds[0].dimension, "overworld");
  assert.deepEqual(host.sounds[0].location, { x: 7, y: -12, z: 23 });
  assert.deepEqual(host.sounds[0].options, { volume: 0.4, pitch: 0.75 });

  assert.equal(session.read().disabled[0], true);
  assert.equal(session.act({ kind: "toggle", slot: 0 }), undefined);
  assert.equal(rawState(block).disabled[0], false);
  assert.equal(host.sounds.length, 2);
  assert.equal(host.sounds[1].soundId, "crafter.disable_slot");

  // Occupied and out-of-range slots fail in the core; neither may play a sound.
  assert.equal(session.read().disabled[2], false);
  assert.match(session.act({ kind: "toggle", slot: 2 }) ?? "", /该槽位有物品，无法禁用/);
  assert.equal(rawState(block).disabled[2], false);
  assert.equal(host.sounds.length, 2);
  assert.ok(session.read());
  assert.match(session.act({ kind: "toggle", slot: 9 }) ?? "", /无效的合成器槽位/);
  assert.equal(host.sounds.length, 2);

  // Other successful actions are silent, and a rejected locked toggle stays silent too.
  block.container.setItem(2, undefined);
  assert.ok(session.read());
  assert.equal(session.act({ kind: "put", slot: 0, source: 0, all: true }), undefined);
  assert.equal(block.container.getItem(0)?.amount, 2);
  assert.equal(host.sounds.length, 2);
  assert.ok(session.read());
  assert.equal(session.act({ kind: "lock" }), undefined);
  assert.equal(rawState(block).locked, true);
  assert.equal(host.sounds.length, 2);
  assert.equal(session.read().locked, true);
  assert.match(session.act({ kind: "toggle", slot: 5 }) ?? "", /合成器已锁定，无法更改槽位开关/);
  assert.equal(host.sounds.length, 2);

  // Failed put/take/unlock actions and successful unlock/take stay silent too.
  assert.match(
    session.act({ kind: "put", slot: 1, source: 1, all: false }) ?? "",
    /合成器已锁定/,
  );
  assert.match(session.act({ kind: "take", slot: 0 }) ?? "", /合成器已锁定/);
  assert.equal(host.sounds.length, 2);
  assert.equal(session.act({ kind: "unlock" }), undefined);
  assert.equal(rawState(block).locked, false);
  assert.equal(session.read().locked, false);
  assert.equal(session.act({ kind: "take", slot: 0 }), undefined);
  assert.equal(block.container.getItem(0), undefined);
  assert.equal(host.sounds.length, 2);
  assert.notEqual(session.act({ kind: "take", slot: 0 }), undefined);
  assert.notEqual(session.act({ kind: "unlock" }), undefined);
  assert.notEqual(session.act({ kind: "put", slot: 1, source: 1, all: false }), undefined);
  assert.equal(host.sounds.length, 2);
});

test("registered runtime component exposes only callbacks declared by the installed @minecraft/server 2.10.0", () => {
  assert.ok(registeredComponent, "the earlier registration test captured the runtime component");
  assert.deepEqual(Object.keys(registeredComponent).sort(), [
    "onBreak",
    "onPlace",
    "onPlayerBreak",
    "onRedstoneUpdate",
    "onTick",
  ]);
  for (const key of Object.keys(registeredComponent)) {
    assert.equal(typeof registeredComponent[key], "function");
  }
});
