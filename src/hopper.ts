import type { Vec3 } from "./directions.js";

/**
 * The placer is a plain vanilla block entity as far as hoppers are concerned.
 * Because it has no vanilla hopper capability of its own, this module moves at
 * most one real ItemStack per neighbouring hopper on every eight-tick onTick.
 */
export const HOPPER_BLOCK_ID = "minecraft:hopper";
export const HOPPER_TICK_INTERVAL_TICKS = 8;
export const HOPPER_MAX_TRANSFERS_PER_NEIGHBOUR = 1;

/**
 * Bedrock's generated block states use these bare names. The namespaced
 * spelling is tried first as a compatibility fallback on script permutations.
 */
export const HOPPER_FACING_STATE_IDS = [
  "minecraft:facing_direction",
  "facing_direction",
] as const;
export const HOPPER_TOGGLE_STATE_IDS = [
  "minecraft:toggle_bit",
  "toggle_bit",
] as const;

/** Vanilla hopper facing_direction values. */
export type HopperFacingDirection = 0 | 1 | 2 | 3 | 4 | 5;

export const HOPPER_FACING_DOWN: HopperFacingDirection = 0;
export const HOPPER_FACING_UP: HopperFacingDirection = 1;
export const HOPPER_FACING_NORTH: HopperFacingDirection = 2;
export const HOPPER_FACING_SOUTH: HopperFacingDirection = 3;
export const HOPPER_FACING_WEST: HopperFacingDirection = 4;
export const HOPPER_FACING_EAST: HopperFacingDirection = 5;

export interface HopperNeighbourSpec {
  readonly kind: "incoming" | "outgoing";
  readonly label: string;
  readonly offset: Readonly<Vec3>;
  /** Required only for an incoming hopper; undefined accepts any valid facing. */
  readonly requiredFacing?: HopperFacingDirection;
}

/**
 * Four horizontal sides feed the placer only when the hopper's outlet points
 * at the placer. The hopper below pulls from the placer like it would from a
 * chest: its own facing affects where items go afterwards, not that pull.
 */
export const HOPPER_OUTGOING_SPEC: HopperNeighbourSpec = Object.freeze({
  kind: "outgoing",
  label: "below",
  offset: Object.freeze({ x: 0, y: -1, z: 0 }),
});

export const HOPPER_INCOMING_SPECS: readonly HopperNeighbourSpec[] =
  Object.freeze([
    Object.freeze({
      kind: "incoming",
      label: "above",
      offset: Object.freeze({ x: 0, y: 1, z: 0 }),
      requiredFacing: HOPPER_FACING_DOWN,
    }),
    Object.freeze({
      kind: "incoming",
      label: "north",
      offset: Object.freeze({ x: 0, y: 0, z: -1 }),
      requiredFacing: HOPPER_FACING_SOUTH,
    }),
    Object.freeze({
      kind: "incoming",
      label: "east",
      offset: Object.freeze({ x: 1, y: 0, z: 0 }),
      requiredFacing: HOPPER_FACING_WEST,
    }),
    Object.freeze({
      kind: "incoming",
      label: "south",
      offset: Object.freeze({ x: 0, y: 0, z: 1 }),
      requiredFacing: HOPPER_FACING_NORTH,
    }),
    Object.freeze({
      kind: "incoming",
      label: "west",
      offset: Object.freeze({ x: -1, y: 0, z: 0 }),
      requiredFacing: HOPPER_FACING_EAST,
    }),
  ]);

/** Convert the runtime state value into a known outlet direction. */
export function parseHopperFacingDirection(
  value: unknown,
): HopperFacingDirection | undefined {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 0 && value <= 5
      ? (value as HopperFacingDirection)
      : undefined;
  }
  if (typeof value !== "string") return undefined;
  switch (value.trim().toLowerCase()) {
    case "0":
    case "down":
      return HOPPER_FACING_DOWN;
    case "1":
    case "up":
      return HOPPER_FACING_UP;
    case "2":
    case "north":
      return HOPPER_FACING_NORTH;
    case "3":
    case "south":
      return HOPPER_FACING_SOUTH;
    case "4":
    case "west":
      return HOPPER_FACING_WEST;
    case "5":
    case "east":
      return HOPPER_FACING_EAST;
    default:
      return undefined;
  }
}

/**
 * toggle_bit true means powered/locked. undefined means the state could not be
 * read, which is also treated as locked (fail closed).
 */
export function parseHopperToggleBit(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return undefined;
}

export function isHopperLockedByRedstone(toggleBit: unknown): boolean {
  return parseHopperToggleBit(toggleBit) !== false;
}

export function hopperAcceptsIncoming(
  facingDirection: unknown,
  toggleBit: unknown,
  requiredFacing: HopperFacingDirection,
): boolean {
  return (
    !isHopperLockedByRedstone(toggleBit) &&
    parseHopperFacingDirection(facingDirection) === requiredFacing
  );
}

export function hopperCanPullFromPlacer(
  facingDirection: unknown,
  toggleBit: unknown,
): boolean {
  return (
    !isHopperLockedByRedstone(toggleBit) &&
    parseHopperFacingDirection(facingDirection) !== undefined
  );
}

export function hopperNeighbourLocation(
  placerLocation: Vec3,
  spec: HopperNeighbourSpec,
): Vec3 {
  return {
    x: placerLocation.x + spec.offset.x,
    y: placerLocation.y + spec.offset.y,
    z: placerLocation.z + spec.offset.z,
  };
}

/** Minimal read-only shape shared by real ItemStack and test stacks. */
export interface HopperStackView {
  readonly typeId: string;
  readonly amount: number;
}

/**
 * Adapter around one real container. Implementations may throw from any call;
 * the transfer transaction catches those failures and restores both slots.
 */
export interface TransferEndpoint<S extends HopperStackView> {
  readonly identity: object;
  isValid(): boolean;
  getSize(): number;
  /** Return a detached snapshot (clone) of the slot, or undefined when empty. */
  read(slot: number): S | undefined;
  /** Replace a live slot; undefined clears it. */
  write(slot: number, stack: S | undefined): void;
}

/** Runtime-specific cloning and stacking operations on ItemStack. */
export interface TransferAdapter<S extends HopperStackView> {
  cloneStack(stack: S): S;
  setAmount(stack: S, amount: number): void;
  maxAmount(stack: S): number;
  canStack(first: S, second: S): boolean;
}

export type TransferStatus =
  | "moved"
  | "source-empty"
  | "destination-full"
  | "unavailable"
  | "failed";

export interface TransferOutcome {
  readonly status: TransferStatus;
  readonly sourceSlot?: number;
  readonly destinationSlot?: number;
  readonly message?: string;
  /**
   * Non-empty means a failed write could not be fully restored. The caller
   * must surface this loudly: vanilla's inventory remains the source of truth.
   */
  readonly rollbackFailures: readonly string[];
}

const MAX_REASONABLE_CONTAINER_SIZE = 54 * 2;

function isUsableSlotCount(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_REASONABLE_CONTAINER_SIZE
  );
}

function isUsableStack(stack: HopperStackView): boolean {
  return (
    typeof stack.typeId === "string" &&
    stack.typeId.length > 0 &&
    Number.isInteger(stack.amount) &&
    stack.amount >= 1 &&
    stack.amount <= 255
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface ReadResult<S> {
  readonly ok: boolean;
  readonly value?: S;
  readonly message?: string;
}

function safeRead<S extends HopperStackView>(
  endpoint: TransferEndpoint<S>,
  slot: number,
): ReadResult<S> {
  try {
    return { ok: true, value: endpoint.read(slot) };
  } catch (error) {
    return { ok: false, message: errorText(error) };
  }
}

function safeIsValid<S extends HopperStackView>(
  endpoint: TransferEndpoint<S>,
): boolean {
  try {
    return endpoint.isValid() === true;
  } catch {
    return false;
  }
}

function sameStack<S extends HopperStackView>(
  actual: S | undefined,
  expected: S | undefined,
): boolean {
  if (expected === undefined) return actual === undefined;
  if (actual === undefined) return false;
  return actual.typeId === expected.typeId && actual.amount === expected.amount;
}

function maxAmountOrUndefined<S extends HopperStackView>(
  stack: S,
  adapter: TransferAdapter<S>,
): number | undefined {
  try {
    const maximum = adapter.maxAmount(stack);
    return Number.isInteger(maximum) && maximum >= 1 && maximum <= 255
      ? maximum
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Move exactly one item from `source` to `destination`, or leave both untouched.
 *
 * Preflight chooses a real source stack and a real destination slot with
 * capacity. Both slots are then replaced with complete cloned stacks, so item
 * type, amount and custom data are preserved. Any thrown call or readback
 * mismatch triggers best-effort restoration of the original snapshots.
 */
export function tryTransferOne<S extends HopperStackView>(
  source: TransferEndpoint<S>,
  destination: TransferEndpoint<S>,
  adapter: TransferAdapter<S>,
): TransferOutcome {
  let sourceSlot = -1;
  let destinationSlot = -1;
  let destinationTouched = false;
  let sourceTouched = false;
  let originalSource: S | undefined;
  let originalDestination: S | undefined;
  const rollbackFailures: string[] = [];

  const restore = (
    label: "source" | "destination",
    endpoint: TransferEndpoint<S>,
    slot: number,
    original: S | undefined,
  ): void => {
    try {
      endpoint.write(slot, original);
    } catch (error) {
      rollbackFailures.push(
        `${label}[${slot}] restore write failed: ${errorText(error)}`,
      );
      return;
    }
    const check = safeRead(endpoint, slot);
    if (!check.ok || !sameStack(check.value, original)) {
      rollbackFailures.push(
        `${label}[${slot}] restore readback mismatch${check.ok ? "" : `: ${check.message ?? "read failed"}`}`,
      );
    }
  };

  try {
    if (
      source.identity === destination.identity ||
      !safeIsValid(source) ||
      !safeIsValid(destination)
    ) {
      return {
        status: "unavailable",
        message: "source or destination container is unavailable",
        rollbackFailures,
      };
    }

    let sourceSize: number;
    let destinationSize: number;
    try {
      sourceSize = source.getSize();
      destinationSize = destination.getSize();
    } catch (error) {
      return {
        status: "unavailable",
        message: `container size unavailable: ${errorText(error)}`,
        rollbackFailures,
      };
    }
    if (!isUsableSlotCount(sourceSize) || !isUsableSlotCount(destinationSize)) {
      return {
        status: "unavailable",
        message: "container reported an invalid size",
        rollbackFailures,
      };
    }

    let sourceFound = false;
    let destinationHasCapacity = false;
    let originalForSource: S | undefined;
    let originalForDestination: S | undefined;

    for (let candidateSource = 0; candidateSource < sourceSize; candidateSource++) {
      const sourceRead = safeRead(source, candidateSource);
      if (!sourceRead.ok) {
        return {
          status: "failed",
          message: `source[${candidateSource}] read failed: ${sourceRead.message ?? "unknown"}`,
          rollbackFailures,
        };
      }
      const stack = sourceRead.value;
      if (stack === undefined) continue;
      if (!isUsableStack(stack)) {
        return {
          status: "failed",
          message: `source[${candidateSource}] contained an invalid stack`,
          rollbackFailures,
        };
      }
      sourceFound = true;

      const maximum = maxAmountOrUndefined(stack, adapter);
      if (maximum === undefined || stack.amount > maximum) {
        return {
          status: "failed",
          message: `source[${candidateSource}] has invalid max stack size`,
          rollbackFailures,
        };
      }

      let compatiblePartial = -1;
      let firstEmpty = -1;
      let destinationReadFailed: string | undefined;
      let badDestinationStack = false;
      for (
        let candidateDestination = 0;
        candidateDestination < destinationSize;
        candidateDestination++
      ) {
        const destinationRead = safeRead(destination, candidateDestination);
        if (!destinationRead.ok) {
          destinationReadFailed = destinationRead.message;
          break;
        }
        const existing = destinationRead.value;
        if (existing === undefined) {
          if (firstEmpty < 0) firstEmpty = candidateDestination;
          continue;
        }
        if (!isUsableStack(existing)) {
          badDestinationStack = true;
          break;
        }
        if (compatiblePartial >= 0) continue;
        let canStack = false;
        try {
          canStack = adapter.canStack(existing, stack) === true;
        } catch {
          canStack = false;
        }
        if (!canStack) continue;
        const existingMaximum = maxAmountOrUndefined(existing, adapter);
        if (existingMaximum === undefined) {
          badDestinationStack = true;
          break;
        }
        if (existing.amount < existingMaximum) compatiblePartial = candidateDestination;
      }

      if (badDestinationStack) {
        return {
          status: "failed",
          message: "destination contained an invalid stack",
          rollbackFailures,
        };
      }
      if (destinationReadFailed !== undefined) {
        return {
          status: "failed",
          message: `destination read failed: ${destinationReadFailed}`,
          rollbackFailures,
        };
      }

      const chosenDestination =
        compatiblePartial >= 0 ? compatiblePartial : firstEmpty;
      if (chosenDestination >= 0) {
        sourceSlot = candidateSource;
        destinationSlot = chosenDestination;
        originalForSource = adapter.cloneStack(stack);
        if (compatiblePartial < 0) {
          originalForDestination = undefined;
        } else {
          const readBack = safeRead(destination, compatiblePartial);
          if (
            !readBack.ok ||
            readBack.value === undefined ||
            !isUsableStack(readBack.value)
          ) {
            return {
              status: "failed",
              message: "destination changed during preflight",
              rollbackFailures,
            };
          }
          originalForDestination = adapter.cloneStack(readBack.value);
        }
        destinationHasCapacity = true;
        break;
      }
    }

    if (!sourceFound) {
      return { status: "source-empty", rollbackFailures };
    }
    if (!destinationHasCapacity || sourceSlot < 0 || destinationSlot < 0) {
      return { status: "destination-full", rollbackFailures };
    }

    originalSource = originalForSource;
    originalDestination = originalForDestination;
    if (originalSource === undefined) {
      return {
        status: "failed",
        message: "source snapshot unavailable",
        rollbackFailures,
      };
    }

    const one = adapter.cloneStack(originalSource);
    adapter.setAmount(one, 1);
    let remaining: S | undefined;
    if (originalSource.amount > 1) {
      remaining = adapter.cloneStack(originalSource);
      adapter.setAmount(remaining, originalSource.amount - 1);
    }
    let destinationNext: S;
    if (originalDestination === undefined) {
      destinationNext = one;
    } else {
      destinationNext = adapter.cloneStack(originalDestination);
      adapter.setAmount(destinationNext, originalDestination.amount + 1);
    }
    if (
      one.typeId !== originalSource.typeId ||
      one.amount !== 1 ||
      (remaining !== undefined &&
        (remaining.typeId !== originalSource.typeId ||
          remaining.amount !== originalSource.amount - 1)) ||
      destinationNext.amount < 1 ||
      destinationNext.amount > 255
    ) {
      return {
        status: "failed",
        message: "item adapter produced an invalid stack",
        rollbackFailures,
      };
    }

    let failure: string | undefined;
    destinationTouched = true;
    try {
      destination.write(destinationSlot, destinationNext);
    } catch (error) {
      failure = `destination[${destinationSlot}] write failed: ${errorText(error)}`;
    }
    if (failure === undefined) {
      const check = safeRead(destination, destinationSlot);
      if (!check.ok || !sameStack(check.value, destinationNext)) {
        failure = `destination[${destinationSlot}] readback mismatch${check.ok ? "" : `: ${check.message ?? "read failed"}`}`;
      }
    }

    if (failure === undefined) {
      sourceTouched = true;
      try {
        source.write(sourceSlot, remaining);
      } catch (error) {
        failure = `source[${sourceSlot}] write failed: ${errorText(error)}`;
      }
      if (failure === undefined) {
        const check = safeRead(source, sourceSlot);
        if (!check.ok || !sameStack(check.value, remaining)) {
          failure = `source[${sourceSlot}] readback mismatch${check.ok ? "" : `: ${check.message ?? "read failed"}`}`;
        }
      }
    }

    if (failure === undefined) {
      return { status: "moved", sourceSlot, destinationSlot, rollbackFailures };
    }

    if (destinationTouched) {
      restore("destination", destination, destinationSlot, originalDestination);
    }
    if (sourceTouched) {
      restore("source", source, sourceSlot, originalSource);
    }
    return {
      status: "failed",
      sourceSlot,
      destinationSlot,
      message: failure,
      rollbackFailures,
    };
  } catch (error) {
    if (destinationTouched) {
      restore("destination", destination, destinationSlot, originalDestination);
    }
    if (sourceTouched) {
      restore("source", source, sourceSlot, originalSource);
    }
    return {
      status: "failed",
      message: `unexpected transfer failure: ${errorText(error)}`,
      rollbackFailures,
    };
  }
}

/** Live block states and inventory observed for one neighbouring hopper. */
export interface ObservedHopper<S extends HopperStackView> {
  readonly facingDirection: unknown;
  readonly toggleBit: unknown;
  readonly inventory: TransferEndpoint<S> | undefined;
}

/** World access used by HopperTransferService; a fake supplies this in tests. */
export interface HopperTickEnvironment<S extends HopperStackView> {
  getPlacerInventory(location: Vec3): TransferEndpoint<S> | undefined;
  getHopper(location: Vec3): ObservedHopper<S> | undefined;
}

export interface HopperTransferAttempt {
  readonly direction: "incoming" | "outgoing";
  readonly label: string;
  readonly location: Vec3;
  readonly outcome: TransferOutcome;
}

export interface HopperTickReport {
  readonly skippedBusy: boolean;
  readonly outgoingMoved: number;
  readonly incomingMoved: number;
  readonly attempts: readonly HopperTransferAttempt[];
}

/**
 * Drives the automatic vanilla-hopper bridge. The placer -> hopper-below pull
 * runs first, then each eligible incoming neighbour pushes at most one item,
 * so an item that arrived this tick is never relayed again in the same tick.
 */
export class HopperTransferService<S extends HopperStackView> {
  private readonly active = new Set<string>();

  constructor(
    private readonly adapter: TransferAdapter<S>,
    private readonly onCritical?: (message: string) => void,
  ) {}

  tick(
    key: string,
    placerLocation: Vec3,
    environment: HopperTickEnvironment<S>,
  ): HopperTickReport {
    const empty = (): HopperTickReport => ({
      skippedBusy: false,
      outgoingMoved: 0,
      incomingMoved: 0,
      attempts: [],
    });
    if (this.active.has(key)) {
      return { ...empty(), skippedBusy: true };
    }

    this.active.add(key);
    const report = empty();
    const mutableAttempts = report.attempts as HopperTransferAttempt[];
    let outgoingMoved = 0;
    let incomingMoved = 0;

    const critical = (message: string): void => {
      try {
        this.onCritical?.(message);
      } catch {
        // Logging must never break scheduled block work.
      }
    };

    const attempt = (
      direction: "incoming" | "outgoing",
      label: string,
      location: Vec3,
      source: TransferEndpoint<S>,
      destination: TransferEndpoint<S>,
    ): void => {
      const outcome = tryTransferOne(source, destination, this.adapter);
      mutableAttempts.push({ direction, label, location, outcome });
      if (outcome.status === "moved") {
        if (direction === "incoming") incomingMoved++;
        else outgoingMoved++;
      } else if (outcome.status === "failed" && outcome.rollbackFailures.length > 0) {
        critical(
          `[Placer] hopper bridge ${direction}/${label} rollback incomplete: ${outcome.rollbackFailures.join("; ")}`,
        );
      }
    };

    try {
      let placerInventory: TransferEndpoint<S> | undefined;
      try {
        placerInventory = environment.getPlacerInventory(placerLocation);
      } catch {
        placerInventory = undefined;
      }
      if (placerInventory === undefined || !safeIsValid(placerInventory)) {
        return { ...report, attempts: mutableAttempts };
      }

      const observe = (location: Vec3): ObservedHopper<S> | undefined => {
        try {
          return environment.getHopper(location);
        } catch {
          return undefined;
        }
      };

      // Outgoing first: a stack present at the start of this tick moves down.
      const outgoingLocation = hopperNeighbourLocation(
        placerLocation,
        HOPPER_OUTGOING_SPEC,
      );
      const lower = observe(outgoingLocation);
      if (
        lower?.inventory !== undefined &&
        hopperCanPullFromPlacer(lower.facingDirection, lower.toggleBit)
      ) {
        attempt(
          "outgoing",
          HOPPER_OUTGOING_SPEC.label,
          outgoingLocation,
          placerInventory,
          lower.inventory,
        );
      }

      for (const spec of HOPPER_INCOMING_SPECS) {
        if (
          spec.requiredFacing === undefined ||
          spec.kind !== "incoming"
        ) {
          continue;
        }
        const location = hopperNeighbourLocation(placerLocation, spec);
        const hopper = observe(location);
        if (
          hopper?.inventory === undefined ||
          !hopperAcceptsIncoming(
            hopper.facingDirection,
            hopper.toggleBit,
            spec.requiredFacing,
          )
        ) {
          continue;
        }
        attempt(
          "incoming",
          spec.label,
          location,
          hopper.inventory,
          placerInventory,
        );
      }
    } finally {
      this.active.delete(key);
    }

    return { ...report, outgoingMoved, incomingMoved, attempts: mutableAttempts };
  }
}
