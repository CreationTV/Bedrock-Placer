import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { horizontalFromYaw, normalizeHorizontal } from "../src/controller.js";
import { EXPANSION_IDS } from "../src/expansion.js";
import { makePlacementPlan } from "../src/registry.js";
import {
  TARGET_FOR_FACING,
  makeHarness,
  rise,
} from "./harness.js";

const PLACER_ITEM = "mineblyat:placer";

test("placer block keeps its mining tuning and declares the persisted horizontal state", () => {
  const json = JSON.parse(
    readFileSync(join(process.cwd(), "packs", "Placer_BP", "blocks", "placer.json"), "utf8"),
  ) as Record<string, unknown>;
  const block = json["minecraft:block"] as Record<string, unknown>;
  const description = block.description as Record<string, unknown>;
  const components = block.components as Record<string, unknown>;
  const states = description.states as Record<string, string[]>;

  assert.equal(description.identifier, "mineblyat:placer");
  assert.deepEqual(states["mineblyat:horizontal"], ["north", "south", "west", "east"]);
  const mining = components["minecraft:destructible_by_mining"] as { seconds_to_destroy: number; item_specific_speeds: { destroy_speed: number }[] };
  assert.ok(Math.abs(mining.seconds_to_destroy * 1.5 - 17.5) < 0.0001);
  assert.deepEqual(components["minecraft:tags"], ["minecraft:is_pickaxe_item_destructible"]);
  const bonus = mining.item_specific_speeds;
  assert.equal(bonus[0]?.destroy_speed, 3.5);
  assert.equal(components["minecraft:loot"], "loot_tables/blocks/placer.json");
  assert.equal(components["minecraft:digger"], undefined);
});

test("horizontal state normalization and yaw mapping are total and deterministic", () => {
  assert.equal(normalizeHorizontal("NORTH"), "north");
  assert.equal(normalizeHorizontal("east"), "east");
  assert.equal(normalizeHorizontal("West"), "west");
  assert.equal(normalizeHorizontal("south"), "south");
  assert.equal(normalizeHorizontal("up"), "north");
  assert.equal(normalizeHorizontal(2), "north");
  assert.equal(normalizeHorizontal(undefined), "north");

  const cases: Array<[number, string]> = [
    [0, "south"],
    [44.9, "south"],
    [45, "west"],
    [90, "west"],
    [134.9, "west"],
    [135, "north"],
    [180, "north"],
    [224.9, "north"],
    [225, "east"],
    [270, "east"],
    [314.9, "east"],
    [315, "south"],
    [360, "south"],
    [-90, "east"],
    [-270, "west"],
    [450, "west"],
    [Number.NaN, "north"],
    [Number.POSITIVE_INFINITY, "north"],
  ];
  for (const [yaw, expected] of cases) {
    assert.equal(horizontalFromYaw(yaw), expected, `yaw ${yaw}`);
  }
});

test("the placer item keeps horizontal facing and stores the source horizontal state vertically", () => {
  const horizontal = "west" as const;
  for (const facing of ["down", "up", "north", "east", "south", "west"] as const) {
    const plan = makePlacementPlan(PLACER_ITEM, facing, {
      facing,
      horizontal,
      at: () => undefined,
    });
    assert.ok(EXPANSION_IDS.includes(PLACER_ITEM));
    assert.deepEqual(plan, {
      typeId: PLACER_ITEM,
      states: {
        "minecraft:facing_direction": facing,
        "mineblyat:horizontal": facing === "down" || facing === "up" ? horizontal : facing,
      },
    });
  }
});

test("controller plants a placer item with the source horizontal state and consumes one", () => {
  const h = makeHarness({ facing: "down", horizontal: "west" });
  h.inventory.set(0, PLACER_ITEM, 2);

  rise(h);
  h.clock.advance(4);

  assert.equal(h.world.placeCalls.length, 1);
  assert.deepEqual(h.world.placeCalls[0]?.plan, {
    typeId: PLACER_ITEM,
    states: {
      "minecraft:facing_direction": "down",
      "mineblyat:horizontal": "west",
    },
  });
  const stored = h.world.inspect(h.dimensionId, TARGET_FOR_FACING.down);
  assert.equal(stored?.typeId, PLACER_ITEM);
  assert.equal(stored?.isAir, false);
  assert.deepEqual(stored?.states, {
    "minecraft:facing_direction": "down",
    "mineblyat:horizontal": "west",
  });
  assert.equal(h.inventory.getItem(0)?.amount, 1);
  assert.equal(h.logs.errors.length, 0);
});
