/**
 * Enhanced crafter core state machine.
 *
 * This module is deliberately independent from the Minecraft runtime objects so
 * every state transition, transaction and rollback can be exercised offline.
 * The runtime adapter supplies exact ItemStack operations and container access.
 *
 * Proprietary code for More Functional block 1.4.0; commercial use is prohibited.
 */

import { matchCrafterRecipe } from "./crafterRecipes.js";

export const ENHANCED_CRAFTER_ID = "mineblyat:enhanced_crafter";
export const ENHANCED_CRAFTER_STATE_KEY = "mineblyat:crafter_state";
export const ENHANCED_CRAFTER_POWER_DELAY_TICKS = 4;
export const CRAFTER_PRODUCTION_SLOTS = 9;
export const CRAFTER_TEMPLATE_SLOTS = 9;
export const CRAFTER_TOTAL_SLOTS = 18;
export const CRAFTER_INVENTORY_SLOTS = 36;
export const CRAFTER_TRIGGERED_STATE = "mineblyat:triggered";
export const CRAFTER_CRAFTING_STATE = "mineblyat:crafting";

export type CrafterSoundEvent = "crafter.craft" | "crafter.fail";

export interface RecipeMatch {
  readonly id: string;
  readonly count: number;
  readonly remainders: readonly (string | undefined)[];
}

export type CrafterRecipeMatcher = (
  grid: readonly (string | undefined)[],
) => RecipeMatch | undefined;

function defaultRecipeMatcher(
  grid: readonly (string | undefined)[],
): RecipeMatch | undefined {
  return matchCrafterRecipe(grid);
}

export interface CrafterStackView {
  readonly typeId: string;
  readonly amount: number;
  readonly maxAmount: number;
}

/** Exact ItemStack operations implemented by the Minecraft adapter. */
export interface CrafterStackOps<S extends CrafterStackView> {
  clone(stack: S): S;
  create(typeId: string, amount: number): S;
  setAmount(stack: S, amount: number): S;
  /** Compare all item data except the stack amount. */
  sameItem(a: S, b: S): boolean;
  /** True only when both stacks can merge (same item and maxAmount > 1). */
  canStack(a: S, b: S): boolean;
  maxAmount(stack: S): number;
}

export interface CrafterContainer<S extends CrafterStackView> {
  getSize(): number;
  read(slot: number): S | undefined;
  write(slot: number, stack: S | undefined): void;
}

export interface CrafterMetadataStore {
  read(): string | undefined;
  write(raw: string | undefined): void;
}

export interface CrafterDropHandle {
  remove(): void;
}

export interface CrafterDelivery<S extends CrafterStackView> {
  /** Six-way front block container, or undefined when the front is not a container. */
  getOutputTarget(): CrafterContainer<S> | undefined;
  /** Eject at the front face. Returns a rollback handle, or undefined on failure. */
  drop(stack: S): CrafterDropHandle | undefined;
}

export interface EnhancedCrafterView<S extends CrafterStackView> {
  locked: boolean;
  grid: (S | undefined)[];
  templates: (S | undefined)[];
  disabled: boolean[];
  result?: S;
  inventory: (S | undefined)[];
}

export type EnhancedCrafterAction =
  | { kind: "lock" | "unlock" }
  | { kind: "toggle" | "take"; slot: number }
  | { kind: "put"; slot: number; source: number; all: boolean };

export interface CoreActionResult {
  ok: boolean;
  error?: string;
  cause?: unknown;
  rollbackFailures?: string[];
}

export type PowerUpdate =
  | { kind: "none" }
  | { kind: "rise"; token: number; dueTick: number }
  | { kind: "fall"; cancelledToken?: number };

export interface CraftResult {
  status: "crafted" | "failed" | "stale" | "early" | "busy" | "error";
  crafted: boolean;
  sound?: CrafterSoundEvent;
  dueTick?: number;
  error?: string;
  cause?: unknown;
  rollbackFailures?: string[];
}

/** Result of one bounded hopper transaction (at most one item). */
export interface HopperTransferResult {
  /** False only for a real error or busy state, not a locked, full or empty crafter. */
  ok: boolean;
  /** True when one item actually moved. */
  moved: boolean;
  error?: string;
  cause?: unknown;
  rollbackFailures?: string[];
}

export interface EnhancedCrafterCoreOptions<S extends CrafterStackView> {
  container: CrafterContainer<S>;
  metadata: CrafterMetadataStore;
  ops: CrafterStackOps<S>;
  recipeMatcher?: CrafterRecipeMatcher;
  powerDelayTicks?: number;
}

interface PersistedState {
  v: 1;
  locked: boolean;
  disabled: boolean[];
  powered: boolean;
}

interface LoadedState<S> {
  raw: string | undefined;
  corrupt: boolean;
  state: PersistedState;
  templates: (S | undefined)[];
}

interface PendingCraft {
  token: number;
  dueTick: number;
}

interface SavedStack {
  kind: "container" | "inventory" | "output";
  slot: number;
  original: unknown;
}

interface SavedMeta {
  kind: "meta";
  original: string | undefined;
}

type SavedTouch = SavedStack | SavedMeta;

interface TxOutcome {
  ok: boolean;
  cause?: unknown;
  rollbackFailures: string[];
}

interface InsertPlan<S> {
  remaining: S | undefined;
  changed: Set<number>;
}

const BUSY_MESSAGE = "合成器正忙，请稍后再试";
const DEFAULT_ERROR = "操作失败，已回滚本次更改";
const FATAL_ERROR = "操作失败且回滚不完整，请管理员检查合成器状态";

function fail(error: string): CoreActionResult {
  return { ok: false, error };
}

function hopperFailure(outcome: TxOutcome): HopperTransferResult {
  if (outcome.ok) return { ok: true, moved: true };
  if (outcome.rollbackFailures.length > 0) {
    return {
      ok: false,
      moved: false,
      error: FATAL_ERROR,
      cause: outcome.cause,
      rollbackFailures: outcome.rollbackFailures.slice(),
    };
  }
  return {
    ok: false,
    moved: false,
    error: DEFAULT_ERROR,
    cause: outcome.cause,
  };
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isSlotInRange(value: unknown, upperExclusive: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < upperExclusive;
}

function defaultState(): PersistedState {
  return {
    v: 1,
    locked: false,
    disabled: new Array<boolean>(CRAFTER_PRODUCTION_SLOTS).fill(false),
    powered: false,
  };
}

function parsePersisted(raw: string | undefined): { state: PersistedState; corrupt: boolean } {
  if (raw === undefined || raw === "") {
    return { state: defaultState(), corrupt: false };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) throw new Error("state is not an object");
    const record = parsed as Record<string, unknown>;
    if (record.v !== 1 || typeof record.locked !== "boolean" || !Array.isArray(record.disabled)) {
      throw new Error("state shape is invalid");
    }
    if (record.disabled.length !== CRAFTER_PRODUCTION_SLOTS) throw new Error("disabled matrix is invalid");
    const disabled: boolean[] = [];
    for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
      const value = record.disabled[i];
      if (typeof value !== "boolean") throw new Error("disabled flag is invalid");
      disabled.push(value);
    }
    if (record.powered !== undefined && typeof record.powered !== "boolean") {
      throw new Error("power flag is invalid");
    }
    return {
      state: { v: 1, locked: record.locked, disabled, powered: record.powered === true },
      corrupt: false,
    };
  } catch {
    return { state: defaultState(), corrupt: true };
  }
}

function serializeState(state: PersistedState): string {
  return JSON.stringify({
    v: 1,
    locked: state.locked,
    disabled: state.disabled.map((value) => value === true),
    powered: state.powered,
  });
}

function cloneOptional<S extends CrafterStackView>(stack: S | undefined, ops: CrafterStackOps<S>): S | undefined {
  return stack === undefined ? undefined : ops.clone(stack);
}

function stacksEqual<S extends CrafterStackView>(
  a: S | undefined,
  b: S | undefined,
  ops: CrafterStackOps<S>,
): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return a.typeId === b.typeId && a.amount === b.amount && ops.sameItem(a, b);
}

/**
 * Merge an incoming stack into existing matching partial stacks first, then
 * empty slots, always in ascending slot order. `slots` is a detached plan and
 * is never the live inventory.
 */
function insertIntoArray<S extends CrafterStackView>(
  slots: (S | undefined)[],
  incoming: S,
  ops: CrafterStackOps<S>,
): InsertPlan<S> {
  const changed = new Set<number>();
  let remaining: S | undefined = ops.clone(incoming);
  if (!Number.isFinite(remaining.amount) || remaining.amount <= 0 || !Number.isInteger(remaining.amount)) {
    throw new Error("不能放入数量无效的物品");
  }

  for (let i = 0; i < slots.length && remaining !== undefined; i += 1) {
    const slot = slots[i];
    if (slot === undefined) continue;
    if (!ops.sameItem(slot, remaining) || !ops.canStack(slot, remaining)) continue;
    const max = ops.maxAmount(slot);
    if (!Number.isSafeInteger(max) || max <= 1 || slot.amount >= max) continue;
    const move = Math.min(max - slot.amount, remaining.amount);
    if (move <= 0) continue;
    slots[i] = ops.setAmount(ops.clone(slot), slot.amount + move);
    remaining = remaining.amount > move
      ? ops.setAmount(remaining, remaining.amount - move)
      : undefined;
    changed.add(i);
  }

  for (let i = 0; i < slots.length && remaining !== undefined; i += 1) {
    if (slots[i] !== undefined) continue;
    const max = ops.maxAmount(remaining);
    if (!Number.isSafeInteger(max) || max <= 0) break;
    const move = Math.min(max, remaining.amount);
    const placed = ops.setAmount(ops.clone(remaining), move);
    if (placed.amount !== move) throw new Error("物品堆叠数量回读不一致");
    slots[i] = placed;
    remaining = remaining.amount > move
      ? ops.setAmount(remaining, remaining.amount - move)
      : undefined;
    changed.add(i);
  }

  return { remaining, changed };
}

/**
 * Transactional writer. It stores detached originals for every slot/property
 * it touches, verifies each write by reading back, and restores everything in
 * reverse order if any write or verification fails.
 */
class Transaction<S extends CrafterStackView> {
  private readonly saved = new Map<string, SavedTouch>();
  private inventory?: CrafterContainer<S>;
  private output?: CrafterContainer<S>;

  constructor(private readonly core: EnhancedCrafterCore<S>) {}

  useInventory(inventory: CrafterContainer<S>): void {
    this.inventory = inventory;
  }

  useOutput(output: CrafterContainer<S>): void {
    this.output = output;
  }

  writeContainer(slot: number, stack: S | undefined): void {
    this.writeStack("container", "c", slot, stack);
  }

  writeInventory(slot: number, stack: S | undefined): void {
    this.writeStack("inventory", "i", slot, stack);
  }

  writeOutput(slot: number, stack: S | undefined): void {
    this.writeStack("output", "o", slot, stack);
  }

  writeMeta(raw: string): void {
    const key = "m";
    if (!this.saved.has(key)) {
      this.saved.set(key, { kind: "meta", original: this.core.metadata.read() });
    }
    this.core.metadata.write(raw);
    const readback = this.core.metadata.read();
    if (readback !== raw) throw new Error("合成器元数据写入回读不一致");
  }

  run(work: (tx: Transaction<S>) => void, cleanup?: () => string[]): TxOutcome {
    try {
      work(this);
      return { ok: true, rollbackFailures: [] };
    } catch (cause) {
      const rollbackFailures = this.rollback();
      if (cleanup) {
        try {
          for (const failure of cleanup()) rollbackFailures.push(failure);
        } catch (cleanupError) {
          rollbackFailures.push(`cleanup: ${messageOf(cleanupError)}`);
        }
      }
      return { ok: false, cause, rollbackFailures };
    }
  }

  private adapter(kind: SavedStack["kind"]): CrafterContainer<S> {
    if (kind === "container") return this.core.container;
    if (kind === "inventory") {
      if (!this.inventory) throw new Error("玩家背包未连接");
      return this.inventory;
    }
    if (!this.output) throw new Error("输出容器未连接");
    return this.output;
  }

  private writeStack(kind: SavedStack["kind"], prefix: string, slot: number, stack: S | undefined): void {
    const adapter = this.adapter(kind);
    const key = `${prefix}:${slot}`;
    if (!this.saved.has(key)) {
      const original = adapter.read(slot);
      const touch: SavedStack = {
        kind,
        slot,
        original: original === undefined ? undefined : this.core.ops.clone(original),
      };
      this.saved.set(key, touch);
    }
    const next = stack === undefined ? undefined : this.core.ops.clone(stack);
    adapter.write(slot, next);
    const readback = adapter.read(slot);
    if (!stacksEqual(readback, next, this.core.ops)) {
      throw new Error("容器写入回读不一致");
    }
  }

  private rollback(): string[] {
    const failures: string[] = [];
    const entries = Array.from(this.saved.entries()).reverse();
    for (const [key, saved] of entries) {
      try {
        this.restore(saved);
      } catch (error) {
        failures.push(`restore ${key}: ${messageOf(error)}`);
      }
    }
    for (const [key, saved] of entries) {
      try {
        if (!this.matchesOriginal(saved)) failures.push(`verify ${key}: restored value differs`);
      } catch (error) {
        failures.push(`verify ${key}: ${messageOf(error)}`);
      }
    }
    return failures;
  }

  private restore(saved: SavedTouch): void {
    if (saved.kind === "meta") {
      this.core.metadata.write(saved.original);
      return;
    }
    const original = saved.original as S | undefined;
    this.adapter(saved.kind).write(saved.slot, original === undefined ? undefined : this.core.ops.clone(original));
  }

  private matchesOriginal(saved: SavedTouch): boolean {
    if (saved.kind === "meta") return this.core.metadata.read() === saved.original;
    const original = saved.original as S | undefined;
    return stacksEqual(this.adapter(saved.kind).read(saved.slot), original, this.core.ops);
  }
}

/**
 * Pure state machine for one 18-slot enhanced crafter. Construction has no
 * world side effects; state is read lazily from the persistence store.
 */
export class EnhancedCrafterCore<S extends CrafterStackView> {
  readonly container: CrafterContainer<S>;
  readonly metadata: CrafterMetadataStore;
  readonly ops: CrafterStackOps<S>;
  private readonly matcher: CrafterRecipeMatcher;
  private readonly powerDelayTicks: number;
  private _busy = false;
  private _revision = 0;
  private nextToken = 1;
  private pending?: PendingCraft;
  private _triggered = false;
  private _crafting = false;

  constructor(options: EnhancedCrafterCoreOptions<S>) {
    this.container = options.container;
    this.metadata = options.metadata;
    this.ops = options.ops;
    this.matcher = options.recipeMatcher ?? defaultRecipeMatcher;
    const delay = options.powerDelayTicks ?? ENHANCED_CRAFTER_POWER_DELAY_TICKS;
    if (!Number.isInteger(delay) || delay < 0) throw new Error("powerDelayTicks 必须是非负整数");
    this.powerDelayTicks = delay;
  }

  get revision(): number {
    return this._revision;
  }

  get busy(): boolean {
    return this._busy;
  }

  get triggered(): boolean {
    return this._triggered;
  }

  get crafting(): boolean {
    return this._crafting;
  }

  get pendingDueTick(): number | undefined {
    return this.pending?.dueTick;
  }

  /** Read an unmodified, fully detached UI snapshot. */
  buildView(inventory?: CrafterContainer<S>): EnhancedCrafterView<S> {
    const loaded = this.loadNormalized();
    const grid = this.readRange(this.container, 0, CRAFTER_PRODUCTION_SLOTS).map((stack) =>
      cloneOptional(stack, this.ops),
    );
    const templates = loaded.templates.map((stack) => cloneOptional(stack, this.ops));
    const activeGrid = loaded.state.locked
      ? templates.map((stack) => stack?.typeId)
      : grid.map((stack, index) =>
          stack !== undefined && loaded.state.disabled[index] !== true ? stack.typeId : undefined,
        );
    const match = this.safeMatch(activeGrid);
    let result: S | undefined;
    if (match) {
      try {
        result = this.createExactStack(match.id, match.count);
      } catch {
        result = undefined;
      }
    }
    const inventoryView =
      inventory === undefined
        ? []
        : this.readRange(inventory, 0, CRAFTER_INVENTORY_SLOTS).map((stack) => cloneOptional(stack, this.ops));
    return {
      locked: loaded.state.locked,
      grid,
      templates,
      disabled: loaded.state.disabled.slice(),
      ...(result === undefined ? {} : { result }),
      inventory: inventoryView,
    };
  }

  /** Dispatch one UI action. All actions are synchronous and stale-safe via revision. */
  applyAction(action: EnhancedCrafterAction, inventory: CrafterContainer<S>): CoreActionResult {
    if (typeof action !== "object" || action === null) return fail("无效的操作");
    switch (action.kind) {
      case "lock":
        return this.lock();
      case "unlock":
        return this.unlock(inventory);
      case "toggle":
        return this.toggle(action.slot);
      case "take":
        return this.take(action.slot, inventory);
      case "put":
        return this.put(action.slot, action.source, action.all, inventory);
      default:
        return fail("未知的操作");
    }
  }

  private runAction(work: () => CoreActionResult): CoreActionResult {
    if (this._busy) return fail(BUSY_MESSAGE);
    this._busy = true;
    try {
      const result = work();
      if (result.ok) this._revision += 1;
      return result;
    } catch (cause) {
      return { ok: false, error: "操作失败，合成器状态未提交", cause };
    } finally {
      this._busy = false;
    }
  }

  private txFailure(outcome: TxOutcome): CoreActionResult {
    if (outcome.ok) return { ok: true };
    if (outcome.rollbackFailures.length > 0) {
      return {
        ok: false,
        error: FATAL_ERROR,
        cause: outcome.cause,
        rollbackFailures: outcome.rollbackFailures.slice(),
      };
    }
    return { ok: false, error: DEFAULT_ERROR, cause: outcome.cause };
  }

  private lock(): CoreActionResult {
    return this.runAction(() => {
      const loaded = this.loadNormalized();
      if (loaded.state.locked) return fail("合成器已经锁定");
      // loadNormalized infers locked=true whenever any template exists, so all
      // template slots are guaranteed empty here.
      const grid = this.readRange(this.container, 0, CRAFTER_PRODUCTION_SLOTS);
      const activeIds = grid.map((stack, index) =>
        stack !== undefined && loaded.state.disabled[index] !== true ? stack.typeId : undefined,
      );
      const match = this.safeMatch(activeIds);
      if (!match) return fail("请先摆放一个有效的合成配方");
      const validatedRemainders = this.validateMatchRemainders(match, activeIds);
      if (!validatedRemainders) return fail("配方的剩余物数据无效，无法锁定");
      try {
        // A recipe is lockable only when both its product and every container
        // remainder can really be created by this runtime.
        this.createExactStack(match.id, match.count);
        for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
          const remainderId = validatedRemainders[i];
          if (remainderId !== undefined) this.createExactStack(remainderId, 1);
        }
      } catch {
        return fail("无法创建该配方的产物或剩余物，无法锁定");
      }

      const templatesToStore: (S | undefined)[] = [];
      const nextGrid: (S | undefined)[] = [];
      for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
        const stack = grid[i];
        const active = activeIds[i] !== undefined;
        if (!active && stack !== undefined) {
          // A disabled slot should never contain a real item. Refuse instead of
          // hiding or deleting it when metadata and container contents disagree.
          return fail("禁用槽位中存在物品，无法锁定");
        }
        if (active && stack !== undefined) {
          if (!Number.isInteger(stack.amount) || stack.amount < 1) return fail("合成格中的物品数量无效");
          // Locked crafting keeps one item as a protected template and only
          // consumes production stock. Templates live in their own nine slots,
          // so an item with maxAmount 1 (a milk bucket, tool, etc.) still needs
          // exactly one template slot and one production slot for refills.
          const template = this.ops.setAmount(this.ops.clone(stack), 1);
          const remaining = stack.amount > 1 ? this.ops.setAmount(this.ops.clone(stack), stack.amount - 1) : undefined;
          templatesToStore.push(template);
          nextGrid.push(remaining);
        } else {
          templatesToStore.push(undefined);
          nextGrid.push(undefined);
        }
      }
      const disabledNext = activeIds.map((id) => id === undefined);
      const nextState: PersistedState = {
        v: 1,
        locked: true,
        disabled: disabledNext,
        powered: loaded.state.powered,
      };
      const tx = new Transaction(this);
      const outcome = tx.run((t) => {
        for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
          const template = templatesToStore[i];
          if (template !== undefined) {
            t.writeContainer(CRAFTER_PRODUCTION_SLOTS + i, template);
            t.writeContainer(i, nextGrid[i]);
          }
        }
        t.writeMeta(serializeState(nextState));
      });
      return this.txFailure(outcome);
    });
  }

  private unlock(inventory: CrafterContainer<S>): CoreActionResult {
    return this.runAction(() => {
      this.requireInventory(inventory);
      const loaded = this.loadNormalized();
      if (!loaded.state.locked) return fail("合成器尚未锁定");
      const grid = this.readRange(this.container, 0, CRAFTER_PRODUCTION_SLOTS).map((stack) =>
        cloneOptional(stack, this.ops),
      );
      const templates = loaded.templates.map((stack) => cloneOptional(stack, this.ops));
      const nextGrid: (S | undefined)[] = grid.map((stack) => cloneOptional(stack, this.ops));
      const disabledNext: boolean[] = [];
      const overflow: S[] = [];

      for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
        const template = templates[i];
        // Unlocking returns the crafter to normal hand editing: every empty
        // production slot becomes usable again instead of staying disabled.
        disabledNext.push(false);
        if (template === undefined) continue;
        if (!Number.isInteger(template.amount) || template.amount < 1) {
          return fail("模板槽中的物品数量无效，合成器保持锁定");
        }
        let templateRemainder: S | undefined = this.ops.clone(template);
        const product = nextGrid[i];
        if (product === undefined) {
          const max = this.ops.maxAmount(templateRemainder);
          if (!Number.isSafeInteger(max) || max < 1) return fail("模板物品无法放回，合成器保持锁定");
          const moved = Math.min(max, templateRemainder.amount);
          nextGrid[i] = this.ops.setAmount(this.ops.clone(templateRemainder), moved);
          templateRemainder = templateRemainder.amount > moved
            ? this.ops.setAmount(templateRemainder, templateRemainder.amount - moved)
            : undefined;
        } else if (
          this.ops.sameItem(product, templateRemainder) &&
          this.ops.canStack(product, templateRemainder)
        ) {
          const max = this.ops.maxAmount(product);
          if (Number.isSafeInteger(max) && product.amount < max) {
            const moved = Math.min(max - product.amount, templateRemainder.amount);
            if (moved > 0) {
              nextGrid[i] = this.ops.setAmount(this.ops.clone(product), product.amount + moved);
              templateRemainder = templateRemainder.amount > moved
                ? this.ops.setAmount(templateRemainder, templateRemainder.amount - moved)
                : undefined;
            }
          }
        }
        if (templateRemainder !== undefined) overflow.push(templateRemainder);
      }

      const inventoryBefore = this.readRange(inventory, 0, CRAFTER_INVENTORY_SLOTS).map((stack) =>
        cloneOptional(stack, this.ops),
      );
      const inventoryPlan: (S | undefined)[] = inventoryBefore.map((stack) => cloneOptional(stack, this.ops));
      for (const spill of overflow) {
        const plan = insertIntoArray(inventoryPlan, spill, this.ops);
        if (plan.remaining !== undefined) {
          return fail("背包已满，无法取回全部模板物品，合成器保持锁定");
        }
      }

      const nextState: PersistedState = {
        v: 1,
        locked: false,
        disabled: disabledNext,
        powered: loaded.state.powered,
      };
      const tx = new Transaction(this);
      tx.useInventory(inventory);
      const outcome = tx.run((t) => {
        for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
          if (!stacksEqual(nextGrid[i], grid[i], this.ops)) t.writeContainer(i, nextGrid[i]);
          if (templates[i] !== undefined) t.writeContainer(CRAFTER_PRODUCTION_SLOTS + i, undefined);
        }
        for (let i = 0; i < CRAFTER_INVENTORY_SLOTS; i += 1) {
          if (!stacksEqual(inventoryPlan[i], inventoryBefore[i], this.ops)) {
            t.writeInventory(i, inventoryPlan[i]);
          }
        }
        t.writeMeta(serializeState(nextState));
      });
      return this.txFailure(outcome);
    });
  }

  private toggle(slot: number): CoreActionResult {
    return this.runAction(() => {
      if (!isSlotInRange(slot, CRAFTER_PRODUCTION_SLOTS)) return fail("无效的合成器槽位");
      const loaded = this.loadNormalized();
      if (loaded.state.locked) return fail("合成器已锁定，无法更改槽位开关");
      const current = this.container.read(slot);
      if (current !== undefined) return fail("该槽位有物品，无法禁用");
      const disabledNext = loaded.state.disabled.slice();
      disabledNext[slot] = disabledNext[slot] !== true;
      const nextState: PersistedState = {
        v: 1,
        locked: false,
        disabled: disabledNext,
        powered: loaded.state.powered,
      };
      const tx = new Transaction(this);
      const outcome = tx.run((t) => {
        t.writeMeta(serializeState(nextState));
      });
      return this.txFailure(outcome);
    });
  }

  private put(slot: number, source: number, all: boolean, inventory: CrafterContainer<S>): CoreActionResult {
    return this.runAction(() => {
      if (
        !isSlotInRange(slot, CRAFTER_PRODUCTION_SLOTS) ||
        !isSlotInRange(source, CRAFTER_INVENTORY_SLOTS) ||
        typeof all !== "boolean"
      ) {
        return fail("无效的操作参数");
      }
      this.requireInventory(inventory);
      const loaded = this.loadNormalized();
      if (loaded.state.locked) return fail("合成器已锁定，无法手动放入物品");
      if (loaded.state.disabled[slot] === true) return fail("该槽位已禁用，请先启用该槽位");
      const target = this.container.read(slot);
      const sourceStack = inventory.read(source);
      if (sourceStack === undefined) return fail("背包槽位中没有物品");
      if (!Number.isInteger(sourceStack.amount) || sourceStack.amount < 1) return fail("背包物品数量无效");

      let capacity: number;
      if (target !== undefined) {
        if (!this.ops.sameItem(target, sourceStack)) return fail("只能放入相同物品");
        if (!this.ops.canStack(target, sourceStack)) return fail("该槽位无法叠加物品");
        const max = this.ops.maxAmount(target);
        if (!Number.isSafeInteger(max) || max <= 1) return fail("该槽位无法叠加物品");
        capacity = max - target.amount;
        if (capacity <= 0) return fail("该槽位已满");
      } else {
        const max = this.ops.maxAmount(sourceStack);
        if (!Number.isSafeInteger(max) || max < 1) return fail("该物品无法放入合成格");
        capacity = max;
      }
      const move = all ? Math.min(capacity, sourceStack.amount) : 1;
      if (move <= 0) return fail("该槽位已满");
      const nextSource =
        sourceStack.amount > move
          ? this.ops.setAmount(this.ops.clone(sourceStack), sourceStack.amount - move)
          : undefined;
      const nextTarget =
        target === undefined
          ? this.ops.setAmount(this.ops.clone(sourceStack), move)
          : this.ops.setAmount(this.ops.clone(target), target.amount + move);
      const tx = new Transaction(this);
      tx.useInventory(inventory);
      const outcome = tx.run((t) => {
        t.writeInventory(source, nextSource);
        t.writeContainer(slot, nextTarget);
      });
      return this.txFailure(outcome);
    });
  }

  private take(slot: number, inventory: CrafterContainer<S>): CoreActionResult {
    return this.runAction(() => {
      if (!isSlotInRange(slot, CRAFTER_PRODUCTION_SLOTS)) return fail("无效的合成器槽位");
      this.requireInventory(inventory);
      const loaded = this.loadNormalized();
      if (loaded.state.locked) return fail("合成器已锁定，请先解锁再取出物品");
      const stack = this.container.read(slot);
      if (stack === undefined) return fail("该槽位没有物品");
      const before = this.readRange(inventory, 0, CRAFTER_INVENTORY_SLOTS).map((item) =>
        cloneOptional(item, this.ops),
      );
      const plan = before.map((item) => cloneOptional(item, this.ops));
      const insert = insertIntoArray(plan, stack, this.ops);
      if (insert.remaining !== undefined) return fail("背包已满，无法取出整格物品");
      const tx = new Transaction(this);
      tx.useInventory(inventory);
      const outcome = tx.run((t) => {
        t.writeContainer(slot, undefined);
        for (let i = 0; i < CRAFTER_INVENTORY_SLOTS; i += 1) {
          if (!stacksEqual(plan[i], before[i], this.ops)) t.writeInventory(i, plan[i]);
        }
      });
      return this.txFailure(outcome);
    });
  }

  /**
   * Observe the real redstone state. Only an actual stored low->high transition
   * schedules a craft. A falling edge is remembered for edge detection but
   * never cancels an already pending short pulse; triggered stays set until the
   * pending craft actually runs.
   */
  observePower(powered: boolean, tick: number): PowerUpdate {
    if (this._busy) return { kind: "none" };
    const loaded = this.loadNormalized();
    const actual = powered === true;
    if (loaded.state.powered === actual) return { kind: "none" };
    const nextState: PersistedState = {
      v: 1,
      locked: loaded.state.locked,
      disabled: loaded.state.disabled.slice(),
      powered: actual,
    };
    const tx = new Transaction(this);
    const outcome = tx.run((t) => {
      t.writeMeta(serializeState(nextState));
    });
    if (!outcome.ok) {
      if (outcome.rollbackFailures.length > 0) {
        throw new Error(`${FATAL_ERROR}: ${outcome.rollbackFailures.join("; ")}`);
      }
      throw new Error(`无法保存供电状态: ${messageOf(outcome.cause)}`);
    }
    if (actual) {
      if (this.pending !== undefined) {
        // A falling edge followed by another rising edge before the scheduled
        // tick must not replace the already pending token.
        this._triggered = true;
        return { kind: "none" };
      }
      const token = this.nextToken;
      this.nextToken += 1;
      this.pending = { token, dueTick: tick + this.powerDelayTicks };
      this._triggered = true;
      this._crafting = false;
      return { kind: "rise", token, dueTick: tick + this.powerDelayTicks };
    }
    return { kind: "fall" };
  }

  /**
   * Execute the delayed craft for a previously issued token. A stale token or
   * an early call never consumes materials. All container and entity changes
   * commit or roll back together.
   */
  craftAt(token: number, tick: number, delivery?: CrafterDelivery<S>): CraftResult {
    if (this._busy) return { status: "busy", crafted: false };
    const pending = this.pending;
    if (pending === undefined || pending.token !== token) return { status: "stale", crafted: false };
    if (tick < pending.dueTick) return { status: "early", crafted: false, dueTick: pending.dueTick };

    this._busy = true;
    this.pending = undefined;
    this._triggered = false;
    try {
      const loaded = this.loadNormalized();
      let recipeGrid: (string | undefined)[];
      let grid: (S | undefined)[] | undefined;
      const templates = loaded.templates;
      if (loaded.state.locked) {
        recipeGrid = templates.map((stack) => stack?.typeId);
      } else {
        grid = this.readRange(this.container, 0, CRAFTER_PRODUCTION_SLOTS);
        recipeGrid = grid.map((stack, index) =>
          stack !== undefined && loaded.state.disabled[index] !== true ? stack.typeId : undefined,
        );
      }
      const match = this.safeMatch(recipeGrid);
      if (!match) {
        this._crafting = false;
        return { status: "failed", crafted: false, sound: "crafter.fail" };
      }
      const remainders = this.validateMatchRemainders(match, recipeGrid);
      if (!remainders) {
        this._crafting = false;
        return { status: "failed", crafted: false, sound: "crafter.fail" };
      }

      const consumedSlots: number[] = [];
      const nextProduction = new Map<number, S | undefined>();
      const productionStacks = loaded.state.locked
        ? this.readRange(this.container, 0, CRAFTER_PRODUCTION_SLOTS)
        : (grid ?? []);

      for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
        const template = templates[i];
        const active = recipeGrid[i] !== undefined;
        if (!active) continue;
        if (template !== undefined) {
          if (loaded.state.locked === false) {
            // A template implies locked, so this branch is defensive only.
            this._crafting = false;
            return { status: "failed", crafted: false, sound: "crafter.fail" };
          }
        }
        const stack = productionStacks[i];
        if (stack === undefined || !Number.isInteger(stack.amount) || stack.amount < 1) {
          this._crafting = false;
          return { status: "failed", crafted: false, sound: "crafter.fail" };
        }
        if (loaded.state.locked) {
          // Production stock has its own slot; consuming one item only needs
          // the same item variant as the template, not a second stackable slot.
          if (!this.ops.sameItem(stack, template as S)) {
            this._crafting = false;
            return { status: "failed", crafted: false, sound: "crafter.fail" };
          }
        }
        consumedSlots.push(i);
        nextProduction.set(
          i,
          stack.amount > 1 ? this.ops.setAmount(this.ops.clone(stack), stack.amount - 1) : undefined,
        );
      }
      if (consumedSlots.length === 0) {
        this._crafting = false;
        return { status: "failed", crafted: false, sound: "crafter.fail" };
      }

      let product: S;
      const remainderStacks: S[] = [];
      try {
        product = this.createExactStack(match.id, match.count);
        for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
          const id = remainders[i];
          if (id !== undefined) remainderStacks.push(this.createExactStack(id, 1));
        }
      } catch (cause) {
        this._crafting = false;
        return { status: "error", crafted: false, error: "合成产物或剩余物创建失败，未消耗材料", cause };
      }
      if (!delivery) {
        this._crafting = false;
        return { status: "error", crafted: false, error: "缺少输出环境，未消耗材料" };
      }

      let target: CrafterContainer<S> | undefined;
      let destBefore: (S | undefined)[] = [];
      let destPlan: (S | undefined)[] = [];
      try {
        target = delivery.getOutputTarget();
        if (target !== undefined) {
          const size = target.getSize();
          if (!Number.isSafeInteger(size) || size < 0) throw new Error("输出容器容量无效");
          destBefore = this.readRange(target, 0, size).map((stack) => cloneOptional(stack, this.ops));
          destPlan = destBefore.map((stack) => cloneOptional(stack, this.ops));
        }
      } catch (cause) {
        this._crafting = false;
        return { status: "error", crafted: false, error: "无法读取前方输出容器，未消耗材料", cause };
      }

      const drops: S[] = [];
      const deliverStack = (incoming: S): void => {
        const copy = this.ops.clone(incoming);
        if (target !== undefined) {
          const plan = insertIntoArray(destPlan, copy, this.ops);
          if (plan.remaining !== undefined) drops.push(plan.remaining);
        } else {
          drops.push(copy);
        }
      };
      deliverStack(product);
      for (const remainder of remainderStacks) deliverStack(remainder);

      const handles: CrafterDropHandle[] = [];
      const tx = new Transaction(this);
      if (target !== undefined) tx.useOutput(target);
      const outcome = tx.run(
        (t) => {
          for (const slot of consumedSlots) t.writeContainer(slot, nextProduction.get(slot));
          if (target !== undefined) {
            for (let i = 0; i < destPlan.length; i += 1) {
              if (!stacksEqual(destPlan[i], destBefore[i], this.ops)) t.writeOutput(i, destPlan[i]);
            }
          }
          for (const dropStack of drops) {
            const handle = delivery.drop(this.ops.clone(dropStack));
            if (!handle) throw new Error("输出物品抛出失败");
            handles.push(handle);
          }
        },
        () => {
          const failures: string[] = [];
          for (const handle of handles) {
            try {
              handle.remove();
            } catch (error) {
              failures.push(`remove dropped output: ${messageOf(error)}`);
            }
          }
          return failures;
        },
      );
      if (!outcome.ok) {
        this._crafting = false;
        if (outcome.rollbackFailures.length > 0) {
          return {
            status: "error",
            crafted: false,
            error: FATAL_ERROR,
            cause: outcome.cause,
            rollbackFailures: outcome.rollbackFailures.slice(),
          };
        }
        return { status: "error", crafted: false, error: "合成执行失败，材料与输出已回滚", cause: outcome.cause };
      }
      this._revision += 1;
      this._crafting = true;
      return { status: "crafted", crafted: true, sound: "crafter.craft" };
    } catch (cause) {
      this._crafting = false;
      return { status: "error", crafted: false, error: "合成执行异常，未提交状态", cause };
    } finally {
      this._busy = false;
    }
  }

  /**
   * Move at most one item from an incoming hopper into production stock.
   * Incoming slots are scanned in order until a stack has a legal target, so
   * one unusable item never blocks a later valid ingredient. Empty slots come
   * first; otherwise the least-populated compatible stock stack wins (ties by
   * slot index). A locked crafter only accepts an item that exactly matches
   * the protected template at the corresponding production slot. Template
   * slots and disabled slots are never written here.
   */
  hopperInsertFrom(source: CrafterContainer<S>): HopperTransferResult {
    if (this._busy) return { ok: false, moved: false, error: BUSY_MESSAGE };
    this._busy = true;
    try {
      const sourceSize = this.validContainerSize(source);
      if (sourceSize === undefined) {
        return { ok: false, moved: false, error: "漏斗源容器容量无效" };
      }
      const loaded = this.loadNormalized();
      let chosenSourceSlot = -1;
      let chosenSourceStack: S | undefined;
      let targetSlot = -1;
      let targetStack: S | undefined;
      for (let sourceSlot = 0; sourceSlot < sourceSize; sourceSlot += 1) {
        const sourceStack = source.read(sourceSlot);
        if (sourceStack === undefined) continue;
        if (!Number.isInteger(sourceStack.amount) || sourceStack.amount < 1) {
          return { ok: false, moved: false, error: "漏斗源物品数量无效" };
        }
        const sourceLimit = this.transferStackLimit(sourceStack);
        if (sourceLimit === undefined) continue;

        let firstEmptySlot = -1;
        let mergeSlot = -1;
        let mergeStack: S | undefined;
        let mergeAmount = Number.POSITIVE_INFINITY;
        for (let slot = 0; slot < CRAFTER_PRODUCTION_SLOTS; slot += 1) {
          if (loaded.state.disabled[slot] === true) continue;
          if (loaded.state.locked) {
            const template = loaded.templates[slot];
            if (
              template === undefined ||
              !Number.isInteger(template.amount) ||
              template.amount < 1 ||
              !this.ops.sameItem(template, sourceStack)
            ) {
              continue;
            }
          }
          const current = this.container.read(slot);
          if (current === undefined) {
            if (firstEmptySlot < 0) firstEmptySlot = slot;
            continue;
          }
          if (!Number.isInteger(current.amount) || current.amount < 1) continue;
          if (!this.ops.sameItem(current, sourceStack) || !this.ops.canStack(current, sourceStack)) {
            continue;
          }
          const currentLimit = this.transferStackLimit(current);
          if (currentLimit === undefined) continue;
          const limit = Math.min(sourceLimit, currentLimit);
          if (current.amount >= limit) continue;
          if (current.amount < mergeAmount) {
            mergeSlot = slot;
            mergeStack = current;
            mergeAmount = current.amount;
          }
        }
        if (firstEmptySlot >= 0) {
          chosenSourceSlot = sourceSlot;
          chosenSourceStack = sourceStack;
          targetSlot = firstEmptySlot;
          targetStack = undefined;
          break;
        }
        if (mergeSlot >= 0) {
          chosenSourceSlot = sourceSlot;
          chosenSourceStack = sourceStack;
          targetSlot = mergeSlot;
          targetStack = mergeStack;
          break;
        }
      }
      if (chosenSourceStack === undefined || chosenSourceSlot < 0 || targetSlot < 0) {
        return { ok: true, moved: false };
      }

      const nextSource =
        chosenSourceStack.amount > 1
          ? this.ops.setAmount(this.ops.clone(chosenSourceStack), chosenSourceStack.amount - 1)
          : undefined;
      const nextTarget =
        targetStack === undefined
          ? this.ops.setAmount(this.ops.clone(chosenSourceStack), 1)
          : this.ops.setAmount(this.ops.clone(targetStack), targetStack.amount + 1);
      const tx = new Transaction(this);
      tx.useInventory(source);
      const outcome = tx.run((t) => {
        t.writeInventory(chosenSourceSlot, nextSource);
        t.writeContainer(targetSlot, nextTarget);
      });
      if (!outcome.ok) return hopperFailure(outcome);
      this._revision += 1;
      return { ok: true, moved: true };
    } catch (cause) {
      return { ok: false, moved: false, error: "漏斗输入异常，未提交更改", cause };
    } finally {
      this._busy = false;
    }
  }

  /**
   * Move at most one item from any real production stock slot (0..8) into a
   * hopper below. Locking does not pause extraction, and template slots
   * (9..17) are never read. The destination prefers a compatible existing
   * stack over an empty slot, using the same per-stack limit of 64.
   */
  hopperExtractTo(destination: CrafterContainer<S>): HopperTransferResult {
    if (this._busy) return { ok: false, moved: false, error: BUSY_MESSAGE };
    this._busy = true;
    try {
      const destSize = this.validContainerSize(destination);
      if (destSize === undefined) {
        return { ok: false, moved: false, error: "漏斗目标容器容量无效" };
      }
      this.loadNormalized();

      let chosenSourceSlot = -1;
      let sourceStack: S | undefined;
      let destSlot = -1;
      let destStack: S | undefined;
      for (let sourceSlot = 0; sourceSlot < CRAFTER_PRODUCTION_SLOTS; sourceSlot += 1) {
        const candidate = this.container.read(sourceSlot);
        if (candidate === undefined) continue;
        if (!Number.isInteger(candidate.amount) || candidate.amount < 1) {
          return { ok: false, moved: false, error: "合成槽物品数量无效" };
        }
        const sourceLimit = this.transferStackLimit(candidate);
        if (sourceLimit === undefined) continue;

        let firstEmptySlot = -1;
        let mergeSlot = -1;
        let mergeStack: S | undefined;
        for (let destIndex = 0; destIndex < destSize; destIndex += 1) {
          const current = destination.read(destIndex);
          if (current === undefined) {
            if (firstEmptySlot < 0) firstEmptySlot = destIndex;
            continue;
          }
          if (!Number.isInteger(current.amount) || current.amount < 1) continue;
          if (!this.ops.sameItem(current, candidate) || !this.ops.canStack(current, candidate)) {
            continue;
          }
          const destLimit = this.transferStackLimit(current);
          if (destLimit === undefined) continue;
          const limit = Math.min(sourceLimit, destLimit);
          if (current.amount >= limit) continue;
          mergeSlot = destIndex;
          mergeStack = current;
          break;
        }
        if (mergeSlot >= 0) {
          chosenSourceSlot = sourceSlot;
          sourceStack = candidate;
          destSlot = mergeSlot;
          destStack = mergeStack;
          break;
        }
        if (firstEmptySlot >= 0) {
          chosenSourceSlot = sourceSlot;
          sourceStack = candidate;
          destSlot = firstEmptySlot;
          destStack = undefined;
          break;
        }
      }
      if (sourceStack === undefined || chosenSourceSlot < 0 || destSlot < 0) {
        return { ok: true, moved: false };
      }

      const nextSource =
        sourceStack.amount > 1
          ? this.ops.setAmount(this.ops.clone(sourceStack), sourceStack.amount - 1)
          : undefined;
      const nextDest =
        destStack === undefined
          ? this.ops.setAmount(this.ops.clone(sourceStack), 1)
          : this.ops.setAmount(this.ops.clone(destStack), destStack.amount + 1);
      const tx = new Transaction(this);
      tx.useOutput(destination);
      const outcome = tx.run((t) => {
        t.writeContainer(chosenSourceSlot, nextSource);
        t.writeOutput(destSlot, nextDest);
      });
      if (!outcome.ok) return hopperFailure(outcome);
      this._revision += 1;
      return { ok: true, moved: true };
    } catch (cause) {
      return { ok: false, moved: false, error: "漏斗输出异常，未提交更改", cause };
    } finally {
      this._busy = false;
    }
  }

  /** End the one-tick crafting animation state. */
  finishCraftingPulse(): boolean {
    if (!this._crafting) return false;
    this._crafting = false;
    return true;
  }

  /** Cancel runtime-only triggers when a block is broken or replaced. */
  invalidate(): void {
    this.pending = undefined;
    this._triggered = false;
    this._crafting = false;
  }

  /** Clear runtime-only trigger fields for a freshly placed block. */
  resetOnPlace(): void {
    this.invalidate();
  }

  private requireInventory(inventory: CrafterContainer<S>): void {
    if (inventory.getSize() < CRAFTER_INVENTORY_SLOTS) throw new Error("玩家背包不可用");
  }

  private validContainerSize(adapter: CrafterContainer<S>): number | undefined {
    try {
      const size = adapter.getSize();
      return Number.isSafeInteger(size) && size >= 1 && size <= 256 ? size : undefined;
    } catch {
      return undefined;
    }
  }

  /** A single transfer may never exceed 64, even if an item reports more. */
  private transferStackLimit(stack: S): number | undefined {
    const max = this.ops.maxAmount(stack);
    if (!Number.isSafeInteger(max) || max < 1) return undefined;
    return Math.min(max, 64);
  }

  private readRange(adapter: CrafterContainer<S>, start: number, count: number): (S | undefined)[] {
    const result: (S | undefined)[] = [];
    for (let i = 0; i < count; i += 1) {
      const stack = adapter.read(start + i);
      result.push(stack === undefined ? undefined : this.ops.clone(stack));
    }
    return result;
  }

  private loadNormalized(): LoadedState<S> {
    const raw = this.metadata.read();
    const parsed = parsePersisted(raw);
    const size = this.container.getSize();
    if (size !== CRAFTER_TOTAL_SLOTS) throw new Error("增强型合成器容器必须恰好有 18 个槽位");
    const templates = this.readRange(this.container, CRAFTER_PRODUCTION_SLOTS, CRAFTER_TEMPLATE_SLOTS);
    const anyTemplate = templates.some((stack) => stack !== undefined);
    const state: PersistedState = {
      v: 1,
      locked: parsed.state.locked,
      disabled: parsed.state.disabled.slice(),
      powered: parsed.state.powered,
    };
    if (anyTemplate) {
      // Templates are authoritative. Even if metadata was lost or says
      // unlocked, template presence must never expose them as normal items.
      state.locked = true;
      for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
        state.disabled[i] = templates[i] === undefined;
      }
    }
    return { raw, corrupt: parsed.corrupt, state, templates };
  }

  private safeMatch(grid: readonly (string | undefined)[]): RecipeMatch | undefined {
    if (!grid.some((id) => id !== undefined)) return undefined;
    try {
      const match = this.matcher(grid.slice()) as RecipeMatch | undefined;
      if (typeof match !== "object" || match === null) return undefined;
      if (typeof match.id !== "string" || match.id.length === 0) return undefined;
      if (!Number.isInteger(match.count) || match.count < 1) return undefined;
      if (!Array.isArray(match.remainders) || match.remainders.length !== CRAFTER_PRODUCTION_SLOTS) {
        return undefined;
      }
      const remainders: (string | undefined)[] = [];
      for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
        const value = match.remainders[i];
        if (value !== undefined && (typeof value !== "string" || value.length === 0)) return undefined;
        remainders.push(value);
      }
      return { id: match.id, count: match.count, remainders };
    } catch {
      return undefined;
    }
  }

  private validateMatchRemainders(
    match: RecipeMatch,
    activeGrid: readonly (string | undefined)[],
  ): string[] | undefined {
    const remainders: string[] = [];
    for (let i = 0; i < CRAFTER_PRODUCTION_SLOTS; i += 1) {
      const value = match.remainders[i];
      if (value === undefined) continue;
      // A remainder may only appear where a recipe ingredient existed. This
      // prevents a faulty recipe result from conjuring items in empty cells.
      if (activeGrid[i] === undefined) return undefined;
      remainders.push(value);
    }
    return remainders;
  }

  private createExactStack(typeId: string, amount: number): S {
    if (typeof typeId !== "string" || typeId.length === 0) throw new Error("物品 id 无效");
    if (!Number.isSafeInteger(amount) || amount < 1) throw new Error("物品数量无效");
    const created = this.ops.create(typeId, amount);
    if (created.typeId !== typeId) throw new Error("创建的物品类型不一致");
    if (!Number.isInteger(created.amount) || created.amount !== amount) {
      throw new Error("创建的物品数量不一致");
    }
    const max = this.ops.maxAmount(created);
    if (!Number.isSafeInteger(max) || max < amount) throw new Error("创建的物品超过堆叠上限");
    return created;
  }
}
