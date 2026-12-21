/**
 * Enhanced crafter Minecraft runtime adapter.
 *
 * The pure state machine lives in crafter.ts. This module only translates
 * Minecraft Block/Container/ItemStack/UI objects into that core's contracts.
 * It is registered from the addon entry point during system startup.
 *
 * Proprietary code for More functional block 1.4.0; commercial use is prohibited.
 */

import { ItemStack, system, world } from "@minecraft/server";
import type {
  Block,
  BlockCustomComponent,
  BlockDynamicPropertiesComponent,
  BlockInventoryComponent,
  BlockPermutation,
  Container,
  ItemStack as MinecraftItemStack,
  Player,
} from "@minecraft/server";
import { showCrafterUI } from "./crafterUI.js";
import type { CrafterAction, CrafterView } from "./crafterUI.js";
import {
  CRAFTER_CRAFTING_STATE,
  CRAFTER_TRIGGERED_STATE,
  ENHANCED_CRAFTER_ID,
  ENHANCED_CRAFTER_STATE_KEY,
  EnhancedCrafterCore,
} from "./crafter.js";
import type {
  CrafterContainer,
  CrafterDelivery,
  CrafterDropHandle,
  CrafterMetadataStore,
  CrafterSoundEvent,
  CrafterStackOps,
} from "./crafter.js";

const RUNTIME_MARKER_KEY = "mineblyat:crafter_runtime";
const FALLBACK_MARKER = "fallback";
const UI_TITLE = "增强型合成器";
const HOPPER_ID = "minecraft:hopper";
const HOPPER_INTERVAL_TICKS = 8;
const MAX_UI_INTERACTION_DISTANCE = 6;
const MAX_ITEM_COMPONENT_DEPTH = 3;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface HopperNeighbor {
  dx: number;
  dy: number;
  dz: number;
}

const INPUT_HOPPERS: readonly HopperNeighbor[] = [
  { dx: 0, dy: 1, dz: 0 },
  { dx: 0, dy: 0, dz: -1 },
  { dx: 0, dy: 0, dz: 1 },
  { dx: -1, dy: 0, dz: 0 },
  { dx: 1, dy: 0, dz: 0 },
];
const OUTPUT_HOPPER: HopperNeighbor = { dx: 0, dy: -1, dz: 0 };

let markerCounter = 0;
let registered = false;

interface RuntimeRecord {
  key: string;
  marker: string;
  block: Block;
  active: boolean;
  runId?: number;
  lastHopperTick: number;
  lastPlayer?: Player;
  core: EnhancedCrafterCore<MinecraftItemStack>;
  delivery: CrafterDelivery<MinecraftItemStack>;
}

const controllers = new Map<string, RuntimeRecord>();

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function safeRead<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    return fallback;
  }
}

function blockKey(block: Block): string {
  const location = block.location;
  let dimensionId = "unknown";
  try {
    dimensionId = block.dimension.id;
  } catch {
    dimensionId = "unknown";
  }
  return `${dimensionId}:${Math.floor(location.x)},${Math.floor(location.y)},${Math.floor(location.z)}`;
}

function makeMarker(): string {
  markerCounter += 1;
  const random = Math.floor(Math.random() * 0x7fffffff).toString(36);
  return `c${markerCounter.toString(36)}-${random}`;
}

function getDynamicComponent(block: Block): BlockDynamicPropertiesComponent | undefined {
  try {
    return block.getComponent("minecraft:dynamic_properties") as unknown as
      | BlockDynamicPropertiesComponent
      | undefined;
  } catch {
    return undefined;
  }
}

function readMarker(block: Block): string | undefined {
  const dynamic = getDynamicComponent(block);
  if (!dynamic) return undefined;
  try {
    const value = dynamic.get(RUNTIME_MARKER_KEY);
    return typeof value === "string" && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

function assignMarker(block: Block, forceNew: boolean): string {
  const dynamic = getDynamicComponent(block);
  if (!dynamic) return FALLBACK_MARKER;
  try {
    const current = dynamic.get(RUNTIME_MARKER_KEY);
    if (!forceNew && typeof current === "string" && current.length > 0) return current;
    const marker = makeMarker();
    dynamic.set(RUNTIME_MARKER_KEY, marker);
    return marker;
  } catch {
    return FALLBACK_MARKER;
  }
}

function getBlockContainer(block: Block): Container | undefined {
  try {
    if (!block || block.isValid === false) return undefined;
    const component = block.getComponent("minecraft:inventory") as unknown as
      | BlockInventoryComponent
      | undefined;
    const container = component?.container;
    if (!container || container.isValid === false) return undefined;
    return container;
  } catch {
    return undefined;
  }
}

function getPlayerInventoryContainer(player: Player): Container | undefined {
  try {
    if (!player || player.isValid === false) return undefined;
    const component = player.getComponent("minecraft:inventory") as unknown as
      | { container?: Container }
      | undefined;
    const container = component?.container;
    if (!container || container.isValid === false) return undefined;
    return container;
  } catch {
    return undefined;
  }
}

function wrapContainer(getContainer: () => Container | undefined): CrafterContainer<MinecraftItemStack> {
  return {
    getSize(): number {
      const container = getContainer();
      if (!container) throw new Error("目标容器不可用");
      return container.size;
    },
    read(slot: number): MinecraftItemStack | undefined {
      const container = getContainer();
      if (!container) throw new Error("目标容器不可用");
      const stack = container.getItem(slot);
      return stack === undefined ? undefined : stack.clone();
    },
    write(slot: number, stack: MinecraftItemStack | undefined): void {
      const container = getContainer();
      if (!container) throw new Error("目标容器不可用");
      container.setItem(slot, stack);
    },
  };
}

function getBlockMetadataStore(block: Block): CrafterMetadataStore {
  return {
    read(): string | undefined {
      const dynamic = getDynamicComponent(block);
      if (!dynamic) return undefined;
      try {
        const value = dynamic.get(ENHANCED_CRAFTER_STATE_KEY);
        return typeof value === "string" ? value : undefined;
      } catch {
        return undefined;
      }
    },
    write(raw: string | undefined): void {
      const dynamic = getDynamicComponent(block);
      if (!dynamic) throw new Error("方块缺少动态属性组件");
      dynamic.set(ENHANCED_CRAFTER_STATE_KEY, raw);
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Item signatures                                                            */
/* -------------------------------------------------------------------------- */

function normalizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null;
  const kind = typeof value;
  if (kind === "string" || kind === "number" || kind === "boolean") return value;
  if (kind === "bigint") return String(value);
  if (kind === "function") return undefined;
  if (kind === "symbol") return String(value);
  if (Array.isArray(value)) {
    return depth >= 8 ? "[max-depth]" : value.map((entry) => normalizeValue(entry, depth + 1));
  }
  if (kind === "object") {
    if (depth >= 8) return "[max-depth]";
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    let keys: string[] = [];
    try {
      keys = Object.keys(source).sort();
    } catch {
      keys = [];
    }
    for (const key of keys) {
      let entry: unknown;
      try {
        entry = source[key];
      } catch {
        entry = "[unreadable]";
      }
      const normalized = normalizeValue(entry, depth + 1);
      if (normalized !== undefined) result[key] = normalized;
    }
    return result;
  }
  return String(value);
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(String(value));
}

function readItemSignatureData(stack: MinecraftItemStack, depth = 0): unknown {
  const data: Record<string, unknown> = {};
  data.typeId = safeRead(() => stack.typeId, "");
  data.nameTag = safeRead(() => stack.nameTag ?? null, null);
  data.lore = safeRead(() => {
    const lore = stack.getLore();
    return Array.isArray(lore) ? lore.slice() : [];
  }, []);
  data.rawLore = safeRead(() => normalizeValue(stack.getRawLore()), []);
  data.tags = safeRead(() => {
    const tags = stack.getTags();
    return Array.isArray(tags) ? tags.slice().sort() : [];
  }, []);
  data.canDestroy = safeRead(() => {
    const list = stack.getCanDestroy();
    return Array.isArray(list) ? list.slice().sort() : [];
  }, []);
  data.canPlaceOn = safeRead(() => {
    const list = stack.getCanPlaceOn();
    return Array.isArray(list) ? list.slice().sort() : [];
  }, []);
  data.keepOnDeath = safeRead(() => stack.keepOnDeath === true, false);
  data.dynamic = safeRead(() => {
    const ids = stack.getDynamicPropertyIds();
    return (Array.isArray(ids) ? ids.slice().sort() : []).map((id) => [
      id,
      normalizeValue(stack.getDynamicProperty(id)),
    ]);
  }, []);
  data.components = depth < MAX_ITEM_COMPONENT_DEPTH ? readItemComponents(stack, depth) : "max-depth";
  return data;
}

function readItemComponents(stack: MinecraftItemStack, depth: number): unknown {
  return safeRead(() => {
    const components = stack.getComponents();
    const list = Array.isArray(components) ? components : [];
    const result: Record<string, unknown> = {};
    for (const rawComponent of list) {
      const component = rawComponent as unknown as Record<string, unknown>;
      const typeId = safeRead(() => component.typeId, undefined);
      if (typeof typeId !== "string" || typeId.length === 0) continue;
      result[typeId] = readItemComponent(typeId, component, depth, stack);
    }
    return result;
  }, {});
}

function readItemComponent(
  typeId: string,
  component: Record<string, unknown>,
  depth: number,
  owner: MinecraftItemStack,
): unknown {
  if (typeId === "minecraft:enchantable") {
    return safeRead(() => {
      const getter = component.getEnchantments;
      if (typeof getter !== "function") return { enchantments: [] };
      const raw = (getter as () => unknown[]).call(component);
      const enchantments = (Array.isArray(raw) ? raw : []).map((entry) => {
        const item = entry as { level?: unknown; type?: { id?: unknown } };
        return {
          id: typeof item.type?.id === "string" ? item.type.id : String(item.type?.id ?? ""),
          level: typeof item.level === "number" ? item.level : Number(item.level ?? 0),
        };
      });
      enchantments.sort((a, b) => a.id.localeCompare(b.id) || a.level - b.level);
      return { enchantments };
    }, { enchantments: [] });
  }
  if (typeId === "minecraft:durability") {
    return {
      damage: safeRead(() => component.damage, null),
      maxDurability: safeRead(() => component.maxDurability, null),
      unbreakable: safeRead(() => component.unbreakable, null),
    };
  }
  if (typeId === "minecraft:book") {
    return {
      author: safeRead(() => component.author ?? null, null),
      title: safeRead(() => component.title ?? null, null),
      isSigned: safeRead(() => component.isSigned, null),
      pageCount: safeRead(() => component.pageCount, null),
      contents: safeRead(() => normalizeValue(component.contents), []),
      rawContents: safeRead(() => normalizeValue(component.rawContents), []),
    };
  }
  if (typeId === "minecraft:cooldown") {
    return {
      cooldownCategory: safeRead(() => component.cooldownCategory, null),
      cooldownTicks: safeRead(() => component.cooldownTicks, null),
    };
  }
  if (typeId === "minecraft:dyeable") {
    return {
      color: safeRead(() => normalizeValue(component.color), null),
      defaultColor: safeRead(() => normalizeValue(component.defaultColor), null),
    };
  }
  if (typeId === "minecraft:food") {
    return {
      canAlwaysEat: safeRead(() => component.canAlwaysEat, null),
      nutrition: safeRead(() => component.nutrition, null),
      saturationModifier: safeRead(() => component.saturationModifier, null),
      usingConvertsTo: safeRead(() => component.usingConvertsTo ?? null, null),
    };
  }
  if (typeId === "minecraft:inventory") {
    return safeRead(() => {
      const container = component.container as Container | undefined;
      if (!container || container.isValid === false) return { size: 0, items: [] };
      const size = safeRead(() => container.size, 0);
      const limit = Math.min(Math.max(0, size), 256);
      const items: unknown[] = [];
      for (let index = 0; index < limit; index += 1) {
        const nested = safeRead(() => container.getItem(index), undefined);
        items.push(nested ? readItemSignatureData(nested, depth + 1) : null);
      }
      return { size, items };
    }, { size: 0, items: [] });
  }
  if (typeId === "minecraft:potion") {
    return {
      potionDeliveryType: safeRead(() => normalizeValue(component.potionDeliveryType), null),
      potionEffectType: safeRead(() => normalizeValue(component.potionEffectType), null),
    };
  }
  void owner;
  return safeRead(() => {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(component).sort()) {
      if (key === "typeId" || key === "isValid") continue;
      const value = component[key];
      if (typeof value !== "function") result[key] = normalizeValue(value);
    }
    return Object.keys(result).length > 0 ? result : { present: true };
  }, { present: true });
}

function itemSignature(stack: MinecraftItemStack): string {
  return stableStringify(readItemSignatureData(stack));
}

/**
 * Delegate merge compatibility to the engine so custom NBT/properties that are
 * not visible through the JS property list still keep stacks apart. Returns
 * undefined only when the running API lacks the method (older fake/caller).
 */
function nativeStackableWith(a: MinecraftItemStack, b: MinecraftItemStack): boolean | undefined {
  try {
    const method = (a as unknown as { isStackableWith?: (other: MinecraftItemStack) => unknown })
      .isStackableWith;
    if (typeof method !== "function") return undefined;
    return method.call(a, b) === true;
  } catch {
    // A failed native check must never fall back to merging by our heuristic.
    return false;
  }
}

function bothNativelyStackable(a: MinecraftItemStack, b: MinecraftItemStack): boolean {
  return safeRead(() => a.isStackable === true && b.isStackable === true, false);
}

const itemOps: CrafterStackOps<MinecraftItemStack> = {
  clone(stack: MinecraftItemStack): MinecraftItemStack {
    return stack.clone();
  },
  create(typeId: string, amount: number): MinecraftItemStack {
    return new ItemStack(typeId, amount);
  },
  setAmount(stack: MinecraftItemStack, amount: number): MinecraftItemStack {
    const copy = stack.clone();
    copy.amount = amount;
    return copy;
  },
  sameItem(a: MinecraftItemStack, b: MinecraftItemStack): boolean {
    if (safeRead(() => a.typeId, "") !== safeRead(() => b.typeId, "")) return false;
    // The native method treats non-stackable items as always incompatible, so
    // only ordinary stackable stacks can use it for equality. Custom-bearing or
    // genuinely non-stackable items continue through the full attribute snapshot.
    if (bothNativelyStackable(a, b)) {
      const native = nativeStackableWith(a, b);
      if (native !== undefined) return native;
    }
    return itemSignature(a) === itemSignature(b);
  },
  canStack(a: MinecraftItemStack, b: MinecraftItemStack): boolean {
    if (safeRead(() => a.typeId, "") !== safeRead(() => b.typeId, "")) return false;
    // Never infer mergeability from our signature: only the engine's actual
    // ItemStack.isStackableWith decides whether two stacks can share a slot.
    return nativeStackableWith(a, b) === true;
  },
  maxAmount(stack: MinecraftItemStack): number {
    return safeRead(() => stack.maxAmount, 1);
  },
};

/* -------------------------------------------------------------------------- */
/* Block states, directions and sounds                                        */
/* -------------------------------------------------------------------------- */

function readStateValue(block: Block, name: string): unknown {
  try {
    const getState = (block.permutation.getState as unknown as (stateName: string) => unknown).bind(
      block.permutation,
    );
    return getState(name);
  } catch {
    return undefined;
  }
}

function writeBooleanState(block: Block, name: string, value: boolean): void {
  try {
    if (!block || block.isValid === false) return;
    if (readStateValue(block, name) === value) return;
    const permutation = block.permutation as unknown as {
      withState?: (stateName: string, stateValue: unknown) => BlockPermutation;
    };
    if (typeof permutation.withState !== "function") return;
    block.setPermutation(permutation.withState(name, value));
  } catch {
    // States are presentation hooks; core state must remain authoritative.
  }
}

function syncBlockStates(record: RuntimeRecord): void {
  if (!isRecordCurrent(record)) return;
  writeBooleanState(record.block, CRAFTER_TRIGGERED_STATE, record.core.triggered);
  writeBooleanState(record.block, CRAFTER_CRAFTING_STATE, record.core.crafting);
}

function parseDirectionValue(value: unknown): Vec3 | undefined {
  if (typeof value === "number") {
    switch (value) {
      case 0:
        return { x: 0, y: -1, z: 0 };
      case 1:
        return { x: 0, y: 1, z: 0 };
      case 2:
        return { x: 0, y: 0, z: -1 };
      case 3:
        return { x: 0, y: 0, z: 1 };
      case 4:
        return { x: -1, y: 0, z: 0 };
      case 5:
        return { x: 1, y: 0, z: 0 };
      default:
        return undefined;
    }
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "down" || normalized === "0") return { x: 0, y: -1, z: 0 };
    if (normalized === "up" || normalized === "1") return { x: 0, y: 1, z: 0 };
    if (normalized === "north" || normalized === "2") return { x: 0, y: 0, z: -1 };
    if (normalized === "south" || normalized === "3") return { x: 0, y: 0, z: 1 };
    if (normalized === "west" || normalized === "4") return { x: -1, y: 0, z: 0 };
    if (normalized === "east" || normalized === "5") return { x: 1, y: 0, z: 0 };
  }
  return undefined;
}

function frontDirection(block: Block): Vec3 {
  for (const name of ["facing_direction", "minecraft:facing_direction", "minecraft:cardinal_direction"]) {
    const parsed = parseDirectionValue(readStateValue(block, name));
    if (parsed) return parsed;
  }
  return { x: 0, y: 0, z: -1 };
}

function frontBlock(block: Block): { target: Block | undefined; direction: Vec3 } {
  const direction = frontDirection(block);
  const location = block.location;
  let target: Block | undefined;
  try {
    target = block.dimension.getBlock({
      x: Math.floor(location.x) + direction.x,
      y: Math.floor(location.y) + direction.y,
      z: Math.floor(location.z) + direction.z,
    });
  } catch {
    target = undefined;
  }
  return { target, direction };
}

type RuntimeSoundEvent = CrafterSoundEvent | "crafter.disable_slot";

function playCrafterSound(block: Block, sound: RuntimeSoundEvent): void {
  try {
    if (!block.isValid) return;
    const options =
      sound === "crafter.disable_slot" ? { volume: 0.4, pitch: 0.75 } : { volume: 1, pitch: 1 };
    block.dimension.playSound(sound, block.location, options);
  } catch {
    // Sound is cosmetic; never let audio failure interrupt crafting state.
  }
}

function makeDelivery(record: RuntimeRecord): CrafterDelivery<MinecraftItemStack> {
  return {
    getOutputTarget(): CrafterContainer<MinecraftItemStack> | undefined {
      const front = frontBlock(record.block).target;
      if (!front || front.isValid === false) return undefined;
      // Another Enhanced Crafter is never an implicit output container.
      if (safeRead(() => front.typeId, "") === ENHANCED_CRAFTER_ID) return undefined;
      const container = getBlockContainer(front);
      if (!container) return undefined;
      return wrapContainer(() => {
        if (front.isValid === false || safeRead(() => front.typeId, "") === ENHANCED_CRAFTER_ID) {
          throw new Error("前方输出容器不可用");
        }
        const current = getBlockContainer(front);
        if (!current) throw new Error("前方输出容器不可用");
        return current;
      });
    },
    drop(stack: MinecraftItemStack): CrafterDropHandle | undefined {
      try {
        if (!record.block.isValid) return undefined;
        const location = record.block.location;
        const front = frontBlock(record.block);
        const entity = record.block.dimension.spawnItem(stack, {
          x: Math.floor(location.x) + front.direction.x + 0.5,
          y: Math.floor(location.y) + front.direction.y + 0.5,
          z: Math.floor(location.z) + front.direction.z + 0.5,
        });
        if (!entity) return undefined;
        return {
          remove(): void {
            if (entity.isValid !== false) entity.remove();
          },
        };
      } catch {
        return undefined;
      }
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Runtime controller table                                                   */
/* -------------------------------------------------------------------------- */

function createRecord(block: Block, key: string, marker: string): RuntimeRecord {
  const record = {
    key,
    marker,
    block,
    active: true,
    lastHopperTick: -HOPPER_INTERVAL_TICKS,
  } as RuntimeRecord;

  const container = wrapContainer(() => getBlockContainer(record.block));
  const metadata = getBlockMetadataStore(record.block);
  record.core = new EnhancedCrafterCore<MinecraftItemStack>({
    container,
    metadata,
    ops: itemOps,
  });
  record.delivery = makeDelivery(record);
  return record;
}

function disposeRecord(record: RuntimeRecord): void {
  if (!record.active) return;
  record.active = false;
  if (record.runId !== undefined) {
    try {
      system.clearRun(record.runId);
    } catch {
      // A finished or already-cleared run id is harmless.
    }
    record.runId = undefined;
  }
  if (controllers.get(record.key) === record) controllers.delete(record.key);
  try {
    record.core.invalidate();
  } catch {
    // A broken/unloaded block must not prevent controller cleanup.
  }
}

function ensureController(block: Block): RuntimeRecord | undefined {
  if (!block || block.isValid === false || block.typeId !== ENHANCED_CRAFTER_ID) return undefined;
  let key: string;
  try {
    key = blockKey(block);
  } catch {
    return undefined;
  }
  const marker = assignMarker(block, false);
  const existing = controllers.get(key);
  if (existing && existing.marker === marker) {
    existing.block = block;
    return existing;
  }
  if (existing) disposeRecord(existing);
  const record = createRecord(block, key, marker);
  controllers.set(key, record);
  return record;
}

function isRecordCurrent(record: RuntimeRecord): boolean {
  if (!record.active || controllers.get(record.key) !== record) return false;
  const block = record.block;
  try {
    if (!block || block.isValid === false || block.typeId !== ENHANCED_CRAFTER_ID) return false;
  } catch {
    return false;
  }
  const currentMarker = readMarker(block);
  if (record.marker === FALLBACK_MARKER) return currentMarker === undefined;
  return currentMarker === record.marker;
}

function handlePlace(block: Block): void {
  if (!block || block.isValid === false || block.typeId !== ENHANCED_CRAFTER_ID) return;
  let key: string;
  try {
    key = blockKey(block);
  } catch {
    return;
  }
  const existing = controllers.get(key);
  if (existing) disposeRecord(existing);
  // Force a fresh marker so a stale timer from a previous block at the same
  // coordinates can never match the replacement block.
  const marker = assignMarker(block, true);
  const record = createRecord(block, key, marker);
  try {
    record.core.resetOnPlace();
  } catch {
    // No persisted runtime state exists for a freshly placed block.
  }
  controllers.set(key, record);
  syncBlockStates(record);
}

function handleBreak(block: Block): void {
  if (!block) return;
  let key: string;
  try {
    key = blockKey(block);
  } catch {
    return;
  }
  const record = controllers.get(key);
  if (record) disposeRecord(record);
}

function notifyCraftError(record: RuntimeRecord, message: string): void {
  // Runtime errors go only to the player who last operated this crafter.
  try {
    const player = record.lastPlayer;
    if (!player || player.isValid === false) return;
    player.sendMessage(`[${UI_TITLE}] ${message}`);
  } catch {
    // The player may have disconnected.
  }
}

/* -------------------------------------------------------------------------- */
/* Scheduling and power                                                       */
/* -------------------------------------------------------------------------- */

function scheduleCraft(record: RuntimeRecord, token: number, dueTick: number): void {
  if (!record.active) return;
  if (record.runId !== undefined) {
    try {
      system.clearRun(record.runId);
    } catch {
      // Already fired or cleared.
    }
    record.runId = undefined;
  }
  const delay = Math.max(1, dueTick - system.currentTick);
  let runId = -1;
  runId = system.runTimeout(() => {
    if (record.runId !== runId) return;
    record.runId = undefined;
    runDueCraft(record, token, dueTick);
  }, delay);
  record.runId = runId;
}

function runDueCraft(record: RuntimeRecord, token: number, dueTick: number): void {
  if (!isRecordCurrent(record)) {
    if (record.active) disposeRecord(record);
    return;
  }
  let result;
  try {
    result = record.core.craftAt(token, system.currentTick, record.delivery);
  } catch (error) {
    notifyCraftError(record, `合成执行异常，材料与输出已回滚：${messageOf(error)}`);
    syncBlockStates(record);
    return;
  }
  if (result.status === "early" || result.status === "busy") {
    const nextDue = Math.max(result.dueTick ?? dueTick, system.currentTick + 1);
    scheduleCraft(record, token, nextDue);
    syncBlockStates(record);
    return;
  }
  if (result.status === "stale") {
    syncBlockStates(record);
    return;
  }
  if (result.sound) playCrafterSound(record.block, result.sound);
  if (result.status === "error" || result.status === "failed") {
    if (result.error) notifyCraftError(record, result.error);
  }
  syncBlockStates(record);
}

function evaluatePower(record: RuntimeRecord, observedPower?: number): void {
  if (!isRecordCurrent(record)) return;
  let powered = false;
  if (typeof observedPower === "number" && Number.isFinite(observedPower)) {
    powered = observedPower > 0;
  } else {
    try {
      const power = record.block.getRedstonePower();
      if (typeof power !== "number" || !Number.isFinite(power)) return;
      powered = power > 0;
    } catch {
      return;
    }
  }
  let update;
  try {
    update = record.core.observePower(powered, system.currentTick);
  } catch (error) {
    notifyCraftError(record, `无法更新红石状态：${messageOf(error)}`);
    return;
  }
  if (update.kind === "rise") {
    scheduleCraft(record, update.token, update.dueTick);
  }
  // A falling edge never cancels a pending short pulse. The scheduled craft is
  // allowed to run even if the input is already low again.
  syncBlockStates(record);
}

/* -------------------------------------------------------------------------- */
/* Hopper compensation                                                        */
/* -------------------------------------------------------------------------- */

function neighborBlock(block: Block, offset: HopperNeighbor): Block | undefined {
  try {
    if (!block.isValid) return undefined;
    const location = block.location;
    const target = block.dimension.getBlock({
      x: Math.floor(location.x) + offset.dx,
      y: Math.floor(location.y) + offset.dy,
      z: Math.floor(location.z) + offset.dz,
    });
    if (!target || target.isValid === false || target.typeId !== HOPPER_ID) return undefined;
    return target;
  } catch {
    return undefined;
  }
}

function hopperPowered(hopper: Block): boolean {
  try {
    const power = hopper.getRedstonePower();
    if (typeof power === "number" && Number.isFinite(power) && power > 0) return true;
  } catch {
    // Older or mocked blocks may not expose getRedstonePower; toggle_bit is
    // still authoritative below.
  }
  for (const name of ["toggle_bit", "minecraft:toggle_bit"]) {
    const toggle = readStateValue(hopper, name);
    if (
      toggle === true ||
      toggle === 1 ||
      toggle === "1" ||
      (typeof toggle === "string" && toggle.toLowerCase() === "true")
    ) {
      return true;
    }
  }
  return false;
}

function compensateHoppers(record: RuntimeRecord): void {
  if (!isRecordCurrent(record)) return;
  // Incoming hoppers above or beside the crafter must point into it.
  for (const offset of INPUT_HOPPERS) {
    const hopper = neighborBlock(record.block, offset);
    if (!hopper || hopperPowered(hopper)) continue;
    const facing = parseDirectionValue(readStateValue(hopper, "facing_direction"));
    if (!facing) continue;
    if (facing.x !== -offset.dx || facing.y !== -offset.dy || facing.z !== -offset.dz) continue;
    const container = getBlockContainer(hopper);
    if (!container) continue;
    const adapter = wrapContainer(() => {
      const current = getBlockContainer(hopper);
      if (!current) throw new Error("输入漏斗不可用");
      return current;
    });
    let result;
    try {
      result = record.core.hopperInsertFrom(adapter);
    } catch (error) {
      notifyCraftError(record, `漏斗输入异常：${messageOf(error)}`);
      continue;
    }
    if (!result.ok) {
      if (result.error) notifyCraftError(record, result.error);
    }
  }
  // A hopper directly below pulls one item out of the production slots.
  const below = neighborBlock(record.block, OUTPUT_HOPPER);
  if (below && !hopperPowered(below)) {
    const container = getBlockContainer(below);
    if (container) {
      const adapter = wrapContainer(() => {
        const current = getBlockContainer(below);
        if (!current) throw new Error("下方漏斗不可用");
        return current;
      });
      let result;
      try {
        result = record.core.hopperExtractTo(adapter);
      } catch (error) {
        notifyCraftError(record, `漏斗输出异常：${messageOf(error)}`);
        return;
      }
      if (!result.ok) {
        if (result.error) notifyCraftError(record, result.error);
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Component events                                                           */
/* -------------------------------------------------------------------------- */

function handleTick(block: Block): void {
  const record = ensureController(block);
  if (!record || !record.active) return;
  try {
    record.core.finishCraftingPulse();
  } catch {
    // Pulse cleanup is cosmetic.
  }
  evaluatePower(record);
  if (!isRecordCurrent(record)) return;
  const now = system.currentTick;
  if (now - record.lastHopperTick >= HOPPER_INTERVAL_TICKS) {
    record.lastHopperTick = now;
    compensateHoppers(record);
  }
  syncBlockStates(record);
}

function handleRedstoneUpdate(block: Block, powerLevel: number): void {
  const record = ensureController(block);
  if (!record || !record.active) return;
  evaluatePower(record, powerLevel);
}

/* -------------------------------------------------------------------------- */
/* User interface                                                             */
/* -------------------------------------------------------------------------- */

function playerInventoryAdapter(player: Player): CrafterContainer<MinecraftItemStack> {
  return wrapContainer(() => getPlayerInventoryContainer(player));
}

interface UiTarget {
  key: string;
  x: number;
  y: number;
  z: number;
  dimensionId: string;
}

function playerIsAlive(player: Player): boolean {
  if (!player || player.isValid !== true) return false;
  const health = safeRead(
    () => player.getComponent("minecraft:health") as unknown as { currentValue?: number } | undefined,
    undefined,
  );
  if (health && typeof health.currentValue === "number") {
    return Number.isFinite(health.currentValue) && health.currentValue > 0;
  }
  return true;
}

function playerCanUseCrafter(player: Player): boolean {
  let level: unknown;
  try {
    level = player.playerPermissionLevel;
  } catch {
    return false;
  }
  if (typeof level === "number") {
    if (!Number.isInteger(level) || level < 1) return false;
  } else if (typeof level === "string") {
    const normalized = level.toLowerCase();
    if (normalized !== "member" && normalized !== "operator" && normalized !== "custom") return false;
  } else {
    return false;
  }
  const mode = safeRead(
    () => {
      const target = player as unknown as { getGameMode?: () => unknown };
      return typeof target.getGameMode === "function" ? target.getGameMode() : undefined;
    },
    undefined,
  );
  if (typeof mode === "string" && mode.toLowerCase() === "spectator") return false;
  return true;
}

function interactionDenial(record: RuntimeRecord, player: Player, target: UiTarget): string | undefined {
  if (!isRecordCurrent(record)) return "合成器不可用";
  if (record.key !== target.key) return "合成器不可用";
  if (blockKey(record.block) !== target.key) return "合成器不可用";
  if (!playerIsAlive(player)) return "玩家当前无法操作合成器";
  if (!playerCanUseCrafter(player)) return "你没有操作该合成器的权限";
  const location = safeRead(() => player.location, undefined);
  const dimensionId = safeRead(() => player.dimension.id, undefined);
  if (
    !location ||
    typeof location.x !== "number" ||
    typeof location.y !== "number" ||
    typeof location.z !== "number" ||
    !Number.isFinite(location.x) ||
    !Number.isFinite(location.y) ||
    !Number.isFinite(location.z)
  ) {
    return "无法确认玩家位置";
  }
  if (typeof dimensionId !== "string" || dimensionId !== target.dimensionId) {
    return "你不在合成器所在维度";
  }
  const dx = location.x - (target.x + 0.5);
  const dy = location.y - (target.y + 0.5);
  const dz = location.z - (target.z + 0.5);
  if (dx * dx + dy * dy + dz * dz > MAX_UI_INTERACTION_DISTANCE * MAX_UI_INTERACTION_DISTANCE) {
    return "距离合成器太远，无法操作";
  }
  return undefined;
}

function sameOptionalStack(a: MinecraftItemStack | undefined, b: MinecraftItemStack | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return safeRead(() => a.amount, -1) === safeRead(() => b.amount, -2) && itemOps.sameItem(a, b);
}

function sameStackList(
  a: readonly (MinecraftItemStack | undefined)[],
  b: readonly (MinecraftItemStack | undefined)[],
): boolean {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (!sameOptionalStack(a[index], b[index])) return false;
  }
  return true;
}

/** The form is only allowed to act on the exact inventory it displayed. */
function snapshotMatches(presented: CrafterView, current: CrafterView): boolean {
  if (presented.locked !== current.locked) return false;
  if (
    !Array.isArray(presented.disabled) ||
    !Array.isArray(current.disabled) ||
    presented.disabled.length !== current.disabled.length
  ) {
    return false;
  }
  for (let index = 0; index < presented.disabled.length; index += 1) {
    if ((presented.disabled[index] === true) !== (current.disabled[index] === true)) return false;
  }
  return (
    sameStackList(presented.grid, current.grid) &&
    sameStackList(presented.templates, current.templates) &&
    sameStackList(presented.inventory, current.inventory)
  );
}

/**
 * Automation (hoppers) may legitimately change production stock while an
 * unlock button is open. A stale unlock is still safe when both views remain
 * locked on the very same protected templates.
 */
function unlockStillSafe(presented: CrafterView, current: CrafterView): boolean {
  return (
    presented.locked === true &&
    current.locked === true &&
    sameStackList(presented.templates, current.templates)
  );
}

export function openEnhancedCrafterUi(player: Player, block: Block): void {
  if (!block || block.isValid === false || block.typeId !== ENHANCED_CRAFTER_ID) return;
  const record = ensureController(block);
  if (!record) return;
  const dimensionId = safeRead(() => block.dimension.id, undefined);
  if (typeof dimensionId !== "string" || record.key !== blockKey(block)) return;
  const target: UiTarget = {
    key: record.key,
    x: Math.floor(block.location.x),
    y: Math.floor(block.location.y),
    z: Math.floor(block.location.z),
    dimensionId,
  };
  record.lastPlayer = player;
  let presented: CrafterView | undefined;
  const read = (): CrafterView | undefined => {
    if (interactionDenial(record, player, target) !== undefined) {
      presented = undefined;
      return undefined;
    }
    if (!getPlayerInventoryContainer(player)) {
      presented = undefined;
      return undefined;
    }
    try {
      const view = record.core.buildView(playerInventoryAdapter(player));
      presented = view;
      return view;
    } catch {
      presented = undefined;
      return undefined;
    }
  };
  const act = (action: CrafterAction): string | undefined => {
    const denial = interactionDenial(record, player, target);
    if (denial !== undefined) {
      presented = undefined;
      return denial;
    }
    const snapshot = presented;
    if (snapshot === undefined) return "界面状态已过期，请重新打开合成器";
    const inventory = getPlayerInventoryContainer(player);
    if (!inventory) {
      presented = undefined;
      return "玩家背包不可用";
    }
    try {
      if (action.kind === "put") {
        const sourceItem =
          Number.isInteger(action.source) && action.source >= 0 && action.source < inventory.size
            ? inventory.getItem(action.source)
            : undefined;
        const lockMode =
          sourceItem === undefined
            ? undefined
            : (sourceItem as unknown as { lockMode?: unknown }).lockMode;
        if (lockMode === "inventory" || lockMode === "slot") {
          return "该物品已锁定，无法手动放入合成器";
        }
      }
      const current = record.core.buildView(playerInventoryAdapter(player));
      const fresh =
        action.kind === "unlock" ? unlockStillSafe(snapshot, current) : snapshotMatches(snapshot, current);
      if (!fresh) return "界面内容已发生变化，请重新打开合成器";
      const result = record.core.applyAction(action, playerInventoryAdapter(player));
      if (result.ok) {
        presented = undefined;
        if (action.kind === "toggle") playCrafterSound(record.block, "crafter.disable_slot");
      }
      return result.ok ? undefined : (result.error ?? "操作失败");
    } catch (error) {
      presented = undefined;
      return `操作失败：${messageOf(error)}`;
    }
  };
  try {
    showCrafterUI(player, read, act);
  } catch (error) {
    notifyCraftError(record, `界面打开失败：${messageOf(error)}`);
  }
}

/* -------------------------------------------------------------------------- */
/* Registration                                                               */
/* -------------------------------------------------------------------------- */

const enhancedCrafterComponent: BlockCustomComponent = {
  onTick(event) {
    handleTick(event.block);
  },
  onRedstoneUpdate(event) {
    handleRedstoneUpdate(event.block, event.powerLevel);
  },
  onPlace(event) {
    handlePlace(event.block);
  },
  onPlayerBreak(event) {
    handleBreak(event.block);
  },
  onBreak(event) {
    handleBreak(event.block);
  },
};

export function registerEnhancedCrafter(): void {
  if (registered) return;
  registered = true;
  world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    try {
      if (!event.block || event.block.isValid === false) return;
      if (event.block.typeId !== ENHANCED_CRAFTER_ID) return;
      // Sneaking with an item keeps the normal placement/use path so a block
      // can still be placed against the crafter. Every other interaction opens
      // the UI instead of leaking the native 18-slot container.
      if (event.player.isSneaking && event.itemStack !== undefined) return;
      event.cancel = true;
      if (!event.isFirstEvent) return;
      const player = event.player;
      const block = event.block;
      system.run(() => {
        openEnhancedCrafterUi(player, block);
      });
    } catch {
      // A failed interaction hook must not break other blocks.
    }
  });
  system.beforeEvents.startup.subscribe((event) => {
    event.blockComponentRegistry.registerCustomComponent(
      ENHANCED_CRAFTER_ID,
      enhancedCrafterComponent,
    );
  });
}
