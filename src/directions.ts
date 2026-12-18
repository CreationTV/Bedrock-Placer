/**
 * Pure direction and coordinate helpers.
 * No Minecraft runtime objects are used here, so these functions are unit-testable in Node.
 */

export const FACINGS = Object.freeze(["down", "up", "north", "south", "west", "east"] as const);
export type Facing = (typeof FACINGS)[number];

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const FACING_SET: ReadonlySet<string> = new Set(FACINGS);
const OFFSETS: Readonly<Record<Facing, Vec3>> = {
  down: { x: 0, y: -1, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  north: { x: 0, y: 0, z: -1 },
  south: { x: 0, y: 0, z: 1 },
  west: { x: -1, y: 0, z: 0 },
  east: { x: 1, y: 0, z: 0 },
};

/** Bedrock may expose state values as numbers or strings depending on the version. */
export function normalizeFacing(value: unknown): Facing | undefined {
  if (typeof value === "number") {
    // minecraft:facing_direction numeric values: 0=down, 1=up, 2=north, 3=south, 4=west, 5=east
    return FACINGS[value];
  }
  if (typeof value === "string") {
    const normalized = value.toLowerCase() as Facing;
    return FACING_SET.has(normalized) ? normalized : undefined;
  }
  return undefined;
}

export function isFacing(value: unknown): value is Facing {
  return typeof value === "string" && FACING_SET.has(value);
}

/**
 * The placement_direction trait rotates horizontal placement by 180 degrees
 * (y_rotation_offset), so a placer opens toward the player. That offset never
 * applies to pitch. When a player looks down at a block, the raw state is
 * "down"; flipping the two vertical values makes the opening face the player
 * from above as well. All other values pass through unchanged.
 */
export function openingTowardPlayer(value: unknown): Facing | undefined {
  const facing = normalizeFacing(value);
  if (facing === "down") return "up";
  if (facing === "up") return "down";
  return facing;
}

export function blockInFront(location: Vec3, facing: Facing): Vec3 {
  const offset = OFFSETS[facing];
  return {
    x: location.x + offset.x,
    y: location.y + offset.y,
    z: location.z + offset.z,
  };
}

/** Axis along which an axis-aligned pillar (log) should extend to follow the facing direction. */
export function pillarAxisForFacing(facing: Facing): "x" | "y" | "z" {
  switch (facing) {
    case "east":
    case "west":
      return "x";
    case "up":
    case "down":
      return "y";
    case "north":
    case "south":
      return "z";
  }
}

export function locationKey(dimensionId: string, location: Vec3): string {
  return `${dimensionId}|${location.x},${location.y},${location.z}`;
}

export function sameLocation(a: Vec3, b: Vec3): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

export interface Aabb {
  readonly center: Vec3;
  readonly extent: Vec3;
}

/**
 * Conservative overlap test between an entity AABB and the closed unit cell [x,x+1] x [y,y+1] x [z,z+1].
 * Touching an exact face counts as a collision so that we never place a cube inside an entity's bounds.
 */
export function aabbIntersectsUnitCell(aabb: Aabb, cell: Vec3, epsilon = 1e-7): boolean {
  const { center, extent } = aabb;
  const halfX = Math.abs(extent.x);
  const halfY = Math.abs(extent.y);
  const halfZ = Math.abs(extent.z);
  const minX = center.x - halfX;
  const maxX = center.x + halfX;
  const minY = center.y - halfY;
  const maxY = center.y + halfY;
  const minZ = center.z - halfZ;
  const maxZ = center.z + halfZ;
  return (
    maxX > cell.x - epsilon &&
    minX < cell.x + 1 + epsilon &&
    maxY > cell.y - epsilon &&
    minY < cell.y + 1 + epsilon &&
    maxZ > cell.z - epsilon &&
    minZ < cell.z + 1 + epsilon
  );
}

/**
 * Entities that never block a block placement in vanilla survival gameplay.
 * Items and experience orbs are not solid and should not delay or veto a placement.
 */
export const ENTITY_COLLISION_EXCLUDED_TYPES: readonly string[] = Object.freeze([
  "minecraft:item",
  "minecraft:xp_orb",
]);

/**
 * Radius of the entity pre-query around the target cell center.
 *
 * A wide query is still needed because getEntities() filters by entity anchor,
 * not by whether the body overlaps the cell. Radius 16 covers even the largest
 * vanilla mobs (e.g. the Ender Dragon's 16 x 8 hitbox) whose anchor lies outside
 * the cell while part of the body reaches into it. The exact collision decision
 * is still made by aabbIntersectsUnitCell() below.
 */
export const ENTITY_COLLISION_QUERY_RADIUS = 16;

export interface EntityCollisionQuery {
  location: Vec3;
  maxDistance: number;
  excludeTypes: string[];
}

/**
 * Build a fresh, bounded query for solid entities near a target cell.
 * A new object and array are returned on every call so Minecraft's native
 * query layer cannot mutate shared constants between placements.
 */
export function entityCollisionQuery(cell: Vec3): EntityCollisionQuery {
  return {
    location: { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 },
    maxDistance: ENTITY_COLLISION_QUERY_RADIUS,
    excludeTypes: [...ENTITY_COLLISION_EXCLUDED_TYPES],
  };
}
