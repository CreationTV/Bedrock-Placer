import assert from "node:assert/strict";
import test from "node:test";
import { MinecraftBlockTypes } from "@minecraft/vanilla-data";
import { breakingSoundFor } from "../src/placementSounds.js";

test("fluids have no breaking sound and unknown blocks fall back to stone", () => {
  for (const id of ["air", "cave_air", "void_air", "water", "flowing_water", "lava", "flowing_lava"]) {
    assert.equal(breakingSoundFor("minecraft:" + id), undefined, id);
  }
  for (const typeId of ["minecraft:unknown", "another_mod:stone", "stone"]) {
    assert.deepEqual(breakingSoundFor(typeId, () => 0.5), { event: "dig.stone", volume: 1, pitch: 0.9 });
  }
});

test("breaking uses the block's own event, volume and pitch interval", () => {
  const low = (id: string) => breakingSoundFor("minecraft:" + id, () => 0);
  const high = (id: string) => breakingSoundFor("minecraft:" + id, () => 1);
  assert.deepEqual(low("stone"), { event: "dig.stone", volume: 1, pitch: 0.8 });
  assert.deepEqual(high("stone"), { event: "dig.stone", volume: 1, pitch: 1 });
  assert.deepEqual(low("grass_block"), { event: "dig.grass", volume: 0.7, pitch: 0.8 });
  assert.deepEqual(low("dirt"), { event: "dig.gravel", volume: 1, pitch: 0.8 });
  assert.deepEqual(low("oak_log"), { event: "dig.wood", volume: 1, pitch: 0.8 });
  assert.deepEqual(low("chest"), low("oak_log"));
  assert.deepEqual(low("dark_oak_trapdoor"), low("oak_log"));
  assert.deepEqual(low("turtle_egg"), { event: "block.turtle_egg.break", volume: 0.85, pitch: 0.9 });
  assert.deepEqual(low("white_wool"), { event: "dig.cloth", volume: 1, pitch: 0.8 });
  assert.deepEqual(low("glass"), { event: "random.glass", volume: 1, pitch: 0.8 });
  assert.deepEqual(low("deepslate"), { event: "dig.deepslate", volume: 1, pitch: 0.8 });
  assert.deepEqual(low("iron_block"), { event: "break.iron", volume: 1, pitch: 0.8 });
  assert.deepEqual(low("hopper"), { event: "dig.stone", volume: 1, pitch: 1.1 });
  assert.deepEqual(low("amethyst_block"), { event: "break.amethyst_block", volume: 1, pitch: 0.8 });
  assert.deepEqual(low("creaking_heart"), { event: "block.creaking_heart.break", volume: 0.5, pitch: 0.8 });
  assert.deepEqual(low("mud_bricks"), { event: "block.mud_bricks.break", volume: 0.5, pitch: 0.8 });
  assert.deepEqual(low("copper_golem_statue"), { event: "block.copper_golem_statue.break", volume: 1, pitch: 1 });
  assert.deepEqual(high("copper_golem_statue"), low("copper_golem_statue"));
});

test("breaking pitch clamps out-of-range random rolls", () => {
  assert.deepEqual(breakingSoundFor("minecraft:stone", () => -10), { event: "dig.stone", volume: 1, pitch: 0.8 });
  assert.deepEqual(breakingSoundFor("minecraft:stone", () => 10), { event: "dig.stone", volume: 1, pitch: 1 });
  const quarter = breakingSoundFor("minecraft:stone", () => 0.25);
  assert.equal(quarter?.event, "dig.stone");
  assert.equal(quarter?.volume, 1);
  assert.ok(Math.abs((quarter?.pitch ?? 0) - 0.85) < 1e-12);
});

test("every vanilla runtime block resolves to a usable breaking voice or a fluid no-op", () => {
  const fluid = /^minecraft:(?:(?:cave_|void_)?air|(?:flowing_)?(?:water|lava))$/;
  let checked = 0;
  for (const typeId of Object.values(MinecraftBlockTypes)) {
    const voice = breakingSoundFor(typeId, () => 0.5);
    if (fluid.test(typeId)) {
      assert.equal(voice, undefined, typeId);
      continue;
    }
    assert.ok(voice, typeId);
    assert.match(voice.event, /^[a-z][a-z0-9_.]*$/, typeId);
    assert.ok(Number.isFinite(voice.volume) && voice.volume > 0, typeId);
    assert.ok(Number.isFinite(voice.pitch) && voice.pitch > 0 && voice.pitch <= 2, typeId);
    checked += 1;
  }
  assert.ok(checked > 1000, `checked ${checked} vanilla blocks`);
});
